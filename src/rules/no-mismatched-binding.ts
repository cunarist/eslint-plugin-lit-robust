import type { Type } from "@typescript/native/sync";

import { docsUrl, type LitRule, type LitRuleContext, rangeLoc } from "#helpers";
import {
  type Answer,
  attributeMismatch,
  booleanMismatch,
  checkConversions,
  checkTemplates,
  elementMismatch,
  elementText,
  elementType,
  eventMismatch,
  type FileTypes,
  type Mismatch,
  mismatchedPart,
  partsWithNothing,
  propertyMismatches,
  propertyText,
  type Rendered,
  type RenderedBindings,
  renderedValue,
  concreteParts,
  isCustomElement,
  isOpen,
  isWhole,
  literalText,
  lostText,
  type TemplateAttribute,
  type TemplateBinding,
  type TypedFile,
} from "#types";

/** A binding with what TypeScript was asked about it. */
interface Asked {
  binding: TemplateBinding;
  /** Its value, in a property binding as assigned to the property. */
  value: Answer;
  /** The same with its literals kept, for a directive made in a property binding. */
  directive: Answer | null;
  /** What `addEventListener` takes, for an event binding. */
  listener: Answer | null;
}

/** Asks what is needed to check one binding. `null` when there is nothing to check. */
function askBinding(
  { ask, bindingText, addGap }: TypedFile,
  binding: TemplateBinding,
  source: string,
): Asked | null {
  const { template, kind, attribute, expression } = binding;
  const value = bindingText(binding);
  if (kind === "CHILD") {
    return { binding, value: ask({ template, value, binding }), directive: null, listener: null };
  }
  if (attribute === null) {
    return null;
  }
  const { element, name } = attribute;
  if (kind !== "ELEMENT" && kind !== "ATTRIBUTE" && !isWhole(attribute)) {
    addGap(expression.range, "it is only a part of the value");
    return null;
  }
  const isProperty = kind === "PROPERTY";
  const target = isProperty ? propertyText(element, name) : undefined;
  const literals =
    isProperty || (kind === "ATTRIBUTE" && isCustomElement(element))
      ? literalText(source, expression)
      : null;
  return {
    binding,
    value: ask({ template, value, binding, ...(target === undefined ? {} : { target }) }),
    directive: literals === null ? null : ask({ template, value: literals, binding }),
    listener: null,
  };
}

/** Asks what each event takes, once for all bindings of the same event and tag. */
function askListeners({ ask }: TypedFile, bindings: Asked[]): void {
  const answers = new Map<string, Answer>();
  for (const asked of bindings) {
    const { template, kind, attribute } = asked.binding;
    if (kind === "EVENT" && attribute !== null) {
      const { element, name } = attribute;
      const call = `${elementText(element)}.addEventListener(${JSON.stringify(name)}, `;
      const answer = answers.get(call) ?? ask({ template, value: "null!", call });
      answers.set(call, answer);
      asked.listener = answer;
    }
  }
}

/** The mismatch of a directive in a place it cannot run in. */
function placeMismatch(
  types: FileTypes,
  { kind }: TemplateBinding,
  { directives }: Rendered,
): Mismatch | null {
  for (const directive of directives) {
    const part = mismatchedPart(types, directive, kind);
    if (part !== null) {
      return { messageId: "place", data: { part } };
    }
  }
  return null;
}

/** A mismatch as a list, empty for none. */
function found(mismatch: Mismatch | null): Mismatch[] {
  return mismatch === null ? [] : [mismatch];
}

/** The mismatches of the value itself, by the kind of its binding. */
function valueMismatches(types: FileTypes, asked: Asked, rendered: Rendered): Mismatch[] {
  const { kind, attribute } = asked.binding;
  if (attribute === null) {
    return [];
  }
  const { name, element } = attribute;
  const { parts } = rendered;
  switch (kind) {
    case "PROPERTY":
      return propertyMismatches(types, asked.value, rendered);
    case "BOOLEAN_ATTRIBUTE":
      return found(booleanMismatch(types, name, partsWithNothing(types, rendered)));
    case "EVENT": {
      const listener = asked.listener?.expected() ?? null;
      return found(eventMismatch(types, { name, listener }, parts));
    }
    case "ELEMENT":
      return found(elementMismatch(types, rendered));
    default:
      // What fits in an attribute of a custom element is up to its converters.
      // What fits in the attribute of a custom element is up to its converter.
      return found(
        isCustomElement(element)
          ? lostText(types, name, parts)
          : attributeMismatch(types, name, parts),
      );
  }
}

/** Whether a binding is on an element whose type says nothing about it. */
function isOnUnknownElement(types: FileTypes, { kind, element }: TemplateBinding): boolean {
  if (element === null || (kind !== "PROPERTY" && kind !== "EVENT")) {
    return false;
  }
  const type = elementType(types, element) ?? null;
  return type === null || (type.flags & types.native.TypeFlags.Any) !== 0;
}

