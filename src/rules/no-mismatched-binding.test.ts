import { join } from "node:path";
import { vi } from "vite-plus/test";

import { type ExpectedError, spanOf, testRule, type ValidCase, writeProject } from "#testing";

import { noMismatchedBindingRule } from "./no-mismatched-binding.ts";

// The first case of each host starts TypeScript and loads the project.
vi.setConfig({ testTimeout: 20_000 });

const root = writeProject(
  new Map([
    ["tsconfig.json", '{ "compilerOptions": { "strict": true, "module": "nodenext" } }'],
    [
      "src/x-a.ts",
      `import { LitElement } from "lit";
export class PickEvent extends Event { item: string = ""; }
export class XA extends LitElement {
  accessor size: number = 1;
  accessor mode: "ON" | "OFF" = "ON";
  accessor maybe: string | undefined;
  accessor items: ("back" | "search")[] = [];
  accessor options: { a?: number } = {};
  accessor loose: any;
  get text(): string { return ""; }
  set text(value: string | number) {}
  get fixed(): number { return 1; }
}
declare global {
  interface HTMLElementTagNameMap { "x-a": XA }
  interface HTMLElementEventMap { pick: PickEvent }
}
`,
    ],
    [
      "src/x-c.ts",
      `import { LitElement } from "lit";
import { property } from "lit/decorators.js";
export const upper = {
  fromAttribute: <T extends string | null>(value: T): T extends string ? Uppercase<T> : null =>
    value as never,
};
export class XC extends LitElement {
  @property({ converter: upper }) accessor mode: "ON" | "OFF" = "ON";
  @property({ type: Number }) accessor size = 1;
  @property({ type: Object }) accessor data = {};
  @property({ type: Boolean }) accessor open = false;
}
declare global { interface HTMLElementTagNameMap { "x-c": XC } }
`,
    ],
    ["src/linted.ts", ""],
  ]),
);
const filename = join(root, "src/linted.ts");

/** A case with one error. */
interface InvalidCase extends ValidCase {
  errors: ExpectedError[];
}

/** What the cases bind. */
const NAMES = `import { html, noChange, nothing, svg } from "lit";
import { Directive, directive } from "lit/directive.js";
import { cache } from "lit/directives/cache.js";
import { choose } from "lit/directives/choose.js";
import { classMap } from "lit/directives/class-map.js";
import { guard } from "lit/directives/guard.js";
import { ifDefined } from "lit/directives/if-defined.js";
import { keyed } from "lit/directives/keyed.js";
import { live } from "lit/directives/live.js";
import { createRef, ref } from "lit/directives/ref.js";
import { styleMap } from "lit/directives/style-map.js";
import { until } from "lit/directives/until.js";
import { when } from "lit/directives/when.js";
import { gone } from "not-installed";
import type { PickEvent } from "./x-a.js";
class Up extends Directive { render(value: string): string { return value; } }
const up = directive(Up);
class Odd extends Directive { render(value: string): unknown { return value; } }
const odd = directive(Odd);
const box = createRef();
declare const yes: boolean, text: string, count: number, some: any, unsure: unknown;
declare const maybe: string | undefined, item: { a: 1 } | null, brand: string & { b: 1 };
declare const flag: "true" | "false", run: () => void, untyped: Function, url: URL;
`;

/** A file whose only template holds the given markup. */
function file(markup: string, tag: string = "html"): string {
  return `${NAMES}${tag}\`${markup}\`;`;
}

/** A case that passes. */
function passes(markup: string, tag?: string): ValidCase {
  return { code: file(markup, tag), filename };
}

/** A case with one error, at the binding's expression. */
function fails(
  markup: string,
  at: string,
  messageId: string,
  data: Map<string, string>,
): InvalidCase {
  const code = file(markup);
  // The markup is on the last line, after names that can hold the same text.
  const line = code.split("\n").length;
  const { column, endColumn } = spanOf(code.split("\n").at(-1) ?? "", at);
  const place = { line, column, endLine: line, endColumn };
  return { code, filename, errors: [{ messageId, data: Object.fromEntries(data), ...place }] };
}

/** A case with one error of a property binding, in TypeScript's words. */
function unassignable(markup: string, at: string, message: string): InvalidCase {
  return fails(markup, at, "assignment", new Map([["message", message]]));
}

/** A case with one error that names an attribute or event, the type in it, and more. */
function unexpected(
  markup: string,
  at: string,
  messageId: string,
  [name = "", type, event]: string[],
): InvalidCase {
  const data = new Map([["name", name]]);
  if (type !== undefined) {
    data.set("type", type);
  }
  if (event !== undefined) {
    data.set("event", event);
  }
  return fails(markup, at, messageId, data);
}

