import { docsUrl, type LitRule, rangeLoc } from "#helpers";
import { checkTemplates, elementType, type TypedCheck } from "#types";

/** Records the bindings and elements that no typed rule can look at. */
const findGaps: TypedCheck = ({ templates, addGap }) => {
  for (const { bindings, elements } of templates) {
    for (const { kind, expression } of bindings) {
      if (kind === "LOST") {
        addGap(expression.range, "the HTML parser leaves it out of the document");
      }
    }
    for (const { tag, tagRange } of elements) {
      if (tag === null) {
        addGap(tagRange, "the tag name is only known at runtime");
      }
    }
  }
  return (types) => {
    for (const element of templates.flatMap((template) => template.elements)) {
      const { tag, tagRange } = element;
      if (tag === null) {
        continue;
      }
      const type = elementType(types, element);
      if (type === undefined) {
        addGap(tagRange, "the project's `lib` has no DOM types");
      } else if (type !== null && (type.flags & types.native.TypeFlags.Any) !== 0) {
        addGap(tagRange, "the type of its element is `any`");
      }
    }
  };
};

/**
 * `no-uncheckable-binding` - reports what the typed rules could not check,
 * with the reason, so that a clean run means everything was checked.
 */
export const noUncheckableBindingRule: LitRule = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow template bindings that cannot be type-checked",
      url: docsUrl("no-uncheckable-binding"),
    },
    schema: [],
    messages: {
      binding: "This cannot be type-checked, because {{reason}}.",
      file: "No template in this file is type-checked, because {{reason}}.",
    },
  },
  create(context) {
    return checkTemplates(context, findGaps, (gaps) => {
      for (const { scope, range, reason } of gaps) {
        context.report({
          loc: rangeLoc(context.sourceCode, range),
          messageId: scope === "FILE" ? "file" : "binding",
          data: { reason },
        });
      }
    });
  },
};
