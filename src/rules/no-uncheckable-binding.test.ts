import { join } from "node:path";
import { vi } from "vite-plus/test";

import { type ExpectedError, spanOf, testRule, writeProject } from "#testing";

import { noUncheckableBindingRule } from "./no-uncheckable-binding.ts";

// The first case of each host starts TypeScript and loads the project.
vi.setConfig({ testTimeout: 20_000 });

const root = writeProject(
  new Map([
    [
      "tsconfig.json",
      '{ "compilerOptions": { "strict": true, "module": "nodenext" }, "include": ["src"] }',
    ],
    [
      "src/x-lost.ts",
      `import { XLost } from "not-installed";
declare global { interface HTMLElementTagNameMap { "x-lost": XLost } }
`,
    ],
    ["src/linted.ts", ""],
    ["no-dom/tsconfig.json", '{ "compilerOptions": { "lib": ["es2024"], "types": [] } }'],
    ["no-dom/linted.ts", ""],
  ]),
);
const linted = join(root, "src/linted.ts");

/** The error for some text, with the reason it cannot be checked. */
function gap(
  messageId: "binding" | "file",
  code: string,
  at: string,
  reason: string,
): ExpectedError {
  return { messageId, data: { reason }, ...spanOf(code, at) };
}

const BOUND_TAG =
  'import { html, literal } from "lit/static-html.js";\nconst tag = literal`p`;\nhtml`<${tag} .a=${1}></${tag}>`;';
const LOST =
  'import { html } from "lit";\nhtml`<select><option a=${1}></option><p b=${2}></p></select>`;';
const ANY = 'import { html } from "lit";\nhtml`<x-lost></x-lost>`;';
const LOOSE = 'import { html as h } from "lit";\nh`<p></p>`;\nh`<b></b>`;';

testRule("no-uncheckable-binding", noUncheckableBindingRule, {
  valid: [
    // Every kind of binding on elements with a known type.
    'import { html } from "lit";\nhtml`<!-- ${1} --><p a=${1} .b=${2} ?c=${true} @d=${() => {}}>${3}</p>`;',
    // An unknown tag belongs to `no-unknown-tag`.
    'import { html } from "lit";\nhtml`<x-nope .a=${1}></x-nope>`;',
    // A file without a markup template needs no project.
    { code: "export const nothing = 1;", filename: join(root, "loose.ts") },
  ],
  invalid: [
    {
      code: BOUND_TAG,
      errors: [gap("binding", BOUND_TAG, "${tag}", "the tag name is only known at runtime")],
    },
    {
      code: ANY,
      filename: linted,
      errors: [gap("binding", ANY, "x-lost", "the type of its element is `any`")],
    },
    // Once per file, whatever the file holds.
    {
      code: LOOSE,
      filename: join(root, "loose.ts"),
      errors: [{ ...gap("file", LOOSE, "h`", "no `tsconfig.json` includes it"), endColumn: 2 }],
    },
    {
      code: LOOSE,
      filename: join(root, "src/script.js"),
      errors: [{ ...gap("file", LOOSE, "h`", "it is not a TypeScript file"), endColumn: 2 }],
    },
    {
      code: LOST,
      errors: [gap("binding", LOST, "2", "the HTML parser leaves it out of the document")],
    },
  ],
});
