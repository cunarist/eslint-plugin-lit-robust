# lit-robust/no-unknown-slot

📝 Disallow slot names that the parent element does not document.

💼 This rule is enabled in the 🧬 `typed` [config](https://github.com/cunarist/eslint-plugin-lit-robust#configs-and-rules).

<!-- end auto-generated rule header -->

## Rule Details

A child whose `slot` matches no `<slot>` of its parent is not rendered, without
any error. This rule checks the `slot` of a direct child of a custom element
against the slots the element documents.

- Slots are documented by `@slot name - description` in the JSDoc of the class
  and its base classes, or in the custom elements manifest of its package.
  `@slot - description` documents the default slot.
- An element that documents no slots is left alone.
- Only a parent written in the same template counts.
- A bound `slot=${name}` is checked when TypeScript types `name` as string
  literals.

This rule uses type information. Under Oxlint, load
`eslint-plugin-lit-robust/typed` in `jsPlugins`.

Examples of **incorrect** code for this rule:

```ts
import { html, LitElement } from "lit";

/** @slot header - The title. */
class UserCard extends LitElement {}

declare global {
  interface HTMLElementTagNameMap {
    "user-card": UserCard;
  }
}

const view = html`<user-card><h2 slot="heading">Ada</h2></user-card>`;
```

Examples of **correct** code for this rule:

```ts
import { html, LitElement } from "lit";

/** @slot header - The title. */
class UserCard extends LitElement {}

declare global {
  interface HTMLElementTagNameMap {
    "user-card": UserCard;
  }
}

const view = html`<user-card><h2 slot="header">Ada</h2></user-card>`;
```

## When Not To Use It

If your elements render slots their documentation does not list.
