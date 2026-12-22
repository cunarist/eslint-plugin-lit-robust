import { spanOf, testRule } from "#testing";

import { noBindInTemplateRule } from "./no-bind-in-template.ts";

const LIT = 'import { html, LitElement } from "lit";\n';

/** A component whose `render` returns the given template body. */
function inClass(template: string): string {
  return `${LIT}class A extends LitElement {\n  #onClick() {}\n  render() {\n    return html\`${template}\`;\n  }\n}`;
}

const highlightCode = inClass("<button @click=${this.#onClick.bind(this)}></button>");

testRule("no-bind-in-template", noBindInTemplateRule, {
  valid: [
    // allows binding the method itself
    inClass("<button @click=${this.onClick}></button>"),
    inClass("<button @click=${this.#onClick}></button>"),

    // allows binds that are not on a member of this
    inClass("<button @click=${other.onClick.bind(other)}></button>"),
    inClass("<button @click=${this.child.onClick.bind(this)}></button>"),
    inClass("<button @click=${onClick.bind(this)}></button>"),
    inClass("<button @click=${this[name].bind(this)}></button>"),
    inClass("<button @click=${this.onClick?.bind(this)}></button>"),
    inClass("<button @click=${this?.onClick.bind(this)}></button>"),

    // allows other calls
    inClass("<button @click=${this.onClick.call(this)}></button>"),
    inClass("<button @click=${this.onClick.bindAll(this)}></button>"),
    inClass("<button @click=${this.onClick()}></button>"),

    // allows binds outside event bindings
    inClass("<x-y .handler=${this.onClick.bind(this)}></x-y>"),
    inClass("<x-y handler=${this.onClick.bind(this)}></x-y>"),

    // allows a binding that is not one call
    inClass('<button @click="a${this.onClick.bind(this)}"></button>'),
    inClass("<button @click=${this.ok ? this.a.bind(this) : this.b}></button>"),

    // ignores templates outside a class and non-html templates
    `${LIT}html\`<button @click=\${this.onClick.bind(this)}></button>\`;`,
    `${LIT}class A extends LitElement { render() { return other\`<b @click=\${this.go.bind(this)}></b>\`; } }`,
  ],
  invalid: [
    // rejects a bind to this, highlighting the call, and fixes it
    {
      code: highlightCode,
      output: inClass("<button @click=${this.#onClick}></button>"),
      errors: [
        {
          messageId: "bind",
          data: { event: "click", method: "this.#onClick" },
          ...spanOf(highlightCode, "this.#onClick.bind(this)"),
        },
      ],
    },
    {
      code: inClass("<input @input=${this.onInput.bind(this)} />"),
      output: inClass("<input @input=${this.onInput} />"),
      errors: [{ messageId: "bind", data: { event: "input", method: "this.onInput" } }],
    },

    // rejects a quoted binding
    {
      code: inClass('<button @click="${this.onClick.bind(this)}"></button>'),
      output: inClass('<button @click="${this.onClick}"></button>'),
      errors: [{ messageId: "bind" }],
    },

    // reports a bind of this with extra arguments without a fix
    {
      code: inClass("<button @click=${this.onClick.bind(this, 1)}></button>"),
      output: null,
      errors: [{ messageId: "bindArguments", data: { event: "click", method: "this.onClick" } }],
    },

    // reports a bind to another this, or none, without a fix
    {
      code: inClass("<button @click=${this.onClick.bind(other)}></button>"),
      output: null,
      errors: [{ messageId: "bindReceiver", data: { event: "click", method: "this.onClick" } }],
    },
    {
      code: inClass("<button @click=${this.onClick.bind(other, 1)}></button>"),
      output: null,
      errors: [{ messageId: "bindReceiver" }],
    },
    {
      code: inClass("<button @click=${this.onClick.bind()}></button>"),
      output: null,
      errors: [{ messageId: "bindReceiver" }],
    },

    // reports each bind on an element, fixing only the plain ones
    {
      code: inClass("<button @click=${this.a.bind(this)} @focus=${this.b.bind(this, 1)}></button>"),
      output: inClass("<button @click=${this.a} @focus=${this.b.bind(this, 1)}></button>"),
      errors: [{ messageId: "bind" }, { messageId: "bindArguments" }],
    },
  ],
});
