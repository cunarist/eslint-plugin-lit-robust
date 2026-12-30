import { join } from "node:path";
import { vi } from "vite-plus/test";

import type { LitRule } from "#helpers";
import { type ExpectedError, testRule, writeProject } from "#testing";

import { attributeOf } from "./attributes.ts";
import { checkTemplates } from "./typed-file.ts";

// The first case of each host starts TypeScript and loads the project.
vi.setConfig({ testTimeout: 20_000 });

/** A module that declares an element class for a tag. */
function declaring(tag: string, name: string): string {
  return `declare global { interface HTMLElementTagNameMap { "${tag}": ${name} } }\n`;
}

/** The entry of an installed package that declares its elements. */
function packageJson(extra = ""): string {
  return `{ "name": "pack", "version": "1.0.0", "type": "module"${extra} }`;
}

const root = writeProject(
  new Map([
    [
      "tsconfig.json",
      '{ "compilerOptions": { "strict": true, "module": "nodenext" }, "include": ["src", "packs/**/*.d.ts"] }',
    ],
    ["src/linted.ts", ""],
    [
      "src/converter.ts",
      `export const SHARED = { type: Number, attribute: "from-shared" };
export const sizes = { fromAttribute: (text: string | null): number => Number(text) };
`,
    ],
    [
      "src/base.ts",
      `import { LitElement } from "lit";
import { property } from "lit/decorators.js";
type Constructor<T> = new (...args: any[]) => T;
export class Base extends LitElement {
  @property({ attribute: "base-name" }) accessor renamed = "";
  @property() accessor inherited = "";
  @property() accessor replaced = "";
}
export const Mixin = <T extends Constructor<LitElement>>(superClass: T) => {
  class Mixed extends superClass {
    @property({ type: Boolean }) accessor mixed = false;
  }
  return Mixed as unknown as Constructor<{ mixed: boolean }> & T;
};
`,
    ],
    [
      "src/x-a.ts",
      `import { property as prop, state } from "lit/decorators.js";
import * as decorators from "lit/decorators.js";
import { Base, Mixin } from "./base.js";
import { SHARED, sizes } from "./converter.js";
const custom = (_options?: unknown) => (..._args: unknown[]): any => {};
const NAME = "const-name";
declare const computed: { attribute: string };
/** @attr {string} documented - Read by its styles. */
export class XA extends Mixin(Base) {
  @prop({ converter: sizes, useDefault: true }) accessor maxSize = 1;
  @prop({ attribute: false }) accessor hidden2 = 1;
  @prop({ attribute: "replaced-by" }) override accessor replaced = "";
  @prop({ attribute: NAME }) accessor constant = "";
  @prop({ ...SHARED, reflect: true }) accessor shared = 1;
  @prop(computed) accessor unclear = "";
  @prop({ attribute: "camelCase" }) accessor camel = "";
  @prop({ state: true }) accessor inner = "";
  @state() accessor secret = "";
  @decorators.property() accessor viaNamespace = "";
  @custom({ attribute: "x" }) accessor foreign = "";
  static override get observedAttributes(): string[] {
    const more = ["watched"];
    return [...super.observedAttributes, ...more];
  }
  read(): boolean { return this.hasAttribute("looked-at"); }
}
${declaring("x-a", "XA")}`,
    ],
    [
      "src/x-static.ts",
      `import { LitElement } from "lit";
export class XStatic extends LitElement {
  static override get properties() {
    return { ...super.properties, size: { type: Number }, wide: { attribute: "is-wide" } };
  }
}
${declaring("x-static", "XStatic")}`,
    ],
    [
      "src/x-plain.ts",
      `export class XPlain extends HTMLElement {
  static observedAttributes = ["src", "alt"];
}
export class XComputed extends HTMLElement {
  static observedAttributes = Object.keys({ src: 1 });
}
${declaring("x-plain", "XPlain")}${declaring("x-computed", "XComputed")}`,
    ],
    // A package with compiled decorators, split in chunks.
    ["packs/built/package.json", packageJson()],
    [
      "packs/built/x-built.d.ts",
      `import { LitElement } from "lit";
export default class XBuilt extends LitElement { size: number; label: string; open: boolean; }
${declaring("x-built", "XBuilt")}`,
    ],
    ["packs/built/x-built.js", 'export { XBuilt as default } from "./chunk.js";'],
    [
      "packs/built/chunk.js",
      `import { LitElement } from "lit";
import { property, state } from "lit/decorators.js";
var XBuilt = class extends LitElement {};
XBuilt.properties = { open: { type: Boolean } };
__decorateClass([property({ type: Number, attribute: "the-size" })], XBuilt.prototype, "size", 2);
__decorateClass([state()], XBuilt.prototype, "label", 2);
export { XBuilt };
`,
    ],
    // A package whose output this cannot read, with and without a manifest.
    ["packs/odd/package.json", packageJson(', "customElements": "custom-elements.json"')],
    [
      "packs/odd/x-odd.d.ts",
      `import { LitElement } from "lit";
export declare class XOdd extends LitElement { size: number; }
export declare class XLoose extends LitElement { size: number; }
${declaring("x-odd", "XOdd")}${declaring("x-loose", "XLoose")}`,
    ],
    [
      "packs/odd/x-odd.js",
      `import { LitElement } from "lit";
import { property } from "lit/decorators.js";
const sizeDecorators = [property()];
export class XOdd extends LitElement { static { odd(sizeDecorators); } }
export class XLoose extends LitElement { static { odd(sizeDecorators); } }
`,
    ],
    [
      "packs/odd/custom-elements.json",
      JSON.stringify({
        modules: [
          {
            declarations: [
              {
                name: "XOdd",
                tagName: "x-odd",
                superclass: { name: "LitElement", package: "lit" },
                attributes: [{ name: "size", fieldName: "size" }, { name: "plain" }],
              },
            ],
          },
        ],
      }),
    ],
    // A package without its JavaScript.
    ["packs/types/package.json", packageJson()],
    [
      "packs/types/x-types.d.ts",
      `export declare class XTypes extends HTMLElement {}\n${declaring("x-types", "XTypes")}`,
    ],
  ]),
);
const filename = join(root, "src/linted.ts");

