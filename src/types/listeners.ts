/**
 * What an element passes to a listener, from the overloads of its own
 * `addEventListener`, by the one TypeScript would pick for a call:
 *
 *     addEventListener<K extends keyof HTMLElementEventMap>(
 *       type: K,
 *       listener: (this: HTMLElement, ev: HTMLElementEventMap[K]) => any,
 *     ): void;
 */

import type { Checker, IndexedAccessType, Signature, Type } from "@typescript/native/sync";

import { type FileTypes, knownType } from "./elements.ts";
import { concreteParts, type Mismatch } from "./mismatches.ts";
import { callSignatures, unionParts } from "./rendered.ts";
import type { TemplateElement } from "./template-model.ts";

/** An event an element declares. */
interface DeclaredEvent {
  kind: "DECLARED";
  event: Type;
  /** Whether its listener can be an object with `handleEvent`. */
  takesObject: boolean;
}

/** What an element declares about an event. */
export type ListenerEvent =
  | DeclaredEvent
  /** Only the overload for any name takes it, or its listener is told nothing. */
  | { kind: "UNDECLARED" }
  /** An overload declares it in a way that cannot be read. */
  | { kind: "UNREADABLE" };

/** The events looked up so far with each checker, by element and name. */
const events = new WeakMap<Checker, Map<string, ListenerEvent>>();

/** Whether a type is `T[K]`. */
function isIndexedAccess({ native }: FileTypes, type: Type): type is IndexedAccessType {
  return (type.flags & native.TypeFlags.IndexedAccess) !== 0;
}

/** The event type a listener's parameter stands for in a call with a name, or `null`. */
function eventType(types: FileTypes, overload: Signature, event: Type, name: string): Type | null {
  const { checker } = types;
  if ((overload.typeParameters ?? []).length === 0) {
    return event;
  }
  return isIndexedAccess(types, event) &&
    event.getIndexType().id === checker.getParameterType(overload, 0).id
    ? (checker.getTypeOfPropertyOfType(event.getObjectType(), name) ?? null)
    : null;
}

/** Reads the event of the overload that takes a name. */
function readEvent(types: FileTypes, overload: Signature, name: string): ListenerEvent {
  const { checker } = types;
  const listener = checker.getParameterType(overload, 1);
  // The overload for any other name takes this union of the DOM types.
  if (listener.getAliasSymbol()?.name === "EventListenerOrEventListenerObject") {
    return { kind: "UNDECLARED" };
  }
  const parts = unionParts(listener);
  const [signature] = parts.flatMap((part) => callSignatures(types, part));
  if (signature === undefined || signature.parameters.length === 0) {
    return { kind: "UNDECLARED" };
  }
  const event = eventType(types, overload, checker.getParameterType(signature, 0), name);
  const takesObject = parts.some(
    (part) => checker.getPropertyOfType(part, "handleEvent") !== undefined,
  );
  return event === null ? { kind: "UNREADABLE" } : { kind: "DECLARED", event, takesObject };
}

/** Looks an event up in the overloads of an element type. */
function lookUpEvent(types: FileTypes, type: Type, name: string): ListenerEvent {
  const { checker } = types;
  const method = checker.getTypeOfPropertyOfType(type, "addEventListener");
  const literal = checker.getStringLiteralType(name);
  const overload = (method === undefined ? [] : callSignatures(types, method)).find((signature) => {
    const names = checker.getParameterType(signature, 0);
    return checker.isTypeAssignableTo(literal, checker.getBaseConstraintOfType(names) ?? names);
  });
  return overload === undefined ? { kind: "UNDECLARED" } : readEvent(types, overload, name);
}

/** Finds what an element passes to a listener of an event. */
export function listenerEvent(
  types: FileTypes,
  element: TemplateElement,
  name: string,
): ListenerEvent {
  const type = knownType(types, element);
  if (type === null) {
    return { kind: "UNDECLARED" };
  }
  const known = events.get(types.checker) ?? new Map<string, ListenerEvent>();
  events.set(types.checker, known);
  const key = `${type.id} ${name}`;
  const event = known.get(key) ?? lookUpEvent(types, type, name);
  known.set(key, event);
  return event;
}

