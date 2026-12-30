# lit-robust/no-mismatched-binding

📝 Disallow template bindings whose value has the wrong type.

💼 This rule is enabled in the 🧬 `typed` [config](https://github.com/cunarist/eslint-plugin-lit-robust#configs-and-rules).

💡 This rule is manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

<!-- end auto-generated rule header -->

## Rule Details

Lit writes whatever a binding holds into the DOM and never checks it, and
TypeScript does not look into templates. A value of the wrong type shows up as
`[object Object]`, as a button that stays disabled, or as a listener that never
runs. This rule checks each value for what Lit does with it.

- `.prop=${value}` is checked as the assignment `element.prop = value`, with
  TypeScript's own message. Literals stay literals and a setter's type counts.
- `?attr=${value}` takes any value, since Lit tests whether it is truthy. A value
  that is always truthy, such as a function, is reported. So is a `string`, since
  `"false"` turns the attribute on. An optional object such as `User | null` is
  fine.
- `attr=${value}` on an element of the browser's own needs a value with a text of
  its own, such as a string, a number or a `URL`. Other objects, functions and
  lists are reported. An attribute that HTML defines as boolean, such as
  `disabled`, is on whatever the value, so anything but a literal text is
  reported there. `aria-expanded=${true}` is fine.
- An attribute of the browser's own that takes one word of a closed list, such as
  `type` on `<input>`, is reported for any other word, `attr="text"` included. See
  [Words](#words).
- An attribute that sets a property of a custom element, `attr="text"` included,
  is checked as what its converter makes of the text, assigned to the property.
  See [Converters](#converters).
- `@event=${value}` takes a function, an object with `handleEvent`, `null` or
  `undefined`. The listener must accept the event type that the element's event
  map declares.
- `<p ${value}>` takes only a directive.
- A directive counts as what its `render` returns, and `nothing` in a property
  binding as `undefined`. A directive whose `update` asks for another kind of
  part, such as `ref()` in a child, is reported.

A property the element lacks is not reported here. What has no known type is
reported by [`no-uncheckable-binding`](no-uncheckable-binding.md), and `null` or
`undefined` in an attribute by
[`no-nullable-attribute-binding`](no-nullable-attribute-binding.md).

This rule uses type information. Under Oxlint, load
`eslint-plugin-lit-robust/typed` in `jsPlugins`.

Examples of **incorrect** code for this rule:

```ts
import { html } from "lit";

const user = { name: "Ada" };
const isBusy: boolean = false;
const save = (event: KeyboardEvent): void => {};

const view = html`
  <input .value=${user} title=${user} />
  <button disabled=${isBusy} @click=${save}></button>
  <input type="txet" />
`;
```

Examples of **correct** code for this rule:

```ts
import { html } from "lit";

const user = { name: "Ada" };
const isBusy: boolean = false;
const save = (event: MouseEvent): void => {};

const view = html`
  <input .value=${user.name} title=${user.name} />
  <button ?disabled=${isBusy} @click=${save}></button>
  <input type="text" />
`;
```

### Words

The lists come from
[`@markuplint/html-spec`](https://github.com/markuplint/markuplint/tree/main/packages/%40markuplint/html-spec),
which follows the HTML standard. A bound value is checked when its type is a
literal or a union of literals. A plain `string` is not reported.

- Case counts only where HTML says so, as in `type` on `<ol>`.
- An empty text always passes.
- Attributes that take more than a list are not checked, such as `target`, `rel`,
  `autocomplete` on `<input>` and `type` on `<script>`. Neither are experimental
  and deprecated ones, nor those where browsers know more words than the standard
  allows, such as `wrap` on `<textarea>`.

### Converters

A converter is judged by its TypeScript signatures alone. One that maps each text
to its own type is checked value by value:

```ts
import { html, LitElement } from "lit";
import { property } from "lit/decorators.js";

export const upperCase = {
  fromAttribute: <T extends string | null>(value: T): T extends string ? Uppercase<T> : null =>
    (value?.toUpperCase() ?? null) as T extends string ? Uppercase<T> : null,
};

export class XTip extends LitElement {
  @property({ converter: upperCase }) accessor side: "TOP" | "BOTTOM" = "TOP";
}

html`<x-tip side="bottom"></x-tip>`; // sets "BOTTOM"
html`<x-tip side="botom"></x-tip>`; // Type '"BOTOM"' is not assignable to type '"BOTTOM" | "TOP"'.
```

Such a converter has to be exported, so that TypeScript can be asked about a call
of it. Where the signatures do not say whether the result fits, as with
`(value: string | null) => string` for the property above,
[`no-uncheckable-binding`](no-uncheckable-binding.md) reports the attribute.

Without a `fromAttribute`, Lit converts by the property's `type`. With `Number`, a
text that is not a number is reported. With `Object` or `Array`, one that is not
JSON is, and with `Boolean`, `"false"` is, since any text turns it on. Everything
else sets the text itself.

## When Not To Use It

If your elements come without useful type declarations, most of what this rule
reports would be about the declarations, and you can turn it off.
