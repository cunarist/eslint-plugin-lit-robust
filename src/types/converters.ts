/**
 * What an attribute's text becomes on its way to the property. A converter is
 * read by its TypeScript signatures alone, never by its name or its body.
 * Without one, Lit's own conversion for the property's `type` applies.
 */

import type { Expression } from "oxc-parser";
import type { Signature, Type } from "@typescript/native/sync";

import { type Binding, declarationName, exportName, resolveExport } from "#helpers";

import type { AttributeText } from "./attribute-text.ts";
import type { ReactiveProperty } from "./class-attributes.ts";
import {
  follow,
  type Located,
  moduleScope,
  referencedBinding,
  unwrap,
  type ValueNode,
} from "./class-source.ts";
import type { FileTypes } from "./elements.ts";
import { callSignatures } from "./rendered.ts";

/** What Lit's own conversion does with a text, by the property's `type`. */
type Hint = "BOOLEAN" | "NUMBER" | "JSON" | "TEXT";

/** Reads the type a converter returns, in the types of the current round. */
type ReadResult = (types: FileTypes) => Type | null;

/** What the text of an attribute goes through. */
export type Conversion =
  | { kind: Hint }
  /** A converter with one signature for a text, which returns the same for all of them. */
  | { kind: "RETURNS"; read: ReadResult }
  /** A converter TypeScript has to call, as source up to and after its text. */
  | { kind: "CALL"; open: string; close: string }
  /** Nothing says. The reason ends a sentence. */
  | { kind: "UNKNOWN"; reason: string };

/** The constructors Lit's own conversion knows. */
const HINTS = new Map<string, Hint>([
  ["Array", "JSON"],
  ["Boolean", "BOOLEAN"],
  ["Number", "NUMBER"],
  ["Object", "JSON"],
  ["String", "TEXT"],
]);

/** The end of a TypeScript file's name, split around what its JavaScript ends in. */
const TYPESCRIPT_FILE: RegExp = /(?:\.d)?\.(?<kind>[cm]?)tsx?$/u;

/** Lit's own conversion for the `type` of a property. */
function defaultConversion(hint: Located<Expression> | undefined): Conversion {
  if (hint === undefined) {
    return { kind: "TEXT" };
  }
  const { scope } = hint;
  const node = unwrap(hint.node);
  if (
    node.type === "Identifier" &&
    !scope.locals.has(node.name) &&
    referencedBinding(scope, node) === null
  ) {
    const kind = HINTS.get(node.name);
    if (kind !== undefined) {
      return { kind };
    }
  }
  return follow({ scope, node }).kind === "VALUE"
    ? { kind: "TEXT" }
    : { kind: "UNKNOWN", reason: "the `type` of its property is computed" };
}

/** The name a declaration is exported under from its own file, or `null` for none. */
function exportedName({ module, node }: Binding & { kind: "declaration" }): string | null {
  const renamed = module.program.body.flatMap((statement) =>
    statement.type === "ExportNamedDeclaration"
      ? statement.specifiers.map(({ exported }) => exportName(exported))
      : [],
  );
  const names = [declarationName(node) ?? "default", ...renamed, "default"];
  const isIt = (name: string): boolean => {
    const found = resolveExport(module, name);
    return found?.kind === "declaration" && found.node === node;
  };
  return names.find((name) => isIt(name)) ?? null;
}

/** An expression of a value that works in any file, or `null` when no file exports it. */
function exportedText({ scope, node: written }: Located<ValueNode>): string | null {
  const node = unwrap(written);
  if (node.type === "Identifier" && scope.locals.has(node.name)) {
    return null;
  }
  const binding = referencedBinding(scope, node);
  if (binding?.kind === "declaration") {
    const { module, node: declaration } = binding;
    const name = exportedName(binding);
    if (name !== null) {
      const path = JSON.stringify(module.path.replace(TYPESCRIPT_FILE, ".$<kind>js"));
      return `(null! as typeof import(${path}))[${JSON.stringify(name)}]`;
    }
    // Another name for a value that is exported.
    const value = declaration.type === "VariableDeclarator" ? declaration.init : null;
    return value?.type === "Identifier" || value?.type === "MemberExpression"
      ? exportedText({ scope: moduleScope(module), node: value })
      : null;
  }
  if (node.type !== "MemberExpression" || node.computed) {
    return null;
  }
  const object = exportedText({ scope, node: node.object });
  return object === null ? null : `${object}.${node.property.name}`;
}

