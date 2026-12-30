/**
 * Parsing markup templates in their own namespace, and preparing the CSS found
 * in templates for checking.
 */

import { defaultTreeAdapter, html, parseFragment, type ParserError } from "parse5";

import {
  bindingPlaceholder,
  isElement,
  type ParsedElement,
  type ParsedFragment,
  type ParsedNode,
} from "./template.ts";

/** The part of every CSS placeholder that no real name holds. */
export const CSS_PLACEHOLDER_MARK: string = "____lit_";

/** Makes each binding an identifier of the same length, which CSS can hold. */
export function cssPlaceholders(text: string, bindings: number): string {
  let replaced = text;
  for (let index = 0; index < bindings; index += 1) {
    const placeholder = bindingPlaceholder(index);
    replaced = replaced.replace(placeholder, placeholder.replace("{{", "__").replace("}}", "__"));
  }
  return replaced;
}

/** Receives each element of a template, `<template>` contents included. */
export type VisitTemplate = (element: ParsedElement) => void;

/** Visits every element, the contents of `<template>` included. */
export function visitElements(node: ParsedNode, visit: VisitTemplate): void {
  if (isElement(node)) {
    visit(node);
  }
  if ("content" in node) {
    visitElements(node.content, visit);
  }
  if ("childNodes" in node) {
    for (const child of node.childNodes) {
      visitElements(child, visit);
    }
  }
}

/** The Lit tags that hold markup. */
export type MarkupKind = "html" | "svg" | "mathml";

/** Parses markup as the content of `<svg>` or `<math>`, or else as HTML. */
export function parseMarkup(text: string, kind: MarkupKind, errors: ParserError[]): ParsedFragment {
  const options = {
    sourceCodeLocationInfo: true,
    onParseError: (error: ParserError): void => {
      errors.push(error);
    },
  };
  if (kind === "html") {
    return parseFragment(text, options);
  }
  const root =
    kind === "svg"
      ? defaultTreeAdapter.createElement("svg", html.NS.SVG, [])
      : defaultTreeAdapter.createElement("math", html.NS.MATHML, []);
  return parseFragment(root, text, options);
}
