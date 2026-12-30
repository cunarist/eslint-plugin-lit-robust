/**
 * The statements of balanced CSS, split the way the CSS Syntax specification
 * consumes blocks, nested rules included. css-tree's own stylesheet parser
 * rejects nested rules that do not start with `&`, so only the pieces go to it.
 */

import { tokenTypes } from "css-tree";

import { closesBracket, type CssToken, opensBracket } from "./css-tokens.ts";

/** A statement: its prelude, and the body when it ends in a block. */
export interface CssStatement {
  /** The span of the prelude, without the white space and comments around it. */
  start: number;
  end: number;
  /** The token type that starts the prelude. */
  first: number;
  body: CssStatement[] | null;
  /** Whether a `;` ends it. */
  terminated: boolean;
}

/** A run of tokens being split, and the text they come from. */
interface Source {
  tokens: CssToken[];
  text: string;
}

/** Tokens that carry no meaning around a statement. */
const TRIVIA = new Set<number>([
  tokenTypes.WhiteSpace,
  tokenTypes.Comment,
  tokenTypes.CDO,
  tokenTypes.CDC,
]);

/** A range of token indices, `end` excluded. */
interface Range {
  from: number;
  to: number;
}

/** Index of the token closing the bracket opened at `at`, in balanced CSS. */
function closingIndex(tokens: CssToken[], at: number): number {
  let depth = 0;
  for (let index = at; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token !== undefined && opensBracket(token)) {
      depth += 1;
    } else if (token !== undefined && closesBracket(token)) {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
  }
  return tokens.length;
}

/** The tokens of a range that carry meaning. */
function meaningful(tokens: CssToken[], { from, to }: Range): CssToken[] {
  return tokens.slice(from, to).filter((token) => !TRIVIA.has(token.type));
}

/** Whether a prelude is `--name:`, whose value may hold a block. */
function isCustomProperty(source: Source, range: Range): boolean {
  const [first, second] = meaningful(source.tokens, range);
  return (
    first !== undefined &&
    second?.type === tokenTypes.Colon &&
    source.text.startsWith("--", first.start)
  );
}

/** A statement over a range, or `null` when the range holds nothing. */
function statement(
  source: Source,
  range: Range,
  body: CssStatement[] | null,
  terminated: boolean,
): CssStatement | null {
  const tokens = meaningful(source.tokens, range);
  const first = tokens[0];
  const last = tokens.at(-1);
  if (first !== undefined && last !== undefined) {
    return { start: first.start, end: last.end, first: first.type, body, terminated };
  }
  // A block with no prelude still counts; it sits at the `{`.
  const brace = source.tokens[range.to];
  return body === null || brace === undefined
    ? null
    : { start: brace.start, end: brace.end, first: brace.type, body, terminated };
}

/**
 * Splits a range of tokens into statements. In a style sheet's top level a `;`
 * ends only an at-rule, and is otherwise part of the next rule's selector.
 */
export function splitStatements(
  source: Source,
  { from, to }: Range,
  isSheetTop: boolean,
): CssStatement[] {
  const statements: (CssStatement | null)[] = [];
  let start = from;
  for (let index = from; index < to; index += 1) {
    const token = source.tokens[index];
    if (token === undefined) {
      break;
    }
    const range = { from: start, to: index };
    if (token.type === tokenTypes.LeftCurlyBracket && !isCustomProperty(source, range)) {
      const close = closingIndex(source.tokens, index);
      const body = splitStatements(source, { from: index + 1, to: close }, false);
      statements.push(statement(source, range, body, false));
      index = close;
      start = close + 1;
    } else if (opensBracket(token)) {
      index = closingIndex(source.tokens, index);
    } else if (
      token.type === tokenTypes.Semicolon &&
      (!isSheetTop || meaningful(source.tokens, range)[0]?.type === tokenTypes.AtKeyword)
    ) {
      statements.push(statement(source, range, null, true));
      start = index + 1;
    }
  }
  statements.push(statement(source, { from: start, to }, null, false));
  return statements.filter((found) => found !== null);
}
