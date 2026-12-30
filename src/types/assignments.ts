/**
 * What is wrong with the value of a property binding, which is checked as the
 * assignment it is.
 */

import type { Type } from "@typescript/native/sync";

import type { FileTypes } from "./elements.ts";
import type { Mismatch } from "./mismatches.ts";
import type { Answer } from "./questions.ts";
import type { Rendered } from "./rendered.ts";

/** The errors for a property the element lacks, which `no-unknown-property` reports. */
const MISSING_PROPERTY = new Set<number>([2339, 2551]);

/** The mismatches TypeScript reports for a value assigned to a property. */
function assignmentMismatches({ problems }: Answer): Mismatch[] {
  return problems
    .filter(({ code, part }) => part === "VALUE" || !MISSING_PROPERTY.has(code))
    .map(({ message }) => ({ messageId: "assignment", data: { message } }));
}

/** What a value renders, with the `undefined` that stands for `nothing`. */
export function partsWithNothing({ checker }: FileTypes, { parts, hasNothing }: Rendered): Type[] {
  return hasNothing ? [...parts, checker.getUndefinedType()] : parts;
}

/** The mismatches of a property binding, with what a directive in it renders. */
export function propertyMismatches(
  types: FileTypes,
  answer: Answer,
  rendered: Rendered,
): Mismatch[] {
  const { checker } = types;
  if (!rendered.replaced) {
    return assignmentMismatches(answer);
  }
  const expected = answer.expected();
  if (expected === null) {
    return [];
  }
  return partsWithNothing(types, rendered)
    .filter((part) => !checker.isTypeAssignableTo(part, expected))
    .slice(0, 1)
    .map((part) => {
      const [from, to] = [checker.typeToString(part), checker.typeToString(expected)];
      return {
        messageId: "assignment",
        data: { message: `Type '${from}' is not assignable to type '${to}'.` },
      };
    });
}
