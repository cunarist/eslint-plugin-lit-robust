import type { TSESTree } from "@typescript-eslint/types";
import { html, type ParserError } from "parse5";

import {
  allowOption,
  CSS_PLACEHOLDER_MARK,
  cssPlaceholders,
  cook,
  type CssProblem,
  cssProblems,
  type CssUsage,
  docsUrl,
  isTaggedWith,
  type LitRule,
  type LitRuleContext,
  type MarkupKind,
  parseMarkup,
  type ParsedElement,
  rangeLoc,
  type TemplateSource,
  templateSource,
  visitElements,
} from "#helpers";

/** Elements that never have an end tag. */
const VOID_ELEMENTS = new Set<string>([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

/** Elements whose end tag HTML makes optional; not worth flagging. */
const OPTIONAL_END_TAG = new Set<string>([
  "body",
  "caption",
  "colgroup",
  "dd",
  "dt",
  "head",
  "html",
  "li",
  "optgroup",
  "option",
  "p",
  "rb",
  "rp",
  "rt",
  "rtc",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
]);

/**
 * Duplicate attributes are a parse error too, but they are the subject of
 * `no-duplicate-template-bindings`; reporting them here as well would double up.
 */
const DELEGATED_CODES = new Set<string>(["duplicate-attribute"]);

/** The message for each parse error code worth explaining. */
const CODE_MESSAGES = new Map<string, string>([
  ["invalid-first-character-of-tag-name", "strayLessThan"],
  ["eof-in-tag", "unterminatedTag"],
  ["eof-before-tag-name", "unterminatedTag"],
  ["missing-end-tag-name", "missingEndTagName"],
  ["unexpected-character-in-attribute-name", "attributeNameCharacter"],
  ["unexpected-character-in-unquoted-attribute-value", "unquotedValueCharacter"],
  ["missing-whitespace-between-attributes", "missingWhitespace"],
  ["unexpected-solidus-in-tag", "unexpectedSolidus"],
  ["eof-in-comment", "unterminatedComment"],
]);

/** Reports one parse error, on a range clamped to text the reader can see. */
function reportParseError(
  context: LitRuleContext,
  source: TemplateSource,
  error: ParserError,
): void {
  // Tokenizer errors point at the character after the offending `<`,
  // and end-of-input errors point past the end of the text; clamp both
  // so the diagnostic lands on something the reader can see.
  const stray = error.code === "invalid-first-character-of-tag-name";
  const unclamped = stray ? error.startOffset - 1 : error.startOffset;
  const start = Math.max(0, Math.min(unclamped, source.text.length - 1));
  const end = Math.max(error.endOffset, start + 1);
  const range = source.toSourceRange(start, end);
  const messageId = CODE_MESSAGES.get(error.code);
  context.report({
    loc: rangeLoc(context.sourceCode, range),
    ...(messageId === undefined
      ? { messageId: "parseError", data: { code: error.code } }
      : { messageId }),
    ...(stray && source.text[start] === "<"
      ? {
          suggest: [
            {
              messageId: "escapeLessThan",
              fix: (fixer) => fixer.replaceTextRange([range[0], range[0] + 1], "&lt;"),
            },
          ],
        }
      : {}),
  });
}

/** Whether HTML lets an element go without its end tag. SVG and MathML never do. */
function needsNoEndTag(element: ParsedElement): boolean {
  const tag = element.tagName.toLowerCase();
  return (
    element.namespaceURI === html.NS.HTML && (VOID_ELEMENTS.has(tag) || OPTIONAL_END_TAG.has(tag))
  );
}

/** Reports an element with a start tag but no end tag, unless that is allowed. */
function checkClosed(
  context: LitRuleContext,
  source: TemplateSource,
  element: ParsedElement,
): void {
  const location = element.sourceCodeLocation;
  const startTag = location?.startTag;
  if (location === undefined || location === null || startTag === undefined) {
    return;
  }
  if (location.endTag !== undefined || needsNoEndTag(element)) {
    return;
  }
  const written = source.text.slice(startTag.startOffset, startTag.endOffset);
  if (written.endsWith("/>")) {
    return;
  }
  context.report({
    loc: rangeLoc(
      context.sourceCode,
      source.toSourceRange(startTag.startOffset, startTag.endOffset),
    ),
    messageId: "unclosed",
    // The name as written: the parser changes the case of names, never their length.
    data: { tag: written.slice(1, element.tagName.length + 1) },
  });
}

/** A stretch of a template's substituted text that holds CSS. */
interface CssRegion {
  start: number;
  end: number;
  usage: CssUsage;
}

/** Reports the CSS problems of one region. */
function checkCss(context: LitRuleContext, source: TemplateSource, region: CssRegion): void {
  const raw = source.text.slice(region.start, region.end);
  const cooked = cook(cssPlaceholders(raw, source.bindings));
  const rangeOf = (problem: CssProblem): [number, number] =>
    source.toSourceRange(
      region.start + (cooked.origins[problem.start] ?? 0),
      region.start + (cooked.origins[problem.end] ?? raw.length),
    );
  const allows = allowOption(context.options);
  for (const problem of cssProblems(cooked.text, CSS_PLACEHOLDER_MARK, region.usage)) {
    const { unknown } = problem.data;
    if (unknown !== undefined && allows(unknown.toLowerCase())) {
      continue;
    }
    context.report({
      loc: rangeLoc(context.sourceCode, rangeOf(problem)),
      messageId: problem.messageId,
      data: problem.data,
    });
  }
}

/** The content of a `<style>` element, when it is plain CSS. */
function styleRegion(source: TemplateSource, element: ParsedElement): CssRegion | null {
  const type = element.attrs.find((attribute) => attribute.name === "type")?.value;
  if (element.tagName !== "style" || (type !== undefined && type !== "" && type !== "text/css")) {
    return null;
  }
  const start = element.sourceCodeLocation?.startTag?.endOffset;
  const end = element.sourceCodeLocation?.endTag?.startOffset;
  if (start === undefined || end === undefined) {
    return null;
  }
  // SVG and MathML decode entities and comments in `<style>`; only text that
  // stays as written can be checked.
  const [text] = element.childNodes;
  const isPlain =
    element.namespaceURI === html.NS.HTML ||
    (text !== undefined && "value" in text && text.value === source.text.slice(start, end));
  return isPlain ? { start, end, usage: "SHEET" } : null;
}

/** Reports what does not parse in a markup template and its `<style>` elements. */
function checkMarkup(context: LitRuleContext, source: TemplateSource, kind: MarkupKind): void {
  const errors: ParserError[] = [];
  const fragment = parseMarkup(source.text, kind, errors);
  for (const error of errors) {
    if (!DELEGATED_CODES.has(error.code)) {
      reportParseError(context, source, error);
    }
  }
  visitElements(fragment, (element) => {
    checkClosed(context, source, element);
    const region = styleRegion(source, element);
    if (region !== null) {
      checkCss(context, source, region);
    }
  });
}

/** The markup tag a template is tagged with, or `null`. */
function markupKind(
  node: TSESTree.TaggedTemplateExpression,
  context: LitRuleContext,
): MarkupKind | null {
  const kinds: MarkupKind[] = ["html", "svg", "mathml"];
  return kinds.find((kind) => isTaggedWith(node, kind, context)) ?? null;
}

/**
 * `no-invalid-tagged-template` - rejects markup or CSS inside a Lit tagged
 * template that does not parse, and CSS names no browser knows.
 *
 * parse5 surfaces tokenizer problems through `onParseError`. It does not treat
 * an unclosed element as an error, so that case is found structurally: an
 * element with a start tag but no end tag, neither void nor self-closing, was
 * never closed. CSS is checked by `cssProblems` in `#helpers`.
 */
export const noInvalidTaggedTemplateRule: LitRule = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow Lit template markup and CSS that do not parse, and unknown CSS names",
      url: docsUrl("no-invalid-tagged-template"),
    },
    hasSuggestions: true,
    schema: [
      {
        type: "object",
        properties: {
          allow: { type: "array", items: { type: "string" }, uniqueItems: true },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      strayLessThan: "Unexpected stray `<` in template markup.",
      unterminatedTag: "Unterminated tag in template markup.",
      missingEndTagName: "Missing end tag name in template markup.",
      attributeNameCharacter: "Invalid character in an attribute name.",
      unquotedValueCharacter: "Invalid character in an unquoted attribute value.",
      missingWhitespace: "Missing whitespace between attributes.",
      unexpectedSolidus: "Unexpected `/` in a tag.",
      unterminatedComment: "Unterminated comment in template markup.",
      parseError: "Invalid HTML in template ({{code}}).",
      unclosed: "Tag `<{{tag}}>` is never closed.",
      escapeLessThan: "Escape the `<` as `&lt;`.",
      cssUnclosedBracket: "Unclosed `{{bracket}}` in CSS.",
      cssUnexpectedBracket: "Unexpected `{{bracket}}` in CSS.",
      cssUnterminatedString: "Unterminated string in CSS.",
      cssUnterminatedComment: "Unterminated comment in CSS.",
      cssBadUrl: "Invalid `url()` in CSS.",
      cssSelector: "Invalid CSS selector ({{detail}}).",
      cssDeclaration: "Invalid CSS declaration ({{detail}}).",
      cssEmptyValue: "Missing value in a CSS declaration.",
      cssMissingSemicolon: "Missing `;` before this CSS declaration.",
      cssUnknownProperty: "Unknown CSS property `{{unknown}}`.",
      cssUnknownAtRule: "Unknown CSS at-rule `{{unknown}}`.",
      cssPrelude: "Invalid `@{{name}}` prelude ({{detail}}).",
    },
  },
  create(context) {
    return {
      TaggedTemplateExpression(node: TSESTree.TaggedTemplateExpression): void {
        const kind = markupKind(node, context);
        if (kind !== null) {
          checkMarkup(context, templateSource(node), kind);
        } else if (isTaggedWith(node, "css", context)) {
          const source = templateSource(node);
          checkCss(context, source, { start: 0, end: source.text.length, usage: "FRAGMENT" });
        }
      },
    };
  },
};
