# lit-robust/no-invalid-tagged-template

📝 Disallow Lit template markup and CSS that do not parse, and unknown CSS names.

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
- Declarations that are not `name: value`, that have no value, or that go on
  into the next one because a `;` is missing.
- Unknown property names and at-rules, such as `colr` and `@medai`.
- Bad selectors.
- Bad `@media`, `@supports` and `@layer` preludes that call no function and
  nest no parentheses. css-tree rejects valid modern syntax elsewhere.

It is accurate or silent.

- A selector or prelude holding a `${…}` is not checked. A declaration holding
  one is only checked for its name and for having a value, when the name is
  written out.
- A binding that starts a prelude, as in `${start} { … }`, may hold an at-rule,
  so the declarations directly in that block are only checked for `name: value`.
- A missing `;` is reported only before a known property, since old values such
  as `progid:…` hold a `:` of their own.
- Custom properties and vendor-prefixed names always pass. So do descriptors,
  the declarations that sit directly in an at-rule, such as `src` in
  `@font-face`.
- An empty rule is a matter of style and is not reported.
- A `css` template with no `;` or block may be a value, a selector or a query,
  so only its brackets and strings are checked.
- **What a value means is not checked**, so `color: banana` passes. css-tree's
  data trails browsers and rejects valid CSS, such as `oklch(from red l c h)`.

The names come from the data behind VS Code's CSS support, which trails the
newest browsers. It lacks `@function`, `row-rule` and `corner-top`, for example.
The `allow` option takes the names it does not have yet.

Examples of **incorrect** code for this rule:

```ts
const t = html`<div><span></div>`;
const t2 = html`<div>a < b</div>`;
const t3 = svg`<g><path /></gg>`;
const s = css`a { color red; }`;
const s2 = css`a { width: calc(1px; }`;
const s3 = css`
  a {
    colr: red;
  }
`;
const s4 = css`
  @medai (hover) {
    a {
      color: red;
    }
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

## Options

- `allow`: names and `*` patterns of properties, and of at-rules with their `@`,
  in lower case, that the rule takes as known. Use it for CSS newer than the plugin's data, such
  as `@function`, or for at-rules that a build step handles.

```ts
const rules = {
  "lit-robust/no-invalid-tagged-template": ["error", { allow: ["@function", "item-*"] }],
};
```

## When Not To Use It

If you rely on error recovery on purpose, for example to leave an element open
across templates, or write CSS that a build step rewrites, such as Sass syntax.
