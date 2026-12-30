import { join } from "node:path";
import { vi } from "vite-plus/test";

import type { LitRule } from "#helpers";
import { type ExpectedError, testRule, type ValidCase, writeProject } from "#testing";

import { fitsProperty } from "./assignments.ts";
import { renderedValue } from "./rendered.ts";
import { checkTemplates } from "./typed-file.ts";

// The first case of each host starts TypeScript and loads the project.
vi.setConfig({ testTimeout: 20_000 });

const root = writeProject(
  new Map([
    [
      "tsconfig.json",
      '{ "compilerOptions": { "strict": true, "module": "nodenext", "exactOptionalPropertyTypes": true } }',
    ],
    [
      "src/x-a.ts",
      `import { LitElement } from "lit";
export interface Options { a?: number }
export class XA extends LitElement {
  accessor size = 1;
  accessor mode: "ON" | "OFF" = "ON";
  accessor modes: ("ON" | "OFF")[] = [];
  accessor options: Options = {};
  accessor list: Options[] = [];
  accessor pick: (event: KeyboardEvent) => unknown = () => {};
  accessor view: unknown;
  maybe?: string;
  readonly fixed: number = 1;
  private secret = 1;
  protected inner = 1;
  get only(): number { return 1; }
  get wide(): string { return ""; }
  set wide(value: number) {}
}
declare global { interface HTMLElementTagNameMap { "x-a": XA } }
`,
    ],
    ["src/linted.ts", ""],
  ]),
);
const filename = join(root, "src/linted.ts");

/** A rule that reports every property binding the types at hand do not show to fit. */
const probeRule: LitRule = {
  meta: {
    type: "problem",
    docs: { description: "Report what has to be asked" },
    schema: [],
    messages: { asked: "{{name}}" },
  },
  create(context) {
    return checkTemplates(context, ({ templates }) => (types) => {
      for (const binding of templates.flatMap(({ bindings }) => bindings)) {
        const { attribute, expression } = binding;
        const value = types.typeAt(types.file.path, expression.range);
        if (
          attribute?.kind === "PROPERTY" &&
          (value === null || !fitsProperty(types, binding, value, renderedValue(types, value)))
        ) {
          context.report({ node: expression, messageId: "asked", data: { name: attribute.name } });
        }
      }
    });
  },
};

/** A file that binds an expression to a property. */
function binds(name: string, value: string): ValidCase {
  return {
    code: `import { html, nothing } from "lit";
import { live } from "lit/directives/live.js";
import type { Options } from "./x-a.js";
declare const yes: boolean, count: number, text: string, maybe: string | undefined;
declare const mode: "ON" | "OFF", options: Options, wide: { a: number; b: number }, some: any;
declare function plain(value: unknown): "ON";
declare function same<T>(value: T): T;
declare const run: (event: KeyboardEvent) => void;
html\`<x-a .${name}=\${${value}}></x-a>\`;`,
    filename,
  };
}

/** A case with one error. */
interface InvalidCase extends ValidCase {
  errors: ExpectedError[];
}

/** A case that only a question can settle. */
function asks(name: string, value: string): InvalidCase {
  return { ...binds(name, value), errors: [{ messageId: "asked", data: { name } }] };
}

testRule("at-hand", probeRule, {
  valid: [
    binds("size", "count + 1"),
    binds("size", "some"),
    binds("mode", '"ON"'),
    binds("mode", 'yes ? "ON" : mode'),
    binds("mode", "mode as 'ON'"),
    binds("modes", "[mode, ...[mode]]"),
    // An object that is not written here can have more properties.
    binds("options", "wide"),
    binds("options", "{ a: 1, b: 2 } as Options"),
    binds("pick", "run"),
    // A call that is not generic, whatever its arguments.
    binds("mode", "plain({ a: 1 })"),
    binds("view", "html`<p></p>`"),
    binds("maybe", "text"),
  ],
  invalid: [
    // Values that do not fit.
    asks("size", "text"),
    asks("mode", "text"),
    // Object literals, for their excess properties, wherever they are.
    asks("options", "{ a: 1 }"),
    asks("options", "yes ? { a: 1 } : options"),
    asks("options", "{ a: 1 } as const"),
    asks("options", "{ a: 1 } satisfies Options"),
    asks("list", "[{ a: 1 }]"),
    // Functions, for the types of their parameters and results.
    asks("pick", "(event: Event) => event"),
    asks("pick", "() => ({ a: 1 })"),
    // Generic calls, for their type arguments.
    asks("size", "same(1)"),
    asks("options", "new Map()"),
    asks("mode", "live(mode)"),
    asks("mode", 'live("ON")'),
    // Properties that are not written as they are read.
    asks("wide", "text"),
    asks("maybe", "maybe"),
    asks("maybe", "nothing"),
    asks("fixed", "count"),
    asks("only", "count"),
    asks("secret", "count"),
    asks("inner", "count"),
    asks("missing", "count"),
  ],
});
