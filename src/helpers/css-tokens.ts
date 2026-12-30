/**
 * The tokens of a piece of CSS, from css-tree's tokenizer, and the errors that
 * show on the token level: brackets that do not pair, and strings, comments
 * and `url()` values that do not end.
 */

import { tokenize, tokenTypes } from "css-tree";

/** One token and its span. */
export interface CssToken {
  type: number;
  start: number;
  end: number;
}

/** A syntax problem and the span it covers, as a message id and its data. */
export interface CssProblem {
  messageId: string;
  data: {
    bracket?: string;
    detail?: string;
    name?: string;
    /** A property, or an at-rule with its `@`, that browsers do not know. */
    unknown?: string;
  };
  start: number;
  end: number;
}

/** What fills the message of a problem. */
export type CssProblemData = CssProblem["data"];

/** What closes each token that opens a bracket. A function token opens `(`. */
const CLOSERS = new Map<number, number>([
  [tokenTypes.Function, tokenTypes.RightParenthesis],
  [tokenTypes.LeftParenthesis, tokenTypes.RightParenthesis],
  [tokenTypes.LeftSquareBracket, tokenTypes.RightSquareBracket],
  [tokenTypes.LeftCurlyBracket, tokenTypes.RightCurlyBracket],
]);

/** The tokens that close a bracket. */
const CLOSING = new Set<number>(CLOSERS.values());

/** Whether a token opens a bracket. */
export function opensBracket(token: CssToken): boolean {
  return CLOSERS.has(token.type);
}

/** Whether a token closes a bracket. */
export function closesBracket(token: CssToken): boolean {
  return CLOSING.has(token.type);
}

/** Splits CSS into tokens. */
export function cssTokens(text: string): CssToken[] {
  const tokens: CssToken[] = [];
  tokenize(text, (type, start, end) => {
    tokens.push({ type, start, end });
  });
  return tokens;
}

/** Whether a string token ends with its own quote, not an escaped one. */
function isClosedString(source: string): boolean {
  if (source.length < 2 || !source.endsWith(source.charAt(0))) {
    return false;
  }
  let backslashes = 0;
  while (source.charAt(source.length - 2 - backslashes) === "\\") {
    backslashes += 1;
  }
  return backslashes % 2 === 0;
}

/** The message id for a token that does not end or is malformed. */
function brokenToken(token: CssToken, source: string): string | null {
  switch (token.type) {
    case tokenTypes.BadString:
      return "cssUnterminatedString";
    case tokenTypes.String:
      return isClosedString(source) ? null : "cssUnterminatedString";
    case tokenTypes.Comment:
      return source.length >= 4 && source.endsWith("*/") ? null : "cssUnterminatedComment";
    case tokenTypes.BadUrl:
      return "cssBadUrl";
    case tokenTypes.Url:
      return source.endsWith(")") ? null : "cssBadUrl";
    default:
      return null;
  }
}

/** A problem on one token. */
function tokenProblem(messageId: string, token: CssToken, text: string): CssProblem {
  const data = { bracket: text.slice(token.start, token.end) };
  return { messageId, data, start: token.start, end: token.end };
}

/**
 * The first bracket with no partner. Only one is reported, since every bracket
 * after a wrong one pairs wrongly too.
 */
function bracketProblems(tokens: CssToken[], text: string): CssProblem[] {
  const open: CssToken[] = [];
  for (const token of tokens) {
    if (opensBracket(token)) {
      open.push(token);
    } else if (closesBracket(token)) {
      const last = open.pop();
      if (last === undefined || CLOSERS.get(last.type) !== token.type) {
        return [tokenProblem("cssUnexpectedBracket", token, text)];
      }
    }
  }
  return open.slice(-1).map((token) => tokenProblem("cssUnclosedBracket", token, text));
}

/** The token-level problems, and whether the CSS can be split into statements. */
export interface TokenCheck {
  problems: CssProblem[];
  isWhole: boolean;
}

/**
 * Checks the tokens. A broken token holding `opaque`, the mark of a binding,
 * is not reported: the bound text may be what completes it.
 */
export function checkTokens(tokens: CssToken[], text: string, opaque: string): TokenCheck {
  const problems: CssProblem[] = [];
  let isBroken = false;
  for (const token of tokens) {
    const source = text.slice(token.start, token.end);
    const messageId = brokenToken(token, source);
    if (messageId !== null) {
      isBroken = true;
      if (!source.includes(opaque)) {
        problems.push(tokenProblem(messageId, token, text));
      }
    }
  }
  // A string or comment that does not end swallows the closing brackets after it.
  if (isBroken) {
    return { problems, isWhole: false };
  }
  const brackets = bracketProblems(tokens, text);
  return { problems: brackets, isWhole: brackets.length === 0 };
}
