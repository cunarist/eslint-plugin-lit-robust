/**
 * The texts an attribute can have. Lit writes every value into an attribute as
 * text, so a converter sees `"5"` for `size=${5}`.
 */

import type { Type } from "@typescript/native/sync";

import type { FileTypes } from "./elements.ts";
import { concreteParts } from "./mismatches.ts";
import type { Rendered } from "./rendered.ts";
import { isWhole, type TemplateAttribute, type TemplateBinding } from "./template-model.ts";

/** The texts of an attribute. */
export interface AttributeText {
  /** Their type, as TypeScript source. */
  source: string;
  /** Each of them, or `null` when some are not known. */
  literals: string[] | null;
}

/** What each binding renders. A binding that a gap or another error covers has nothing here. */
export type RenderedBindings = Map<TemplateBinding, Rendered>;

/** How many texts are listed one by one. */
const MAX_LITERALS = 1000;

/** Exact texts. */
function literalTexts(literals: string[]): AttributeText {
  return { source: literals.map((text) => JSON.stringify(text)).join(" | "), literals };
}

/** The type of texts written one after another. */
function joined(pieces: string[]): string {
  return `\`${pieces.map((piece) => `\${${piece}}`).join("")}\``;
}

/** The type of the text a value of one type becomes, as TypeScript source. */
function textSource(types: FileTypes, type: Type): string {
  const { TypeFlags } = types.native;
  if (type.isLiteralType()) {
    return JSON.stringify(String(type.value));
  }
  if (type.isTemplateLiteralType()) {
    const holes = type.getTypes().map((hole) => textSource(types, hole));
    return joined(
      type.texts.flatMap((text, index) => [JSON.stringify(text), ...holes.slice(index, index + 1)]),
    );
  }
  if ((type.flags & TypeFlags.Number) !== 0) {
    return joined(["number"]);
  }
  return (type.flags & TypeFlags.BigInt) === 0 ? "string" : joined(["bigint"]);
}

/** The texts one binding writes, or `null` when it writes none. */
function boundText(types: FileTypes, value: Type[], isAlone: boolean): AttributeText | null {
  const { TypeFlags } = types.native;
  const literals = new Set<string>();
  const sources = new Set<string>();
  for (const type of concreteParts(types, value)) {
    if ((type.flags & TypeFlags.Nullable) !== 0) {
      // Lit writes it as an empty text, which `no-nullable-attribute-binding` reports.
      if (!isAlone) {
        literals.add("");
      }
    } else if (type.isLiteralType()) {
      literals.add(String(type.value));
    } else if ((type.flags & TypeFlags.Never) === 0) {
      sources.add(textSource(types, type));
    }
  }
  if (sources.size === 0) {
    return literals.size === 0 ? null : literalTexts([...literals]);
  }
  const known = [...literals].map((text) => JSON.stringify(text));
  return { source: [...known, ...sources].join(" | "), literals: null };
}

/** The texts of an attribute with text around its bindings, or with several of them. */
function mixedText(strings: string[], bound: AttributeText[]): AttributeText {
  let literals: string[] | null = [""];
  const pieces: string[] = [];
  for (const [index, text] of strings.entries()) {
    const next = bound[index];
    pieces.push(JSON.stringify(text), ...(next === undefined ? [] : [next.source]));
    const tails: string[] | null = next === undefined ? [""] : next.literals;
    literals =
      literals === null || tails === null || literals.length * tails.length > MAX_LITERALS
        ? null
        : literals.flatMap((head) => tails.map((tail) => `${head}${text}${tail}`));
  }
  return literals === null ? { source: joined(pieces), literals } : literalTexts(literals);
}

/**
 * The texts an attribute can have when it is there, or `null` when that is not
 * known or it never is.
 */
export function attributeText(
  types: FileTypes,
  attribute: TemplateAttribute,
  rendered: RenderedBindings,
): AttributeText | null {
  const { kind, strings, bindings } = attribute;
  if (kind === "BOOLEAN_ATTRIBUTE") {
    return literalTexts([""]);
  }
  const whole = isWhole(attribute);
  const bound: AttributeText[] = [];
  for (const binding of bindings) {
    const value = rendered.get(binding);
    const text = value === undefined ? null : boundText(types, value.parts, whole);
    if (text === null) {
      return null;
    }
    bound.push(text);
  }
  const [only] = bound;
  return whole && only !== undefined ? only : mixedText(strings, bound);
}
