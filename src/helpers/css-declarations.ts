/** What can be told wrong about a declaration that sets a property, whatever its value means. */

import { tokenTypes } from "css-tree";

import { isKnownProperty } from "./css-names.ts";
import {
  closesBracket,
  type CssProblem,
  type CssToken,
  cssTokens,
  opensBracket,
} from "./css-tokens.ts";

/** A stretch of text. */
interface Span {
  start: number;
  end: number;
}

/**
 * Where a value goes on into the next declaration, as its name and `:`. No
 * property takes a `:` that no bracket holds, so a `;` is missing before it.
 */
function nextDeclaration(value: CssToken[]): Span | null {
  let depth = 0;
  for (const [index, token] of value.entries()) {
    if (opensBracket(token)) {
      depth += 1;
    } else if (closesBracket(token)) {
      depth -= 1;
    } else if (depth === 0 && token.type === tokenTypes.Colon) {
      return { start: (value[index - 1] ?? token).start, end: token.end };
    }
  }
  return null;
}

/**
 * The problems of `name: value`, with offsets into its own text. A name
 * holding `opaque`, the mark of a binding, is not judged, and neither is a
 * custom property, which takes any value or none.
 */
export function propertyProblems(source: string, opaque: string): CssProblem[] {
  const [name, colon, ...value] = cssTokens(source).filter(
    ({ type }) => type !== tokenTypes.WhiteSpace && type !== tokenTypes.Comment,
  );
  if (name?.type !== tokenTypes.Ident || colon?.type !== tokenTypes.Colon) {
    return [];
  }
  const written = source.slice(name.start, name.end);
  if (written.includes(opaque) || written.startsWith("--")) {
    return [];
  }
  const problems: CssProblem[] = [];
  if (!isKnownProperty(written)) {
    const data = { unknown: written };
    problems.push({ messageId: "cssUnknownProperty", data, start: name.start, end: name.end });
  }
  if (value.length === 0) {
    problems.push({ messageId: "cssEmptyValue", data: {}, start: name.start, end: colon.end });
  }
  // A bound text may end with the `;`.
  const next = source.includes(opaque) ? null : nextDeclaration(value);
  if (next !== null) {
    problems.push({ messageId: "cssMissingSemicolon", data: {}, ...next });
  }
  return problems;
}
