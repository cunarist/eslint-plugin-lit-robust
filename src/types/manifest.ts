/**
 * What an installed package says about its elements in its custom elements
 * manifest, the JSON file that `customElements` in its `package.json` names.
 * It is written by a tool or by hand, so the source of an element is trusted
 * over it.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { modified } from "#helpers";

/** An element, as a manifest documents it. */
export interface ManifestElement {
  /** Its attributes, each with the property it sets if the manifest says so. */
  attributes: Map<string, string | null>;
  events: Set<string>;
  /** Its slots. The default one is `""`. */
  slots: Set<string>;
  /** Whether what its base classes add is included. */
  complete: boolean;
}

/** A parsed manifest and the version of the file it came from. */
interface CachedManifest {
  version: number;
  classes: object[];
}

/** Every manifest read so far, by path. */
const manifests = new Map<string, CachedManifest>();

/** The base classes that add nothing a manifest has to repeat. */
const PLAIN_BASES = new Set<string>(["HTMLElement", "LitElement", "ReactiveElement"]);

/** A field of a JSON object, or `undefined`. */
function field(value: unknown, name: string): unknown {
  return typeof value === "object" && value !== null ? Reflect.get(value, name) : undefined;
}

/** A field of a JSON object that is a string, or `null`. */
function textField(value: unknown, name: string): string | null {
  const text = field(value, name);
  return typeof text === "string" ? text : null;
}

/** The objects in a field of a JSON object that is a list. */
function listField(value: unknown, name: string): object[] {
  const list: unknown = field(value, name);
  return Array.isArray(list)
    ? list.filter((item): item is object => typeof item === "object" && item !== null)
    : [];
}

/** Parses a JSON file, or answers `null`. */
function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

/** The classes in the manifest of the package a file belongs to. */
function manifestClasses(file: string): object[] {
  let folder = dirname(file);
  while (modified(join(folder, "package.json")) === -1) {
    const parent = dirname(folder);
    if (parent === folder) {
      return [];
    }
    folder = parent;
  }
  const name = textField(readJson(join(folder, "package.json")), "customElements");
  if (name === null) {
    return [];
  }
  const path = join(folder, name);
  const version = modified(path);
  const known = manifests.get(path);
  if (known?.version === version) {
    return known.classes;
  }
  const classes = listField(readJson(path), "modules").flatMap((module) =>
    listField(module, "declarations"),
  );
  manifests.set(path, { version, classes });
  return classes;
}

/** Whether a class's own entry already lists what it inherits. */
function isFlattened(entry: object): boolean {
  return ["members", "attributes", "events"].some((list) =>
    listField(entry, list).some((item) => field(item, "inheritedFrom") !== undefined),
  );
}

/** What the manifest of a file's package says about a tag, or `null`. */
export function manifestElement(file: string, tag: string): ManifestElement | null {
  const classes = manifestClasses(file);
  let entry = classes.find((item) => textField(item, "tagName") === tag);
  if (entry === undefined) {
    return null;
  }
  const element: ManifestElement = {
    attributes: new Map(),
    events: new Set(),
    slots: new Set(),
    complete: false,
  };
  const seen = new Set<object>();
  while (entry !== undefined && !seen.has(entry)) {
    seen.add(entry);
    for (const attribute of listField(entry, "attributes")) {
      const name = textField(attribute, "name") ?? "";
      if (!element.attributes.has(name)) {
        element.attributes.set(name, textField(attribute, "fieldName"));
      }
    }
    for (const event of listField(entry, "events")) {
      element.events.add(textField(event, "name") ?? "");
    }
    for (const slot of listField(entry, "slots")) {
      element.slots.add(textField(slot, "name") ?? "");
    }
    const base = textField(field(entry, "superclass"), "name");
    element.complete = base === null || PLAIN_BASES.has(base) || isFlattened(entry);
    entry = element.complete ? undefined : classes.find((item) => textField(item, "name") === base);
  }
  return element;
}
