/**
 * What an assignment to a property comes to by the types at hand, without a
 * question. That is exact only when neither side depends on the other:
 *
 * - the value's type is the same wherever it stands. An object literal can have
 *   excess properties, a function takes its parameter types from the property,
 *   and a generic call can take its type arguments from it;
 * - the property is written as the type it is read as, and can be written.
 *
 * Anything else has to be asked.
 */

import type { Node } from "@typescript/native/ast";
import type {
  Checker,
  ModifierFlags as Modifiers,
  Symbol as TypeSymbol,
  Type,
} from "@typescript/native/sync";
import type { TSESTree } from "@typescript-eslint/types";

import type { LitRuleContext } from "#helpers";

import { type FileTypes, knownType } from "./elements.ts";
import type { TemplateElement } from "./template-model.ts";

/** Whether a file can ask TypeScript to report no errors, which only a question shows. */
export function canBeSilenced({ sourceCode }: LitRuleContext): boolean {
  return sourceCode.text.includes("@ts-nocheck");
}

/** Whether no signature a function can be called or constructed with is generic. */
function isPlainFunction(
  { native, checker, typeAt, file }: FileTypes,
  callee: TSESTree.Node,
  kind: "Call" | "Construct",
): boolean {
  const type = typeAt(file.path, callee.range);
  const signatures =
    type === null
      ? []
      : checker.getSignaturesOfType(checker.getNonNullableType(type), native.SignatureKind[kind]);
  return (
    signatures.length > 0 &&
    signatures.every(({ typeParameters }) => (typeParameters?.length ?? 0) === 0)
  );
}

/** Whether a type annotation is the `const` of `as const`. */
function isConst(node: TSESTree.TypeNode): boolean {
  return (
    node.type === "TSTypeReference" &&
    node.typeName.type === "Identifier" &&
    node.typeName.name === "const"
  );
}

/** The expressions whose type does not depend on where they stand. */
const FIXED = new Set<string>([
  "BinaryExpression",
  "Identifier",
  "Literal",
  "MemberExpression",
  "TemplateLiteral",
  "ThisExpression",
  "UnaryExpression",
]);

/** The expressions a value is made of that stand where it stands, or `null` for any other. */
function passedOn(node: TSESTree.Node): (TSESTree.Node | null)[] | null {
  switch (node.type) {
    case "ConditionalExpression":
      return [node.consequent, node.alternate];
    case "LogicalExpression":
      return [node.left, node.right];
    case "ArrayExpression":
      return node.elements;
    case "SpreadElement":
      return [node.argument];
    case "ChainExpression":
    case "TSNonNullExpression":
    case "TSSatisfiesExpression":
      return [node.expression];
    case "TSAsExpression":
    case "TSTypeAssertion":
      // Any other cast has the type it names.
      return isConst(node.typeAnnotation) ? [node.expression] : [];
    default:
      return null;
  }
}

/** Whether an expression has the same type, and the same errors, whatever it is assigned to. */
export function isSettled(types: FileTypes, node: TSESTree.Node): boolean {
  switch (node.type) {
    case "CallExpression":
      return isPlainFunction(types, node.callee, "Call");
    case "NewExpression":
      return isPlainFunction(types, node.callee, "Construct");
    case "TaggedTemplateExpression":
      return isPlainFunction(types, node.tag, "Call");
    default: {
      const inner = passedOn(node);
      return inner === null
        ? FIXED.has(node.type)
        : inner.every((part) => part !== null && isSettled(types, part));
    }
  }
}

/** The types of properties so far, by checker, since files that are checked as saved share one. */
const settableTypes = new WeakMap<Checker, Map<string, Type | null>>();

/** Whether a node of a declaration says which modifiers it has. */
function hasModifiers(node: Node): node is Node & { modifierFlags: Modifiers } {
  return "modifierFlags" in node;
}

/** Whether any code can write a property, as the type it is read as. */
function isPlain({ native, checker }: FileTypes, symbol: TypeSymbol): boolean {
  const { SymbolFlags, ModifierFlags } = native;
  const hasSetter = (symbol.flags & SymbolFlags.SetAccessor) !== 0;
  // A member of an interface has no modifier to hide it.
  if (((checker.getParentOfSymbol(symbol)?.flags ?? 0) & SymbolFlags.Interface) !== 0) {
    return !hasSetter;
  }
  const hidden = ModifierFlags.Private | ModifierFlags.Protected;
  const { declarations } = symbol;
  return (
    declarations.length > 0 &&
    declarations.every((declaration) => {
      const node = declaration.resolve();
      return (
        node !== undefined &&
        hasModifiers(node) &&
        (node.modifierFlags & hidden) === 0 &&
        // An `accessor` field counts as a setter too, but has one type.
        (!hasSetter || (node.modifierFlags & ModifierFlags.Accessor) !== 0)
      );
    })
  );
}

/** Finds the type a property is both read and written as. */
function readSettableType(types: FileTypes, element: Type, name: string): Type | null {
  const { checker } = types;
  const symbol = checker.getPropertyOfType(element, name);
  if (symbol === undefined || checker.isReadonlySymbol(symbol) || !isPlain(types, symbol)) {
    return null;
  }
  // An optional property may not take `undefined`.
  return checker.getNonMissingTypeOfSymbol(symbol);
}

/**
 * The type a property of an element takes, or `null` when only a question
 * tells: when a setter can take another type, or it is not there to be set.
 */
export function settableType(
  types: FileTypes,
  element: TemplateElement,
  name: string,
): Type | null {
  const type = knownType(types, element);
  if (type === null) {
    return null;
  }
  const known = settableTypes.get(types.checker) ?? new Map<string, Type | null>();
  settableTypes.set(types.checker, known);
  const key = `${type.id} ${name}`;
  const cached = known.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const found = readSettableType(types, type, name);
  known.set(key, found);
  return found;
}
