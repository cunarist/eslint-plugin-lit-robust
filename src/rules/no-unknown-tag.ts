import { docsUrl, type LitRule, rangeLoc } from "#helpers";
import { checkTemplates, elementType, tagNameMap } from "#types";

/**
 * `no-unknown-tag` - rejects an element in a template whose tag TypeScript
 * has no element type for.
 *
 * HTML, SVG, and MathML tags are looked up in the tag name map of their own
 * namespace, which is where a custom element declares itself.
 */
export const noUnknownTagRule: LitRule = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow elements in templates that no tag name map declares",
      url: docsUrl("no-unknown-tag"),
    },
    schema: [],
    messages: {
      unknownTag: "Unknown element `<{{tag}}>`, which `{{map}}` does not declare.",
    },
  },
  create(context) {
    return checkTemplates(context, ({ templates }) => (types) => {
      for (const element of templates.flatMap((template) => template.elements)) {
        const { tag, namespace, tagRange } = element;
        if (tag !== null && elementType(types, element) === null) {
          context.report({
            loc: rangeLoc(context.sourceCode, tagRange),
            messageId: "unknownTag",
            data: { tag, map: tagNameMap(namespace) },
          });
        }
      }
    });
  },
};
