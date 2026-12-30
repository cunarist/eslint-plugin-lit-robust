import { join } from "node:path";
import { vi } from "vite-plus/test";

import { type ExpectedError, spanOf, testRule, writeProject } from "#testing";

import { noUnknownTagRule } from "./no-unknown-tag.ts";

// The first case of each host starts TypeScript and loads the project.
vi.setConfig({ testTimeout: 20_000 });

const root = writeProject(
  new Map([
    ["tsconfig.json", '{ "compilerOptions": { "strict": true, "module": "nodenext" } }'],
    [
      "src/x-known.ts",
      `import { LitElement } from "lit";
export class XKnown extends LitElement {}
declare global {
  interface HTMLElementTagNameMap {
    "x-known": XKnown;
  }
}
`,
    ],
    ["src/on-disk.ts", ""],
  ]),
);

/** The error for a tag, at its first place in the code. */
function unknown(code: string, tag: string, map: string): ExpectedError {
  return { messageId: "unknownTag", data: { tag, map }, ...spanOf(code, tag) };
}

const TYPO = 'import { html } from "lit";\nhtml`<p><x-knwon .a=${1}></x-knwon></p>`;';
const NESTED =
  'import { html } from "lit";\nhtml`<p>${[1].map(() => html`<x-inner></x-inner>`)}</p>`;';
const SVG = 'import { svg } from "lit";\nsvg`<circle></circle><circel></circel>`;';
const FOREIGN =
  'import { html } from "lit";\nhtml`<svg><foreignObject><p></p><x-in></x-in></foreignObject><div2></div2></svg>`;';
const MATH = 'import { html } from "lit";\nhtml`<math><mi>x</mi><mz></mz></math>`;';

testRule("no-unknown-tag", noUnknownTagRule, {
  valid: [
    // Tags of all 3 languages, in the author's or the browser's spelling.
    'import { html } from "lit";\nhtml`<p><b>1</b></p><font></font><DIV></DIV>`;',
    'import { html } from "lit";\nhtml`<svg><linearGradient></linearGradient><lineargradient></lineargradient></svg>`;',
    'import { svg } from "lit";\nsvg`<a></a><foreignObject><div></div></foreignObject>`;',
    // An element another file of the project declares.
    {
      code: 'import { html } from "lit";\nhtml`<x-known></x-known>`;',
      filename: join(root, "src/on-disk.ts"),
    },
    // An element this unsaved text declares itself.
    {
      code: `import { html, LitElement } from "lit";
class XHere extends LitElement {}
declare global { interface HTMLElementTagNameMap { "x-here": XHere } }
html\`<x-here></x-here>\`;`,
      filename: join(root, "src/on-disk.ts"),
    },
    // A tag that is a binding belongs to \`no-uncheckable-binding\`.
    'import { html, literal } from "lit/static-html.js";\nconst tag = literal`p`;\nhtml`<${tag}></${tag}>`;',
    // Not Lit's \`html\`.
    "const html = String.raw;\nhtml`<x-nope></x-nope>`;",
  ],
  invalid: [
    { code: TYPO, errors: [unknown(TYPO, "x-knwon", "HTMLElementTagNameMap")] },
    { code: NESTED, errors: [unknown(NESTED, "x-inner", "HTMLElementTagNameMap")] },
    { code: SVG, errors: [unknown(SVG, "circel", "SVGElementTagNameMap")] },
    {
      code: FOREIGN,
      errors: [
        unknown(FOREIGN, "x-in", "HTMLElementTagNameMap"),
        unknown(FOREIGN, "div2", "SVGElementTagNameMap"),
      ],
    },
    { code: MATH, errors: [unknown(MATH, "mz", "MathMLElementTagNameMap")] },
    // A file that is new in the editor and not on disk.
    {
      code: `${TYPO} `,
      filename: join(root, "src/not-saved.ts"),
      errors: [unknown(TYPO, "x-knwon", "HTMLElementTagNameMap")],
    },
  ],
});
