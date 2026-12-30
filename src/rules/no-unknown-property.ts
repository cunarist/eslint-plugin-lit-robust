import { docsUrl, type LitRule, rangeLoc } from "#helpers";
import { checkTemplates, knownType, propertyText } from "#types";

/**
 * TypeScript's errors for a property that does not exist: without and with a
 * close name, and for a name that only fits in brackets.
 */
const MISSING_PROPERTY = new Set<number>([2339, 2551, 7053]);

/**
 * `no-unknown-property` - rejects a `.prop=` binding for a property the type
 * of the element does not have.
 */
export const noUnknownPropertyRule: LitRule = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow property bindings to properties the element does not have",
      url: docsUrl("no-unknown-property"),
    },
    schema: [],
    messages: {
      unknownProperty: "Unknown property on `<{{tag}}>`: {{message}}",
    },
  },
  create(context) {
    return checkTemplates(context, ({ templates, ask }) => {
      const asked = templates
        .flatMap(({ elements }) => elements)
        .flatMap(({ attributes }) => attributes)
        .filter(({ kind, bindings }) => kind === "PROPERTY" && bindings.length > 0)
        .map((attribute) => {
          const { element, name } = attribute;
          const { template } = element;
          return { attribute, answer: ask({ template, value: propertyText(element, name) }) };
        });
      return (types) => {
        for (const { attribute, answer } of asked) {
          const { element, nameRange } = attribute;
          const problem = answer.problems.find(({ code }) => MISSING_PROPERTY.has(code));
          if (problem !== undefined && knownType(types, element) !== null) {
            context.report({
              loc: rangeLoc(context.sourceCode, nameRange),
              messageId: "unknownProperty",
              data: { tag: element.tag ?? "", message: problem.message.split("\n")[0] ?? "" },
            });
          }
        }
      };
    });
  },
};
