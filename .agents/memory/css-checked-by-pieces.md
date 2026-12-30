---
description: CSS is split with css-tree's tokenizer and parsed piece by piece. Values, property names and complex preludes are left unchecked on purpose
---

`no-invalid-tagged-template` never hands a whole style sheet to css-tree
(3.2.1). Its stylesheet parser rejects nested rules without a leading `&`
(`.a { .b {} }`), and `@supports (a: b) and (not (c: d))`.
`src/helpers/css-statements.ts` splits statements and only selectors,
declaration heads and simple preludes are parsed.

Left out because css-tree reports valid CSS (probed 2026-12-30).

- Values. `if()`, `attr(x type(<number>))`, `progid:` fail to parse.
- The lexer. `oklch(from …)` and `calc-size()` mismatch, and `item-flow` is an
  unknown property.
- Preludes with functions or nested parentheses. `@container style()`,
  `scroll-state()`, `or` between groups, `font-tech()`, `@import … scope()`.

Probe again before widening any of these after a css-tree upgrade.
