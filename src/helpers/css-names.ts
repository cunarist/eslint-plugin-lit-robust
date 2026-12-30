/**
 * The CSS names browsers know, from the data behind VS Code's CSS support.
 * The library parses CSS as well, but only its name lists are used. It rejects
 * valid values such as `attr(data-x type(<number>))`, and it would need a
 * stand-in for every binding.
 */

import { getDefaultCSSDataProvider } from "vscode-css-languageservice";

const DATA = getDefaultCSSDataProvider();

/** The three properties at the end are old, but the data lacks them. */
const PROPERTIES = new Set<string>([
  ...DATA.provideProperties().map(({ name }) => name),
  "color-adjust",
  "color-interpolation",
  "color-rendering",
]);

/**
 * Without the `@` the data writes. The data lacks the at-rules that sit
 * in `@page` and in `@font-feature-values`. They pass anywhere, since a `css`
 * template may be put into either.
 */
const AT_RULES = new Set<string>([
  ...DATA.provideAtDirectives().map(({ name }) => name.slice(1)),
  "top-left-corner",
  "top-left",
  "top-center",
  "top-right",
  "top-right-corner",
  "bottom-left-corner",
  "bottom-left",
  "bottom-center",
  "bottom-right",
  "bottom-right-corner",
  "left-top",
  "left-middle",
  "left-bottom",
  "right-top",
  "right-middle",
  "right-bottom",
  "annotation",
  "character-variant",
  "historical-forms",
  "ornaments",
  "styleset",
  "stylistic",
  "swash",
]);

/** Whether browsers may know a property. Custom and vendor-prefixed ones always pass. */
export function isKnownProperty(name: string): boolean {
  return name.startsWith("-") || PROPERTIES.has(name.toLowerCase());
}

/** Whether browsers may know an at-rule, named without its `@`. Vendor-prefixed ones always pass. */
export function isKnownAtRule(name: string): boolean {
  return name.startsWith("-") || AT_RULES.has(name.toLowerCase());
}
