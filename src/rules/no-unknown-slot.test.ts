import { join } from "node:path";
import { vi } from "vite-plus/test";

import { type ExpectedError, spanOf, testRule, writeProject } from "#testing";

import { noUnknownSlotRule } from "./no-unknown-slot.ts";

// The first case of each host starts TypeScript and loads the project.
vi.setConfig({ testTimeout: 20_000 });

const root = writeProject(
  new Map([
    [
      "tsconfig.json",
      '{ "compilerOptions": { "strict": true, "module": "nodenext" }, "include": ["src"] }',
    ],
    [
      "src/elements.ts",
      `import { LitElement } from "lit";
/** @slot footer - The end. */
export class XBase extends LitElement {}
/**
 * A card.
 *
 * @slot - The content.
 * @slot header - The title.
 */
export class XCard extends XBase {}
export class XBare extends LitElement {}
/** @slot item - One of them. */
export class XList<T = string> extends LitElement { accessor value?: T; }
import type { XManifest } from "widgets";
declare global {
  interface HTMLElementTagNameMap {
    "x-card": XCard;
    "x-bare": XBare;
    "x-list": XList;
    "x-manifest": XManifest;
  }
}
`,
    ],
    [
      "src/node_modules/widgets/package.json",
      '{ "name": "widgets", "types": "index.d.ts", "customElements": "custom-elements.json" }',
    ],
    [
      "src/node_modules/widgets/index.d.ts",
      "export declare class XManifest extends HTMLElement {}\n",
    ],
    [
      "src/node_modules/widgets/custom-elements.json",
      '{ "modules": [{ "declarations": [{ "name": "XManifest", "tagName": "x-manifest", "slots": [{ "name": "icon" }] }] }] }',
    ],
    ["src/linted.ts", ""],
  ]),
);
const filename = join(root, "src/linted.ts");

/** A module that renders the given markup. */
function markup(text: string): string {
  return `import { html, nothing } from "lit";\nhtml\`${text}\`;`;
}

/** The error for a slot, at the attribute that names it. */
function unknown(code: string, attribute: string, slot: string, tag: string): ExpectedError {
  return { messageId: "unknownSlot", data: { slot, tag }, ...spanOf(code, attribute) };
}

const TYPO = markup('<x-card><b slot="heder"></b></x-card>');
const GENERIC = markup('<x-list><b slot="items"></b></x-list>');
const EMPTY = markup('<x-list><b slot=""></b></x-list>');
const BOUND = markup('<x-card><b slot=${Math.random() > 0.5 ? "header" : "side"}></b></x-card>');

testRule("no-unknown-slot", noUnknownSlotRule, {
  valid: [
    // Documented by the class and by its base class.
    {
      code: markup('<x-card><b slot="header"></b><i slot="footer"></i><p></p></x-card>'),
      filename,
    },
    { code: markup('<x-list><b slot="item"></b></x-list>'), filename },
    // An element that documents no slots says nothing about them.
    { code: markup('<x-bare><b slot="any"></b></x-bare>'), filename },
    // No parent that is certain.
    { code: markup('<b slot="any"></b>'), filename },
    { code: markup('<x-card>${[1].map(() => html`<b slot="any"></b>`)}</x-card>'), filename },
    { code: markup('<x-card><div><b slot="any"></b></div></x-card>'), filename },
    // Not a custom element, or not a known one.
    { code: markup('<div><b slot="any"></b></div><x-nope><b slot="any"></b></x-nope>'), filename },
    // Values TypeScript does not narrow to certain names.
    { code: markup("<x-card><b slot=${String(1)}></b></x-card>"), filename },
    { code: markup('<x-card><b slot="item-${1}"></b></x-card>'), filename },
    {
      code: markup('<x-card><b slot=${Math.random() ? "header" : nothing}></b></x-card>'),
      filename,
    },
  ],
  invalid: [
    { code: TYPO, filename, errors: [unknown(TYPO, 'slot="heder"', "heder", "x-card")] },
    { code: GENERIC, filename, errors: [unknown(GENERIC, 'slot="items"', "items", "x-list")] },
    { code: EMPTY, filename, errors: [unknown(EMPTY, 'slot=""', "", "x-list")] },
    {
      code: BOUND,
      filename,
      errors: [unknown(BOUND, 'slot=${Math.random() > 0.5 ? "header" : "side"}', "side", "x-card")],
    },
  ],
});
