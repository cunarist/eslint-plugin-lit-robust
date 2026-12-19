import { spanOf, testRule } from "#testing";

import { preferStaticStylesRule } from "./prefer-static-styles.ts";

const LIT = 'import { html } from "lit";\n';

const STYLE = { messageId: "style" };
const IMPERATIVE_STYLE = { messageId: "imperativeStyle" };

const nestedCode = `${LIT}const t = html\`<div><style>p{}</style></div>\`;`;

testRule("prefer-static-styles", preferStaticStylesRule, {
  valid: [
    // allows templates without a style element
    `${LIT}const t = html\`<div>\${this.name}</div>\`;`,
    `${LIT}const t = html\`<div style=\${this.css}></div>\`;`,
    `${LIT}const t = html\`<p>the style tag</p>\`;`,
    // ignores non-html templates
    "const t = sql`<style>p{}</style>`;",
    // allows direct styling, other elements, and shadowed API names
    'element.style.setProperty("--card-color", "red");',
    'document.createElement("div");',
    'document[createElement]("style");',
    "document.createElement(tagName);",
    'function render(document: ElementFactory) { return document.createElement("style"); }',
    "function sheet(CSSStyleSheet: LocalFactory) { return new CSSStyleSheet(); }",
    "function render(window: AppWindow) { return new window.CSSStyleSheet(); }",
  ],
  invalid: [
    // rejects stylesheet creation even in files with no Lit imports
    { code: "new CSSStyleSheet();", errors: [IMPERATIVE_STYLE] },
    { code: "new window.CSSStyleSheet();", errors: [IMPERATIVE_STYLE] },
    { code: 'new globalThis["CSSStyleSheet"]();', errors: [IMPERATIVE_STYLE] },
    { code: 'document.createElement("style");', errors: [IMPERATIVE_STYLE] },
    { code: "document.createElement(`style`);", errors: [IMPERATIVE_STYLE] },
    { code: 'window.document["createElement"]("STYLE");', errors: [IMPERATIVE_STYLE] },
    { code: 'globalThis["document"].createElement("style");', errors: [IMPERATIVE_STYLE] },
    // rejects a style element
    { code: `${LIT}const t = html\`<style>p { color: red; }</style>\`;`, errors: [STYLE] },
    // highlights the opening style tag
    { code: nestedCode, errors: [{ ...STYLE, ...spanOf(nestedCode, "<style>") }] },
  ],
});
