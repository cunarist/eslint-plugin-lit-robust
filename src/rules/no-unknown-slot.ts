import { docsUrl, type LitRule, rangeLoc } from "#helpers";
import {
  type Answer,
  checkTemplates,
  documentedSlots,
  type FileTypes,
  type TemplateAttribute,
  type TemplateElement,
} from "#types";

/** A `slot` attribute on a direct child of a custom element. */
interface Slotted {
  parent: TemplateElement;
  attribute: TemplateAttribute;
  /** What TypeScript says about a bound value, `null` for a written one. */
  answer: Answer | null;
}

/**
 * The names a bound value can be, when it can only be certain strings. A value
 * that removes the attribute names no slot.
 */
function literalNames({ native }: FileTypes, answer: Answer): string[] {
  const type = answer.type();
  if (type === null) {
    return [];
  }
  const { Null, Undefined, UniqueESSymbol } = native.TypeFlags;
  const names: string[] = [];
  for (const member of type.isUnionType() ? type.getTypes() : [type]) {
    if ((member.flags & (Null | Undefined | UniqueESSymbol)) === 0) {
      if (!("value" in member) || typeof member.value !== "string") {
        return [];
      }
      names.push(member.value);
    }
  }
  return names;
}

/**
 * `no-unknown-slot` - rejects a `slot` on a child of a custom element that
 * documents its slots and has no slot of that name.
 *
 * Only the element around the child in the same template counts, since no
 * other parent is certain. An element that documents no slots is left alone.
 */
export const noUnknownSlotRule: LitRule = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow slot names that the parent element does not document",
      url: docsUrl("no-unknown-slot"),
    },
    schema: [],
    messages: {
      unknownSlot: "Unknown slot `{{slot}}`, which `<{{tag}}>` does not document.",
    },
  },
  create(context) {
    return checkTemplates(context, ({ templates, ask, bindingText }) => {
      const slotted: Slotted[] = [];
      for (const template of templates) {
        for (const { parent, attributes } of template.elements) {
          if (parent === null || parent.tag?.includes("-") !== true) {
            continue;
          }
          for (const attribute of attributes) {
            if (attribute.kind !== "ATTRIBUTE" || attribute.name.toLowerCase() !== "slot") {
              continue;
            }
            const [binding, ...others] = attribute.bindings;
            if (binding === undefined) {
              slotted.push({ parent, attribute, answer: null });
            } else if (others.length === 0 && attribute.strings.every((text) => text === "")) {
              const answer = ask({ template, value: bindingText(binding), binding });
              slotted.push({ parent, attribute, answer });
            }
          }
        }
      }
      return (types) => {
        // Read once per tag, since each read asks TypeScript about every base class.
        const documented = new Map<string, Set<string>>();
        for (const { parent, attribute, answer } of slotted) {
          const tag = parent.tag ?? "";
          const slots = documented.get(tag) ?? documentedSlots(types, parent);
          documented.set(tag, slots);
          if (slots.size === 0) {
            continue;
          }
          const names = answer === null ? attribute.strings : literalNames(types, answer);
          for (const slot of names.filter((name) => !slots.has(name))) {
            context.report({
              loc: rangeLoc(context.sourceCode, attribute.range),
              messageId: "unknownSlot",
              data: { slot, tag },
            });
          }
        }
      };
    });
  },
};
