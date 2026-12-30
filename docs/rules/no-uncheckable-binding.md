# lit-robust/no-uncheckable-binding

📝 Disallow template bindings that cannot be type-checked.

💼 This rule is enabled in the 🧬 `typed` [config](https://github.com/cunarist/eslint-plugin-lit-robust#configs-and-rules).

<!-- end auto-generated rule header -->

## Rule Details

The rules of the `typed` config can only judge what TypeScript can see. When it
can't see something, they stay silent rather than guess, and a clean run would
look the same as a checked one. This rule reports every such place with its
reason, so a clean run means everything was checked.

It reports a whole file once when:

- no `tsconfig.json` includes it;
- it is not a TypeScript file;
- it starts with `@ts-nocheck`;
- TypeScript could not start. Under Oxlint, load
  `eslint-plugin-lit-robust/typed` in `jsPlugins`.

It reports a single place when:

- the tag name is a binding, as static `html` allows;
- the type of an element is `any`, often because its module is not installed;
- the HTML parser leaves the binding out of the document;
- the source of an element does not settle whether it has an attribute, such as
  one whose `@property` options are computed;
- nothing declares an event, but an element in the file comes from a package that
  documents no events at all.

Examples of **incorrect** code for this rule:

```ts
import { html, literal } from "lit/static-html.js";

const tag = literal`button`;
const view = html`<${tag} ?disabled=${true}></${tag}>`;
```

Examples of **correct** code for this rule:

```ts
import { html } from "lit";

const view = html`<button ?disabled=${true}></button>`;
```

## When Not To Use It

If you accept that some templates go unchecked, such as in a project that is
still moving to TypeScript, you can turn this rule off.
