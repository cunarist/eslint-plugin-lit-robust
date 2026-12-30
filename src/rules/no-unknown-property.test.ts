import { join } from "node:path";
import { vi } from "vite-plus/test";

import { type ExpectedError, spanOf, testRule, writeProject } from "#testing";

import { noUnknownPropertyRule } from "./no-unknown-property.ts";

// The first case of each host starts TypeScript and loads the project.
vi.setConfig({ testTimeout: 20_000 });

const root = writeProject(
  new Map([
    ["tsconfig.json", '{ "compilerOptions": { "strict": true, "module": "nodenext" } }'],
    [
      "src/x-a.ts",
      `import { LitElement } from "lit";
export class XA extends LitElement {
  accessor size = 1;
  private accessor secret = 1;
}
export class XOpen extends LitElement { [name: string]: any; }
import { XLost } from "not-installed";
declare global {
  interface HTMLElementTagNameMap { "x-a": XA; "x-open": XOpen; "x-lost": XLost }
}
`,
    ],
    ["src/linted.ts", ""],
  ]),
);
const filename = join(root, "src/linted.ts");

/** The error for a property, at its name in the code. */
function unknown(code: string, at: string, tag: string, message: string): ExpectedError {
  return { messageId: "unknownProperty", data: { tag, message }, ...spanOf(code, at) };
}

const TYPO = 'import { html } from "lit";\nhtml`<x-a .sizes=${1}></x-a>`;';
const NATIVE = 'import { html } from "lit";\nhtml`<input .valeu=${"a"}>`;';
const SVG = 'import { svg } from "lit";\nsvg`<circle .radius=${1}></circle>`;';
const DASHED = 'import { html } from "lit";\nhtml`<p .a-b=${1}></p>`;';

testRule("no-unknown-property", noUnknownPropertyRule, {
  valid: [
    { code: 'import { html } from "lit";\nhtml`<x-a .size=${1} .title=${"a"}></x-a>`;', filename },
    // A value that does not fit and a private property are other mistakes.
    { code: 'import { html } from "lit";\nhtml`<x-a .size=${"a"} .secret=${1}></x-a>`;', filename },
    // Any name fits an index signature.
    { code: 'import { html } from "lit";\nhtml`<x-open .anything=${1}></x-open>`;', filename },
    // An unknown tag and an `any` element belong to other rules.
    { code: 'import { html } from "lit";\nhtml`<x-b .size=${1}></x-b>`;', filename },
    { code: 'import { html } from "lit";\nhtml`<x-lost .size=${1}></x-lost>`;', filename },
    // Attributes and events.
    { code: 'import { html } from "lit";\nhtml`<x-a a=${1} ?b=${true} @c=${1}></x-a>`;', filename },
  ],
  invalid: [
    {
      code: TYPO,
      filename,
      errors: [
        unknown(
          TYPO,
          ".sizes",
          "x-a",
          "Property 'sizes' does not exist on type 'XA'. Did you mean 'size'?",
        ),
      ],
    },
    {
      code: NATIVE,
      filename,
      errors: [
        unknown(
          NATIVE,
          ".valeu",
          "input",
          "Property 'valeu' does not exist on type 'HTMLInputElement'. Did you mean 'value'?",
        ),
      ],
    },
    {
      code: SVG,
      filename,
      errors: [
        unknown(
          SVG,
          ".radius",
          "circle",
          "Property 'radius' does not exist on type 'SVGCircleElement'.",
        ),
      ],
    },
    { code: DASHED, filename, errors: [{ messageId: "unknownProperty" }] },
  ],
});
