/**
 * What a Lit markup template holds: its elements, their attributes, and every
 * `${...}` binding, with where each one is in the file. Built once per
 * template and shared by all typed rules.
 */

import type { TSESTree } from "@typescript-eslint/types";
import { html } from "parse5";

import {
  bindingPlaceholder,
  hasPlaceholder,
  isElement,
  type MarkupKind,
  type ParsedElement,
  type ParsedNode,
  parseMarkup,
  placeholderIndices,
  type SourceRange,
  type TemplateSource,
  templateSource,
} from "#helpers";

/** The language an element belongs to. */
export type Namespace = "HTML" | "SVG" | "MATHML";

/** What an attribute sets, by the character in front of its name. */
export type AttributeKind = "ATTRIBUTE" | "BOOLEAN_ATTRIBUTE" | "PROPERTY" | "EVENT" | "ELEMENT";

/**
 * Where a binding sits. `TAG` stands in a tag name, as static `html` allows.
 * `LOST` is one the HTML parser leaves out of the document, such as a binding
 * on an element that cannot be where it is written.
 */
export type BindingKind = AttributeKind | "CHILD" | "COMMENT" | "TAG" | "LOST";

/** An attribute as written on an element, bound or not. */
export interface TemplateAttribute {
  element: TemplateElement;
  kind: AttributeKind;
  /** Its name in the author's case, without `.`, `?` or `@`. Empty for `ELEMENT`. */
  name: string;
  /** From the name to the end of the value. */
  range: SourceRange;
  /** The name with its `.`, `?` or `@`. */
  nameRange: SourceRange;
  /** The text around the bindings, one more than there are bindings. */
  strings: string[];
  bindings: TemplateBinding[];
}

/** An element with a start tag in the template. */
export interface TemplateElement {
  template: TemplateModel;
  /** Its name as the browser reads it, or `null` when a binding is part of it. */
  tag: string | null;
  namespace: Namespace;
  /** The name in the start tag. */
  tagRange: SourceRange;
  /** The element around it in the same template. */
  parent: TemplateElement | null;
  attributes: TemplateAttribute[];
}

/** One `${...}` of a template. */
export interface TemplateBinding {
  template: TemplateModel;
  kind: BindingKind;
  expression: TSESTree.Expression;
  /** The attribute it is in, for the attribute kinds. */
  attribute: TemplateAttribute | null;
  /** The element it is on or in. */
  element: TemplateElement | null;
}

/** A template with everything in it, in document order. */
export interface TemplateModel {
  node: TSESTree.TaggedTemplateExpression;
  elements: TemplateElement[];
  /** One per expression, in the same order. */
  bindings: TemplateBinding[];
}

/** Whether an attribute is one binding and nothing around it. */
export function isWhole({ strings }: TemplateAttribute): boolean {
  return strings.length === 2 && strings.every((text) => text === "");
}

/** Whether an element is a custom one, by its name. */
export function isCustomElement({ tag, namespace }: TemplateElement): boolean {
  return namespace === "HTML" && tag?.includes("-") === true;
}

/** A name for a tag that is a binding, short enough to fit any placeholder. */
const BOUND_TAG = "lit-bound";

/** The attribute kind each sigil stands for. */
const SIGILS = new Map<string, AttributeKind>([
  [".", "PROPERTY"],
  ["?", "BOOLEAN_ATTRIBUTE"],
  ["@", "EVENT"],
]);

/** The namespace of a parsed element. */
function namespaceOf(element: ParsedElement): Namespace {
  switch (element.namespaceURI) {
    case html.NS.SVG:
      return "SVG";
    case html.NS.MATHML:
      return "MATHML";
    default:
      return "HTML";
  }
}

/** What cannot stand between the `<` of a tag and the end of its name. */
const NAME_ENDS: string[] = [" ", "\n", "\r", "\t", "\f", ">", "!"];

/** Whether a binding is in the name of a start or end tag, as in `<x-${name}>`. */
function isTagBinding(node: TSESTree.TaggedTemplateExpression, index: number): boolean {
  const before = node.quasi.quasis[index]?.value.raw ?? "";
  const open = before.lastIndexOf("<");
  return open !== -1 && !NAME_ENDS.some((end) => before.includes(end, open));
}

/**
 * The template's text with a real name in each tag that is a binding. The
 * placeholder of a binding cannot start a tag name, and the start and end tag
 * need the same one. Padded, so every offset stays.
 */
function namedTags(node: TSESTree.TaggedTemplateExpression, text: string): string {
  let named = text;
  for (const index of node.quasi.expressions.keys()) {
    if (isTagBinding(node, index)) {
      const placeholder = bindingPlaceholder(index);
      named = named.replace(placeholder, BOUND_TAG.padEnd(placeholder.length));
    }
  }
  return named;
}

