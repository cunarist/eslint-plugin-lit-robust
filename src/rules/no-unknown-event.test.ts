import { join } from "node:path";
import { vi } from "vite-plus/test";

import { type ExpectedError, spanOf, testRule, writeProject } from "#testing";

import { noUnknownEventRule } from "./no-unknown-event.ts";

// The first case of each host starts TypeScript and loads the project.
vi.setConfig({ testTimeout: 20_000 });

/** A declaration file with one element class, documented as given. */
function declaring(tag: string, name: string, doc: string): string {
  return `${doc}
export declare class ${name} extends HTMLElement {}
declare global { interface HTMLElementTagNameMap { "${tag}": ${name} } }
`;
}

const root = writeProject(
  new Map([
    ["tsconfig.json", '{ "compilerOptions": { "strict": true, "module": "nodenext" } }'],
    [
      "src/x-a.ts",
      `import { LitElement } from "lit";
interface OwnEvents { "x-own": Event }
/** @fires {Event} x-inherited - From the base class. */
class Base extends LitElement {}
/**
 * @fires x-fired - When it fires.
 * @event {CustomEvent<string>} x-evented
 */
export class XA extends Base {
  override addEventListener<K extends keyof OwnEvents>(type: K, listener: (event: OwnEvents[K]) => void): void;
  override addEventListener(type: string, listener: (event: any) => void): void;
  override addEventListener(): void {}
}
declare global {
  interface HTMLElementTagNameMap { "x-a": XA }
  interface HTMLElementEventMap { "x-mapped": Event }
}
`,
    ],
    ["src/linted.ts", ""],
    // Outside \`node_modules\`, so the project's own.
    ["packs/node_modules/quiet/package.json", '{ "name": "quiet" }'],
    ["packs/node_modules/quiet/x-quiet.d.ts", declaring("x-quiet", "XQuiet", "")],
    ["packs/node_modules/loud/package.json", '{ "name": "loud" }'],
    ["packs/node_modules/loud/x-loud.d.ts", declaring("x-loud", "XLoud", "/** @fires x-loud */")],
    ["packs/node_modules/loud/x-mute.d.ts", declaring("x-mute", "XMute", "")],
    [
      "packs/node_modules/listed/package.json",
      '{ "name": "listed", "customElements": "elements.json" }',
    ],
    ["packs/node_modules/listed/x-listed.d.ts", declaring("x-listed", "XListed", "")],
    [
      "packs/node_modules/listed/elements.json",
      '{ "modules": [{ "declarations": [{ "tagName": "x-listed", "events": [{ "name": "x-in-manifest" }] }] }] }',
    ],
    [
      "src/imports.ts",
      `import "../packs/node_modules/quiet/x-quiet.js";
import "../packs/node_modules/loud/x-loud.js";
import "../packs/node_modules/loud/x-mute.js";
import "../packs/node_modules/listed/x-listed.js";
`,
    ],
  ]),
);
const filename = join(root, "src/linted.ts");

/** A file whose one template is the given markup. */
function template(markup: string): string {
  return `import { html, svg } from "lit";\n${markup};`;
}

/** The error for an event, at its name in the code. */
function unknown(code: string, name: string): ExpectedError {
  return { messageId: "unknownEvent", data: { name }, ...spanOf(code, `@${name}`) };
}

const TYPO = template("html`<x-a @x-fierd=${1}></x-a>`");
const NATIVE = template("html`<button @clcik=${1}></button>`");
const CASE = template("html`<button @Click=${1}></button>`");
const SVG = template("svg`<circle @clik=${1}></circle>`");
const MUTE = template("html`<x-mute @x-typo=${1}></x-mute>`");

testRule("no-unknown-event", noUnknownEventRule, {
  valid: [
    // The browser's events, on every kind of element.
    {
      code: template("html`<p @click=${1} @focusin=${1}><svg @click=${1}></svg></p>`"),
      filename,
    },
    { code: template("html`<x-a @click=${1} @slotchange=${1}></x-a>`"), filename },
    { code: template("html`<video @enterpictureinpicture=${1}></video>`"), filename },
    // An augmented event map, JSDoc, and an \`addEventListener\` overload.
    {
      code: template(
        "html`<x-a @x-mapped=${1} @x-fired=${1} @x-evented=${1} @x-inherited=${1} @x-own=${1}></x-a>`",
      ),
      filename,
    },
    // Events bubble to a parent, from another template too.
    {
      code: template("html`<div @x-fired=${1} @x-own=${1} @x-loud=${1}><slot></slot></div>`"),
      filename,
    },
    // A custom elements manifest.
    { code: template("html`<x-listed @x-in-manifest=${1}></x-listed>`"), filename },
    // A package without any documentation could fire anything.
    { code: template("html`<div @x-odd=${1}><x-quiet></x-quiet></div>`"), filename },
    // An unknown tag, and an attribute without a binding.
    { code: template('html`<x-b @x-odd=${1}></x-b><p @x-odd="a"></p>`'), filename },
  ],
  invalid: [
    { code: TYPO, filename, errors: [unknown(TYPO, "x-fierd")] },
    { code: NATIVE, filename, errors: [unknown(NATIVE, "clcik")] },
    { code: CASE, filename, errors: [unknown(CASE, "Click")] },
    { code: SVG, filename, errors: [unknown(SVG, "clik")] },
    // A package that documents the events of one element documents them all.
    { code: MUTE, filename, errors: [unknown(MUTE, "x-typo")] },
  ],
});
