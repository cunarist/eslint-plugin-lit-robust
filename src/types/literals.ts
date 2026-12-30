/**
 * Keeping the literals in a directive. TypeScript widens `live("on")` to a
 * directive of `string`, since nothing tells it what the value is for. The
 * same call with `"on" as const` in it stays a directive of `"on"`.
 */

import type { TSESTree } from "@typescript-eslint/types";

import type { SourceRange } from "#helpers";

/** The literals an expression can evaluate to or pass on, as ranges in source order. */
function literalRanges(node: TSESTree.Node | null): SourceRange[] {
  switch (node?.type) {
    case "Literal":
      return [node.range];
    case "CallExpression":
      return node.arguments.flatMap(literalRanges);
    case "ConditionalExpression":
      return [...literalRanges(node.consequent), ...literalRanges(node.alternate)];
    case "LogicalExpression":
      return [...literalRanges(node.left), ...literalRanges(node.right)];
    case "ArrayExpression":
      return node.elements.flatMap(literalRanges);
    case "ObjectExpression":
      return node.properties.flatMap((property) =>
        property.type === "Property" ? literalRanges(property.value) : [],
      );
    case "ArrowFunctionExpression":
      return literalRanges(node.body);
    default:
      return [];
  }
}

/** Whether an expression can make a directive on the spot. */
function hasCall(node: TSESTree.Expression): boolean {
  switch (node.type) {
    case "CallExpression":
      return true;
    case "ConditionalExpression":
      return hasCall(node.consequent) || hasCall(node.alternate);
    case "LogicalExpression":
      return hasCall(node.left) || hasCall(node.right);
    default:
      return false;
  }
}

/** The text of an expression with its literals kept, or `null` when that changes nothing. */
export function literalText(source: string, expression: TSESTree.Expression): string | null {
  const ranges = hasCall(expression) ? literalRanges(expression) : [];
  if (ranges.length === 0) {
    return null;
  }
  const [start, end] = expression.range;
  let text = "";
  let copied = start;
  for (const [from, to] of ranges) {
    // `null` and a regular expression are no literals to `as const`.
    const literal = source.slice(from, to);
    text += source.slice(copied, from);
    text += literal === "null" || literal.startsWith("/") ? literal : `(${literal} as const)`;
    copied = to;
  }
  return text + source.slice(copied, end);
}
