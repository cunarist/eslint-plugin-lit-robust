import { join } from "node:path";
import { vi } from "vite-plus/test";

import type { LitRule } from "#helpers";
import { type ExpectedError, testRule, type ValidCase, writeProject } from "#testing";

import type { RenderedBindings } from "./attribute-text.ts";
import { checkConversions } from "./conversion.ts";
import type { Answer } from "./questions.ts";
import { renderedValue } from "./rendered.ts";
import type { TemplateBinding } from "./template-model.ts";
import { checkTemplates } from "./typed-file.ts";

// The first case of each host starts TypeScript and loads the project.
vi.setConfig({ testTimeout: 20_000 });

const root = writeProject(
  new Map([
    ["tsconfig.json", '{ "compilerOptions": { "strict": true, "module": "nodenext" } }'],
    [
      "src/converters.ts",
      `type Snake<T extends string> =
  T extends \`\${infer H}-\${infer R}\` ? \`\${Uppercase<H>}_\${Snake<R>}\` : Uppercase<T>;
export const words = {
  fromAttribute: <T extends string | null>(value: T): T extends string ? Snake<T> : null =>
    value as never,
};
export default { fromAttribute: words.fromAttribute };
export const all = { words };
const inner = { fromAttribute: words.fromAttribute };
export { inner as renamed };
export function bare<T extends string | null>(value: T): T extends string ? Snake<T> : null;
export function bare(value: string | null): string | null { return value; }
export const overloaded = { fromAttribute };
function fromAttribute(value: null): null;
function fromAttribute(value: "low"): 1;
function fromAttribute(value: "high"): 2;
function fromAttribute(value: string | null): number | null { return value === null ? null : 1; }
export const anything = { fromAttribute: <T>(value: string | null): T => value as T };
export const hinted = {
  fromAttribute: <T extends string | null>(value: T, type: unknown): T => (type, value),
};
export const untyped: any = words;
export const writer = { toAttribute: (value: unknown): string => String(value) };
`,
    ],
    [
      "src/x-a.ts",
      `import { LitElement } from "lit";
import { property } from "lit/decorators.js";
import { all, anything, bare, hinted, overloaded, renamed, untyped, words, writer } from "./converters.js";
type Side = "TOP_START" | "BOTTOM_END";
const local = { fromAttribute: words.fromAttribute };
const numeric = Number;
const converter = words;
declare const kind: unknown;
export class XA extends LitElement {
  @property({ converter: words }) accessor side: Side = "TOP_START";
  @property({ converter: words }) accessor maybe: Side | null = null;
  @property({ converter }) accessor short: Side = "TOP_START";
  @property({ converter: all.words }) accessor nested: Side = "TOP_START";
  @property({ converter: renamed }) accessor renamed: Side = "TOP_START";
  @property({ converter: bare }) accessor bare: Side = "TOP_START";
  @property({ converter: overloaded }) accessor level: 1 | 2 = 1;
  @property({ converter: overloaded }) accessor low: 1 = 1;
  @property({ converter: anything }) accessor anything: Side = "TOP_START";
  @property({ converter: hinted }) accessor hinted: "a" | "b" = "a";
  @property({ converter: untyped }) accessor untyped: Side = "TOP_START";
  @property({ converter: local }) accessor local: Side = "TOP_START";
  @property({ converter: writer }) accessor written: "a" | "b" = "a";
  @property({ converter: writer, type: Number }) accessor writtenNumber = 1;
  @property({ converter: { fromAttribute: (value) => value !== "off" } }) accessor inline = true;
  @property({ converter: { fromAttribute: (value: string | null): number | null => Number(value) } })
  accessor loose = 1;
  @property({ useDefault: true, converter: { fromAttribute: (value: string | null): number | null => Number(value) } })
  accessor kept = 1;
  @property({ converter: (value: string | null): "x" => "x" }) accessor fixed: "y" = "y";
  @property({ converter: words })
  get split(): string { return ""; }
  set split(value: Side) {}
  @property() accessor text = "";
  @property() accessor mode: "ON" | "OFF" = "ON";
  @property({ type: String }) accessor typed: "ON" | "OFF" = "ON";
  @property() accessor untypedNumber = 1;
  @property({ type: Number }) accessor count = 1;
  @property({ type: numeric }) accessor aliased = 1;
  @property({ type: kind as never }) accessor strange = "";
  @property({ type: Number }) accessor columns: 1 | 2 = 1;
  @property({ type: Boolean }) accessor open = false;
  @property({ type: Array }) accessor items: string[] = [];
  @property({ type: Object }) accessor data = {};
}
declare global { interface HTMLElementTagNameMap { "x-a": XA } }
`,
    ],
    ["src/linted.ts", ""],
  ]),
);
const filename = join(root, "src/linted.ts");

