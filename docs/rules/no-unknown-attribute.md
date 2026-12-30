# lit-robust/no-unknown-attribute

📝 Disallow attributes the element does not have.

💼 This rule is enabled in the 🧬 `typed` [config](https://github.com/cunarist/eslint-plugin-lit-robust#configs-and-rules).

<!-- end auto-generated rule header -->

## Rule Details

An attribute an element does not have is silently ignored: the option you set does
nothing. The usual causes are a typo, an attribute that was renamed, and a property
name used where the attribute has dashes.

For a custom element, the rule reads the element's class and its base classes and
mixins, in your project and in installed packages:

- `@property` options and `static properties`, the way Lit derives attribute names
  from them. A package without TypeScript source is read from the JavaScript next to
  its types;
- `observedAttributes`, and names the class passes to `this.getAttribute` and
  `this.hasAttribute`;
- the custom elements manifest of its package, and `@attr` in the JSDoc of the class.
  Use `@attr` for an attribute that only styles read. It also covers a Lit element
  that computes `observedAttributes`, which the rule does not follow.

Everything else is checked against the browser's own attributes for that element,
including obsolete ones. `data-*` and `aria-*` always pass. No package code is ever
run.

- Names in SVG and MathML are case-sensitive. Lit sets a bound attribute exactly as
  written, so `viewbox=${...}` does nothing. A static one is corrected by the HTML
  parser.
- `.name`, `?name` or `@name` without a binding is reported, since Lit leaves it in
  the page as an attribute of that literal name.
- When the source does not settle whether an element has an attribute, it goes to
  [`no-uncheckable-binding`](no-uncheckable-binding.md) instead.

This rule uses type information. Under Oxlint, load
`eslint-plugin-lit-robust/typed` in `jsPlugins`.

Examples of **incorrect** code for this rule:

```ts
import { html } from "lit";

const view = html`<nav name="main"><a herf="/">Home</a></nav>`;
```

Examples of **correct** code for this rule:

```ts
import { html } from "lit";

const view = html`<nav aria-label="Main" data-section="top"><a href="/">Home</a></nav>`;
```

## Options

- `allow`: names and `*` patterns of attributes that any element may have, for
  libraries such as htmx.

```ts
const rules = {
  "lit-robust/no-unknown-attribute": ["error", { allow: ["hx-*"] }],
};
```

## When Not To Use It

If your elements read attributes that nothing declares and you do not want to
document them with `@attr`, you can turn this rule off.
