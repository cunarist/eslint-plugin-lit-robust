/**
 * What an attribute's text is after its conversion, and which texts no
 * conversion can read.
 */

import type { Type } from "@typescript/native/sync";

import type { AttributeText } from "./attribute-text.ts";
import type { ReactiveProperty } from "./class-attributes.ts";
import { callConverter, type Conversion } from "./converters.ts";
import type { FileTypes } from "./elements.ts";
import type { Mismatch } from "./mismatches.ts";
import { unionParts } from "./rendered.ts";
import type { TemplateAttribute } from "./template-model.ts";

/** An attribute with the property it sets. */
export interface CheckedAttribute {
  attribute: TemplateAttribute;
  property: ReactiveProperty;
  text: AttributeText;
}

/** What an attribute sets its property to. */
export interface Converted {
  /** An expression of it, for TypeScript to assign. */
  value: string;
  /** Its type by the types at hand, or `null` when TypeScript has to tell. */
  read: ReadConverted | null;
}

/** Reads the type a property is set to, in the types of the current round. */
type ReadConverted = (types: FileTypes) => Type[] | null;

/** Whether a text is not JSON, which Lit reads as `null`. */
function isNotJson(text: string): boolean {
  try {
    JSON.parse(text);
    return false;
  } catch {
    return true;
  }
}

/** Whether a text is not a number, which Lit reads as `NaN`. */
function isNotNumber(text: string): boolean {
  return Number.isNaN(Number(text));
}

/** What Lit's own conversion for `Boolean` gets wrong about a text. */
function presenceMismatch({ attribute, text }: CheckedAttribute): Mismatch | null {
  const { name, bindings } = attribute;
  if (text.literals?.includes("false") !== true) {
    return null;
  }
  return bindings.length > 0 && text.literals.every((item) => item === "true" || item === "false")
    ? { messageId: "booleanAttribute", data: { name, type: "boolean" } }
    : { messageId: "falseAttribute", data: { name } };
}

/** What is certainly wrong with a text before any type counts. */
export function textMismatch(checked: CheckedAttribute, conversion: Conversion): Mismatch | null {
  const { attribute, text } = checked;
  switch (conversion.kind) {
    case "BOOLEAN":
      return presenceMismatch(checked);
    case "NUMBER":
    case "JSON": {
      const wrong = text.literals?.find(conversion.kind === "NUMBER" ? isNotNumber : isNotJson);
      const messageId = conversion.kind === "NUMBER" ? "notNumber" : "notJson";
      return wrong === undefined
        ? null
        : { messageId, data: { name: attribute.name, text: JSON.stringify(wrong) } };
    }
    default:
      return null;
  }
}

/** The numbers texts stand for, or `null` when one of them has no literal type. */
function numbersOf({ literals }: AttributeText): number[] | null {
  const numbers = literals?.map(Number) ?? null;
  return numbers?.every((value) => Number.isFinite(value)) === true ? numbers : null;
}

/** What a conversion makes of a text, or `null` when any property type takes it. */
export function convert(text: AttributeText, conversion: Conversion): Converted | null {
  switch (conversion.kind) {
    case "TEXT":
      return {
        value: `null! as ${text.source}`,
        read: ({ checker }) =>
          text.literals?.map((item) => checker.getStringLiteralType(item)) ?? [
            checker.getStringType(),
          ],
      };
    case "NUMBER": {
      const numbers = numbersOf(text);
      return {
        value: `null! as ${numbers?.join(" | ") ?? "number"}`,
        read: ({ checker }) =>
          numbers?.map((item) => checker.getNumberLiteralType(item)) ?? [checker.getNumberType()],
      };
    }
    case "BOOLEAN":
      return { value: "null! as true", read: ({ checker }) => [checker.getTrueType()] };
    case "RETURNS":
      return {
        value: "null!",
        read: (types) => {
          const type = conversion.read(types);
          return type === null ? null : unionParts(type);
        },
      };
    case "CALL":
      return { value: callConverter(conversion, text), read: null };
    default:
      return null;
  }
}
