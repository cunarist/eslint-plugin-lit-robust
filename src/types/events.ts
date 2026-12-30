/**
 * Which events an element is known to fire. Bubbling makes any event of a
 * child legal on its parent, and a child can come from another template or
 * from a slot. An event therefore counts as unknown only when nothing in the
 * project declares it for any element.
 */

import type { Checker, Type } from "@typescript/native/sync";

import { declarationFiles, isCustomElement } from "./attributes.ts";
import { documentedNames } from "./documentation.ts";
import { type FileTypes, knownType } from "./elements.ts";
import { manifestElement } from "./manifest.ts";
import type { TemplateElement } from "./template-model.ts";

/** What is known about an event's name. */
export type EventMatch =
  | { kind: "DECLARED" }
  | { kind: "UNDECLARED" }
  | { kind: "UNKNOWN"; reason: string };

/** The global interfaces that map event names to types, for elements of every language. */
const EVENT_MAPS: string[] = [
  "HTMLElementEventMap",
  "SVGElementEventMap",
  "MathMLElementEventMap",
  "ElementEventMap",
  "GlobalEventHandlersEventMap",
];

/** The JSDoc tags that name an event. */
const EVENT_TAGS = new Set<string>(["fires", "event", "emits"]);

/** The path of a file's package, up to its name. */
const PACKAGE_PATH: RegExp = /^.*\/node_modules\/(?:@[^/]+\/)?[^/]+/u;

/** An element type of the project, with the events its documentation names. */
interface ElementEvents {
  tag: string;
  type: Type;
  documented: Set<string>;
  /** The path of the installed package it comes from, or `null` for the project's own. */
  pack: string | null;
}

/** The custom elements each checker sees. */
const projects = new WeakMap<Checker, ElementEvents[]>();

/** Whether a global event map has an event. */
function isInEventMap({ native, checker }: FileTypes, name: string): boolean {
  return EVENT_MAPS.some((map) => {
    const symbol = checker.resolveName(map, native.SymbolFlags.Interface);
    return (
      symbol !== undefined &&
      checker.getPropertyOfType(checker.getDeclaredTypeOfSymbol(symbol), name) !== undefined
    );
  });
}

/**
 * Whether an overload of an element's own `addEventListener` names an event.
 * The overload every element has for any string does not count.
 */
function isInOverload({ native, checker }: FileTypes, type: Type, name: string): boolean {
  const method = checker.getTypeOfPropertyOfType(type, "addEventListener");
  const literal = checker.getStringLiteralType(name);
  return (method?.getCallSignatures() ?? []).some((signature) => {
    const parameter = checker.getParameterType(signature, 0);
    const names = checker.getBaseConstraintOfType(parameter) ?? parameter;
    return (
      (names.flags & (native.TypeFlags.String | native.TypeFlags.Any)) === 0 &&
      checker.isTypeAssignableTo(literal, names)
    );
  });
}

/** Reads what each custom element of the project documents, once per checker. */
function projectElements(types: FileTypes): ElementEvents[] {
  const known = projects.get(types.checker);
  if (known !== undefined) {
    return known;
  }
  const { native, checker } = types;
  const map = checker.resolveName("HTMLElementTagNameMap", native.SymbolFlags.Interface);
  const symbols =
    map === undefined
      ? []
      : checker
          .getPropertiesOfType(checker.getDeclaredTypeOfSymbol(map))
          .filter((symbol) => symbol.name.includes("-"));
  const found = checker.getTypeOfSymbol(symbols).map((type, index): ElementEvents => {
    const tag = symbols[index]?.name ?? "";
    const documented = documentedNames(types, type, EVENT_TAGS);
    const [file] = declarationFiles(type);
    const manifest = file === undefined ? null : manifestElement(file, tag);
    const events = manifest?.events ?? [];
    return {
      tag,
      type,
      documented: new Set([...documented, ...events]),
      pack: PACKAGE_PATH.exec(file ?? "")?.[0] ?? null,
    };
  });
  projects.set(checker, found);
  return found;
}

/**
 * Finds whether anything declares an event. `elements` are all elements of
 * the file's templates, where one from a package that documents no events
 * could be the one that fires it.
 */
export function eventOf(
  types: FileTypes,
  element: TemplateElement,
  name: string,
  elements: TemplateElement[],
): EventMatch {
  const type = knownType(types, element);
  if (isInEventMap(types, name) || (type !== null && isInOverload(types, type, name))) {
    return { kind: "DECLARED" };
  }
  const project = projectElements(types);
  if (
    project.some((item) => item.documented.has(name)) ||
    project.some((item) => isInOverload(types, item.type, name))
  ) {
    return { kind: "DECLARED" };
  }
  const tags = new Set(elements.filter((item) => isCustomElement(item)).map(({ tag }) => tag));
  // A package that documents the events of any element is taken at its word.
  const documenting = new Set(
    project.filter(({ documented }) => documented.size > 0).map(({ pack }) => pack),
  );
  const silent = project.find(
    ({ tag, pack }) => pack !== null && tags.has(tag) && !documenting.has(pack),
  );
  return silent === undefined
    ? { kind: "UNDECLARED" }
    : {
        kind: "UNKNOWN",
        reason: `the package of \`<${silent.tag}>\` does not document its events`,
      };
}
