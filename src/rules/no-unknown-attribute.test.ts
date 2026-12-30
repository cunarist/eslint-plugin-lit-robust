import { join } from "node:path";
import { vi } from "vite-plus/test";

import { type ExpectedError, spanOf, testRule, writeProject } from "#testing";

import { noUnknownAttributeRule } from "./no-unknown-attribute.ts";

// The first case of each host starts TypeScript and loads the project.
vi.setConfig({ testTimeout: 20_000 });

const root = writeProject(
  new Map([
    ["tsconfig.json", '{ "compilerOptions": { "strict": true, "module": "nodenext" } }'],
    [
      "src/x-a.ts",
      `import { LitElement } from "lit";
import { property } from "lit/decorators.js";
import { settings } from "./settings.js";
/** @attr styled - Read by its styles. */
export class XA extends LitElement {
  @property({ attribute: "max-size" }) accessor maxSize = 1;
  @property(settings) accessor unclear = 1;
}
export class XForm extends HTMLElement { static formAssociated = true; }
declare global { interface HTMLElementTagNameMap { "x-a": XA; "x-form": XForm } }
`,
    ],
    ["src/settings.ts", "export const settings: { attribute: string } = JSON.parse('{}');"],
    ["src/linted.ts", ""],
  ]),
);
const filename = join(root, "src/linted.ts");

/** A file whose one template is the given markup. */
function template(markup: string): string {
  return `import { html, svg } from "lit";\n${markup};`;
}

/** The error for an attribute, at its name in the code. */
function unknown(code: string, name: string, tag: string): ExpectedError {
  return { messageId: "unknownAttribute", data: { name, tag }, ...spanOf(code, name) };
}

/** The error for a name in the wrong case. */
function wrongCase(code: string, name: string, tag: string, known: string): ExpectedError {
  return { messageId: "wrongCase", data: { name, tag, known }, ...spanOf(code, name) };
}

const CUSTOM = template("html`<x-a maxsize=${1} compact></x-a>`");
const NATIVE = template("html`<nav name=${1} ?hiden=${true}></nav>`");
const OTHER_TAG = template('html`<div href="/"></div>`');
const SVG = template("svg`<svg viewbox=${1}><circle radius=${1}></circle></svg>`");
const IN_HTML = template("html`<svg><circle radius=${1}></circle></svg>`");
const MATH = template("html`<math><mfrac thickness=${1}></mfrac></math>`");
const UNBOUND = template('html`<x-a .size="1" @click="run()"></x-a>`');
const HTMX = template("html`<p hx-get=${1} hy-get=${1}></p>`");

testRule("no-unknown-attribute", noUnknownAttributeRule, {
  valid: [
    { code: template("html`<x-a max-size=${1} MAX-SIZE styled title=${1}></x-a>`"), filename },
    // Names every element takes.
    {
      code: template(
        'html`<x-a class="a" part="b" slot="c" data-any=${1} ?data-flag=${true} aria-label="d" role="tab" onclick="e"></x-a>`',
      ),
      filename,
    },
    {
      code: template(
        'html`<input type="file" capture webkitdirectory tabIndex="0"><video disablepictureinpicture></video>`',
      ),
      filename,
    },
    // The browser gives a form-associated element these.
    { code: template("html`<x-form name=${1} ?disabled=${true}></x-form>`"), filename },
    // SVG names in their exact case. The parser corrects a written one.
    {
      code: template(
        "svg`<svg viewBox=${1} viewbox='0'><path d=${1} stroke-width=${1} xlink:href=${1}></path></svg>`",
      ),
      filename,
    },
    {
      code: template('html`<math display="block"><mi mathvariant="normal">x</mi></math>`'),
      filename,
    },
    // An attribute the sources do not settle belongs to \`no-uncheckable-binding\`.
    { code: template("html`<x-a unclear=${1}></x-a>`"), filename },
    // An unknown tag belongs to \`no-unknown-tag\`.
    { code: template("html`<x-b nope=${1}></x-b>`"), filename },
    // Properties, events, and element bindings.
    { code: template("html`<x-a .nope=${1} @nope=${1} ${1}></x-a>`"), filename },
  ],
  invalid: [
    {
      code: CUSTOM,
      filename,
      errors: [unknown(CUSTOM, "maxsize", "x-a"), unknown(CUSTOM, "compact", "x-a")],
    },
    {
      code: NATIVE,
      filename,
      errors: [
        unknown(NATIVE, "name", "nav"),
        {
          messageId: "unknownAttribute",
          data: { name: "hiden", tag: "nav" },
          ...spanOf(NATIVE, "?hiden"),
        },
      ],
    },
    { code: OTHER_TAG, filename, errors: [unknown(OTHER_TAG, "href", "div")] },
    {
      code: SVG,
      filename,
      errors: [wrongCase(SVG, "viewbox", "svg", "viewBox"), unknown(SVG, "radius", "circle")],
    },
    { code: IN_HTML, filename, errors: [unknown(IN_HTML, "radius", "circle")] },
    { code: MATH, filename, errors: [unknown(MATH, "thickness", "mfrac")] },
    {
      code: UNBOUND,
      filename,
      errors: [
        { messageId: "unbound", data: { name: ".size", tag: "x-a" }, ...spanOf(UNBOUND, ".size") },
        {
          messageId: "unbound",
          data: { name: "@click", tag: "x-a" },
          ...spanOf(UNBOUND, "@click"),
        },
      ],
    },
    {
      code: HTMX,
      filename,
      options: [{ allow: ["hx-*"] }],
      errors: [unknown(HTMX, "hy-get", "p")],
    },
  ],
});
