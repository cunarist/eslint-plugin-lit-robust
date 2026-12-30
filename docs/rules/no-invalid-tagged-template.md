# lit-robust/no-invalid-tagged-template

📝 Disallow Lit template markup and CSS that do not parse.

💼 This rule is enabled in the 🧩 `core` [config](https://github.com/cunarist/eslint-plugin-lit-robust#configs-and-rules).

💡 This rule is manually fixable by [editor suggestions](https://eslint.org/docs/latest/use/core-concepts#rule-suggestions).

<!-- end auto-generated rule header -->

## Rule Details

Browsers recover from broken markup and CSS without raising an error. An
unclosed element absorbs its siblings, and a bad declaration or selector is
dropped. This rule checks Lit's `html` (from `lit` and `lit/static-html.js`),
`svg`, `mathml` and `css` templates.

### Markup

- `svg` and `mathml` templates are parsed in their own namespace, `<svg>`
  inside `html` enters it, and `<foreignObject>` returns to HTML.
- An element with a start tag, no end tag and no `/>` is never closed. In HTML,
  void elements (`br`, `img`, …) and elements with optional end tags (`li`,
  `td`, `p`, …) need none. SVG and MathML have no such elements.
- Tags are named as written. The parser restores the case of SVG names as a
  browser does, so a wrong case is not reported.
- Duplicate attributes are left to
  [`no-duplicate-template-bindings`](no-duplicate-template-bindings.md).
- A stray `<` comes with a suggestion to escape it as `&lt;`.

### CSS

`css` templates and `<style>` elements are split into statements with
css-tree's tokenizer, nested rules included, and css-tree parses the pieces.
The rule reports these problems.

- Brackets that do not pair, and unterminated strings, comments and `url()`.
- Declarations that are not `name: value`.
- Bad selectors.
- Bad `@media`, `@supports` and `@layer` preludes that call no function and
  nest no parentheses. css-tree rejects valid modern syntax elsewhere.

It is accurate or silent.

- A selector, declaration or prelude holding a `${…}` is not checked.
- A `css` template with no `;` or block may be a value, a selector or a query,
  so only its brackets and strings are checked.
- **Values and property names are not checked.** css-tree's data trails
  browsers and rejects valid CSS, such as `oklch(from red l c h)`.

Examples of **incorrect** code for this rule:

```ts
const t = html`<div><span></div>`;
const t2 = html`<div>a < b</div>`;
const t3 = svg`<g><path /></gg>`;
const s = css`a { color red; }`;
const s2 = css`
  a {
    margin: 0;
  }
`;
```

Examples of **correct** code for this rule:

```ts
const t = html`<div><span></span></div>`;
const t2 = html`<div>a &lt; b</div>`;
const t3 = svg`<g><path /></g>`;
const s = css`
  a {
    color: red;
    &:hover {
      color: blue;
    }
  }
`;
const s2 = css`
  ${selector} {
    margin: ${margin}px;
  }
`;
```

## When Not To Use It

If you rely on error recovery on purpose, for example to leave an element open
across templates, or write CSS that a build step rewrites, such as Sass syntax.
