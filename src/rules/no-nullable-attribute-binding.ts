import type { TSESTree } from "@typescript-eslint/types";

import { docsUrl, type LitRule, type LitRuleContext, rangeLoc, type SourceRange } from "#helpers";
import {
  checkTemplates,
  concreteParts,
  isWhole,
  renderedValue,
  type TemplateBinding,
} from "#types";

/** The modules that export both the template tags and `nothing`. */
const LIT_MODULES = new Set<string>(["lit", "lit-html"]);

/** The expressions that can stand on the left of `??` as they are. */
const OPERANDS = new Set<string>([
  "CallExpression",
  "ChainExpression",
  "Identifier",
  "Literal",
  "MemberExpression",
  "TSNonNullExpression",
]);

/** A text to put in place of a range. */
interface Edit {
  range: SourceRange;
  text: string;
}

/** Whether a name is declared where a node stands. */
function isDeclared({ sourceCode }: LitRuleContext, node: TSESTree.Node, name: string): boolean {
  let scope: ReturnType<typeof sourceCode.getScope> | null = sourceCode.getScope(node);
  while (scope !== null) {
    if (scope.set.has(name)) {
      return true;
    }
    scope = scope.upper;
  }
  return false;
}

/** Adds `nothing` to the import the file takes from Lit, or answers `null` without one. */
function importNothing({ sourceCode }: LitRuleContext): Edit | null {
  for (const statement of sourceCode.ast.body) {
    if (
      statement.type === "ImportDeclaration" &&
      statement.importKind !== "type" &&
      LIT_MODULES.has(statement.source.value)
    ) {
      const last = statement.specifiers.at(-1);
      if (last?.type === "ImportSpecifier") {
        return { range: [last.range[1], last.range[1]], text: ", nothing" };
      }
    }
  }
  return null;
}

/** The edits that keep `null` and `undefined` out of an attribute, or `null` without a clear way. */
function removeNullish(context: LitRuleContext, binding: TemplateBinding): Edit[] | null {
  const { expression, attribute } = binding;
  const text = context.sourceCode.text.slice(...expression.range);
  const operand = OPERANDS.has(expression.type) ? text : `(${text})`;
  if (attribute !== null && !isWhole(attribute)) {
    // `nothing` would remove the text around the binding as well.
    return [{ range: expression.range, text: `${operand} ?? ""` }];
  }
  if (isDeclared(context, expression, "ifDefined")) {
    return [{ range: expression.range, text: `ifDefined(${text})` }];
  }
  const edit: Edit = { range: expression.range, text: `${operand} ?? nothing` };
  if (isDeclared(context, expression, "nothing")) {
    return [edit];
  }
  const added = importNothing(context);
  return added === null ? null : [added, edit];
}

/**
 * `no-nullable-attribute-binding` - rejects `null` and `undefined` in an
 * attribute binding, where Lit writes an empty text for them.
 */
export const noNullableAttributeBindingRule: LitRule = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow `null` and `undefined` in attribute bindings",
      url: docsUrl("no-nullable-attribute-binding"),
    },
    hasSuggestions: true,
    schema: [],
    messages: {
      whole:
        "Unexpected `{{type}}` in the attribute `{{name}}`, which stays on the element with an empty value. Bind `nothing` to remove it.",
      part: "Unexpected `{{type}}` in the attribute `{{name}}`, which leaves a gap in its text.",
      remove: "Remove the attribute when there is no value.",
      empty: "Write the empty text out.",
    },
  },
  create(context) {
    return checkTemplates(context, ({ templates, ask, bindingText, addGap }) => {
      const asked = templates
        .flatMap(({ bindings }) => bindings)
        .filter(({ kind }) => kind === "ATTRIBUTE")
        .map((binding) => {
          const { template } = binding;
          return { binding, value: ask({ template, value: bindingText(binding), binding }) };
        });
      return (types) => {
        const { TypeFlags } = types.native;
        for (const { binding, value } of asked) {
          const { attribute, expression } = binding;
          const type = value.type();
          if (type === null || attribute === null) {
            continue;
          }
          const { parts, directives, gap } = renderedValue(types, type);
          if (gap !== null) {
            addGap(expression.range, gap);
          }
          const nullish = concreteParts(types, parts).find(
            ({ flags }) => (flags & (TypeFlags.VoidLike | TypeFlags.Null)) !== 0,
          );
          if (nullish === undefined) {
            continue;
          }
          const isPart = !isWhole(attribute);
          // Around a directive there is no value to test yet.
          const edits = directives.length === 0 ? removeNullish(context, binding) : null;
          const data = { type: types.checker.typeToString(nullish), name: attribute.name };
          context.report({
            loc: rangeLoc(context.sourceCode, expression.range),
            messageId: isPart ? "part" : "whole",
            data,
            suggest:
              edits === null
                ? []
                : [
                    {
                      messageId: isPart ? "empty" : "remove",
                      fix: (fixer) =>
                        edits.map(({ range, text }) => fixer.replaceTextRange(range, text)),
                    },
                  ],
          });
        }
      };
    });
  },
};