/** A way a listener can be called. */
interface Handler {
  signature: Signature;
  /** Whether it is the `handleEvent` of an object. */
  isMethod: boolean;
}

/** The ways a listener can be called. */
function handlersOf(types: FileTypes, listener: Type): Handler[] {
  const method = types.checker.getTypeOfPropertyOfType(listener, "handleEvent");
  const methods = method === undefined ? [] : callSignatures(types, method);
  return [
    ...callSignatures(types, listener).map((signature) => ({ signature, isMethod: false })),
    ...methods.map((signature) => ({ signature, isMethod: true })),
  ];
}

/** Whether a listener can be called with an event and nothing else. */
function takesEvent(
  types: FileTypes,
  { signature, isMethod }: Handler,
  { event, takesObject }: DeclaredEvent,
): boolean {
  if (signature.parameters.length === 0) {
    return true;
  }
  const { checker, program } = types;
  const { strict, strictFunctionTypes } = program.getCompilerOptions();
  // TypeScript lets a method ask for a narrower event, and any function
  // without `strictFunctionTypes`.
  const isLoose = !(strictFunctionTypes ?? strict ?? true) || (isMethod && takesObject);
  // A type parameter takes what its constraint allows.
  return concreteParts(types, [checker.getParameterType(signature, 0)]).some(
    (parameter) =>
      checker.isTypeAssignableTo(event, parameter) ||
      (isLoose && checker.isTypeAssignableTo(parameter, event)),
  );
}

/** Whether a listener has functions, none of which takes an event. */
function refusesEvent(types: FileTypes, handlers: Handler[], event: ListenerEvent): boolean {
  return (
    event.kind === "DECLARED" &&
    handlers.length > 0 &&
    !handlers.some((handler) => takesEvent(types, handler, event))
  );
}

/** Whether TypeScript has to infer part of what a function takes, as in `<T>(event: Pick<T>)`. */
function isInferred({ native, checker }: FileTypes, { signature }: Handler): boolean {
  return (
    (signature.typeParameters ?? []).length > 0 &&
    (checker.getParameterType(signature, 0).flags & native.TypeFlags.Instantiable) === 0
  );
}

/** Why a value in `@name=${...}` cannot be checked, or `null` when it can. */
export function eventGap(types: FileTypes, event: ListenerEvent, value: Type[]): string | null {
  const handlers = concreteParts(types, value).map((part) => handlersOf(types, part));
  if (event.kind === "UNREADABLE" && handlers.some((ways) => ways.length > 0)) {
    return "the `addEventListener` of its element is too generic to tell the event";
  }
  const isUnclear = handlers.some(
    (ways) =>
      refusesEvent(types, ways, event) && ways.some((handler) => isInferred(types, handler)),
  );
  return isUnclear ? "its listener is too generic to tell what event it takes" : null;
}

/** What is wrong with a value in `@name=${...}`. */
export function eventMismatch(
  types: FileTypes,
  name: string,
  event: ListenerEvent,
  value: Type[],
): Mismatch | null {
  const { native, checker } = types;
  const { TypeFlags } = native;
  for (const part of concreteParts(types, value)) {
    if ((part.flags & (TypeFlags.Any | TypeFlags.Never | TypeFlags.Nullable)) !== 0) {
      continue;
    }
    const type = checker.typeToString(part);
    const handlers = handlersOf(types, part);
    // The global `Function` can be called with anything, and says so by name only.
    if (handlers.length === 0 && part.getSymbol()?.name !== "Function") {
      return { messageId: "notListener", data: { name, type } };
    }
    if (event.kind === "DECLARED" && refusesEvent(types, handlers, event)) {
      return { messageId: "event", data: { name, type, event: checker.typeToString(event.event) } };
    }
  }
  return null;
}