/** Why a value cannot be checked in its binding, or `null` when it can. */
function gapOf(types: FileTypes, { kind }: TemplateBinding, rendered: Rendered): string | null {
  switch (kind) {
    case "CHILD":
      return null;
    case "ELEMENT":
      // What a directive renders there goes nowhere.
      return rendered.directives.length > 0 ? null : rendered.gap;
    case "ATTRIBUTE": {
      const isUnknown = concreteParts(types, rendered.parts).some((part) => isOpen(types, part));
      return rendered.gap ?? (isUnknown ? "the type of its value says nothing about it" : null);
    }
    default:
      return rendered.gap;
  }
}

/** The type of a bound value, with the literals in a directive kept where they can be. */
function valueType({ value, directive }: Asked): Type | null {
  return directive?.type() ?? value.type();
}

/**
 * `no-mismatched-binding` - rejects a value whose type does not fit the
 * binding it is in.
 *
 * A property binding is checked as the assignment it is. The other kinds have
 * no assignment in TypeScript, so each is checked for what Lit does with it.
 */
export const noMismatchedBindingRule: LitRule = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow template bindings whose value has the wrong type",
      url: docsUrl("no-mismatched-binding"),
    },
    hasSuggestions: true,
    schema: [],
    messages: {
      assignment: "{{message}}",
      booleanText:
        'Unexpected `string` in `?{{name}}`, which is on for any text but `""`, even for `"false"`. Bind a comparison instead.',
      alwaysOn: "Unexpected `{{type}}` in `?{{name}}`, which keeps the attribute on at all times.",
      attributeObject:
        "Unexpected `{{type}}` in the attribute `{{name}}`, since it has no text of its own to show there.",
      attributeList:
        "Unexpected list `{{type}}` in the attribute `{{name}}`, which joins its items with commas. Bind the joined text instead.",
      booleanAttribute:
        "Unexpected `{{type}}` in `{{name}}`, which any value turns on, even `false`. Bind a boolean with `?{{name}}` instead.",
      falseAttribute:
        'Unexpected `"false"` in `{{name}}`, which any value turns on. Leave the attribute out instead.',
      notNumber: "Unexpected {{text}} in `{{name}}`, which Lit reads as a number.",
      notJson: "Unexpected {{text}} in `{{name}}`, which Lit reads as JSON.",
      useBoolean: "Bind it with `?{{name}}`.",
      notListener:
        "Unexpected `{{type}}` in `@{{name}}`, which takes a function or an object with a `handleEvent` method.",
      event:
        "Unexpected listener `{{type}}` in `@{{name}}`, which passes it an event of type `{{event}}`.",
      notDirective: "Unexpected `{{type}}` in the place of a directive on an element.",
      place: "Unexpected directive in this place, since it only runs in `{{part}}`.",
    },
  },
  create(context) {
    return checkTemplates(context, (file) => {
      const bindings = file.templates
        .flatMap((template) => template.bindings)
        .map((binding) => askBinding(file, binding, context.sourceCode.text))
        .filter((asked) => asked !== null);
      askListeners(file, bindings);
      return (types) => {
        const known: RenderedBindings = new Map();
        for (const asked of bindings) {
          const { binding } = asked;
          const type = isOnUnknownElement(types, binding) ? null : valueType(asked);
          if (type === null) {
            continue;
          }
          const rendered = renderedValue(types, type);
          const place = placeMismatch(types, binding, rendered);
          const gap = gapOf(types, binding, rendered);
          if (place === null && gap !== null) {
            file.addGap(binding.expression.range, gap);
            continue;
          }
          const mismatches = place === null ? valueMismatches(types, asked, rendered) : [place];
          for (const mismatch of mismatches) {
            report(context, binding, mismatch);
          }
          if (mismatches.length === 0) {
            known.set(binding, rendered);
          }
        }
        checkConversions(file, types, known, (attribute, mismatch) => {
          reportAttribute(context, attribute, mismatch);
        });
      };
    });
  },
};

/** Reports a mismatch of a whole attribute, at the value when it is one binding. */
function reportAttribute(
  context: LitRuleContext,
  attribute: TemplateAttribute,
  mismatch: Mismatch,
): void {
  const [binding] = attribute.bindings;
  if (binding !== undefined && isWhole(attribute) && attribute.kind === "ATTRIBUTE") {
    report(context, binding, mismatch);
    return;
  }
  context.report({ loc: rangeLoc(context.sourceCode, attribute.range), ...mismatch });
}

/** Reports a mismatch at the value, with a fix where the right binding is clear. */
function report(
  context: LitRuleContext,
  { expression, attribute }: TemplateBinding,
  { messageId, data }: Mismatch,
): void {
  const isBoolean = messageId === "booleanAttribute" && data["type"] === "boolean";
  context.report({
    loc: rangeLoc(context.sourceCode, expression.range),
    messageId,
    data,
    suggest:
      isBoolean && attribute !== null && isWhole(attribute)
        ? [
            {
              messageId: "useBoolean",
              data,
              fix: (fixer) => fixer.insertTextBeforeRange(attribute.nameRange, "?"),
            },
          ]
        : [],
  });
}
