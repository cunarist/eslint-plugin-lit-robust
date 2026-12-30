/**
 * What is wrong with a value by the kind of binding it is in, for the kinds
 * that no assignment in TypeScript stands for. Each check answers the message
 * and its data, `null` for a value that is fine.
 */

import type { Signature, Type } from "@typescript/native/sync";

import type { FileTypes } from "./elements.ts";
import { callSignatures, type Rendered, unionParts } from "./rendered.ts";

/** A mismatch, as `context.report` takes it. */
export interface Mismatch {
  messageId: string;
  data: Record<string, string>;
}

/** The attributes HTML defines as boolean: on whenever they are there, whatever the value. */
const BOOLEAN_ATTRIBUTES = new Set<string>([
  "allowfullscreen",
  "async",
  "autofocus",
  "autoplay",
  "checked",
  "controls",
  "default",
  "defer",
  "disabled",
  "formnovalidate",
  "hidden",
  "inert",
  "ismap",
  "itemscope",
  "loop",
  "multiple",
  "muted",
  "nomodule",
  "novalidate",
  "open",
  "playsinline",
  "readonly",
  "required",
  "reversed",
  "selected",
  "shadowrootclonable",
  "shadowrootdelegatesfocus",
  "shadowrootserializable",
]);

/** Whether HTML turns an attribute on by its presence alone. */
export function isBooleanAttribute(name: string): boolean {
  return BOOLEAN_ATTRIBUTES.has(name.toLowerCase());
}

/** The types a value can really have, with each type parameter as its constraint. */
export function concreteParts({ native, checker }: FileTypes, parts: Type[]): Type[] {
  return parts.flatMap((part) => {
    if ((part.flags & native.TypeFlags.Instantiable) === 0) {
      return [part];
    }
    return unionParts(checker.getBaseConstraintOfType(part) ?? checker.getUnknownType());
  });
}

/** Whether a type is a primitive, a branded one such as `string & { brand: 1 }` included. */
function isPrimitive({ native }: FileTypes, type: Type): boolean {
  return (type.isIntersectionType() ? type.getTypes() : [type]).some(
    ({ flags }) => (flags & native.TypeFlags.Primitive) !== 0,
  );
}

/** Whether a type says nothing about its values: `unknown`, or `{}`, which is `unknown` less nullish. */
export function isOpen({ native, checker }: FileTypes, type: Type): boolean {
  return (
    (type.flags & native.TypeFlags.Unknown) !== 0 ||
    ((type.flags & native.TypeFlags.Object) !== 0 &&
      checker.isTypeAssignableTo(checker.getStringType(), type))
  );
}

/** Whether every value of a type is truthy. */
function isTruthy(types: FileTypes, type: Type): boolean {
  if (type.isLiteralType()) {
    return Boolean(type.value);
  }
  return (
    (type.flags & (types.native.TypeFlags.AnyOrUnknown | types.native.TypeFlags.Never)) === 0 &&
    !isPrimitive(types, type) &&
    !isOpen(types, type)
  );
}

/** What is wrong with a value in `?name=${...}`, which Lit only tests for truth. */
export function booleanMismatch(types: FileTypes, name: string, value: Type[]): Mismatch | null {
  const { native, checker } = types;
  const parts = concreteParts(types, value);
  const text = parts.find(({ flags }) => (flags & native.TypeFlags.String) !== 0);
  if (text !== undefined) {
    return { messageId: "booleanText", data: { name } };
  }
  const [first] = parts;
  const isFixed =
    first !== undefined &&
    parts.every((part) => isTruthy(types, part)) &&
    !parts.every((part) => part.isBooleanLiteralType());
  return isFixed
    ? { messageId: "alwaysOn", data: { name, type: checker.typeToString(first) } }
    : null;
}

/** Whether a type has a string conversion of its own, such as `URL` has. */
function hasOwnText({ checker }: FileTypes, type: Type): boolean {
  const method = checker.getPropertyOfType(type, "toString");
  const owner = method === undefined ? undefined : checker.getParentOfSymbol(method);
  return owner !== undefined && owner.name !== "Object";
}

/** Whether a type becomes useful text in an attribute. */
function isText(types: FileTypes, type: Type): boolean {
  const { checker, native } = types;
  if ((type.flags & native.TypeFlags.ESSymbolLike) !== 0) {
    return false;
  }
  return (
    isPrimitive(types, type) ||
    (type.flags & (native.TypeFlags.AnyOrUnknown | native.TypeFlags.Never)) !== 0 ||
    (callSignatures(types, type).length === 0 &&
      !checker.isArrayLikeType(type) &&
      hasOwnText(types, type))
  );
}