/** Splits text around the bindings in it, as Lit's own `strings` are. */
function splitBindings(text: string, indices: number[]): string[] {
  const strings: string[] = [];
  let rest = text;
  for (const index of indices) {
    const placeholder = bindingPlaceholder(index);
    const at = rest.indexOf(placeholder);
    strings.push(rest.slice(0, at));
    rest = rest.slice(at + placeholder.length);
  }
  return [...strings, rest];
}

/** Fills one template's model from its parsed markup. */
class ModelBuilder {
  model: TemplateModel;
  #source: TemplateSource;
  #text: string;

  constructor(node: TSESTree.TaggedTemplateExpression, source: TemplateSource, text: string) {
    this.#source = source;
    this.#text = text;
    this.model = { node, elements: [], bindings: [] };
    this.model.bindings = node.quasi.expressions.map((expression, index) => ({
      template: this.model,
      kind: isTagBinding(node, index) ? "TAG" : "LOST",
      expression,
      attribute: null,
      element: null,
    }));
  }

  /** Places the bindings found in some text, and answers which they are. */
  #place(text: string, place: Partial<TemplateBinding>): TemplateBinding[] {
    return placeholderIndices(text)
      .map((index) => this.model.bindings[index])
      .filter((binding) => binding !== undefined)
      .map((binding) => Object.assign(binding, place));
  }

  /** Adds one attribute, from its location and its parsed value. */
  #addAttribute(element: TemplateElement, start: number, end: number, parsed: ParsedName): void {
    const written = this.#text.slice(start, start + parsed.key.length);
    const bound = hasPlaceholder(written);
    const sigil = SIGILS.get(written.charAt(0));
    const kind = bound ? "ELEMENT" : (sigil ?? "ATTRIBUTE");
    const attribute: TemplateAttribute = {
      element,
      kind,
      name: bound ? "" : written.slice(sigil === undefined ? 0 : 1),
      range: this.#source.toSourceRange(start, end),
      nameRange: this.#source.toSourceRange(start, start + parsed.key.length),
      strings: splitBindings(parsed.value, placeholderIndices(parsed.value)),
      bindings: [],
    };
    // A name that is only partly a binding is nothing Lit can bind.
    if (!bound || written === bindingPlaceholder(placeholderIndices(written)[0] ?? 0)) {
      const text = bound ? written : parsed.value;
      attribute.bindings = this.#place(text, { kind, attribute, element });
    }
    element.attributes.push(attribute);
  }

  /** Adds an element that has a start tag, or answers `null` for an implied one. */
  #addElement(node: ParsedElement, parent: TemplateElement | null): TemplateElement | null {
    const start = node.sourceCodeLocation?.startTag;
    const { elements } = this.model;
    if (start === undefined) {
      return null;
    }
    const nameStart = start.startOffset + 1;
    const tagRange = this.#source.toSourceRange(nameStart, nameStart + node.tagName.length);
    // The parser repeats a misnested element, such as an unclosed `<b>`.
    const repeated = elements.find((element) => element.tagRange[0] === tagRange[0]);
    if (repeated !== undefined) {
      return repeated;
    }
    const element: TemplateElement = {
      template: this.model,
      tag: node.tagName.endsWith(BOUND_TAG) ? null : node.tagName,
      namespace: namespaceOf(node),
      tagRange,
      parent,
      attributes: [],
    };
    elements.push(element);
    if (element.tag === null) {
      const [index] = placeholderIndices(this.#source.text.slice(nameStart));
      this.#place(bindingPlaceholder(index ?? 0), { kind: "TAG", element });
    }
    for (const [key, location] of Object.entries(node.sourceCodeLocation?.attrs ?? {})) {
      const value = node.attrs.find(
        ({ name, prefix }) =>
          (prefix === undefined || prefix === "" ? name : `${prefix}:${name}`).toLowerCase() ===
          key,
      )?.value;
      this.#addAttribute(element, location.startOffset, location.endOffset, {
        key,
        value: value ?? "",
      });
    }
    return element;
  }

  /** Adds everything below a node, in document order. */
  walk(node: ParsedNode, parent: TemplateElement | null): void {
    let inside = parent;
    if (isElement(node)) {
      inside = this.#addElement(node, parent) ?? parent;
    } else if ("value" in node) {
      this.#place(node.value, { kind: "CHILD", element: parent });
    } else if ("data" in node) {
      this.#place(node.data, { kind: "COMMENT", element: parent });
    }
    if ("content" in node) {
      this.walk(node.content, inside);
    }
    if ("childNodes" in node) {
      for (const child of node.childNodes) {
        this.walk(child, inside);
      }
    }
  }
}

/** An attribute's name as the parser keys it, and its decoded value. */
interface ParsedName {
  key: string;
  value: string;
}

/** Models one markup template. */
export function buildTemplateModel(
  node: TSESTree.TaggedTemplateExpression,
  kind: MarkupKind,
): TemplateModel {
  const source = templateSource(node);
  const text = namedTags(node, source.text);
  const builder = new ModelBuilder(node, source, text);
  builder.walk(parseMarkup(text, kind, []), null);
  return builder.model;
}
