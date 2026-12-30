# lit-robust/no-mismatched-property-type

📝 Disallow a property `type` option that disagrees with the declared type.

💼 This rule is enabled in the 🧬 `typed` [config](https://github.com/cunarist/eslint-plugin-lit-robust#configs-and-rules).

<!-- end auto-generated rule header -->

## Rule Details

Lit converts an attribute by the `type` option of a property, never by its
TypeScript type. This rule compares what Lit's default converter gives with the
declared type, for `@property` and `static properties`.

| `type`            | The attribute becomes | The property type must allow     |
| ----------------- | --------------------- | -------------------------------- |
| `String` or none  | a string              | a string                         |
| `Number`          | a number              | a number                         |
| `Boolean`         | a boolean             | a boolean                        |
| `Object`, `Array` | parsed JSON           | something other than a primitive |

- A union passes when one of its members fits, and so does a union of string
  literals with `String`.
- `null` and `undefined` are ignored, since only a removed attribute gives them.
- `state`, `attribute: false` and a `converter` that has `fromAttribute` are
  left alone.

This rule uses type information. Under Oxlint, load
`eslint-plugin-lit-robust/typed` in `jsPlugins`.

Examples of **incorrect** code for this rule:

```ts
import { LitElement } from "lit";
import { property } from "lit/decorators.js";

class UserCard extends LitElement {
  @property() accessor age = 0;
}
```

Examples of **correct** code for this rule:

```ts
import { LitElement } from "lit";
import { property } from "lit/decorators.js";

class UserCard extends LitElement {
  @property({ type: Number }) accessor age = 0;
}
```

## When Not To Use It

If your components are only ever given properties, never attributes.
