import { join } from "node:path";
import { vi } from "vite-plus/test";

import plugin from "#plugin";
import { type ExpectedError, testRule, type ValidCase, writeProject } from "#testing";

// The first case of each host starts TypeScript and loads the project.
vi.setConfig({ testTimeout: 20_000 });

const rule = plugin.rules?.["no-mismatched-binding"];
if (rule === undefined) {
  throw new Error("there is no such rule");
}

/** Writes a project and answers the path of its linted file. */
function project(options: string): string {
  const root = writeProject(
    new Map([
      [
        "tsconfig.json",
        `{ "compilerOptions": { "strict": true, "module": "nodenext"${options} } }`,
      ],
      ["src/linted.ts", ""],
    ]),
  );
  return join(root, "src/linted.ts");
}

const strict = project("");
const loose = project(', "strictFunctionTypes": false');

const NAMES = `import { html, LitElement } from "lit";
interface Own { pick: CustomEvent<string>; click: CustomEvent<number> }
class XA extends LitElement {
  declare addEventListener: {
    <K extends keyof Own>(type: K, listener: (event: Own[K]) => void): void;
    (type: "move" | "drag", listener: ((event: MouseEvent) => void) | { handleEvent(event: MouseEvent): void }): void;
    (type: "ready", listener: () => void): void;
    <K extends keyof HTMLElementEventMap>(type: K, listener: (event: HTMLElementEventMap[K]) => void): void;
    (type: string, listener: EventListenerOrEventListenerObject): void;
  };
}
declare global { interface HTMLElementTagNameMap { "x-a": XA } }
declare function any<E extends Event>(event: E): void;
declare function key<E extends KeyboardEvent>(event: E): void;
declare const either: { (event: KeyboardEvent): void; (event: MouseEvent): void };
`;

/** A file that binds one listener. */
function listener(tag: string, name: string, value: string): string {
  return `${NAMES}html\`<${tag} @${name}=\${${value}}></${tag}>\`;`;
}

/** A case that passes. */
function passes(tag: string, name: string, value: string, filename: string = strict): ValidCase {
  return { code: listener(tag, name, value), filename };
}

/** A case whose listener takes another event than the one it gets. */
function refuses(
  [tag, name, value]: [string, string, string],
  type: string,
  event: string,
  filename: string = strict,
): ValidCase & { errors: ExpectedError[] } {
  return {
    code: listener(tag, name, value),
    filename,
    errors: [{ messageId: "event", data: { name, type, event } }],
  };
}

testRule("listeners", rule, {
  valid: [
    // The first overload that takes the name counts, as in a call.
    passes("x-a", "click", "(event: CustomEvent<number>) => {}"),
    passes("x-a", "drag", "(event: MouseEvent) => {}"),
    passes("x-a", "focus", "(event: FocusEvent) => {}"),
    // These say nothing about the event.
    passes("x-a", "ready", "(event: MouseEvent) => {}"),
    passes("x-a", "gone", "(event: MouseEvent) => {}"),
    // Generic, overloaded and rest parameters.
    passes("p", "click", "any"),
    passes("p", "click", "either"),
    passes("p", "click", "(...events: [MouseEvent]) => {}"),
    // TypeScript compares methods both ways, and functions too when told so.
    passes("x-a", "move", "{ handleEvent(event: PointerEvent) {} }"),
    passes("p", "mouseup", "(event: PointerEvent) => {}", loose),
  ],
  invalid: [
    refuses(
      ["x-a", "click", "(event: MouseEvent) => {}"],
      "(event: MouseEvent) => void",
      "CustomEvent<number>",
    ),
    refuses(
      ["x-a", "drag", "(event: KeyboardEvent) => {}"],
      "(event: KeyboardEvent) => void",
      "MouseEvent",
    ),
    refuses(["p", "click", "key"], "<E extends KeyboardEvent>(event: E) => void", "PointerEvent"),
    refuses(
      ["p", "click", "(...events: KeyboardEvent[]) => {}"],
      "(...events: KeyboardEvent[]) => void",
      "PointerEvent",
    ),
    refuses(
      ["p", "mouseup", "(event: PointerEvent) => {}"],
      "(event: PointerEvent) => void",
      "MouseEvent",
    ),
    refuses(
      ["p", "mouseup", "(event: KeyboardEvent) => {}"],
      "(event: KeyboardEvent) => void",
      "MouseEvent",
      loose,
    ),
  ],
});
