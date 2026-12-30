/**
 * Whether CSS parses, accurate or silent. Selectors, declaration names and a
 * few at-rule preludes go to css-tree one by one. Anything holding a binding
 * is skipped, since the bound text can make it whole. The names of properties
 * and at-rules are checked wherever they are written out. What a value holds is
 * not judged, since css-tree's data trails the CSS browsers run.
 */

import { ident, tokenTypes } from "css-tree";

import { propertyProblems } from "./css-declarations.ts";
import { isKnownAtRule } from "./css-names.ts";
import { splitStatements, type CssStatement } from "./css-statements.ts";
import { selectorError, syntaxError } from "./css-syntax.ts";
import {
  checkTokens,
  type CssProblem,
  type CssProblemData,
  cssTokens,
  opensBracket,
} from "./css-tokens.ts";

/**
 * How CSS is used. A `SHEET` is the content of `<style>`. A `FRAGMENT` is a
 * `css` template, which may hold a style sheet, declarations, or any piece of
 * either that another template puts in place.
 */
export type CssUsage = "SHEET" | "FRAGMENT";

/** The CSS under check and how to read it. */
interface Check {
  text: string;
  /** The mark of a binding. */
  opaque: string;
  usage: CssUsage;
  problems: CssProblem[];
}

/** Where a statement sits. */
interface Place {
  isTop: boolean;
  /**
   * Whether a declaration here sets a property. Directly in an at-rule it may
   * be a descriptor, such as `src` in `@font-face`, and a binding that starts a
   * prelude may hold the at-rule.
   */
  isStyle: boolean;
  /** The at-rule whose block holds the statement, or `null`. */
  parent: string | null;
}

/**
 * The at-rules whose preludes css-tree parses reliably, as long as they call
 * no function and nest no parentheses.
 */
const CHECKED_PRELUDES = new Set<string>(["layer", "media", "supports"]);

/** Adds a problem over a statement's prelude. */
function add(check: Check, statement: CssStatement, messageId: string, data: CssProblemData): void {
  check.problems.push({ messageId, data, start: statement.start, end: statement.end });
}

/** Adds problems whose offsets are into a statement's own text. */
function addAll(check: Check, { start }: CssStatement, problems: CssProblem[]): void {
  for (const problem of problems) {
    check.problems.push({
      ...problem,
      start: start + problem.start,
      end: start + problem.end,
    });
  }
}

/** An at-rule's text in parts. */
interface AtRule {
  /** The word with its `@`, escapes resolved. */
  written: string;
  /** The name after the `@`, lower case. */
  name: string;
  /** The end of the word. */
  end: number;
  prelude: string;
}

/** Splits an at-rule's text. */
function atRule(source: string): AtRule {
  const keyword = cssTokens(source)[0];
  const end = keyword?.end ?? source.length;
  const written = `@${ident.decode(source.slice(1, end))}`;
  const name = written.slice(1).toLowerCase();
  return { written, name, end, prelude: source.slice(end).trim() };
}

/** Whether a binding holds the first word of a prelude. */
function startsWithBinding(source: string, opaque: string): boolean {
  return source.slice(0, cssTokens(source)[0]?.end).includes(opaque);
}

/** Whether a prelude is simple enough for css-tree to judge. */
function isSimplePrelude(prelude: string): boolean {
  let depth = 0;
  for (const token of cssTokens(prelude)) {
    if (
      token.type === tokenTypes.Function ||
      (token.type === tokenTypes.LeftParenthesis && depth > 0)
    ) {
      return false;
    }
    if (opensBracket(token)) {
      depth += 1;
    } else if (token.type === tokenTypes.RightParenthesis) {
      depth -= 1;
    }
  }
  return true;
}

/** Checks an at-rule's name and prelude. */
function checkAtRule(check: Check, statement: CssStatement, source: string): void {
  const { written, name, end, prelude } = atRule(source);
  if (!written.includes(check.opaque) && !isKnownAtRule(name)) {
    const data = { unknown: written };
    addAll(check, statement, [{ messageId: "cssUnknownAtRule", data, start: 0, end }]);
    return;
  }
  if (!CHECKED_PRELUDES.has(name) || source.includes(check.opaque) || !isSimplePrelude(prelude)) {
    return;
  }
  const detail = syntaxError(prelude, { context: "atrulePrelude", atrule: name });
  if (detail !== null) {
    add(check, statement, "cssPrelude", { name, detail });
  }
}

/** Checks the selector of a style rule. */
function checkSelector(check: Check, statement: CssStatement, place: Place): void {
  const source = check.text.slice(statement.start, statement.end);
  if (place.parent?.endsWith("keyframes") === true || source.includes(check.opaque)) {
    return;
  }
  // A bare block may be a fragment that a selector is put before.
  if (statement.first === tokenTypes.LeftCurlyBracket) {
    if (!place.isTop || check.usage === "SHEET") {
      add(check, statement, "cssSelector", { detail: "Selector is expected" });
    }
    return;
  }
  const detail = selectorError(source);
  if (detail !== null) {
    add(check, statement, "cssSelector", { detail });
  }
}

/** Checks a statement with no block that should be a declaration. */
function checkDeclaration(
  check: Check,
  statement: CssStatement,
  source: string,
  place: Place,
): void {
  const detail = source.includes(check.opaque)
    ? null
    : syntaxError(source, {
        context: "declaration",
        parseValue: false,
        parseCustomProperty: false,
      });
  if (detail !== null) {
    add(check, statement, "cssDeclaration", { detail });
  } else if (place.isStyle) {
    addAll(check, statement, propertyProblems(source, check.opaque));
  }
}

/** Checks one statement and everything in its block. */
function checkStatement(check: Check, statement: CssStatement, place: Place): void {
  const source = check.text.slice(statement.start, statement.end);
  const isAtRule = statement.first === tokenTypes.AtKeyword;
  if (isAtRule) {
    checkAtRule(check, statement, source);
  } else if (statement.body !== null) {
    checkSelector(check, statement, place);
  } else if (place.isTop && check.usage === "SHEET") {
    if (!source.includes(check.opaque)) {
      add(check, statement, "cssSelector", { detail: '"{" is expected' });
    }
  } else {
    checkDeclaration(check, statement, source, place);
  }
  if (statement.body === null) {
    return;
  }
  const inside: Place = {
    isTop: false,
    isStyle:
      (!place.isTop && place.isStyle) || (!isAtRule && !startsWithBinding(source, check.opaque)),
    parent: isAtRule ? atRule(source).name : null,
  };
  for (const child of statement.body) {
    checkStatement(check, child, inside);
  }
}

/**
 * The syntax problems of a piece of CSS in which every binding is replaced by
 * an identifier holding `opaque`.
 */
export function cssProblems(text: string, opaque: string, usage: CssUsage): CssProblem[] {
  const tokens = cssTokens(text);
  const { problems, isWhole } = checkTokens(tokens, text, opaque);
  // Splitting needs balanced brackets, and more reports would only follow.
  if (!isWhole) {
    return problems;
  }
  const statements = splitStatements(
    { tokens, text },
    { from: 0, to: tokens.length },
    usage === "SHEET",
  );
  // A lone piece with no `;` or block may be a value, a selector or a query.
  const [only] = statements;
  if (usage === "FRAGMENT" && statements.length === 1 && only?.body === null && !only.terminated) {
    return [];
  }
  const check: Check = { text, opaque, usage, problems: [] };
  for (const statement of statements) {
    checkStatement(check, statement, { isTop: true, isStyle: usage === "FRAGMENT", parent: null });
  }
  return check.problems;
}