/** The same case with the suggestion to put a `?` in front of the attribute. */
function withBoolean({ code, errors }: InvalidCase, name: string): InvalidCase {
  const at = code.lastIndexOf(`${name}=`);
  const suggestion = {
    messageId: "useBoolean",
    data: { name },
    output: `${code.slice(0, at)}?${code.slice(at)}`,
  };
  return {
    code,
    filename,
    errors: errors.map((error) => ({ ...error, suggestions: [suggestion] })),
  };
}

/** What an attribute misspelled as `onn` sets. */
const MODE = `Type '"ONN"' is not assignable to type '"OFF" | "ON"'.`;
/** Texts that Lit cannot read. */
const PIXELS = new Map(Object.entries({ name: "size", text: '"1px"' }));
const BROKEN = new Map(Object.entries({ name: "data", text: '"{a}"' }));

testRule("no-mismatched-binding", noMismatchedBindingRule, {
  valid: [
    // Properties: literals stay literals, and the setter's type counts.
    passes('<x-a .size=${1} .mode=${"ON"} .items=${["back"]} .text=${1} .loose=${item}></x-a>'),
    passes("<x-a .size=${some} .maybe=${nothing} .mode=${noChange}></x-a>"),
    // Other rules report these.
    passes("<x-a .nope=${1} .sise=${2}></x-a><x-b .size=${1} @click=${1}></x-b>"),
    passes("<x-a .foo-bar=${1}></x-a><p .foo-bar=${text}></p>"),
    // What a directive renders, with its literals.
    passes('<x-a .mode=${live("ON")} .size=${live(count)} .maybe=${ifDefined(maybe)}></x-a>'),
    passes('<x-a .mode=${guard([1], () => "ON")} .size=${until(Promise.resolve(1), 2)}></x-a>'),
    passes('<x-a .mode=${yes ? live("ON") : "OFF"} .options=${live({ a: 1 })}></x-a>'),
    passes("<x-a .size=${when(yes, () => 1, () => 2)} .maybe=${up(text)}></x-a>"),
    passes('<x-a .maybe=${choose(count, [[1, () => "a"]])}></x-a>'),
    // Gaps, for `no-uncheckable-binding`.
    passes("<x-a .size=${gone} .maybe=${odd(text)}></x-a><p title=${unsure}></p>"),
    // `ifDefined` of an `unknown` value is `{}`, which can well be text.
    passes("<input type=${ifDefined(unsure)} ?disabled=${ifDefined(unsure)}>"),
    // Lit tests a boolean attribute for truth.
    passes("<p ?hidden=${yes} ?inert=${item} ?autofocus=${count} ?itemscope=${true}></p>"),
    passes("<p ?hidden=${nothing} ?inert=${unsure} ?autofocus=${yes ? url : nothing}></p>"),
    // Enumerated attributes take `true` and `false`.
    passes("<input aria-expanded=${yes} draggable=${yes} title=${count} disabled=${nothing}>"),
    passes('<input disabled=${yes ? "" : nothing}>'),
    // Types with a text of their own.
    passes("<a href=${url} title=${brand} name=${some} target=${live(text)}></a>"),
    passes('<a class=${classMap({ a: yes })} style=${styleMap({ color: "red" })}></a>'),
    passes('<a class="b ${classMap({ a: yes })}"></a>'),
    // A custom element converts its own attributes.
    passes("<x-a options=${text} disabled=${yes}></x-a>"),
    passes('<x-c mode="on" size="1" data="{}" open></x-c>'),
    passes('<x-c mode=${yes ? "on" : live("off")} size=${count} ?open=${yes}></x-c>'),
    passes('<x-c mode=${ifDefined(yes ? "on" : undefined)}></x-c>'),
    // Listeners.
    passes("<p @click=${run} @focus=${untyped} @blur=${null} @keyup=${nothing}></p>"),
    passes("<p @click=${yes ? run : undefined} @keyup=${live(run)} @blur=${some}></p>"),
    passes("<p @click=${(event: MouseEvent) => event} @keyup=${(event: Event) => event}></p>"),
    passes("<p @click=${{ handleEvent(event: Event) {} }}></p>"),
    passes("<x-a @pick=${async (event: PickEvent) => event.item}></x-a>"),
    // An event nobody declares belongs to `no-unknown-event`.
    passes("<x-a @gone=${(event: PickEvent) => event.item}></x-a>"),
    // Directives on an element and in a child.
    passes("<p ${ref(box)}></p><p ${yes ? ref(box) : nothing}></p><p ${up(text)}></p>"),
    passes("<p>${cache(1)}${keyed(1, 2)}${up(text)}${item}</p>"),
    passes("<path d=${text}></path>", "svg"),
  ],
  invalid: [
    // Properties, in TypeScript's words.
    unassignable(
      '<x-a .size=${"1"}></x-a>',
      '"1"',
      "Type 'string' is not assignable to type 'number'.",
    ),
    unassignable(
      '<x-a .mode=${"on"}></x-a>',
      '"on"',
      `Type '"on"' is not assignable to type '"OFF" | "ON"'. Did you mean '"ON"'?`,
    ),
    unassignable(
      '<x-a .items=${["nope"]}></x-a>',
      '["nope"]',
      `Type '"nope"' is not assignable to type '"back" | "search"'.`,
    ),
    unassignable(
      "<x-a .fixed=${1}></x-a>",
      "1",
      "Cannot assign to 'fixed' because it is a read-only property.",
    ),
    // `nothing` sets a property to `undefined`.
    unassignable(
      "<x-a .size=${nothing}></x-a>",
      "nothing",
      "Type 'undefined' is not assignable to type 'number'.",
    ),
    unassignable(
      '<x-a .size=${live("a")}></x-a>',
      'live("a")',
      `Type '"a"' is not assignable to type 'number'.`,
    ),
    unassignable(
      "<x-a .size=${up(text)}></x-a>",
      "up(text)",
      "Type 'string' is not assignable to type 'number'.",
    ),
    // Boolean attributes.
    unexpected("<p ?hidden=${maybe}></p>", "maybe", "booleanText", ["hidden"]),
    unexpected("<p ?hidden=${run}></p>", "run", "alwaysOn", ["hidden", "() => void"]),
    unexpected("<p ?hidden=${live(url)}></p>", "live(url)", "alwaysOn", ["hidden", "URL"]),
    unexpected("<p ?hidden=${flag}></p>", "flag", "alwaysOn", ["hidden", '"false"']),
    // Attributes that any value turns on.
    unexpected("<input disabled=${text}>", "text", "booleanAttribute", ["disabled", "string"]),
    // Attributes that show no useful text.
    unexpected("<p class=${item!}></p>", "item!", "attributeObject", ["class", "{ a: 1; }"]),
    unexpected("<p class=${run}></p>", "run", "attributeObject", ["class", "() => void"]),
    unexpected('<p class=${["a"]}></p>', '["a"]', "attributeList", ["class", "string[]"]),
    unexpected("<p title=${item ?? 1}></p>", "item ?? 1", "attributeObject", [
      "title",
      "{ a: 1; }",
    ]),
    unexpected("<x-c data=${item}></x-c>", "item", "attributeObject", ["data", "{ a: 1; }"]),
    // Attributes of custom elements, as what their converters make of them.
    unassignable('<x-c mode="onn"></x-c>', 'mode="onn"', MODE),
    unassignable('<x-c mode=${"onn"}></x-c>', '"onn"', MODE),
    unassignable('<x-c mode=${live("onn")}></x-c>', 'live("onn")', MODE),
    unassignable('<x-c mode="o${"nn"}"></x-c>', 'mode="o${"nn"}"', MODE),
    unexpected('<x-c open="false"></x-c>', 'open="false"', "falseAttribute", ["open"]),
    withBoolean(
      unexpected("<x-c open=${yes}></x-c>", "yes", "booleanAttribute", ["open", "boolean"]),
      "open",
    ),
    fails('<x-c size="1px"></x-c>', 'size="1px"', "notNumber", PIXELS),
    fails('<x-c data="{a}"></x-c>', 'data="{a}"', "notJson", BROKEN),
    // Listeners.
    unexpected("<p @click=${run()}></p>", "run()", "notListener", ["click", "void"]),
    unexpected("<p @click=${yes && run}></p>", "yes && run", "notListener", ["click", "false"]),
    unexpected("<p @click=${text}></p>", "text", "notListener", ["click", "string"]),
    unexpected(
      "<p @click=${(event: KeyboardEvent) => {}}></p>",
      "(event: KeyboardEvent) => {}",
      "event",
      ["click", "(event: KeyboardEvent) => void", "PointerEvent"],
    ),
    unexpected(
      "<x-a @pick=${(event: MouseEvent) => {}}></x-a>",
      "(event: MouseEvent) => {}",
      "event",
      ["pick", "(event: MouseEvent) => void", "PickEvent"],
    ),
    // Elements take directives only.
    fails("<p ${box}></p>", "box", "notDirective", new Map([["type", "Ref<Element>"]])),
    // Directives whose types name another part.
    fails("<p>${ref(box)}</p>", "ref(box)", "place", new Map([["part", "ElementPart"]])),
    fails("<p title=${cache(1)}></p>", "cache(1)", "place", new Map([["part", "ChildPart"]])),
    fails("<p ${keyed(1, 2)}></p>", "keyed(1, 2)", "place", new Map([["part", "ChildPart"]])),
    fails("<p>${live(1)}</p>", "live(1)", "place", new Map([["part", "AttributePart"]])),
    // A boolean gets the binding it needs.
    withBoolean(
      unexpected("<input disabled=${yes}>", "yes", "booleanAttribute", ["disabled", "boolean"]),
      "disabled",
    ),
  ],
});
