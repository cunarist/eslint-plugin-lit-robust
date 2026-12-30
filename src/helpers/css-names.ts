/**
 * The CSS names browsers know, from the data behind VS Code's CSS support.
 * The library parses CSS as well, but only its name lists are used. It rejects
 * valid values such as `attr(data-x type(<number>))`, and it would need a
 * stand-in for every binding.
 */

import cssLanguage from "vscode-css-languageservice";

const DATA = cssLanguage.getDefaultCSSDataProvider();

const PROPERTIES = new Set<string>(DATA.provideProperties().map(({ name }) => name));

/** With the `@`, as the data writes them. */
const AT_RULES = new Set<string>(DATA.provideAtDirectives().map(({ name }) => name));

/** Whether browsers may know a property. Custom and vendor-prefixed ones always pass. */
export function isKnownProperty(name: string): boolean {
  return name.startsWith("-") || PROPERTIES.has(name.toLowerCase());
}

/** Whether browsers may know an at-rule, named without its `@`. Vendor-prefixed ones always pass. */
export function isKnownAtRule(name: string): boolean {
  return name.startsWith("-") || AT_RULES.has(`@${name.toLowerCase()}`);
}
