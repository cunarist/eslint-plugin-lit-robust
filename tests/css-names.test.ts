/** The CSS checks of `no-invalid-tagged-template` that must stay silent on valid CSS. */

import plugin from "#plugin";
import { spanOf, testRule } from "#testing";

const rule = plugin.rules?.["no-invalid-tagged-template"];
if (rule === undefined) {
  throw new Error("there is no such rule");
}

/** A file with one `css` template. */
function css(content: string): string {
  return `import { css } from "lit";\nconst s = css\`${content}\`;`;
}

const escaped = css(String.raw`a { c\\6f lr: red }`);

testRule("no-invalid-tagged-template: CSS names", rule, {
  valid: [
    // reads escapes in names
    css(String.raw`a { c\\6f lor: red } @\\6d edia print { a { top: 0 } }`),

    // never judges a block that a bound at-rule may open
    css("${start} { result: 1px }"),
    css("${start} { @media print { result: 1px } }"),

    // allows the at-rules of at-rules, also apart from their parents
    css("@top-left { content: 'x' } @styleset { nice: 1 }"),
    css("@page { @media print { @bottom-right-corner { content: 'x' } } }"),

    // allows a `:` in the value of an old filter
    css("a { -ms-filter: progid:DX.a(b=1); filter: progid:DX.a(b=1) }"),

    // knows old properties
    css("path { color-interpolation: linearRGB; color-rendering: auto; color-adjust: exact }"),

    // allows empty items where the list is forgiving
    css(":is(a, b,) { top: 0 } :where(.a, /* b */ ) b { top: 0 }"),
    css(":IS(,a) { top: 0 } a:not(:is(,,a,,b,,)) { top: 0 }"),
  ],
  invalid: [
    {
      code: escaped,
      errors: [
        {
          messageId: "cssUnknownProperty",
          data: { unknown: "colr" },
          ...spanOf(escaped, String.raw`c\\6f lr`),
        },
      ],
    },
    { code: css(".${c} { colr: red }"), errors: [{ messageId: "cssUnknownProperty" }] },
    { code: css("${start} { a { colr: red } }"), errors: [{ messageId: "cssUnknownProperty" }] },
    { code: css("a { ${start} { colr: red } }"), errors: [{ messageId: "cssUnknownProperty" }] },
    { code: css("a:not(.b,) { top: 0 }"), errors: [{ messageId: "cssSelector" }] },
    { code: css(":is(a:not(b,),) { top: 0 }"), errors: [{ messageId: "cssSelector" }] },
    { code: css(":is(a,) > > b { top: 0 }"), errors: [{ messageId: "cssSelector" }] },
    { code: css(":is(a,), { top: 0 }"), errors: [{ messageId: "cssSelector" }] },
    { code: css("@page { @top-lft { } }"), errors: [{ messageId: "cssUnknownAtRule" }] },
    {
      code: css("a { color: red --x: 1; top: 0 -webkit-mask: none }"),
      errors: [{ messageId: "cssMissingSemicolon" }, { messageId: "cssMissingSemicolon" }],
    },
    {
      code: css("@Function --f() { result: 1px } a { Row-Rule: 1px solid; colr: red }"),
      options: [{ allow: ["@function", "row-*"] }],
      errors: [{ messageId: "cssUnknownProperty", data: { unknown: "colr" } }],
    },
  ],
});