/** A rule that reports what every attribute is. */
const probeRule: LitRule = {
  meta: {
    type: "problem",
    docs: { description: "Report what attributes are" },
    schema: [],
    messages: { match: "{{text}}" },
  },
  create(context) {
    return checkTemplates(context, ({ templates }) => (types) => {
      for (const { name, element } of templates.flatMap(({ elements }) =>
        elements.flatMap(({ attributes }) => attributes),
      )) {
        const match = attributeOf(types, element, name);
        let text: string = match.kind;
        if (match.kind === "PROPERTY") {
          const { property } = match;
          const options = [...property.options].map(([option, { scope, node }]) => {
            const { path } = scope.module;
            const type = types.typeAt(path, [node.start, node.end]);
            const read = type === null ? "?" : types.checker.typeToString(type);
            return `${option}: ${read}`;
          });
          text = `${property.name} { ${options.join(", ")} }`;
        } else if (match.kind === "DOCUMENTED") {
          text = `DOCUMENTED ${match.propertyName}`;
        } else if (match.kind === "UNKNOWN") {
          text = match.reason;
        }
        context.report({ node: context.sourceCode.ast, messageId: "match", data: { text } });
      }
    });
  },
};

/** A case with a tag's attributes, and what each of them is, in order. */
function matching(tag: string, expected: Map<string, string>): InvalidCase {
  return {
    code: `import { html } from "lit";\nhtml\`<${tag} ${[...expected.keys()].join(" ")}></${tag}>\`;`,
    filename,
    errors: [...expected.values()].map((text) => ({ messageId: "match", data: { text } })),
  };
}

/** An invalid case, in ESLint's shape. */
interface InvalidCase {
  code: string;
  filename: string;
  errors: ExpectedError[];
}

testRule("attributes", probeRule, {
  valid: [{ code: 'import { html } from "lit";\nhtml`<x-a></x-a>`;', filename }],
  invalid: [
    // Decorators, through a mixin and a base class.
    matching(
      "x-a",
      new Map([
        [
          "MaxSize",
          "maxSize { converter: { fromAttribute: (text: string | null) => number; }, useDefault: true }",
        ],
        ["mixed", "mixed { type: BooleanConstructor }"],
        ["base-name", 'renamed { attribute: "base-name" }'],
        ["inherited", "inherited {  }"],
        ["vianamespace", "viaNamespace {  }"],
        ["const-name", 'constant { attribute: "const-name" }'],
        [
          "from-shared",
          'shared { type: NumberConstructor, attribute: "from-shared", reflect: true }',
        ],
        // A redeclared property leaves its old attribute.
        ["replaced-by", 'replaced { attribute: "replaced-by" }'],
        ["replaced", "UNDECLARED"],
        // Properties without an attribute.
        ["hidden2", "UNDECLARED"],
        ["inner", "UNDECLARED"],
        ["secret", "UNDECLARED"],
        // The browser lowercases the name, which then never matches.
        ["camelCase", "UNDECLARED"],
        ["documented", "DOCUMENTED null"],
        ["watched", "DOCUMENTED null"],
        ["looked-at", "DOCUMENTED null"],
        ["unclear", "the options of its property `unclear` are computed"],
        ["foreign", "a decorator that is not Lit's declares `foreign`"],
        ["nope", "UNDECLARED"],
      ]),
    ),
    matching(
      "x-static",
      new Map([
        ["size", "size { type: NumberConstructor }"],
        ["is-wide", 'wide { attribute: "is-wide" }'],
        ["wide", "UNDECLARED"],
      ]),
    ),
    matching("p", new Map([["title", "NATIVE"]])),
    matching(
      "x-plain",
      new Map([
        ["src", "DOCUMENTED null"],
        ["nope", "UNDECLARED"],
      ]),
    ),
    matching("x-computed", new Map([["nope", "its class computes the names of its attributes"]])),
    // Compiled output. Its options have no types.
    matching(
      "x-built",
      new Map([
        ["the-size", "size { type: ?, attribute: ? }"],
        ["open", "open { type: ? }"],
        ["label", "UNDECLARED"],
      ]),
    ),
    // The manifest settles what the output does not.
    matching(
      "x-odd",
      new Map([
        ["size", "DOCUMENTED size"],
        ["plain", "DOCUMENTED null"],
        ["nope", "UNDECLARED"],
      ]),
    ),
    matching(
      "x-loose",
      new Map([["size", "its package is compiled in a form that hides its properties"]]),
    ),
    matching("x-types", new Map([["size", "its package ships no JavaScript next to its types"]])),
    matching("x-nope", new Map([["size", "the type of its element is not known"]])),
  ],
});
