# lit-robust/no-unknown-tag

📝 Disallow elements in templates that no tag name map declares.

💼 This rule is enabled in the 🧬 `typed` [config](https://github.com/cunarist/eslint-plugin-lit-robust#configs-and-rules).

<!-- end auto-generated rule header -->

## Rule Details

An element nobody defined renders as an empty box: no error, no warning, and its
bindings go nowhere. The usual causes are a typo and a component that was renamed
or never imported into the project. This rule asks TypeScript, so it knows every
element your project and its packages declare.

- HTML tags are looked up in `HTMLElementTagNameMap`, which is where a custom
  element declares itself, SVG tags in `SVGElementTagNameMap`, and MathML tags in
  `MathMLElementTagNameMap`. An `svg` template and the inside of `<svg>` are SVG,
  and the inside of `<foreignObject>` is HTML again.
- A tag that is a binding, as static `html` allows, is reported by
  [`no-uncheckable-binding`](no-uncheckable-binding.md) instead.
- Whether the file imports the element's module is the subject of
  [`require-direct-registration-import`](require-direct-registration-import.md).

This rule uses type information. Under Oxlint, load
`eslint-plugin-lit-robust/typed` in `jsPlugins`.

Examples of **incorrect** code for this rule:

```ts
import { html } from "lit";

const view = html`<user-crad></user-crad>`;
```

Examples of **correct** code for this rule:

```ts
import { html, LitElement } from "lit";

class UserCard extends LitElement {}

declare global {
  interface HTMLElementTagNameMap {
    "user-card": UserCard;
  }
}

const view = html`<user-card></user-card>`;
```

## When Not To Use It

If your templates use custom elements that come without type declarations and you
cannot declare them yourself, you can turn this rule off.
