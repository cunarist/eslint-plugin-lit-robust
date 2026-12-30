/**
 * The slots a custom element documents, by `@slot` in the JSDoc of its class
 * and base classes, or in its package's custom elements manifest.
 */

import { declarationFiles } from "./attributes.ts";
import { documentedNames } from "./documentation.ts";
import { elementType, type FileTypes } from "./elements.ts";
import { manifestElement } from "./manifest.ts";
import type { TemplateElement } from "./template-model.ts";

/** The JSDoc tags that name a slot. */
const SLOT_TAGS = new Set<string>(["slot"]);

/**
 * The names of the slots a custom element documents, the default one as `""`.
 * Empty when it documents none, which says nothing about its slots.
 */
export function documentedSlots(types: FileTypes, element: TemplateElement): Set<string> {
  const type = elementType(types, element);
  if (type === undefined || type === null || element.tag === null) {
    return new Set();
  }
  const [file] = declarationFiles(type);
  const manifest = file === undefined ? null : manifestElement(file, element.tag);
  // `@slot - text` documents the default slot, which the tag names `-`.
  const documented = [...documentedNames(types, type, SLOT_TAGS)].map((name) =>
    name === "-" ? "" : name,
  );
  return new Set([...documented, ...(manifest?.slots ?? [])]);
}
