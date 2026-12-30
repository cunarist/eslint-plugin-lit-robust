/**
 * What is wrong with the value of a property binding, which is checked as the
 * assignment it is.
 */

import type { Type } from "@typescript/native/sync";

import { isSettled, settableType } from "./at-hand.ts";
import { type FileTypes, MISSING_PROPERTY } from "./elements.ts";
import type { Mismatch } from "./mismatches.ts";
import type { Answer } from "./questions.ts";
import type { Rendered } from "./rendered.ts";
import type { TemplateBinding } from "./template-model.ts";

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

/** Whether a value fits its property by the types at hand. `false` is not a no, it has to be asked. */
export function fitsProperty(
  types: FileTypes,
  { attribute, expression }: TemplateBinding,
  value: Type,
  rendered: Rendered,
): boolean {
  if (attribute === null || !isSettled(types, expression)) {
    return false;
  }
  const type = settableType(types, attribute.element, attribute.name);
  const parts = rendered.replaced ? partsWithNothing(types, rendered) : [value];
  return type !== null && parts.every((part) => types.checker.isTypeAssignableTo(part, type));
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
