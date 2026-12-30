import { docsUrl, type LitRule, rangeLoc } from "#helpers";
import { checkTemplates, eventOf, knownType } from "#types";

/**
 * `no-unknown-event` - rejects an `@event=` binding for an event that nothing
 * in the project declares, on any element.
 */
export const noUnknownEventRule: LitRule = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow event bindings to events that nothing declares",
      url: docsUrl("no-unknown-event"),
    },
    schema: [],
    messages: {
      unknownEvent:
        "Unknown event `{{name}}`, which no event map and no element's documentation declares.",
    },
  },
  create(context) {
    return checkTemplates(context, ({ templates, addGap }) => (types) => {
      const elements = templates.flatMap((template) => template.elements);
      for (const element of elements.filter((item) => knownType(types, item) !== null)) {
        for (const { kind, name, bindings, nameRange } of element.attributes) {
          if (kind !== "EVENT" || bindings.length === 0) {
            continue;
          }
          const match = eventOf(types, element, name, elements);
          if (match.kind === "UNKNOWN") {
            addGap(nameRange, match.reason);
          } else if (match.kind === "UNDECLARED") {
            context.report({
              loc: rangeLoc(context.sourceCode, nameRange),
              messageId: "unknownEvent",
              data: { name },
            });
          }
        }
      }
    });
  },
};
