import { spanOf, testRule } from "#testing";

import { noInvalidTaggedTemplateRule } from "./no-invalid-tagged-template.ts";

/** Appended rather than prepended, so the snippet's own offsets stay put. */
const IMPORTS = '\nimport { css, html, mathml, svg } from "lit";';

/** A case linting one template. */
function template(tag: string, markup: string): string {
  return `const t = ${tag}\`${markup}\`;${IMPORTS}`;
}

const unclosedCode = `const t = html\`<div><span></div>\`;${IMPORTS}`;

const strayCode = `const t = html\`<div>a < b</div>\`;${IMPORTS}`;

const svgCode = template("svg", "<linearGradient><stop /></lineargradient2>");

const unknownCode = template("css", "a { margin: 0; colr: red }");

const atRuleCode = template("css", "@medai (hover) { a { color: red } }");

const semicolonCode = template("css", "a { color: red margin: 0 }");

const cssCode = template("css", ".a { color red; }");

const escapedCode = template("css", String.raw`.a::after { content: "\\201C"; color red }`);

testRule("no-invalid-tagged-template", noInvalidTaggedTemplateRule, {
  valid: [
    // allows well-formed markup
    `const t = html\`<div></div>\`;${IMPORTS}`,
    `const t = html\`<div>\${this.name}</div>\`;${IMPORTS}`,
    `const t = html\`<x-y .prop=\${this.value}></x-y>\`;${IMPORTS}`,
    `const t = html\`<input .value=\${this.v}>\`;${IMPORTS}`,
    `const t = html\`<br/><hr>\`;${IMPORTS}`,
    `const t = html\`<ul><li>a<li>b</ul>\`;${IMPORTS}`,
    `const t = html\`<div>a &amp; b</div>\`;${IMPORTS}`,
    `const t = html\`\`;${IMPORTS}`,

    // allows self-closing tags in SVG and MathML, and HTML rules inside <foreignObject>
    template("svg", '<path d="M0" /><g><circle r="1" /></g>'),
    template("svg", "<foreignObject><div><br><p>a</div></foreignObject>"),
    template("svg", "<linearGradient></linearGradient><textPath></textPath>"),
    template("mathml", "<mi>x</mi><mspace /><mtext><br></mtext>"),
    template("html", "<svg><path /></svg><math><mspace /></math>"),
    `const t = svg\`<path />\`;\nimport { svg } from "lit/static-html.js";`,

    // allows modern CSS
    template("css", ":host { display: block; & .b, .c & { color: red } > p { margin: 0 } }"),
    template("css", ".a { div:hover { x: y } + p { x: y } .b { x: y } }"),
    template("css", "@layer a, b; @layer a { :host([open]) ::slotted(*:hover) { x: y } }"),
    template("css", "@container card style(--a: 1) and (width > 1px) { a { x: y } }"),
    template(
      "css",
      "@supports (a: b) and (not (color: color-mix(in srgb, red, blue))) { a { x: y } }",
    ),
    template("css", "@media ((hover) and (pointer: fine)) or (not (color)) { a { x: y } }"),
    template("css", "@media screen and (400px <= width <= 700px), print { a { x: y } }"),
    template(
      "css",
      "@starting-style { a { opacity: 0 } } @keyframes k { 0%, 50.5% { x: y } to { x: y } }",
    ),
    template(
      "css",
      "a { --x: { a: b }; --y:; width: anchor-size(width); -webkit-mask: none; *zoom: 1 }",
    ),
    template(
      "css",
      "a { order: if(style(--x: 1): 2; else: 3); width: attr(data-x type(<number>), 1) }",
    ),
    template("css", "a { color: color-mix(in oklab, red 10%, blue) !important; src: url(a.png) }"),
    template("css", "a:has(> img):not(:is(.a, .b)), li:nth-child(2n+1 of .x) { x: y }"),
    template("css", "/* it's { */ a { content: '}' }"),
    template("css", String.raw`a::after { content: "\\201C"; quotes: '\\'' }`),

    // allows fragments of CSS
    template("css", "4px"),
    template("css", "red"),
    template("css", "color: red"),
    template("css", "color: red; margin: 0;"),
    template("css", "color: red; &:hover { x: y }"),
    template("css", ".a, .b"),
    template("css", "(min-width: 600px) and (max-width: 900px)"),
    template("css", "{ x: y }"),
    template("css", ""),

    // knows the names of current CSS
    template("css", "a { field-sizing: content; anchor-name: --a; corner-shape: squircle }"),
    template("css", "a { COLOR: red; -webkit-anything: 1; --Any-Thing: 1; grid-gap: 1px }"),
    template("css", "@property --x { syntax: '<number>'; inherits: false; initial-value: ; }"),
    template("css", "@view-transition { navigation: auto } @position-try --a { inset: 0 }"),
    template("css", "@scope (.a) to (.b) { :scope { color: red } } @-moz-document x { }"),
    template("svg", "<style>path { fill: red; stroke-width: 2 }</style>"),

    // leaves descriptors and the at-rules of at-rules alone
    template("css", "@counter-style c { system: cyclic; any-descriptor: 1 }"),
    template("css", "@page { any-descriptor: 1; @top-left { content: 'x' } }"),
    template("css", "@font-feature-values F { @styleset { nice: 1 } }"),

    // allows an empty rule
    template("css", "a { } b { /* later */ }"),

    // never reports what a binding may complete
    template("css", "@${rule} x { a { color: red } } @layer-${x} { a { color: red } }"),
    template("css", "a { ${before}colr: red; color: ${c} margin: 0; ${d} any: b }"),
    template("css", "a { color: ${empty}; }"),
    template("css", "a { color: ${c}; margin: ${m}px ${n}; width: calc(${w} * 2) }"),
    template("css", "a { ${declarations} }"),
    template("css", "a { ${first} color: red; ${second}; ${third} }"),
    template("css", "${rules} a { x: y } ${more}"),
    template("css", "${selector} { x: y } .a ${suffix}, ${b}:hover { x: y }"),
    template("css", "a { ${property}: red; --${name}: 1; margin-${side}: 0 }"),
    template("css", "@media ${query} { a { x: y } } @media screen and ${rest} { a { x: y } }"),
    template("css", "@keyframes ${name} { ${step} { x: y } }"),
    template("css", "a { content: '${text}'; b: url(${url}); c: url(${base}/a b); d: '${open} }"),
    template("css", "a { x: ${y} /* ${comment} */ }"),
    template("html", "<style>a { color: ${c} } ${rules}</style>"),

    // checks only the styles it can read
    template("html", '<style type="text/less">a { .b; }</style>'),
    template("svg", "<style>a &gt; b { x: y }</style>"),
    template("html", "<style></style><template><div></div></template>"),
    "const t = css`a {`;",

    // leaves duplicate attributes to its own rule
    `const t = html\`<div a="1" a="2"></div>\`;${IMPORTS}`,

    // ignores non-html templates
    "const t = sql`<div>`;",
  ],
  invalid: [
    // rejects an unclosed tag
    {
      code: `const t = html\`<div>\`;${IMPORTS}`,
      errors: [{ messageId: "unclosed", data: { tag: "div" } }],
    },

    // rejects an unclosed tag inside another, highlighting its start tag
    {
      code: unclosedCode,
      errors: [{ messageId: "unclosed", data: { tag: "span" }, ...spanOf(unclosedCode, "<span>") }],
    },

    // rejects a stray `<`, highlighting it
    {
      code: strayCode,
      errors: [
        {
          messageId: "strayLessThan",
          ...spanOf(strayCode, "< "),
          endColumn: spanOf(strayCode, "< ").column + 1,
          suggestions: [
            {
              messageId: "escapeLessThan",
              output: `const t = html\`<div>a &lt; b</div>\`;${IMPORTS}`,
            },
          ],
        },
      ],
    },

    // rejects a truncated tag
    { code: `const t = html\`<div\`;${IMPORTS}`, errors: [{ messageId: "unterminatedTag" }] },

    // rejects unclosed elements in SVG and MathML, void names included
    {
      code: svgCode,
      errors: [
        {
          messageId: "unclosed",
          data: { tag: "linearGradient" },
          ...spanOf(svgCode, "<linearGradient>"),
        },
      ],
    },
    { code: template("svg", "<g><br></g>"), errors: [{ messageId: "unclosed" }] },
    { code: template("mathml", "<mrow><mi>x</mrow>"), errors: [{ messageId: "unclosed" }] },
    { code: template("html", "<svg><path></svg>"), errors: [{ messageId: "unclosed" }] },
    { code: template("svg", "<foreignObject><div></foreignObject>"), errors: 2 },
    { code: template("html", "<template><div></template>"), errors: 2 },
    { code: template("svg", "<path d='M0' / >"), errors: 2 },

    // rejects an unparsable declaration, highlighting it
    {
      code: cssCode,
      errors: [{ messageId: "cssDeclaration", ...spanOf(cssCode, "color red") }],
    },
    {
      code: escapedCode,
      errors: [{ messageId: "cssDeclaration", ...spanOf(escapedCode, "color red") }],
    },
    { code: template("css", "color: red; gap 4px;"), errors: [{ messageId: "cssDeclaration" }] },
    { code: template("css", "a { : red }"), errors: [{ messageId: "cssDeclaration" }] },
    {
      code: unknownCode,
      errors: [
        {
          messageId: "cssUnknownProperty",
          data: { unknown: "colr" },
          ...spanOf(unknownCode, "colr"),
        },
      ],
    },
    {
      code: atRuleCode,
      errors: [
        {
          messageId: "cssUnknownAtRule",
          data: { unknown: "@medai" },
          ...spanOf(atRuleCode, "@medai"),
        },
      ],
    },
    {
      code: semicolonCode,
      errors: [{ messageId: "cssMissingSemicolon", ...spanOf(semicolonCode, "margin:") }],
    },
    { code: template("css", "a { color: ; }"), errors: [{ messageId: "cssEmptyValue" }] },
    { code: template("css", "a { color: /* red */ }"), errors: [{ messageId: "cssEmptyValue" }] },
    { code: template("css", "a { colr: ${c} }"), errors: [{ messageId: "cssUnknownProperty" }] },
    {
      code: template("css", "colr: red; margin: 0;"),
      errors: [{ messageId: "cssUnknownProperty" }],
    },
    {
      code: template("css", "a { @media (hover) { colr: red } & b { colr: red } }"),
      errors: [{ messageId: "cssUnknownProperty" }, { messageId: "cssUnknownProperty" }],
    },
    {
      code: template("css", "@keyframes k { from { colr: red } }"),
      errors: [{ messageId: "cssUnknownProperty" }],
    },
    {
      code: template("css", "@contaner ${query} { a { color: red } }"),
      errors: [{ messageId: "cssUnknownAtRule" }],
    },
    {
      code: template(
        "css",
        "@function --f() { a: b } a { inset-area: top; new-one: 1; colr: red }",
      ),
      options: [{ allow: ["@function", "inset-area", "new-*"] }],
      errors: [{ messageId: "cssUnknownProperty", data: { unknown: "colr" } }],
    },
    {
      code: template("html", "<style>@medai x { } a { colr: red }</style>"),
      errors: [{ messageId: "cssUnknownAtRule" }, { messageId: "cssUnknownProperty" }],
    },
    {
      code: template("css", "a { color: red !important x }"),
      errors: [{ messageId: "cssDeclaration" }],
    },

    // rejects brackets, strings, comments and URLs that do not pair or end
    { code: template("css", "a { x: y"), errors: [{ messageId: "cssUnclosedBracket" }] },
    { code: template("css", "a { x: calc(1px }"), errors: [{ messageId: "cssUnexpectedBracket" }] },
    { code: template("css", "a { x: y } }"), errors: [{ messageId: "cssUnexpectedBracket" }] },
    { code: template("css", "a { x: 'y }"), errors: [{ messageId: "cssUnterminatedString" }] },
    { code: template("css", "a { x: y } /* z"), errors: [{ messageId: "cssUnterminatedComment" }] },
    { code: template("css", "a { x: url(y z) }"), errors: [{ messageId: "cssBadUrl" }] },

    // rejects bad selectors
    { code: template("css", "a..b { x: y }"), errors: [{ messageId: "cssSelector" }] },
    { code: template("css", "a, { x: y }"), errors: [{ messageId: "cssSelector" }] },
    { code: template("css", "a > > b { x: y }"), errors: [{ messageId: "cssSelector" }] },
    { code: template("css", "a > { x: y }"), errors: [{ messageId: "cssSelector" }] },
    { code: template("css", "a { { x: y } }"), errors: [{ messageId: "cssSelector" }] },
    { code: template("css", "a { x: y } .b"), errors: [{ messageId: "cssDeclaration" }] },

    // rejects bad at-rule preludes
    {
      code: template("css", "@media screen and { a { x: y } }"),
      errors: [{ messageId: "cssPrelude" }],
    },
    {
      code: template("css", "@media (min-width: ) { a { x: y } }"),
      errors: [{ messageId: "cssPrelude" }],
    },
    {
      code: template("css", "@supports display: grid { a { x: y } }"),
      errors: [{ messageId: "cssPrelude" }],
    },

    // checks <style> as a style sheet, where declarations need a rule
    {
      code: template("html", "<style>color: red;</style>"),
      errors: [{ messageId: "cssSelector" }],
    },
    { code: template("html", "<style>{ x: y }</style>"), errors: [{ messageId: "cssSelector" }] },
    { code: template("svg", "<style>a { b }</style>"), errors: [{ messageId: "cssDeclaration" }] },
    {
      code: template("html", "<template><style>a {</style></template>"),
      errors: [{ messageId: "cssUnclosedBracket", data: { bracket: "{" } }],
    },
  ],
});
