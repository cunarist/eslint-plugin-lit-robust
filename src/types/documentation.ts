/**
 * What an element's JSDoc says about it, such as `@fires` and `@attr`, on its
 * class and its base classes.
 */

import type { Type } from "@typescript/native/sync";

import type { FileTypes } from "./elements.ts";

/** The start of a tag's text: an optional type, then the name. */
const TAG_NAME: RegExp = /^\s*(?:\{[^}]*\}\s*)?(?<name>[^\s{}]+)/u;

/** A type with everything it extends or is made of. */
function typeWithBases(type: Type): Type[] {
  const found = [type];
  for (const current of found) {
    // A mixin's result is an intersection.
    const parts = current.isIntersectionType() ? current.getTypes() : current.getBaseTypes();
    for (const part of parts ?? []) {
      if (found.every(({ id }) => id !== part.id)) {
        found.push(part);
      }
    }
  }
  return found;
}

/** The names the given JSDoc tags give, on a type and everything it extends. */
export function documentedNames(types: FileTypes, type: Type, tags: Set<string>): Set<string> {
  const names = new Set<string>();
  for (const part of typeWithBases(type)) {
    const symbol = part.getSymbol();
    for (const { name, text } of symbol?.getJsDocTags(types.checker) ?? []) {
      const documented = tags.has(name) ? TAG_NAME.exec(text ?? "")?.groups?.["name"] : undefined;
      if (documented !== undefined) {
        names.add(documented);
      }
    }
  }
  return names;
}
