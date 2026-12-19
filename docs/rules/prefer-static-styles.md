# lit-robust/prefer-static-styles

📝 Enforce declarative stylesheets in Lit templates and scripts.

💼 This rule is enabled in the 🧩 `core` [config](https://github.com/cunarist/eslint-plugin-lit-robust#configs-and-rules).

<!-- end auto-generated rule header -->

## Rule Details

Use `static styles` with Lit's `css` tag for shared component CSS.
Lit evaluates these styles once per class and applies them to each
instance's shadow root. See [Lit styles](https://lit.dev/docs/components/styles/).

This rule reports the opening `<style>` tag in Lit's `html` and `svg`
templates. Across all linted files, it also flags direct calls to
`new CSSStyleSheet()` and `document.createElement("style")`, including
qualified browser globals such as `window.document`. Use a dedicated
`.css` file or a `<style>` element in plain HTML for shared CSS outside Lit.

The rule allows `style=` bindings and direct element styling. Its coverage
is limited to direct calls with statically written names.

Examples of **incorrect** code for this rule:

```ts
class Card extends LitElement {
  render() {
    return html`
      <div>
        <style>
          p {
            color: red;
          }
        </style>
        <p>hi</p>
      </div>
    `;
  }
}
```

For discrete states, use a class or a host attribute and define its styles
in `static styles`. For a value that varies per instance, put the CSS in
`static styles` and set a custom property on the element.

Examples of **correct** code for this rule:

```ts
class Card extends LitElement {
  static styles = css`
    :host([expanded]) {
      outline: 2px solid currentColor;
    }

    p {
      color: var(--card-color, red);
    }
  `;

  setColor(color: string) {
    this.style.setProperty("--card-color", color);
  }

  render() {
    return html`<p>hi</p>`;
  }
}
```

A direct property assignment such as `element.style.width = "12rem"` is also
allowed for a value that belongs to a single element.

These calls are also **incorrect**, including in standalone utility modules.

```ts
const sheet = new CSSStyleSheet();
const style = document.createElement("style");
```

## When Not To Use It

Disable this rule in files that intentionally create stylesheets at
runtime, such as browser test fixtures or stylesheet tooling.
