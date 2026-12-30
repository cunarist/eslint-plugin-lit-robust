/**
 * What Lit makes of a bound value, by type. A directive counts as what its
 * `render` returns, and `nothing` and `noChange` as no value.
 *
 * Nothing here knows a directive by name. Every directive function returns
 * `DirectiveResult<C>`, whose `C` is the type of its class, so the class's
 * `render` and `update` say what it renders and where it can run.
 */

import type { Signature, Symbol as TypeSymbol, Type } from "@typescript/native/sync";

import type { FileTypes } from "./elements.ts";
import type { BindingKind } from "./template-model.ts";

/** A value that may hold a directive, taken apart. */
export interface Rendered {
  /** The types that reach the DOM, with every union and directive taken apart. */
  parts: Type[];
  /** Whether `nothing` is among them. It removes an attribute and sets a property to `undefined`. */
  hasNothing: boolean;
  /** Whether Lit changes the value, so that TypeScript's view of it is not what counts. */
  replaced: boolean;
  /** The instance types of the directives in it. */
  directives: Type[];
  /** Why some of it cannot be known, as `addGap` takes it, or `null`. */
  gap: string | null;
}

/** The folder of the package that declares what Lit itself recognizes. */
const LIT_HTML = "/lit-html/";

/** The gap of a directive whose types say nothing about its result. */
const SILENT_DIRECTIVE = "its directive does not say what it renders";

/** Whether a symbol is Lit's own declaration of a name. */
function isLits(symbol: TypeSymbol | undefined, name: string): boolean {
  return symbol?.name === name && symbol.declarations.some(({ path }) => path.includes(LIT_HTML));
}

/** The members of a union, or the type itself. */
export function unionParts(type: Type): Type[] {
  return type.isUnionType() ? [...type.getTypes()] : [type];
}

/** The signatures a value of a type can be called with. */
export function callSignatures({ native, checker }: FileTypes, type: Type): Signature[] {
  return [...checker.getSignaturesOfType(type, native.SignatureKind.Call)];
}

/** The instance type of the class in a `DirectiveResult`, or `null` when it names none. */
function directiveInstance({ native, checker }: FileTypes, result: Type): Type | null {
  const [directive] = result.isTypeReference() ? checker.getTypeArguments(result) : [];
  if (directive === undefined) {
    return null;
  }
  const [construct] = checker.getSignaturesOfType(directive, native.SignatureKind.Construct);
  return construct?.getReturnType() ?? null;
}

/** What a directive's `render` returns, by its last overload, or `null`. */
function renderType(types: FileTypes, instance: Type): Type | null {
  const render = types.checker.getTypeOfPropertyOfType(instance, "render");
  const signature = render === undefined ? undefined : callSignatures(types, render).at(-1);
  return signature?.getReturnType() ?? null;
}

/** Adds what a directive renders to a value. */
function addDirective(types: FileTypes, result: Type, rendered: Rendered): void {
  const instance = directiveInstance(types, result);
  const type = instance === null ? null : renderType(types, instance);
  if (instance === null || type === null) {
    rendered.gap = SILENT_DIRECTIVE;
    return;
  }
  rendered.directives.push(instance);
  if ((type.flags & types.native.TypeFlags.AnyOrUnknown) === 0) {
    addParts(types, type, rendered);
  } else {
    rendered.gap = SILENT_DIRECTIVE;
  }
}

/** Adds each member of a type to a value, as Lit takes it. */
function addParts(types: FileTypes, type: Type, rendered: Rendered): void {
  for (const part of unionParts(type)) {
    if (part.isErrorType()) {
      rendered.gap = "the type of its value cannot be resolved";
    } else if ((part.flags & types.native.TypeFlags.ESSymbol) !== 0) {
      rendered.gap = "its value is typed `symbol`, which hides whether it is `nothing`";
    } else if (part.isUniqueESSymbolType() && isLits(part.getSymbol(), "nothing")) {
      rendered.replaced = true;
      rendered.hasNothing = true;
    } else if (part.isUniqueESSymbolType() && isLits(part.getSymbol(), "noChange")) {
      rendered.replaced = true;
    } else if (part.isTypeReference() && isLits(part.getSymbol(), "DirectiveResult")) {
      rendered.replaced = true;
      addDirective(types, part, rendered);
    } else {
      rendered.parts.push(part);
    }
  }
}

/** Takes a value apart into what Lit renders for it. */
export function renderedValue(types: FileTypes, value: Type): Rendered {
  const rendered: Rendered = {
    parts: [],
    hasNothing: false,
    replaced: false,
    directives: [],
    gap: null,
  };
  addParts(types, value, rendered);
  return rendered;
}

/** The number Lit's `PartType` gives each kind of binding. */
const PART_TYPES = new Map<BindingKind, number>([
  ["ATTRIBUTE", 1],
  ["CHILD", 2],
  ["PROPERTY", 3],
  ["BOOLEAN_ATTRIBUTE", 4],
  ["EVENT", 5],
  ["ELEMENT", 6],
]);

/**
 * The part a directive's `update` asks for when it is never the one a binding
 * has, such as a `ChildPart` on an attribute. `null` when it can run there, or
 * when its types do not tell.
 */
export function mismatchedPart(
  types: FileTypes,
  directive: Type,
  kind: BindingKind,
): string | null {
  const { checker } = types;
  const update = checker.getTypeOfPropertyOfType(directive, "update");
  const signature = update === undefined ? undefined : callSignatures(types, update).at(-1);
  if (signature === undefined || signature.parameters.length === 0) {
    return null;
  }
  const part = checker.getParameterType(signature, 0);
  const accepted: number[] = [];
  for (const type of unionParts(part)) {
    const tag = checker.getTypeOfPropertyOfType(type, "type");
    for (const value of tag === undefined ? [] : unionParts(tag)) {
      if (!value.isNumberLiteralType()) {
        return null;
      }
      accepted.push(value.value);
    }
  }
  const actual = PART_TYPES.get(kind);
  return accepted.length === 0 || actual === undefined || accepted.includes(actual)
    ? null
    : checker.typeToString(part);
}
