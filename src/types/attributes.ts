/**
 * Which property an attribute of an element sets. The sources, the most
 * trusted first:
 *
 * 1. the element's class and its base classes, in TypeScript or in the
 *    JavaScript its package ships;
 * 2. the custom elements manifest of its package;
 * 3. `@attr` in its JSDoc, for an attribute that sets no property.
 *
 * When they do not settle it, the answer is `UNKNOWN` with a reason.
 */

import type { Type } from "@typescript/native/sync";

import { loadModule, moduleFromText, realPath, resolveExport, resolveLocal } from "#helpers";

import {
  type ClassAttributes,
  classAttributes,
  type ReactiveProperty,
} from "./class-attributes.ts";
import { classChain, followBinding, type Followed } from "./class-source.ts";
import { documentedNames } from "./documentation.ts";
import { type FileTypes, knownType } from "./elements.ts";
import { type ManifestElement, manifestElement } from "./manifest.ts";
import { diskState } from "./projects.ts";
import type { TemplateElement } from "./template-model.ts";

/** What an attribute of an element is. */
export type AttributeMatch =
  /** It sets this reactive property. */
  | { kind: "PROPERTY"; property: ReactiveProperty }
  /** The element has it, but no source shows the options of a property it sets. */
  | { kind: "DOCUMENTED"; propertyName: string | null }
  /** The element does not have it. */
  | { kind: "UNDECLARED" }
  /** The element is the browser's own. */
  | { kind: "NATIVE" }
  /** The sources do not settle it. The reason ends a sentence. */
  | { kind: "UNKNOWN"; reason: string };

/** Everything known about the attributes of one element type. */
interface ElementAttributes {
  classes: ClassAttributes[];
  /** Why the classes do not say everything, or `null`. */
  gap: string | null;
  manifest: ManifestElement | null;
}

/** The JSDoc tags that name an attribute. */
const ATTRIBUTE_TAGS = new Set<string>(["attr", "attribute"]);

/** What was read for each element, by tag and class, as long as the files on disk are the same. */
const elements = new WeakMap<object, Map<string, ElementAttributes>>();

/** Whether an element is a custom one, which only HTML has. */
export function isCustomElement({ tag, namespace }: TemplateElement): boolean {
  return namespace === "HTML" && tag !== null && tag.includes("-");
}

/** The files that declare an element's type. */
export function declarationFiles(type: Type): string[] {
  return (type.getSymbol()?.declarations ?? []).map(({ path }) => realPath(path));
}

/** Finds the source of the class an element's type is declared by. */
function elementClass({ file }: FileTypes, type: Type): Followed {
  const name = type.getSymbol()?.name ?? "";
  for (const path of declarationFiles(type)) {
    const module =
      path === realPath(file.path) ? moduleFromText(path, file.text) : loadModule(path);
    const find = name === "default" ? resolveExport : resolveLocal;
    const binding = module === null ? null : find(module, name);
    if (binding !== null) {
      return followBinding(binding);
    }
  }
  return followBinding(null);
}

/** Why the classes of an element do not show all of its attributes, or `null`. */
function classGap(end: Followed, classes: ClassAttributes[]): string | null {
  const gap = classes.find((item) => item.gap !== null)?.gap;
  if (gap !== undefined) {
    return gap;
  }
  if (end.kind === "UNRESOLVED") {
    return end.reason;
  }
  // The attributes of a Lit element are its reactive properties. Any other
  // element has only the names it observes and reads.
  const isNative = end.kind === "BASE" && end.base === "NATIVE";
  return isNative && classes.some(({ computed }) => computed)
    ? "its class computes the names of its attributes"
    : null;
}

/** Reads all sources on an element type. */
function readElement(types: FileTypes, type: Type, tag: string): ElementAttributes {
  const { classes, end } = classChain(elementClass(types, type));
  const read = classes.map((located) => classAttributes(located));
  const [file] = declarationFiles(type);
  return {
    classes: read,
    gap: classGap(end, read),
    manifest: file === undefined ? null : manifestElement(file, tag),
  };
}

/** Reads all sources on an element type once, unless the linted file declares it. */
function elementAttributes(types: FileTypes, type: Type, tag: string): ElementAttributes {
  const files = declarationFiles(type);
  if (files.includes(realPath(types.file.path))) {
    return readElement(types, type, tag);
  }
  const state = diskState();
  const known = elements.get(state) ?? new Map<string, ElementAttributes>();
  elements.set(state, known);
  const key = [tag, ...files].join("\n");
  const read = known.get(key) ?? readElement(types, type, tag);
  known.set(key, read);
  return read;
}

/** What the class chain says about an attribute, or `null` when it does not have it. */
function matchClasses(classes: ClassAttributes[], name: string): AttributeMatch | null {
  // A property redeclared by a derived class replaces the one it inherits.
  const declared = new Set<string>();
  for (const { properties, unsettled } of classes) {
    const property = properties.findLast(
      (item) => item.attribute === name && !declared.has(item.name),
    );
    if (property !== undefined) {
      return { kind: "PROPERTY", property };
    }
    for (const [member, reason] of unsettled) {
      // Lit's default name, or the dashed one that most projects choose.
      if (!declared.has(member) && member.toLowerCase() === name.replaceAll("-", "")) {
        return { kind: "UNKNOWN", reason };
      }
    }
    for (const item of [...properties.map((entry) => entry.name), ...unsettled.keys()]) {
      declared.add(item);
    }
  }
  return classes.some(({ names }) => names.has(name))
    ? { kind: "DOCUMENTED", propertyName: null }
    : null;
}

/**
 * Finds what an attribute of an element is. `name` is as written. The browser
 * lowercases it on an HTML element, so an attribute declared with capitals
 * never matches.
 */
export function attributeOf(
  types: FileTypes,
  element: TemplateElement,
  name: string,
): AttributeMatch {
  if (element.tag === null) {
    return { kind: "UNKNOWN", reason: "the tag name is only known at runtime" };
  }
  if (!isCustomElement(element)) {
    return { kind: "NATIVE" };
  }
  const type = knownType(types, element);
  if (type === null) {
    return { kind: "UNKNOWN", reason: "the type of its element is not known" };
  }
  const { classes, gap, manifest } = elementAttributes(types, type, element.tag);
  const lower = name.toLowerCase();
  const match = matchClasses(classes, lower);
  if (match !== null && match.kind !== "UNKNOWN") {
    return match;
  }
  const propertyName = manifest?.attributes.get(lower);
  // JSDoc comes last, since TypeScript has to be asked for it.
  if (propertyName !== undefined || documentedNames(types, type, ATTRIBUTE_TAGS).has(lower)) {
    return { kind: "DOCUMENTED", propertyName: propertyName ?? null };
  }
  const reason = match?.kind === "UNKNOWN" ? match.reason : gap;
  return reason === null || manifest?.complete === true
    ? { kind: "UNDECLARED" }
    : { kind: "UNKNOWN", reason };
}
