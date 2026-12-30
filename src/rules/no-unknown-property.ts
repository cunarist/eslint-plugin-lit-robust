import { docsUrl, type LitRule, rangeLoc } from "#helpers";
import { canBeSilenced, checkTemplates, knownType, MISSING_PROPERTY, propertyText } from "#types";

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
    return checkTemplates(context, ({ templates, ask, afterAnswers }) => (types) => {
      const isSilenced = canBeSilenced(context);
      const attributes = templates
        .flatMap(({ elements }) => elements)
        .flatMap((element) => element.attributes)
        .filter(({ kind, bindings }) => kind === "PROPERTY" && bindings.length > 0);
      for (const { element, name, nameRange } of attributes) {
        const type = knownType(types, element);
        const isThere = type === null || types.checker.getPropertyOfType(type, name) !== undefined;
        if (isThere && !isSilenced) {
          continue;
        }
        const answer = ask({ template: element.template, value: propertyText(element, name) });
        afterAnswers(() => {
          const problem = answer.problems.find(({ code }) => MISSING_PROPERTY.has(code));
          if (problem !== undefined && type !== null) {
            context.report({
              loc: rangeLoc(context.sourceCode, nameRange),
              messageId: "unknownProperty",
              data: { tag: element.tag ?? "", message: problem.message.split("\n")[0] ?? "" },
            });
          }
        });
      }
    });
  },
};
