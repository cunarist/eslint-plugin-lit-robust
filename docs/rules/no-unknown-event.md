# lit-robust/no-unknown-event

📝 Disallow event bindings to events that nothing declares.

💼 This rule is enabled in the 🧬 `typed` [config](https://github.com/cunarist/eslint-plugin-lit-robust#configs-and-rules).

<!-- end auto-generated rule header -->

## Rule Details

A listener for an event that is never fired just never runs. This rule reports an
`@event=` binding when nothing in your project or its packages declares an event of
that name, which is most often a typo or an event whose type was never declared.

An event counts as declared when any of these names it:

- `HTMLElementEventMap`, `GlobalEventHandlersEventMap` or another event map of the
  DOM types, which your code and your packages can add to;
- an `addEventListener` overload of an element;
- `@fires`, `@event` or `@emits` in the JSDoc of an element's class;
- the custom elements manifest of the element's package.

What it leaves alone:

- An event declared for one element is accepted on every element. Events bubble,
  and the element that fires one can come from a slot or another template, so the
  rule does not claim that a known event cannot arrive.
- When the file uses an element from a package that documents no events at all, an
  undeclared event goes to
  [`no-uncheckable-binding`](no-uncheckable-binding.md) instead.
- Dispatching an event does not declare it. Declare the event so that its
  listeners get a type.

This rule uses type information. Under Oxlint, load
`eslint-plugin-lit-robust/typed` in `jsPlugins`.

Examples of **incorrect** code for this rule:

```ts
import { html } from "lit";

const view = html`<button @clcik=${() => {}}></button>`;
```

Examples of **correct** code for this rule:

```ts
import { html } from "lit";

declare global {
  interface HTMLElementEventMap {
    "user-saved": CustomEvent<string>;
  }
}

const view = html`<form @submit=${() => {}} @user-saved=${() => {}}></form>`;
```

## When Not To Use It

If you listen to events that you cannot declare, such as ones whose names come from
a server, you can turn this rule off.
