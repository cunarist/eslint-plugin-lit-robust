import { spanOf, testRule } from "#testing";

import { noWrapperArrowInTemplateRule } from "./no-wrapper-arrow-in-template.ts";

const LIT = 'import { html, LitElement } from "lit";\n';

/** A component whose `render` returns the given template body. */
function inClass(template: string): string {
  return `${LIT}class A extends LitElement {\n  #onClick() {}\n  #handle() {}\n  render() {\n    return html\`${template}\`;\n  }\n}`;
}

const highlightCode = inClass("<button @click=${() => this.#onClick()}></button>");

testRule("no-wrapper-arrow-in-template", noWrapperArrowInTemplateRule, {
  valid: [
    // allows binding the method itself
    inClass("<button @click=${this.onClick}></button>"),
    inClass("<button @click=${this.#onClick}></button>"),

    // allows arrows that add, drop, or reorder arguments
    inClass("<button @click=${() => this.onClick(1)}></button>"),
    inClass("<button @click=${(e) => this.onClick(e, 1)}></button>"),
    inClass("<button @click=${(e) => this.onClick()}></button>"),
    inClass("<button @click=${(a, b) => this.onClick(b, a)}></button>"),
    inClass("<button @click=${(a, b) => this.onClick(a, b)}></button>"),
    inClass("<button @click=${(e) => this.onClick(e.target)}></button>"),
    inClass("<button @click=${(...args) => this.onClick(...args)}></button>"),

    // allows calls on something other than this
    inClass("<button @click=${() => other.onClick()}></button>"),
    inClass("<button @click=${() => this.child.onClick()}></button>"),
    inClass("<button @click=${() => this[name]()}></button>"),
    inClass("<button @click=${() => this.onClick?.()}></button>"),

    // allows async arrows and bodies that do more than forward
    inClass("<button @click=${async () => this.onClick()}></button>"),
    inClass("<button @click=${async () => await this.onClick()}></button>"),
    inClass("<button @click=${() => { this.a(); this.b(); }}></button>"),
    inClass("<button @click=${() => this.a() && this.b()}></button>"),
    inClass("<button @click=${() => { this.count += 1; }}></button>"),

    // allows arrows outside event bindings
    inClass("<x-y .handler=${() => this.onClick()}></x-y>"),
    inClass("<x-y handler=${() => this.onClick()}></x-y>"),

    // allows a binding that is not one arrow
    inClass('<button @click="a${() => this.onClick()}"></button>'),
    inClass("<button @click=${this.ok ? () => this.a() : this.b}></button>"),

    // ignores templates outside a class and non-html templates
    `${LIT}html\`<button @click=\${() => this.onClick()}></button>\`;`,
    `${LIT}class A extends LitElement { render() { return other\`<b @click=\${() => this.go()}></b>\`; } }`,
  ],
  invalid: [
    // rejects a zero-parameter forward, highlighting the arrow, and leaves it
    // unfixed because the method would start receiving the event
    {
      code: highlightCode,
      output: null,
      errors: [
        {
          messageId: "dropsEvent",
          data: { event: "click", method: "this.#onClick" },
          ...spanOf(highlightCode, "() => this.#onClick()"),
        },
      ],
    },

    // rejects a one-argument forward under any parameter name
    {
      code: inClass("<button @click=${(e) => this.onClick(e)}></button>"),
      output: inClass("<button @click=${this.onClick}></button>"),
      errors: [{ messageId: "wrapper", data: { event: "click", method: "this.onClick" } }],
    },
    {
      code: inClass("<input @input=${(event) => this.#handle(event)} />"),
      output: inClass("<input @input=${this.#handle} />"),
      errors: [{ messageId: "wrapper", data: { event: "input", method: "this.#handle" } }],
    },

    // rejects typed parameters and block bodies with one statement
    {
      code: inClass("<button @click=${(e: Event) => this.onClick(e)}></button>"),
      output: inClass("<button @click=${this.onClick}></button>"),
      errors: [{ messageId: "wrapper" }],
    },
    {
      code: inClass("<button @click=${() => { this.onClick(); }}></button>"),
      output: null,
      errors: [{ messageId: "dropsEvent" }],
    },
    {
      code: inClass("<button @click=${() => this.toggle()}></button>"),
      output: null,
      errors: [{ messageId: "dropsEvent", data: { event: "click", method: "this.toggle" } }],
    },
    {
      code: inClass("<button @click=${(e) => { return this.onClick(e); }}></button>"),
      output: inClass("<button @click=${this.onClick}></button>"),
      errors: [{ messageId: "wrapper" }],
    },

    // rejects a quoted binding and reports each wrapper on an element, fixing
    // only the one that passes the event on
    {
      code: inClass('<button @click="${(e) => this.a(e)}" @focus=${() => this.b()}></button>'),
      output: inClass('<button @click="${this.a}" @focus=${() => this.b()}></button>'),
      errors: [{ messageId: "wrapper" }, { messageId: "dropsEvent" }],
    },
  ],
});
