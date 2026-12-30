import type { Type } from "@typescript/native/sync";

import { docsUrl, type LitRule, type LitRuleContext, rangeLoc } from "#helpers";
import {
  askBinding,
  type AskedBinding,
  askProperty,
  attributeMismatch,
  booleanMismatch,
  canBeSilenced,
  checkConversions,
  checkNativeValues,
  checkTemplates,
  elementMismatch,
  eventGap,
  eventMismatch,
  type FileTypes,
  fitsProperty,
  type Mismatch,
  mismatchedPart,
  partsWithNothing,
  propertyMismatches,
  type Rendered,
  type RenderedBindings,
  renderedValue,
  concreteParts,
  isCheckable,
  isCustomElement,
  isOpen,
  isWhole,
  knownType,
  listenerEvent,
  lostText,
  type TemplateAttribute,
  type TemplateBinding,
  type TypedFile,
} from "#types";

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
function valueMismatches(types: FileTypes, asked: AskedBinding, rendered: Rendered): Mismatch[] {
  const { binding, property } = asked;
  const { kind, attribute } = binding;
  if (attribute === null) {
    return [];
  }
  const { name, element } = attribute;
  const { parts } = rendered;
  switch (kind) {
    case "PROPERTY":
      return property === null ? [] : propertyMismatches(types, property, rendered);
    case "BOOLEAN_ATTRIBUTE":
      return found(booleanMismatch(types, name, partsWithNothing(types, rendered)));
    case "EVENT":
      return found(eventMismatch(types, name, listenerEvent(types, element, name), parts));
    case "ELEMENT":
      return found(elementMismatch(types, rendered));
    default:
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
  return (
    element !== null &&
    (kind === "PROPERTY" || kind === "EVENT") &&
    knownType(types, element) === null
  );
}

/** Why a value cannot be checked in its binding, or `null` when it can. */
function gapOf(
  types: FileTypes,
  { kind, attribute }: TemplateBinding,
  rendered: Rendered,
): string | null {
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
    case "EVENT": {
      const event =
        attribute === null ? null : listenerEvent(types, attribute.element, attribute.name);
      return rendered.gap ?? (event === null ? null : eventGap(types, event, rendered.parts));
    }
    default:
      return rendered.gap;
  }
}

/** The type of a bound value, with the literals in a directive kept where they can be. */
function valueType(types: FileTypes, { binding, property, directive }: AskedBinding): Type | null {
  return (
    directive?.type() ?? property?.type() ?? types.typeAt(types.file.path, binding.expression.range)
  );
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
      word: "Unexpected {{text}} in `{{name}}`, which takes {{words}}.",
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
    const { text } = context.sourceCode;
    return checkTemplates(context, (file) => {
      const bindings = file.templates
        .flatMap((template) => template.bindings)
        .filter((binding) => isCheckable(file, binding))
        .map((binding) => askBinding(file, binding, text));
      return (types) => {
        const known: RenderedBindings = new Map();
        const isSilenced = canBeSilenced(context);
        for (const asked of bindings) {
          const { binding } = asked;
          const { kind, attribute } = binding;
          if (kind !== "PROPERTY" || attribute === null) {
            const rendered = checkBinding(context, file, types, asked);
            if (rendered !== null) {
              known.set(binding, rendered);
            }
          } else if (isSilenced || !passesAtHand(types, asked)) {
            const again = askProperty(file, attribute, binding, text);
            file.afterAnswers((live) => {
              checkBinding(context, file, live, again);
            });
          }
        }
        const reportOne = (attribute: TemplateAttribute, mismatch: Mismatch): void => {
          reportAttribute(context, attribute, mismatch);
        };
        checkConversions(file, types, known, reportOne);
        checkNativeValues(file, types, known, reportOne);
      };
    });
  },
};

/** Whether a property binding needs no question, since the types at hand show that it is right. */
function passesAtHand(types: FileTypes, asked: AskedBinding): boolean {
  const { binding } = asked;
  if (isOnUnknownElement(types, binding)) {
    return true;
  }
  const type = valueType(types, asked);
  if (type === null) {
    return false;
  }
  const rendered = renderedValue(types, type);
  return (
    placeMismatch(types, binding, rendered) === null &&
    gapOf(types, binding, rendered) === null &&
    fitsProperty(types, binding, type, rendered)
  );
}

/** Checks one binding and reports it. Answers what it renders, or `null` when that is of no use. */
function checkBinding(
  context: LitRuleContext,
  file: TypedFile,
  types: FileTypes,
  asked: AskedBinding,
): Rendered | null {
  const { binding } = asked;
  const type = isOnUnknownElement(types, binding) ? null : valueType(types, asked);
  if (type === null) {
    return null;
  }
  const rendered = renderedValue(types, type);
  const place = placeMismatch(types, binding, rendered);
  const gap = gapOf(types, binding, rendered);
  if (place === null && gap !== null) {
    file.addGap(binding.expression.range, gap);
    return null;
  }
  const mismatches = place === null ? valueMismatches(types, asked, rendered) : [place];
  for (const mismatch of mismatches) {
    report(context, binding, mismatch);
  }
  return mismatches.length === 0 ? rendered : null;
}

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
