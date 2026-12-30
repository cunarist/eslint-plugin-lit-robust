# eslint-plugin-lit-robust

Your Lit component type-checks, the build is green, and the list still won't
re-render. No error, no warning, just a stale screen.

`lit-robust` catches the [Lit](https://lit.dev) bugs your compiler can't see,
at lint time instead of in a bug report. Runs on [ESLint](https://eslint.org)
and [Oxlint](https://oxc.rs/docs/guide/usage/linter).

```ts
class TodoList extends LitElement {
  @property({ type: Array })
  accessor items: string[] = [];

  add(item: string): void {
    // ❌ no-array-mutation-without-reassign: same array, so Lit sees no change
    // this.items.push(item);

    // ✅ a new array, so Lit re-renders
    this.items = [...this.items, item];
  }
}
```

A few more quiet ones it spots:

- An `async render()` that paints "[object Promise]" instead of your template
  ([`no-async-render`](docs/rules/no-async-render.md)).
- A listener or observer started in `connectedCallback` that a tangled
  `disconnectedCallback` forgets to release, leaking on every re-attach
  ([`lifecycle-allowlist`](docs/rules/lifecycle-allowlist.md),
  [`paired-lifecycle`](docs/rules/paired-lifecycle.md)).
- A class field that quietly un-reacts a reactive property
  ([`no-classfield-shadowing`](docs/rules/no-classfield-shadowing.md)).
- A write in `updated()` that renders every change twice
  ([`no-property-change-in-updated`](docs/rules/no-property-change-in-updated.md)).
- An unclosed tag that swallows its siblings, or CSS the browser silently drops
  ([`no-invalid-tagged-template`](docs/rules/no-invalid-tagged-template.md)).

## Install

```sh
# ESLint 9+
vp add -D eslint eslint-plugin-lit-robust typescript-eslint jiti
# Oxlint, through Vite+
vp add -D vite-plus eslint-plugin-lit-robust
```

Requires Node.js 22.18+, and `lit` installed where the linted code is.

## Usage

The package exports the plugin. Its flat configs are at
`plugin.configs`; combine as many as you want.

```ts
// ESLint 9+: eslint.config.ts (needs jiti)
import plugin from "eslint-plugin-lit-robust";
import { parser } from "typescript-eslint";
const ts = { files: ["**/*.ts"], languageOptions: { parser } };
export default [ts, plugin.configs.core, plugin.configs.strict];
```

```ts
// Oxlint, through Vite+: vite.config.ts
import plugin from "eslint-plugin-lit-robust";
import { defineConfig } from "vite-plus";
const rules = { ...plugin.configs.core.rules, ...plugin.configs.strict.rules };
export default defineConfig({
  lint: { jsPlugins: ["eslint-plugin-lit-robust"], rules },
});
```

Oxlint plugins carry no configs, so spread a config's `rules` instead. Every
rule is set to `"error"`; to turn one off, set it after the config, e.g.
`"lit-robust/no-timers": "off"`.

The `typed` rules ask TypeScript, which the plugin brings along, so your own
TypeScript version does not matter. Under Oxlint, load
`"eslint-plugin-lit-robust/typed"` in `jsPlugins` instead of
`"eslint-plugin-lit-robust"` when you turn them on, `all` included. It is the
same plugin, started early enough for TypeScript to run beside Oxlint. ESLint
needs no change.

The rules assume standard decorators, not `experimentalDecorators`. All others
use no type information: they follow imports into other files and packages to tell
Lit's `LitElement` and `html` from look-alikes, and stay silent when they cannot
tell.

## Configs and rules

| Config                | What it enforces                                                                             |
| :-------------------- | :------------------------------------------------------------------------------------------- |
| `core`                | Lit code that does not do what it looks like it does. Start here.                            |
| `strict`              | Stricter Lit style: decorators, a directive allowlist, tag and event maps, no manual update. |
| `dom-ref`             | Reach the DOM through a `createRef` ref, nothing else.                                       |
| `reactive-controller` | Anything with a lifetime (timers, listeners, `fetch`) belongs in a controller.               |
| `naming`              | What elements, controllers, attributes, and events are called.                               |
| `typed`               | Templates that match TypeScript's types, with nothing left unchecked in silence.             |
| `all`                 | Every rule, including ones added later.                                                      |

Each rule belongs to exactly one config besides `all`, and links to its docs with
incorrect and correct examples. Only
[`no-invalid-tagged-template`](docs/rules/no-invalid-tagged-template.md) and
[`no-unknown-attribute`](docs/rules/no-unknown-attribute.md) take an option.

<!-- prettier-ignore-start -->
<!-- begin auto-generated rules list -->

💼 [Configurations](https://github.com/cunarist/eslint-plugin-lit-robust#configs-and-rules) enabled in.\
🧩 Set in the `core` [configuration](https://github.com/cunarist/eslint-plugin-lit-robust#configs-and-rules).\
🔗 Set in the `dom-ref` [configuration](https://github.com/cunarist/eslint-plugin-lit-robust#configs-and-rules).\
🔤 Set in the `naming` [configuration](https://github.com/cunarist/eslint-plugin-lit-robust#configs-and-rules).\
🔄 Set in the `reactive-controller` [configuration](https://github.com/cunarist/eslint-plugin-lit-robust#configs-and-rules).\
🔒 Set in the `strict` [configuration](https://github.com/cunarist/eslint-plugin-lit-robust#configs-and-rules).\
🧬 Set in the `typed` [configuration](https://github.com/cunarist/eslint-plugin-lit-robust#configs-and-rules).\
🔧 Automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/user-guide/command-line-interface#--fix).\
💡 Manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

| Name                                                                                           | Description                                                                                                | 💼 | 🔧 | 💡 |
| :--------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------- | :- | :- | :- |
| [attribute-names](docs/rules/attribute-names.md)                                               | Require an explicit `attribute` option on camelCase reactive properties                                    | 🔤 |    | 💡 |
| [attribute-value-entities](docs/rules/attribute-value-entities.md)                             | Require HTML entities for `&`, `<`, `>`, and `"` in template attribute values                              | 🧩 | 🔧 | 💡 |
| [binding-positions](docs/rules/binding-positions.md)                                           | Disallow bindings in tag names, closing tags, and attribute names                                          | 🧩 |    |    |
| [composed-requires-bubbles](docs/rules/composed-requires-bubbles.md)                           | Require `bubbles: true` on events constructed with `composed: true`                                        | 🧩 |    | 💡 |
| [directive-allowlist](docs/rules/directive-allowlist.md)                                       | Disallow Lit directive imports other than `ref` and `repeat`                                               | 🔒 |    |    |
| [event-name-case](docs/rules/event-name-case.md)                                               | Require kebab-case names for events created with `new CustomEvent()` or `new Event()`                      | 🔤 |    | 💡 |
| [host-constructor](docs/rules/host-constructor.md)                                             | Require a reactive controller constructor to be exactly `constructor(host: ReactiveControllerHost)`        | 🔄 |    | 💡 |
| [lifecycle-allowlist](docs/rules/lifecycle-allowlist.md)                                       | Disallow Lit component lifecycle overrides other than `styles` and `render`                                | 🔄 |    |    |
| [lifecycle-super](docs/rules/lifecycle-super.md)                                               | Require Lit lifecycle overrides to call their `super` implementation                                       | 🧩 |    | 💡 |
| [no-array-mutation-without-reassign](docs/rules/no-array-mutation-without-reassign.md)         | Disallow mutating array methods on reactive properties                                                     | 🧩 |    | 💡 |
| [no-async-lifecycle](docs/rules/no-async-lifecycle.md)                                         | Disallow `async` Lit lifecycle hooks                                                                       | 🧩 |    |    |
| [no-async-render](docs/rules/no-async-render.md)                                               | Disallow an `async` `render()` on Lit components                                                           | 🧩 |    |    |
| [no-attribute-property-binding-conflict](docs/rules/no-attribute-property-binding-conflict.md) | Disallow binding one name as both an attribute and a property on an element                                | 🧩 |    | 💡 |
| [no-bind-in-template](docs/rules/no-bind-in-template.md)                                       | Disallow `.bind` calls in event bindings                                                                   | 🔒 | 🔧 |    |
| [no-boolean-property-default-true](docs/rules/no-boolean-property-default-true.md)             | Disallow a `type: Boolean` reactive property whose default is not literal `false`                          | 🔒 |    | 💡 |
| [no-camelcase-attribute](docs/rules/no-camelcase-attribute.md)                                 | Disallow uppercase letters and underscores in `html` template attribute names                              | 🔤 |    | 💡 |
| [no-classfield-shadowing](docs/rules/no-classfield-shadowing.md)                               | Disallow class fields that shadow reactive properties                                                      | 🧩 |    | 💡 |
| [no-component-disposables](docs/rules/no-component-disposables.md)                             | Disallow creating disposable resources and listeners inside a Lit component                                | 🔄 |    |    |
| [no-context-mutation-by-consumer](docs/rules/no-context-mutation-by-consumer.md)               | Disallow assigning to fields declared with `@consume`                                                      | 🧩 |    |    |
| [no-dispatch-in-render](docs/rules/no-dispatch-in-render.md)                                   | Disallow dispatching events from `render()`                                                                | 🧩 |    |    |
| [no-dom-query](docs/rules/no-dom-query.md)                                                     | Disallow `querySelector` and `querySelectorAll` inside a Lit component                                     | 🔗 |    |    |
| [no-duplicate-context-provider](docs/rules/no-duplicate-context-provider.md)                   | Disallow providing the same context twice from one class                                                   | 🧩 |    |    |
| [no-duplicate-property-declaration](docs/rules/no-duplicate-property-declaration.md)           | Disallow declaring a reactive property both by decorator and in `static properties`                        | 🧩 |    |    |
| [no-duplicate-slot-names](docs/rules/no-duplicate-slot-names.md)                               | Disallow two slots with the same name in one template                                                      | 🧩 |    |    |
| [no-duplicate-tag-registration](docs/rules/no-duplicate-tag-registration.md)                   | Disallow registering the same custom element tag twice in one file                                         | 🧩 |    |    |
| [no-duplicate-template-bindings](docs/rules/no-duplicate-template-bindings.md)                 | Disallow binding the same attribute, property, or event twice on one element                               | 🧩 |    | 💡 |
| [no-event-target-subclass](docs/rules/no-event-target-subclass.md)                             | Disallow classes that extend `EventTarget`                                                                 | 🔒 |    |    |
| [no-fetch-in-component](docs/rules/no-fetch-in-component.md)                                   | Disallow calling `fetch` inside a Lit component                                                            | 🔄 |    |    |
| [no-index-as-repeat-key](docs/rules/no-index-as-repeat-key.md)                                 | Disallow `repeat` key functions that return the item index                                                 | 🧩 |    |    |
| [no-inline-event-attribute](docs/rules/no-inline-event-attribute.md)                           | Disallow inline event handler attributes in templates                                                      | 🧩 |    | 💡 |
| [no-inner-html-assignment](docs/rules/no-inner-html-assignment.md)                             | Disallow assigning to `innerHTML` or `outerHTML`                                                           | 🧩 |    |    |
| [no-invalid-escape-sequences](docs/rules/no-invalid-escape-sequences.md)                       | Disallow malformed `\x` and `\u` escapes in templates                                                      | 🧩 |    | 💡 |
| [no-invalid-tagged-template](docs/rules/no-invalid-tagged-template.md)                         | Disallow Lit template markup and CSS that do not parse, and unknown CSS names                              | 🧩 |    | 💡 |
| [no-jsx-attribute-names](docs/rules/no-jsx-attribute-names.md)                                 | Disallow the JSX attribute names `className` and `htmlFor` in templates                                    | 🧩 |    | 💡 |
| [no-legacy-imports](docs/rules/no-legacy-imports.md)                                           | Disallow Lit 1 module paths and the names Lit 2 removed                                                    | 🧩 |    | 💡 |
| [no-legacy-template-syntax](docs/rules/no-legacy-template-syntax.md)                           | Disallow Polymer-style `[[...]]` and `{{...}}` bindings in templates                                       | 🧩 |    |    |
| [no-light-dom](docs/rules/no-light-dom.md)                                                     | Disallow `createRenderRoot()` returning `this` in a Lit component                                          | 🔒 |    |    |
| [no-manual-update](docs/rules/no-manual-update.md)                                             | Disallow a Lit component scheduling its own updates                                                        | 🔒 |    |    |
| [no-mismatched-binding](docs/rules/no-mismatched-binding.md)                                   | Disallow template bindings whose value has the wrong type                                                  | 🧬 |    | 💡 |
| [no-mismatched-property-type](docs/rules/no-mismatched-property-type.md)                       | Disallow a property `type` option that disagrees with the declared type                                    | 🧬 |    |    |
| [no-multiple-default-slots](docs/rules/no-multiple-default-slots.md)                           | Disallow more than one default `<slot>` in a template                                                      | 🧩 |    |    |
| [no-native-attributes](docs/rules/no-native-attributes.md)                                     | Disallow reactive properties named after global HTML attributes                                            | 🧩 |    |    |
| [no-nullable-attribute-binding](docs/rules/no-nullable-attribute-binding.md)                   | Disallow `null` and `undefined` in attribute bindings                                                      | 🧬 |    | 💡 |
| [no-partial-property-binding](docs/rules/no-partial-property-binding.md)                       | Disallow property, event, and boolean bindings that are not the whole attribute value                      | 🧩 |    |    |
| [no-private-properties](docs/rules/no-private-properties.md)                                   | Disallow declaring a private field as a public reactive property                                           | 🧩 |    |    |
| [no-property-assignment-in-constructor](docs/rules/no-property-assignment-in-constructor.md)   | Disallow assigning a reactive property in the constructor                                                  | 🔒 |    |    |
| [no-property-change-in-updated](docs/rules/no-property-change-in-updated.md)                   | Disallow changing a reactive property in `updated()` or `firstUpdated()`                                   | 🧩 |    |    |
| [no-property-change-update](docs/rules/no-property-change-update.md)                           | Disallow changing a reactive property in `update()`                                                        | 🧩 |    |    |
| [no-property-named-like-lifecycle](docs/rules/no-property-named-like-lifecycle.md)             | Disallow fields and reactive properties named after Lit lifecycle members                                  | 🧩 |    |    |
| [no-query-decorators](docs/rules/no-query-decorators.md)                                       | Disallow the Lit `@query` decorators and their imports                                                     | 🔗 |    |    |
| [no-render-root-escape](docs/rules/no-render-root-escape.md)                                   | Disallow a Lit component's render root escaping the component                                              | 🔗 |    |    |
| [no-request-update-in-updated](docs/rules/no-request-update-in-updated.md)                     | Disallow calling `requestUpdate()` in `updated()` or `firstUpdated()`                                      | 🧩 |    |    |
| [no-script-in-template](docs/rules/no-script-in-template.md)                                   | Disallow `<script>` elements in templates                                                                  | 🧩 |    |    |
| [no-self-closing-non-void](docs/rules/no-self-closing-non-void.md)                             | Disallow self-closing syntax on non-void HTML elements in templates                                        | 🧩 |    | 💡 |
| [no-string-context-key](docs/rules/no-string-context-key.md)                                   | Disallow a string literal as a `createContext()` key                                                       | 🔒 |    | 💡 |
| [no-this-assign-in-render](docs/rules/no-this-assign-in-render.md)                             | Disallow assigning to `this` or its members inside `render()`                                              | 🧩 |    |    |
| [no-this-in-static-styles](docs/rules/no-this-in-static-styles.md)                             | Disallow `this` inside `static styles`                                                                     | 🧩 |    |    |
| [no-timers](docs/rules/no-timers.md)                                                           | Disallow `setTimeout`, `setInterval`, `requestAnimationFrame`, and `queueMicrotask` inside a Lit component | 🔄 |    |    |
| [no-uncheckable-binding](docs/rules/no-uncheckable-binding.md)                                 | Disallow template bindings that cannot be type-checked                                                     | 🧬 |    |    |
| [no-unknown-attribute](docs/rules/no-unknown-attribute.md)                                     | Disallow attributes the element does not have                                                              | 🧬 |    |    |
| [no-unknown-event](docs/rules/no-unknown-event.md)                                             | Disallow event bindings to events that nothing declares                                                    | 🧬 |    |    |
| [no-unknown-property](docs/rules/no-unknown-property.md)                                       | Disallow property bindings to properties the element does not have                                         | 🧬 |    |    |
| [no-unknown-slot](docs/rules/no-unknown-slot.md)                                               | Disallow slot names that the parent element does not document                                              | 🧬 |    |    |
| [no-unknown-tag](docs/rules/no-unknown-tag.md)                                                 | Disallow elements in templates that no tag name map declares                                               | 🧬 |    |    |
| [no-unsafe-css](docs/rules/no-unsafe-css.md)                                                   | Disallow `unsafeCSS` from Lit                                                                              | 🧩 |    |    |
| [no-unsafe-html](docs/rules/no-unsafe-html.md)                                                 | Disallow the `unsafeHTML` and `unsafeSVG` directives                                                       | 🧩 |    |    |
| [no-update-complete](docs/rules/no-update-complete.md)                                         | Disallow accessing `updateComplete`                                                                        | 🔒 |    |    |
| [no-useless-template-literals](docs/rules/no-useless-template-literals.md)                     | Disallow an `html` template that holds only a single binding                                               | 🧩 |    | 💡 |
| [no-value-attribute](docs/rules/no-value-attribute.md)                                         | Disallow a bound `value` attribute on a form control                                                       | 🧩 |    | 💡 |
| [no-wrapper-arrow-in-template](docs/rules/no-wrapper-arrow-in-template.md)                     | Disallow arrow functions in event bindings that only forward to a method                                   | 🔒 | 🔧 |    |
| [paired-lifecycle](docs/rules/paired-lifecycle.md)                                             | Require a reactive controller to define both `hostConnected` and `hostDisconnected`, or neither            | 🔄 |    |    |
| [prefer-context-decorators](docs/rules/prefer-context-decorators.md)                           | Enforce `@provide` and `@consume` over constructing `ContextProvider` or `ContextConsumer`                 | 🔒 |    |    |
| [prefer-create-ref](docs/rules/prefer-create-ref.md)                                           | Enforce `createRef` over a `ref` callback that only stashes the element                                    | 🔗 |    |    |
| [prefer-decorators](docs/rules/prefer-decorators.md)                                           | Enforce `@property` and `@state` decorators over `static properties`                                       | 🔒 |    |    |
| [prefer-static-styles](docs/rules/prefer-static-styles.md)                                     | Enforce declarative stylesheets in Lit templates and scripts                                               | 🧩 |    |    |
| [require-accessor-with-decorators](docs/rules/require-accessor-with-decorators.md)             | Require `accessor` on fields decorated with `@property` or `@state`                                        | 🧩 |    | 💡 |
| [require-context-type](docs/rules/require-context-type.md)                                     | Require an explicit type argument on `createContext()`                                                     | 🧩 |    |    |
| [require-controller-suffix](docs/rules/require-controller-suffix.md)                           | Require reactive controller class names to end in `Controller`                                             | 🔤 |    |    |
| [require-custom-element-registration](docs/rules/require-custom-element-registration.md)       | Require every Lit component in a file to be registered as a custom element                                 | 🔒 |    |    |
| [require-dashed-tag](docs/rules/require-dashed-tag.md)                                         | Require custom element names that the registry accepts                                                     | 🧩 |    |    |
| [require-direct-registration-import](docs/rules/require-direct-registration-import.md)         | Require importing the module that registers each custom element a template uses                            | 🧩 |    |    |
| [require-dispatch-on-this](docs/rules/require-dispatch-on-this.md)                             | Require a component's events to be dispatched on the component itself                                      | 🧩 |    | 💡 |
| [require-element-suffix](docs/rules/require-element-suffix.md)                                 | Require registered component class names to end in `Element`                                               | 🔤 |    |    |
| [require-event-in-event-map](docs/rules/require-event-in-event-map.md)                         | Require an `HTMLElementEventMap` entry for every event a Lit component constructs                          | 🔒 |    | 💡 |
| [require-property-type](docs/rules/require-property-type.md)                                   | Require a `type` on every `@property` that has an attribute                                                | 🧩 |    |    |
| [require-repeat-key](docs/rules/require-repeat-key.md)                                         | Require a key function in `repeat()`                                                                       | 🧩 |    |    |
| [require-scalar-reflect](docs/rules/require-scalar-reflect.md)                                 | Require reflected properties to declare a scalar type                                                      | 🧩 |    |    |
| [require-tag-name-map](docs/rules/require-tag-name-map.md)                                     | Require an `HTMLElementTagNameMap` entry for every `@customElement` registration                           | 🔒 |    | 💡 |
| [require-tag-prefix](docs/rules/require-tag-prefix.md)                                         | Require a namespace prefix in custom element names                                                         | 🔤 |    |    |
| [self-registration](docs/rules/self-registration.md)                                           | Require a reactive controller to call `host.addController(this)` in its constructor                        | 🔄 |    | 💡 |
| [simple-template-expressions](docs/rules/simple-template-expressions.md)                       | Enforce plain names and member chains as template bindings                                                 | 🧩 |    |    |
| [svg-template-for-svg-content](docs/rules/svg-template-for-svg-content.md)                     | Require SVG-only elements to sit in an `svg` template or an `<svg>` element                                | 🧩 |    |    |
| [tag-matches-class-name](docs/rules/tag-matches-class-name.md)                                 | Require a `@customElement` tag to name its class                                                           | 🔤 |    |    |
| [value-after-constraints](docs/rules/value-after-constraints.md)                               | Enforce setting `value` after every validity constraint attribute                                          | 🧩 |    |    |

<!-- end auto-generated rules list -->
<!-- prettier-ignore-end -->

License: MIT.
