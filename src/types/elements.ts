/**
 * The types of the elements a template names, from the global tag name maps
 * that the DOM types declare and custom elements add to.
 */

import type { Checker, Type } from "@typescript/native/sync";

import type { Native } from "./connection.ts";
import type { Namespace, TemplateElement } from "./template-model.ts";

/** The global interfaces that map a namespace's tags to types, the main one first. */
const TAG_NAME_MAPS = new Map<Namespace, string[]>([
  ["HTML", ["HTMLElementTagNameMap", "HTMLElementDeprecatedTagNameMap"]],
  ["SVG", ["SVGElementTagNameMap"]],
  ["MATHML", ["MathMLElementTagNameMap"]],
]);

/** The interface a namespace's tags are declared in, for messages. */
export function tagNameMap(namespace: Namespace): string {
  return TAG_NAME_MAPS.get(namespace)?.[0] ?? "HTMLElementTagNameMap";
}

/** The live type information of a file, for the report step. */
export interface FileTypes {
  native: Native;
  checker: Checker;
}

/**
 * The type a tag maps to, or `null` when no map has the tag. `undefined` when
 * the project has no such maps, since its `lib` lacks the DOM.
 */
export function elementType(
  { native, checker }: FileTypes,
  { tag, namespace }: TemplateElement,
): Type | null | undefined {
  const maps = (TAG_NAME_MAPS.get(namespace) ?? [])
    .map((name) => checker.resolveName(name, native.SymbolFlags.Interface))
    .filter((map) => map !== undefined);
  if (maps.length === 0) {
    return undefined;
  }
  for (const map of maps) {
    const type = checker.getTypeOfPropertyOfType(checker.getDeclaredTypeOfSymbol(map), tag ?? "");
    if (type !== undefined) {
      return type;
    }
  }
  return null;
}

/** An expression of a tag's element type, for a question's `value` or `target`. */
export function elementText({ tag, namespace }: TemplateElement): string {
  return `(null! as ${tagNameMap(namespace)}[${JSON.stringify(tag)}])`;
}

/** A name that can follow a dot. */
const IDENTIFIER: RegExp = /^[\p{ID_Start}$_][\p{ID_Continue}$]*$/u;

/** An expression of a property of a tag's element type, for a question's `target`. */
export function propertyText(element: TemplateElement, name: string): string {
  // Only the dot form is an error for a missing property in every project.
  const access = IDENTIFIER.test(name) ? `.${name}` : `[${JSON.stringify(name)}]`;
  return `${elementText(element)}${access}`;
}
