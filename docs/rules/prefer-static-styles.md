# lit-robust/prefer-static-styles

📝 Enforce `static styles` over `<style>` elements in templates.

💼 This rule is enabled in the 🧩 `core` [config](https://github.com/cunarist/eslint-plugin-lit-robust#configs-and-rules).

<!-- end auto-generated rule header -->

## Rule Details

Use `static styles` with Lit's `css` tag for shared component CSS.
Lit evaluates these styles once per class and applies them to each
instance's shadow root. See [Lit styles](https://lit.dev/docs/components/styles/).

This rule reports the opening `<style>` tag in Lit's `html` and `svg`
templates. It allows `style=` bindings and direct element styling.
Stylesheets installed through DOM APIs fall outside the template check.
For component CSS, prefer `static styles` over inserting a node with
`document.createElement("style")` or installing a constructed stylesheet
through `adoptedStyleSheets`.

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

## When Not To Use It

If a component renders without a shadow root, `static styles` does not apply
and a `<style>` element may be the only way to scope its rules.
