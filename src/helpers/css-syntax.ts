/** What is wrong with one piece of CSS that css-tree parses, as its message. */

import { parse, type ParseOptions, tokenTypes, walk } from "css-tree";

import { closesBracket, cssTokens, opensBracket } from "./css-tokens.ts";

/** The message css-tree gives for text in a context, or `null` when it parses. */
export function syntaxError(text: string, options: ParseOptions): string | null {
  const errors: string[] = [];
  try {
    parse(text, {
      ...options,
      onParseError: (error) => {
        errors.push(error.message);
      },
    });
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }
    errors.push(error.message);
  }
  return errors[0] ?? null;
}

/** A selector with no left or right side around a comma or a combinator. */
function danglingSelector(text: string): string | null {
  const tokens = cssTokens(text).filter(
    (token) => token.type !== tokenTypes.WhiteSpace && token.type !== tokenTypes.Comment,
  );
  if (tokens.at(-1)?.type === tokenTypes.Comma) {
    return "Selector is expected";
  }
  let dangling: string | null = null;
  walk(parse(text, { context: "selectorList" }), (node) => {
    if (node.type !== "Selector") {
      return;
    }
    const kinds = node.children.toArray().map((child) => child.type);
    const doubled = kinds.some(
      (kind, index) => kind === "Combinator" && kinds[index + 1] === "Combinator",
    );
    if (doubled || kinds.at(-1) === "Combinator") {
      dangling = "Selector is expected";
    }
  });
  return dangling;
}

/** The functions whose lists may hold empty items, as in `:is(a, b,)`. */
const FORGIVING = new Set<string>(["is(", "where("]);

/** A selector without the commas that only make empty items in those lists. */
function withoutEmptyItems(source: string): string {
  const tokens = cssTokens(source).filter(
    ({ type }) => type !== tokenTypes.WhiteSpace && type !== tokenTypes.Comment,
  );
  const open: string[] = [];
  let isFirst = false;
  let text = source;
  for (const [index, token] of tokens.entries()) {
    const next = tokens[index + 1]?.type;
    const isEmpty = isFirst || next === tokenTypes.Comma || next === tokenTypes.RightParenthesis;
    if (token.type === tokenTypes.Comma && isEmpty && FORGIVING.has(open.at(-1) ?? "")) {
      text = `${text.slice(0, token.start)} ${text.slice(token.end)}`;
      continue;
    }
    isFirst = opensBracket(token);
    if (isFirst) {
      open.push(source.slice(token.start, token.end).toLowerCase());
    } else if (closesBracket(token)) {
      open.pop();
    }
  }
  return text;
}

/** What is wrong with a list of selectors, or `null`. */
export function selectorError(source: string): string | null {
  const selector = withoutEmptyItems(source);
  return syntaxError(selector, { context: "selectorList" }) ?? danglingSelector(selector);
}
