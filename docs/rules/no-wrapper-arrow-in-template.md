# lit-robust/no-wrapper-arrow-in-template

📝 Disallow arrow functions in event bindings that only forward to a method.

💼 This rule is enabled in the 🔒 `strict` [config](https://github.com/cunarist/eslint-plugin-lit-robust#configs-and-rules).

🔧 This rule is automatically fixable by the [`--fix` CLI option](https://eslint.org/docs/latest/user-guide/command-line-interface#--fix).

<!-- end auto-generated rule header -->

## Rule Details

Lit calls a declarative event listener with `this` set to the host element. In
lit-html this is the `host` render option, which `LitElement` sets to the
component, so `@click=${this.onClick}` already runs `onClick` with the right
`this`.

An arrow that only forwards to a method on `this` adds nothing to that. It
creates a new closure on every render, so Lit sees a different listener each
time and removes and re-adds it.

This rule reports an event binding whose value is an arrow that only calls a
method on `this`, either with its single parameter passed as the only argument
or with no parameters and no arguments. It does not report arrows that add or reorder arguments, call
something other than `this`, use `await`, or do more than one thing.

Examples of **incorrect** code for this rule:

```ts
class A extends LitElement {
  render() {
    return html`
      <button @click=${() => this.#onClick()}></button>
      <input @input=${(event) => this.#handle(event)} />
    `;
  }
}
```

Examples of **correct** code for this rule:

```ts
class A extends LitElement {
  render() {
    return html`
      <button @click=${this.#onClick}></button>
      <input @input=${this.#handle} />
      <button @click=${() => this.select(item)}></button>
    `;
  }
}
```

Only the wrapper that passes the event on, such as `(e) => this.m(e)`, is
fixed, by replacing the arrow with the method reference. A wrapper with no
parameters, such as `() => this.toggle()`, is reported without a fix. Binding
`this.toggle` directly would make Lit pass the event as its first argument,
so a method like `toggle(force?: boolean)` would receive a truthy `force`.
Check the method's parameters, then bind it by hand.

## When Not To Use It

Turn it off if a listener must not receive the event object. A wrapper with no
parameters hides the event from the method, while the bound method receives it.
