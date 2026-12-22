# lit-robust/no-bind-in-template

📝 Disallow `.bind` calls in event bindings.

💼 This rule is enabled in the 🔒 `strict` [config](https://github.com/cunarist/eslint-plugin-lit-robust#configs-and-rules).

🔧 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix).

<!-- end auto-generated rule header -->

## Rule Details

Lit calls a declarative event listener with `this` set to the host element. In
lit-html this is the `host` render option, which `LitElement` sets to the
component, so `@click=${this.onClick}` already runs `onClick` with the right
`this`.

`.bind` creates a new function on every render, so Lit sees a different
listener each time and removes and re-adds it.

This rule reports an event binding whose value is a `.bind(...)` call on a
member of `this`. Only `.bind(this)` is fixed, by dropping the call. Two other
binds are reported without a fix.

- `.bind(this, id)` also binds arguments, which dropping the call would lose.
  Use an arrow that passes them.
- `.bind(other)` and `.bind()` set a different `this` than the host Lit would
  use. If that is intended, call the method explicitly in an arrow.

Examples of **incorrect** code for this rule:

```ts
class A extends LitElement {
  render() {
    return html`<button @click=${this.onClick.bind(this)}></button>`;
  }
}
```

Examples of **correct** code for this rule:

```ts
class A extends LitElement {
  render() {
    return html`<button @click=${this.onClick}></button>`;
  }
}
```

## When Not To Use It

Turn it off if a listener must be bound to something other than the host, or
if you want a bound listener to receive fixed leading arguments.
