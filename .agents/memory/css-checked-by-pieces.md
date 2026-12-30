---
description: CSS is split with css-tree's tokenizer and parsed piece by piece. Names come from vscode-css-languageservice's data. Values and complex preludes are left unchecked on purpose
---

`no-invalid-tagged-template` never hands a whole style sheet to css-tree
(3.2.1). Its stylesheet parser rejects nested rules without a leading `&`
(`.a { .b {} }`), and `@supports (a: b) and (not (c: d))`.
`src/helpers/css-statements.ts` splits statements and only selectors,
declaration heads and simple preludes are parsed.

Left out because css-tree reports valid CSS (probed 2026-12-30).

- Values. `if()`, `attr(x type(<number>))`, `progid:` fail to parse.
- The lexer. `oklch(from …)` and `calc-size()` mismatch, and its property list
  trails browsers.
- Preludes with functions or nested parentheses. `@container style()`,
  `scroll-state()`, `or` between groups, `font-tech()`, `@import … scope()`.

Probe again before widening any of these after a css-tree upgrade.

## Names (user's request, 2026-12-30)

The user wants the CSS level of lit-analyzer, which reports unknown properties
and at-rules but no values. `src/helpers/css-names.ts` takes only the name lists
of `vscode-css-languageservice` (6.3.10), through its public data provider. Its
parser stays unused, because on its own it

- rejects `attr(data-x type(<number>))` and an empty custom property,
- misses `a > { }` and an unclosed comment,
- needs a stand-in for `${…}` in every position, and a wrapper for a fragment.

So css-tree stays the one parser, and a binding needs no stand-in for names.
The same data as JSON, `@vscode/web-custom-data`, loads faster but breaks
[[ts-only-files-and-imports]]. `known-css-properties` is stale (April 2025) and
lacks `corner-shape`. The data trails too. It lacks `@function`,
`row-rule`, `corner-top` and other names of 2026, which the `allow` option
covers. `@mdn/browser-compat-data` has them all, but it takes 21 MB and three
times as long to load (0.34 s against 0.11 s on a busy machine). Empty rules are not reported, since that is style.
