import { join } from "node:path";
import { vi } from "vite-plus/test";

import { type ExpectedError, testRule, writeProject } from "#testing";

import { noMismatchedPropertyTypeRule } from "./no-mismatched-property-type.ts";

// The first case of each host starts TypeScript and loads the project.
vi.setConfig({ testTimeout: 20_000 });

const root = writeProject(
  new Map([
    ["tsconfig.json", '{ "compilerOptions": { "strict": true, "module": "nodenext" } }'],
    ["src/linted.ts", ""],
  ]),
);
const filename = join(root, "src/linted.ts");

/** A component with the given members and no template. */
function component(members: string): string {
  return `import { LitElement, type ComplexAttributeConverter } from "lit";
import { property, state } from "lit/decorators.js";
type Mode = "ON" | "OFF";
enum Size { SMALL, LARGE }
const shared = { type: Number };
const writes = { toAttribute: (value: number) => value };
const reads: ComplexAttributeConverter<number> = { fromAttribute: (value) => Number(value) };
class XHost<T> extends LitElement {
  ${members}
}`;
}

/** The error for a property. */
function mismatch(name: string, result: string, type: string): ExpectedError {
  return { messageId: "mismatch", data: { name, result, type } };
}

/** A case without errors. */
function fine(members: string): { code: string; filename: string } {
  return { code: component(members), filename };
}

testRule("no-mismatched-property-type", noMismatchedPropertyTypeRule, {
  valid: [
    // Strings, with `null` left to the author.
    fine('@property() accessor a = "";'),
    fine("@property({ type: String }) accessor a: string | null = null;"),
    fine("@property({ type: String }) accessor a: Mode | undefined;"),
    fine("@property() accessor a: `${number}px` = `1px`;"),
    fine("@property() accessor a: Element | string = '';"),
    fine("@property() accessor a: any; @property() accessor b: unknown;"),
    fine("@property() accessor a: T | undefined;"),
    // The other conversions.
    fine("@property({ type: Number }) accessor a: number | null = 0;"),
    fine("@property({ type: Number }) accessor a: Size = Size.SMALL;"),
    fine("@property({ type: Number }) accessor a: 1 | 2 = 1;"),
    fine(
      "@property({ type: Boolean }) accessor a = false; @property({ type: Boolean }) accessor b: boolean | undefined;",
    ),
    fine("@property({ type: Array }) accessor a: string[] = [];"),
    fine("@property({ type: Object }) accessor a: Map<string, number> | string | null = null;"),
    // Attributes that the default converter does not read.
    fine("@property({ attribute: false }) accessor a: number[] = [];"),
    fine("@property({ state: true }) accessor a = 0; @state() accessor b = 0;"),
    fine("@property({ converter: Number }) accessor a = 0;"),
    fine("@property({ converter: reads }) accessor a = 0;"),
    fine("@property({ converter: { fromAttribute: Number } }) accessor a = 0;"),
    fine("@property({ converter: {} as ComplexAttributeConverter<number> }) accessor a = 0;"),
    // Options or a `type` that cannot be told.
    fine("@property(shared) accessor a = 0;"),
    fine("@property({ ...shared }) accessor a = 0;"),
    fine('@property({ type: shared.type }) accessor a = "";'),
    // Not a Lit component.
    {
      code: 'import { property } from "lit/decorators.js";\nclass X { @property() accessor a = 0; }',
      filename,
    },
  ],
  invalid: [
    {
      code: component("@property() accessor a = 0;"),
      filename,
      errors: [mismatch("a", "a string", "number")],
    },
    {
      code: component("@property({ type: String }) accessor a: boolean | undefined;"),
      filename,
      errors: [mismatch("a", "a string", "boolean | undefined")],
    },
    {
      code: component("@property() accessor a: string[] = [];"),
      filename,
      errors: [mismatch("a", "a string", "string[]")],
    },
    {
      code: component("@property({ type: Number }) accessor a: string = '';"),
      filename,
      errors: [mismatch("a", "a number", "string")],
    },
    {
      code: component("@property({ type: Boolean }) accessor a: Mode = 'ON';"),
      filename,
      errors: [mismatch("a", "a boolean", "Mode")],
    },
    {
      code: component("@property({ type: Array }) accessor a: number = 0;"),
      filename,
      errors: [mismatch("a", "parsed JSON", "number")],
    },
    // A converter that only writes leaves reading to the default.
    {
      code: component("@property({ converter: writes }) accessor a = 0;"),
      filename,
      errors: [mismatch("a", "a string", "number")],
    },
    // A setter takes the conversion, whatever the getter gives.
    {
      code: component(
        "@property({ type: Number }) get a(): number { return 1; } set a(value: string) {}",
      ),
      filename,
      errors: [mismatch("a", "a number", "string")],
    },
    // The static form.
    {
      code: component(
        "static properties = { a: { type: Number }, b: {} }; declare a: string; declare b: number;",
      ),
      filename,
      errors: [mismatch("a", "a number", "string"), mismatch("b", "a string", "number")],
    },
  ],
});