/** A rule that reports what the conversions of a file come to, gaps included. */
const probeRule: LitRule = {
  meta: {
    type: "problem",
    docs: { description: "Report what attributes convert to" },
    schema: [],
    messages: { found: "{{text}}" },
  },
  create(context) {
    const report = (text: string): void => {
      context.report({ node: context.sourceCode.ast, messageId: "found", data: { text } });
    };
    return checkTemplates(
      context,
      (file) => {
        const answers = new Map<TemplateBinding, Answer>(
          file.templates
            .flatMap(({ bindings }) => bindings)
            .map((binding) => {
              const { template } = binding;
              return [binding, file.ask({ template, value: file.bindingText(binding), binding })];
            }),
        );
        return (types) => {
          const rendered: RenderedBindings = new Map();
          for (const [binding, answer] of answers) {
            const type = answer.type();
            if (type !== null) {
              rendered.set(binding, renderedValue(types, type));
            }
          }
          checkConversions(file, types, rendered, (_attribute, { messageId, data }) => {
            report(data["message"]?.split("\n")[0] ?? messageId);
          });
        };
      },
      (gaps) => {
        for (const { reason } of gaps) {
          report(`gap: ${reason}`);
        }
      },
    );
  },
};

/** A file with an element that has the given attributes. */
function markup(attributes: string): string {
  return `import { html, nothing } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
declare const side: "top-start" | "bottom-end", typo: "top-start" | "botom-end";
declare const text: string, count: number, yes: boolean, maybe: "top-start" | undefined;
declare const edge: "start" | "end", place: \`top-\${"start" | "end"}\`, pixels: \`\${number}px\`;
html\`<x-a ${attributes}></x-a>\`;`;
}

/** A case that passes. */
function passes(attributes: string): ValidCase {
  return { code: markup(attributes), filename };
}

/** A case with one error. */
interface InvalidCase extends ValidCase {
  errors: ExpectedError[];
}

/** A case with one mismatch or gap. */
function finds(attributes: string, text: string): InvalidCase {
  return { ...passes(attributes), errors: [{ messageId: "found", data: { text } }] };
}

/** The message for a side that is misspelled. */
const TYPO = `Type '"BOTOM_END"' is not assignable to type 'Side'. Did you mean '"BOTTOM_END"'?`;
/** The message for a text without a suggestion. */
function misfit(text: string, type: string): string {
  return `Type '"${text}"' is not assignable to type '${type}'.`;
}
/** The gap of a result wider than its property. */
function wider(result: string): string {
  return `gap: its text becomes \`${result}\`, and its property takes only a part of that`;
}

testRule("conversion", probeRule, {
  valid: [
    // A mapping its signature describes, however the converter is written.
    passes('side="bottom-end" maybe="top-start" short="top-start" nested="bottom-end"'),
    passes('renamed="top-start" bare="top-start" hinted="a" split="top-start"'),
    passes('level="low" low="low"'),
    // Bound values, member by member.
    passes("side=${side}"),
    passes("side=${ifDefined(maybe)}"),
    passes("side=${yes ? side : nothing}"),
    passes("text=${count} text=${pixels} text=${yes}"),
    // A converter that returns one type for every text.
    passes('inline="off" inline=${text} kept="5"'),
    // Lit's own conversion.
    passes('text="a" mode="ON" typed="OFF" written="a" writtenNumber="5"'),
    passes('count="5" count="" count=${count} count="${1}2" columns="2"'),
    passes('open open="" open="open" ?open=${yes}'),
    passes("items='[\"a\"]' data='{}'"),
    // No property, so nothing to convert.
    passes('id="a" class=${text} data-x="1" .side=${"BOTTOM_END"}'),
  ],
  invalid: [
    finds('side="botom-end"', TYPO),
    finds('SIDE="botom-end"', TYPO),
    finds('maybe="botom-end"', TYPO.replace("Side", "Side | null")),
    finds('short="botom-end"', TYPO),
    finds('nested="botom-end"', TYPO),
    finds('renamed="botom-end"', TYPO),
    finds('bare="botom-end"', TYPO),
    finds('split="botom-end"', TYPO),
    finds("side", misfit("", "Side")),
    finds("?side=${yes}", misfit("", "Side")),
    finds('hinted="c"', misfit("c", '"a" | "b"')),
    finds('low="high"', "Type '2' is not assignable to type '1'."),
    finds('fixed="y"', misfit("x", '"y"')),
    finds("side=${typo}", misfit('BOTOM_END" | "TOP_START', "Side")),
    finds('side="botom-${edge}"', misfit('BOTOM_END" | "BOTOM_START', "Side")),
    finds("side=${place}", misfit('TOP_END" | "TOP_START', "Side")),
    // Lit's own conversion.
    finds(
      'mode="on"',
      `Type '"on"' is not assignable to type '"OFF" | "ON"'. Did you mean '"ON"'?`,
    ),
    finds('written="c"', misfit("c", '"a" | "b"')),
    finds('untypedNumber="5"', misfit("5", "number").replace('"5"', "string")),
    finds('count="5px"', "notNumber"),
    finds('columns="3"', "Type '3' is not assignable to type '1 | 2'."),
    finds("items='[a]'", "notJson"),
    finds('open="false"', "falseAttribute"),
    finds("open=${yes}", "booleanAttribute"),
    // Signatures that do not describe the mapping.
    finds("side=${text}", wider("Uppercase<string>")),
    finds('anything="top-start"', wider("unknown")),
    finds('loose="5"', wider("null | number")),
    finds('level="mid"', "gap: the signatures of its converter do not take its text"),
    finds('untyped="top-start"', "gap: its converter has no signatures"),
    finds(
      'local="top-start"',
      "gap: its converter returns a type for each text and is not exported",
    ),
    finds('aliased="5"', "gap: the `type` of its property is computed"),
    finds("mode=${text}", wider("string")),
    finds("columns=${count}", wider("number")),
  ],
});
