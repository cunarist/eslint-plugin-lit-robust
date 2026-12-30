/**
 * The types of the elements a template names, from the global tag name maps
 * that the DOM types declare and custom elements add to.
 */

import type { Checker, Type } from "@typescript/native/sync";

import type { SourceRange } from "#helpers";

import type { Native } from "./connection.ts";
import type { CheckedText } from "./projects.ts";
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

/** Reads the type of the expression at a range of a project file, as its author wrote it. */
export type TypeAt = (path: string, range: SourceRange) => Type | null;

/** The live type information of a file, for the report step. */
export interface FileTypes {
  native: Native;
  checker: Checker;
  /** The linted file, as the host holds it. */
  file: CheckedText;
  typeAt: TypeAt;
}

/** What a tag maps to, as `elementType` answers it. */
export type ElementType = Type | null | undefined;

/** The answers so far, by checker, since files that are checked as saved share one. */
const elementTypes = new WeakMap<Checker, Map<string, ElementType>>();

/** Looks a tag up in the maps of its namespace. */
function lookUp({ native, checker }: FileTypes, tag: string, namespace: Namespace): ElementType {
  const maps = (TAG_NAME_MAPS.get(namespace) ?? [])
    .map((name) => checker.resolveName(name, native.SymbolFlags.Interface))
    .filter((map) => map !== undefined);
  for (const map of maps) {
    const type = checker.getTypeOfPropertyOfType(checker.getDeclaredTypeOfSymbol(map), tag);
    if (type !== undefined) {
      return type;
    }
  }
  return maps.length === 0 ? undefined : null;
}

/** Looks a tag up in the maps of its namespace, as `elementType` answers it. */
function lookUpType(types: FileTypes, { tag, namespace }: TemplateElement): ElementType {
  const known = elementTypes.get(types.checker) ?? new Map<string, ElementType>();
  elementTypes.set(types.checker, known);
  const key = `${namespace} ${tag ?? ""}`;
  if (!known.has(key)) {
    known.set(key, tag === null ? null : lookUp(types, tag, namespace));
  }
  return known.get(key);
}

/** The element types looked up so far with each checker, by namespace and tag. */
const found = new WeakMap<Checker, Map<string, Type | null | undefined>>();

/**
 * The type a tag maps to, or `null` when no map has the tag. `undefined` when
 * the project has no such maps, since its `lib` lacks the DOM.
 */
export function elementType(types: FileTypes, element: TemplateElement): Type | null | undefined {
  const known = found.get(types.checker) ?? new Map<string, Type | null | undefined>();
  found.set(types.checker, known);
  const key = `${element.namespace} ${element.tag}`;
  if (!known.has(key)) {
    known.set(key, lookUpType(types, element));
  }
  return known.get(key);
}

/** The type of an element that can be checked: a declared one that is not `any`. */
export function knownType(types: FileTypes, element: TemplateElement): Type | null {
  const type = elementType(types, element) ?? null;
  return type === null || (type.flags & types.native.TypeFlags.Any) !== 0 ? null : type;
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
