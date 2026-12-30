/**
 * Whether a property takes what its attribute's converter returns: yes, no, or
 * a gap when the converter's signatures do not tell.
 */

import type { Type } from "@typescript/native/sync";

import type { ReactiveProperty } from "./class-attributes.ts";
import type { CheckedAttribute, Converted } from "./converted.ts";
import { elementType, type FileTypes } from "./elements.ts";
import type { Mismatch } from "./mismatches.ts";
import type { Answer } from "./questions.ts";
import { unionParts } from "./rendered.ts";
import type { TypedFile } from "./typed-file.ts";

/** TypeScript's errors for a value that does not fit where it goes. */
const MISFITS = new Set<number>([2322, 2375, 2412, 2820]);

/** Whether a converted value leaves the property as it was, so that no type has to take it. */
function keepsDefault({ native }: FileTypes, { options }: ReactiveProperty, part: Type): boolean {
  return options.has("useDefault") && (part.flags & native.TypeFlags.Nullable) !== 0;
}

/** Whether a property that is read and written as one type takes a value. */
export function isTaken(
  types: FileTypes,
  { attribute, property }: CheckedAttribute,
  value: Type[],
): boolean {
  const { checker, native } = types;
  const element = elementType(types, attribute.element);
  const symbol =
    element === null || element === undefined
      ? undefined
      : checker.getPropertyOfType(element, property.name);
  // A setter can take another type than its getter returns.
  if (symbol === undefined || (symbol.flags & native.SymbolFlags.SetAccessor) !== 0) {
    return false;
  }
  const type = checker.getTypeOfSymbol(symbol);
  return value.every(
    (part) => keepsDefault(types, property, part) || checker.isTypeAssignableTo(part, type),
  );
}

/** A converted value with the question about it. */
interface AskedConversion extends Converted {
  answer: Answer;
}

/** The members of a type that may be missing. */
function typeParts(type: Type | null): Type[] | null {
  return type === null ? null : unionParts(type);
}

/** What TypeScript's answer about a converted value comes to. */
export function answerMismatch(
  file: TypedFile,
  types: FileTypes,
  { attribute, property }: CheckedAttribute,
  { read, answer }: AskedConversion,
): Mismatch | null {
  const { checker, native } = types;
  if (answer.problems.some(({ part }) => part === "VALUE")) {
    file.addGap(attribute.range, "the signatures of its converter do not take its text");
    return null;
  }
  const expected = answer.expected();
  const parts = read === null ? typeParts(answer.type()) : read(types);
  if (expected === null || expected.isErrorType() || parts === null) {
    file.addGap(attribute.range, "the type of its property cannot be resolved");
    return null;
  }
  const misfits = parts.filter(
    (part) => !keepsDefault(types, property, part) && !checker.isTypeAssignableTo(part, expected),
  );
  const [first] = misfits;
  if (first === undefined) {
    return null;
  }
  const isNullable = (part: Type): boolean => (part.flags & native.TypeFlags.Nullable) !== 0;
  const isCertain = parts.every((part) => isNullable(part) || part.isLiteralType());
  // A `null` among other results can be the one for a missing attribute.
  const wrong =
    misfits.find((part) => !isNullable(part)) ??
    (parts.every((part) => isNullable(part)) ? first : null);
  if (!isCertain || wrong === null) {
    const result = parts.map((part) => checker.typeToString(part)).join(" | ");
    file.addGap(
      attribute.range,
      `its text becomes \`${result}\`, and its property takes only a part of that`,
    );
    return null;
  }
  const message =
    answer.problems.find(({ code }) => MISFITS.has(code))?.message ??
    `Type '${checker.typeToString(wrong)}' is not assignable to type '${checker.typeToString(expected)}'.`;
  return { messageId: "assignment", data: { message } };
}