/** The function of a converter type that takes a text, with whether it is a method. */
interface Reader {
  type: Type;
  isMethod: boolean;
}

/** Finds the function Lit calls, or `null` when a converter has none. */
function converterReader(types: FileTypes, converter: Type): Reader | null {
  if (callSignatures(types, converter).length > 0) {
    return { type: converter, isMethod: false };
  }
  const method = types.checker.getTypeOfPropertyOfType(converter, "fromAttribute");
  return method === undefined
    ? null
    : { type: types.checker.getNonNullableType(method), isMethod: true };
}

/** The signatures that can take a text, without those only for a missing attribute. */
function textSignatures(types: FileTypes, type: Type): Signature[] {
  const { native, checker } = types;
  return callSignatures(types, type).filter(
    (signature) =>
      signature.parameters.length === 0 ||
      (checker.getParameterType(signature, 0).flags & native.TypeFlags.Null) === 0,
  );
}

/** The type of the one signature that takes any text, or `null` when there is not just one. */
function plainResult(types: FileTypes, reader: Type): Type | null {
  const { checker } = types;
  const signatures = textSignatures(types, reader);
  const [signature] = signatures;
  if (
    signature === undefined ||
    signatures.length > 1 ||
    signature.getTypeParameters().length > 0 ||
    (signature.parameters.length > 0 &&
      !checker.isTypeAssignableTo(checker.getStringType(), checker.getParameterType(signature, 0)))
  ) {
    return null;
  }
  return checker.getReturnTypeOfSignature(signature);
}

/** What a custom converter does, or `null` when it only writes attributes. */
function customConversion(
  types: FileTypes,
  { scope, node }: Located<Expression>,
): Conversion | null {
  const { TypeFlags } = types.native;
  const typeOf = (live: FileTypes): Type | null =>
    live.typeAt(scope.module.path, [node.start, node.end]);
  const converter = typeOf(types);
  if (converter === null || converter.isErrorType()) {
    return { kind: "UNKNOWN", reason: "the types of its converter are not known" };
  }
  if ((converter.flags & TypeFlags.AnyOrUnknown) !== 0) {
    return { kind: "UNKNOWN", reason: "its converter has no signatures" };
  }
  const reader =
    (converter.flags & TypeFlags.Nullable) === 0 ? converterReader(types, converter) : null;
  if (reader === null) {
    return null;
  }
  if (plainResult(types, reader.type) !== null) {
    const read = (live: FileTypes): Type | null => {
      const type = typeOf(live);
      const again = type === null ? null : converterReader(live, type);
      return again === null ? null : plainResult(live, again.type);
    };
    return { kind: "RETURNS", read };
  }
  const exported = exportedText({ scope, node });
  if (exported === null) {
    return {
      kind: "UNKNOWN",
      reason: "its converter returns a type for each text and is not exported",
    };
  }
  const takesHint = callSignatures(types, reader.type).some(
    ({ parameters }) => parameters.length > 1,
  );
  return {
    kind: "CALL",
    open: `${exported}${reader.isMethod ? ".fromAttribute!" : ""}(null! as `,
    // Without a contextual type, a converter cannot return just what is asked for.
    close: `${takesHint ? ", null! as any" : ""}) satisfies unknown`,
  };
}

/** What a property makes of the text of its attribute. */
export function conversionOf(types: FileTypes, { options }: ReactiveProperty): Conversion {
  const converter = options.get("converter");
  const custom = converter === undefined ? null : customConversion(types, converter);
  return custom ?? defaultConversion(options.get("type"));
}

/** The texts an attribute can have, as the argument of a converter. */
export function callConverter(
  { open, close }: Conversion & { kind: "CALL" },
  text: AttributeText,
): string {
  return `${open}(${text.source})${close}`;
}
