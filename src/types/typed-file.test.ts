import { appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vite-plus/test";

import type { LitRule } from "#helpers";
import { type ExpectedError, testRule, writeProject } from "#testing";

import { isAlive, isUnavailable, startTypes, stopTypes } from "./connection.ts";
import { propertyText } from "./elements.ts";
import { type UseProject, withProject } from "./projects.ts";
import { checkTemplates } from "./typed-file.ts";

// The first case of each host starts TypeScript and loads the project.
vi.setConfig({ testTimeout: 20_000 });

const root = writeProject(
  new Map([
    ["tsconfig.json", '{ "compilerOptions": { "strict": true, "module": "nodenext" } }'],
    [
      "src/x-a.ts",
      `import { LitElement } from "lit";
export class XA extends LitElement {
  accessor size: number = 1;
  accessor mode: "ON" | "OFF" = "ON";
  accessor pick: (event: KeyboardEvent) => void = () => {};
  get fixed(): number { return 1; }
}
declare global { interface HTMLElementTagNameMap { "x-a": XA } }
`,
    ],
    ["src/linted.ts", ""],
  ]),
);
const filename = join(root, "src/linted.ts");

/**
 * A rule that assigns every bound property to its element, as the type of the
 * binding, and reports what TypeScript answers.
 */
const probeRule: LitRule = {
  meta: {
    type: "problem",
    docs: { description: "Report what TypeScript says about property bindings" },
    schema: [],
    messages: {
      problem: "{{code}} {{part}} {{message}}",
      type: "{{type}}",
      gap: "{{reason}}",
    },
  },
  create(context) {
    return checkTemplates(
      context,
      ({ templates, ask, bindingText }) => {
        const asked = templates
          .flatMap((template) => template.bindings)
          .flatMap((binding) => {
            const { template, attribute, expression } = binding;
            if (attribute?.kind !== "PROPERTY") {
              return [];
            }
            const target = propertyText(attribute.element, attribute.name);
            const value = bindingText(binding);
            return [{ expression, answer: ask({ template, target, value, binding }) }];
          });
        return ({ checker }) => {
          for (const { expression, answer } of asked) {
            for (const { code, part, message } of answer.problems) {
              const data = { code: String(code), part, message: message.split("\n")[0] ?? "" };
              context.report({ node: expression, messageId: "problem", data });
            }
            const type = answer.type();
            if (type !== null) {
              const data = { type: checker.typeToString(type) };
              context.report({ node: expression, messageId: "type", data });
            }
          }
        };
      },
      (gaps) => {
        for (const { reason } of gaps) {
          context.report({ node: context.sourceCode.ast, messageId: "gap", data: { reason } });
        }
      },
    );
  },
};

/** The type a binding's expression has. */
function typed(text: string): ExpectedError {
  return { messageId: "type", data: { type: text } };
}

/** An error TypeScript reports for a binding. */
function problem(code: number, part: string, message: string): ExpectedError {
  return { messageId: "problem", data: { code: String(code), part, message } };
}

/** Why a file could not be checked. */
function gap(reason: string): ExpectedError {
  return { messageId: "gap", data: { reason } };
}

/** A case with one component whose \`render\` returns the given expression. */
function rendering(expression: string): string {
  return `import { html, LitElement, nothing } from "lit";
class XHost extends LitElement {
  accessor item: { size: number } | null = null;
  accessor sizes: number[] = [];
  render(): unknown { return ${expression}; }
}`;
}

const NOT_ON = `Type '"on"' is not assignable to type '"OFF" | "ON"'. Did you mean '"ON"'?`;

testRule("typed-file", probeRule, {
  valid: [
    // No property binding, and no question.
    { code: rendering("html`<x-a></x-a>`"), filename },
  ],
  invalid: [
    // A value that fits, with the type it has where it stands.
    { code: rendering("html`<x-a .size=${1}></x-a>`"), filename, errors: [typed("1")] },
    // A value that does not.
    {
      code: rendering('html`<x-a .mode=${"on"}></x-a>`'),
      filename,
      errors: [problem(2820, "TARGET", NOT_ON), typed('"on"')],
    },
    // `this`, narrowed by the conditional around a nested template.
    {
      code: rendering(
        "this.item ? html`<p>${html`<x-a .size=${this.item.size}></x-a>`}</p>` : nothing",
      ),
      filename,
      errors: [typed("number")],
    },
    // The same expression without the narrowing is the author's own error.
    {
      code: rendering("html`<x-a .size=${this.item.size}></x-a>`"),
      filename,
      errors: [typed("number")],
    },
    // Names of the nested functions around a template.
    {
      code: rendering("this.sizes.map((size, at) => html`<x-a .size=${size + at}></x-a>`)"),
      filename,
      errors: [typed("number")],
    },
    // A handler takes its parameter types from the property, and an error
    // inside it is the value's.
    {
      code: rendering("html`<x-a .pick=${(event) => event.nope}></x-a>`"),
      filename,
      errors: [
        problem(2339, "VALUE", "Property 'nope' does not exist on type 'KeyboardEvent'."),
        typed("(event: KeyboardEvent) => any"),
      ],
    },
    // The write side of a property counts.
    {
      code: rendering("html`<x-a .fixed=${2}></x-a>`"),
      filename,
      errors: [
        problem(2540, "TARGET", "Cannot assign to 'fixed' because it is a read-only property."),
        typed("2"),
      ],
    },
    // A suppressed line above the template hides nothing from the rules.
    {
      code: `${rendering("nothing")}
// @ts-ignore
html\`<x-a .mode=\${"on"}></x-a>\`;`,
      filename,
      errors: [problem(2820, "TARGET", NOT_ON), typed('"on"')],
    },
    // A whole file that is suppressed is a gap, not a pass.
    {
      code: `// @ts-nocheck
import { html } from "lit";
html\`<x-a .size=\${1}></x-a>\`;`,
      filename,
      errors: [gap("TypeScript reports no errors in it, as `@ts-nocheck` asks"), typed("1")],
    },
  ],
});

/** Runs `use` in the project of a file. */
function inProject(path: string, text: string, use: UseProject): string | null {
  const connection = startTypes();
  if (isUnavailable(connection)) {
    return connection.reason;
  }
  return withProject(connection, { path, text }, use)?.reason ?? null;
}

/** How many errors TypeScript finds in a text that imports \`value\` as a number. */
function countErrors(path: string): number {
  let errors = -1;
  inProject(
    path,
    'import { value } from "./value.js";\nexport const n: number = value;',
    ({ program }) => {
      errors = program.getSemanticDiagnostics(path).length;
    },
  );
  return errors;
}

describe("withProject", () => {
  const edited = writeProject(
    new Map([
      ["tsconfig.json", '{ "compilerOptions": { "strict": true }, "include": ["src"] }'],
      ["src/value.ts", "export const value = 1;"],
      ["src/user.ts", ""],
      ["loose.ts", ""],
    ]),
  );
  const user = join(edited, "src/user.ts");
  afterAll(stopTypes);

  it("sees files change on disk between 2 runs", () => {
    expect(countErrors(user)).toBe(0);
    writeFileSync(join(edited, "src/value.ts"), 'export const value = "text";');
    expect(countErrors(user)).toBe(1);
    writeFileSync(join(edited, "src/value.ts"), "export const value = 1;");
    appendFileSync(join(edited, "src/other.ts"), "export const value = 1;");
    expect(countErrors(user)).toBe(0);
  });

  it("answers why a file has no project", () => {
    expect(inProject(join(edited, "loose.ts"), "", () => {})).toBe(
      "no `tsconfig.json` includes it",
    );
  });

  it("starts again after the process is gone", () => {
    const connection = startTypes();
    if (isUnavailable(connection)) {
      throw new Error(connection.reason);
    }
    connection.api.close();
    expect(isAlive(connection)).toBe(false);
    expect(() => countErrors(user)).toThrow();
    stopTypes();
    expect(countErrors(user)).toBe(0);
  });

  it("starts again after a stop", () => {
    stopTypes();
    expect(countErrors(user)).toBe(0);
  });
});
