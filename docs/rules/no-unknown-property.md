# lit-robust/no-unknown-property

📝 Disallow property bindings to properties the element does not have.

💼 This rule is enabled in the 🧬 `typed` [config](https://github.com/cunarist/eslint-plugin-lit-robust#configs-and-rules).

<!-- end auto-generated rule header -->

## Rule Details

A `.prop=` binding sets a property on the element object, and JavaScript lets you
set any name. With a typo the value lands on a property nothing reads, without an
error or a warning. This rule asks TypeScript whether the type of the element has
the property, on custom elements and on the browser's own.

- The message is TypeScript's, with the close name it suggests.
- An index signature on the element allows every name.
- Whether the value fits the property is not this rule's subject.
- An element that is unknown or `any` belongs to
  [`no-unknown-tag`](no-unknown-tag.md) or
  [`no-uncheckable-binding`](no-uncheckable-binding.md).

This rule uses type information. Under Oxlint, load
`eslint-plugin-lit-robust/typed` in `jsPlugins`.

Examples of **incorrect** code for this rule:

```ts
import { html } from "lit";

const view = html`<input .valeu=${"Ada"} />`;
```

Examples of **correct** code for this rule:

```ts
import { html } from "lit";

const view = html`<input .value=${"Ada"} />`;
```

## When Not To Use It

If your templates set properties on elements whose types leave them out, and you
cannot correct those types, you can turn this rule off.