/** What is wrong with a value that `name=${...}` cannot write as useful text. */
export function lostText(types: FileTypes, name: string, value: Type[]): Mismatch | null {
  const { checker } = types;
  const lost = concreteParts(types, value).find((part) => !isText(types, part));
  if (lost === undefined) {
    return null;
  }
  const messageId = checker.isArrayLikeType(lost) ? "attributeList" : "attributeObject";
  return { messageId, data: { name, type: checker.typeToString(lost) } };
}

/** What is wrong with a value in `name=${...}` on an element of the browser's own. */
export function attributeMismatch(types: FileTypes, name: string, value: Type[]): Mismatch | null {
  const { checker, native } = types;
  const { TypeFlags } = native;
  const parts = concreteParts(types, value);
  const lost = lostText(types, name, value);
  if (lost !== null) {
    return lost;
  }
  const switches = TypeFlags.BooleanLike | TypeFlags.NumberLike | TypeFlags.String;
  const always = isBooleanAttribute(name)
    ? parts.find(({ flags }) => (flags & switches) !== 0)
    : undefined;
  if (always === undefined) {
    return null;
  }
  // A union holds `boolean` as `false` and `true`.
  const type = checker.typeToString(checker.getBaseTypeOfLiteralType(always));
  return { messageId: "booleanAttribute", data: { name, type } };
}

/** What a listener is checked against. */
export interface ListenerTarget {
  name: string;
  /** The type `addEventListener` takes for the event, or `null` when it is not known. */
  listener: Type | null;
}

/** The type of an event that its element declares, or `null` for an undeclared one. */
function declaredEvent(types: FileTypes, listener: Type): Type | null {
  // The overload for any other name takes this union of the DOM types.
  if (listener.getAliasSymbol()?.name === "EventListenerOrEventListenerObject") {
    return null;
  }
  const signatures = unionParts(listener).flatMap((part) => callSignatures(types, part));
  const [signature] = signatures;
  return signature === undefined || signature.parameters.length === 0
    ? null
    : types.checker.getParameterType(signature, 0);
}

/** Whether a function can be called with an event and nothing else. */
function takesEvent({ checker }: FileTypes, signature: Signature, event: Type): boolean {
  return (
    signature.parameters.length === 0 ||
    checker.isTypeAssignableTo(event, checker.getParameterType(signature, 0))
  );
}

/** What is wrong with a value in `@name=${...}`. */
export function eventMismatch(
  types: FileTypes,
  { name, listener }: ListenerTarget,
  value: Type[],
): Mismatch | null {
  const { native, checker } = types;
  const { TypeFlags } = native;
  const event = listener === null ? null : declaredEvent(types, listener);
  for (const part of concreteParts(types, value)) {
    if ((part.flags & (TypeFlags.Any | TypeFlags.Never | TypeFlags.Nullable)) !== 0) {
      continue;
    }
    const type = checker.typeToString(part);
    const method = checker.getTypeOfPropertyOfType(part, "handleEvent");
    const signatures = [part, ...(method === undefined ? [] : [method])].flatMap((called) =>
      callSignatures(types, called),
    );
    // The global `Function` can be called with anything, and says so by name only.
    if (signatures.length === 0 && part.getSymbol()?.name !== "Function") {
      return { messageId: "notListener", data: { name, type } };
    }
    if (
      event !== null &&
      signatures.length > 0 &&
      !signatures.some((signature) => takesEvent(types, signature, event)) &&
      !(listener !== null && checker.isTypeAssignableTo(part, listener))
    ) {
      return { messageId: "event", data: { name, type, event: checker.typeToString(event) } };
    }
  }
  return null;
}

/** What is wrong with a value that stands alone on an element. */
export function elementMismatch(
  types: FileTypes,
  { parts, directives }: Rendered,
): Mismatch | null {
  const { native, checker } = types;
  // What a directive renders there goes nowhere.
  if (directives.length > 0) {
    return null;
  }
  const other = parts.find(
    (part) =>
      (part.flags & (native.TypeFlags.Any | native.TypeFlags.Nullable)) === 0 &&
      !(part.isBooleanLiteralType() && !part.value),
  );
  return other === undefined
    ? null
    : { messageId: "notDirective", data: { type: checker.typeToString(other) } };
}
