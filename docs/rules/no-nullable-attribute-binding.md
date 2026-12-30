# lit-robust/no-nullable-attribute-binding

📝 Disallow `null` and `undefined` in attribute bindings.

💼 This rule is enabled in the 🧬 `typed` [config](https://github.com/cunarist/eslint-plugin-lit-robust#configs-and-rules).

💡 This rule is manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

<!-- end auto-generated rule header -->

## Rule Details

Lit writes `null` and `undefined` in an attribute as an empty text. The attribute
stays on the element, so `href=${undefined}` is a link to the current page, and
`src=${null}` is a broken image. Beside other text, as in `href="/users/${id}"`,
the value leaves a gap, and the result is a link to the wrong place.

- Bind `nothing`, or use `ifDefined`, to remove the attribute. The rule suggests
  the one your file already has.
- Beside other text, `nothing` removes the whole attribute, text included. To
  leave the gap on purpose, write `${id ?? ""}`.
- A directive counts as what its `render` returns.
- Property, boolean, event and child bindings take both values as they are.

This rule uses type information. Under Oxlint, load
`eslint-plugin-lit-robust/typed` in `jsPlugins`.

Examples of **incorrect** code for this rule:

```ts
import { html } from "lit";

declare const url: string | undefined;

const view = html`<a href=${url}>Home</a>`;
```

Examples of **correct** code for this rule:

```ts
import { html, nothing } from "lit";

declare const url: string | undefined;

const view = html`<a href=${url ?? nothing}>Home</a>`;
```

## When Not To Use It

If empty attributes are fine in your templates, you can turn this rule off.
