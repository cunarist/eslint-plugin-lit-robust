---
description: What an attribute of an element sets is read from its class source, then its manifest, then JSDoc; native attribute lists come from html-element-attributes and svg-element-attributes plus our additions
---

`attributeOf` in `src/types/attributes.ts` answers which reactive property an
attribute sets. Types cannot say it, since a `.d.ts` file has no decorators, so
`class-source.ts` follows the class, its bases and its mixins through the source
with `oxc-parser`. A declaration file leads to the JavaScript next to it. The
answer is `UNKNOWN` with a reason when the source does not settle it.

- Decorators count as Lit's by their declaring package, not by name. A member
  with a foreign decorator makes only the attribute of its own name unknown.
- Compiled output is read in the `__decorate([...], X.prototype, "name")` form
  that TypeScript and esbuild write. A module that uses `property` in any other
  form is a gap, never "no such attribute".
- A Lit element that computes `observedAttributes` is still judged by its
  properties. Form controls of Web Awesome and Caponents all do that, and a gap
  there would leave every one of them unchecked. `@attr` is the way out.
- What is read from disk is cached per `diskState()`, not per checker, since a
  file with a question gets a checker of its own.

Events are judged for the whole project, because they bubble: see
`src/types/events.ts`.

Native lists (2026-12-30): `html-element-attributes` and
`svg-element-attributes` are 107 KB together, maintained, and exact in case.
They lack some newer names, the namespaced ones and MathML, which
`native-attributes.ts` adds from MDN. `@mdn/browser-compat-data` is 21 MB and
mixes feature names such as `text_fragments` into its attributes.
`@vscode/web-custom-data` is 1.7 MB and has no SVG or MathML. See [[typed-rules]].
