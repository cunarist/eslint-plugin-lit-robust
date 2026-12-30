import type { RuleDefinition } from "@eslint/core";
import { vi } from "vite-plus/test";

import plugin from "#plugin";
import { type ExpectedError, spanOf, testRule } from "#testing";

// The first case of each host starts TypeScript and loads the project.
vi.setConfig({ testTimeout: 20_000 });

/** A rule of the plugin. */
function rule(id: string): RuleDefinition {
  const found = plugin.rules?.[id];
  if (found === undefined) {
    throw new Error(`there is no rule ${id}`);
  }
  return found;
}

const gapsRule = rule("no-uncheckable-binding");

/** The gap rule in a file that both binding rules lint as well. */
const allRule: RuleDefinition = {
  meta: { ...gapsRule.meta },
  create(context) {
    // Creating a typed rule is what makes it take part in the file.
    rule("no-mismatched-binding").create(context);
    rule("no-nullable-attribute-binding").create(context);
    return gapsRule.create(context);
  },
};

const NAMES = `import { html, LitElement, nothing } from "lit";
import { Directive, directive } from "lit/directive.js";
import { ref } from "lit/directives/ref.js";
import { gone } from "not-installed";
class Odd extends Directive { render(): unknown { return 1; } }
const odd = directive(Odd);
declare const some: any, unsure: unknown, token: symbol, text: string;
declare function pick<T>(event: CustomEvent<T>): void;
class XA extends LitElement {
  declare addEventListener: <K extends "a">(type: K, listener: (event: CustomEvent<K>) => void) => void;
}
declare global { interface HTMLElementTagNameMap { "x-a": XA } }
`;

/** A file whose only template holds the given markup. */
function file(markup: string): string {
  return `${NAMES}html\`${markup}\`;`;
}

/** A case with one gap, reported once although 2 rules find it. */
function gap(
  markup: string,
  at: string,
  reason: string,
): { code: string; errors: ExpectedError[] } {
  const code = file(markup);
  const line = code.split("\n").length;
  const { column, endColumn } = spanOf(code.split("\n").at(-1) ?? "", at);
  return {
    code,
    errors: [{ messageId: "binding", data: { reason }, line, column, endLine: line, endColumn }],
  };
}

testRule("binding-gaps", allRule, {
  valid: [
    // `any` is the author's choice, and no place needs to know what these are.
    file("<p title=${some} .title=${some} ?hidden=${unsure} @click=${some}>${gone}${odd()}</p>"),
    file("<p ${ref()} ?hidden=${nothing}></p>"),
  ],
  invalid: [
    gap("<p title=${gone}></p>", "gone", "the type of its value cannot be resolved"),
    gap("<p .title=${gone}></p>", "gone", "the type of its value cannot be resolved"),
    gap("<p ${gone}></p>", "gone", "the type of its value cannot be resolved"),
    gap("<p title=${odd()}></p>", "odd()", "its directive does not say what it renders"),
    gap(
      "<p title=${token}></p>",
      "token",
      "its value is typed `symbol`, which hides whether it is `nothing`",
    ),
    gap("<p title=${unsure}></p>", "unsure", "the type of its value says nothing about it"),
    gap('<p ?hidden="a ${text}"></p>', "text", "it is only a part of the value"),
    gap(
      "<x-a @a=${pick}></x-a>",
      "pick",
      "the `addEventListener` of its element is too generic to tell the event",
    ),
    gap(
      "<p @click=${pick}></p>",
      "pick",
      "its listener is too generic to tell what event it takes",
    ),
  ],
});
