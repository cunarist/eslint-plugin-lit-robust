/**
 * `project/restricted-types`, a repo-local rule of the `project` plugin in
 * `scripts/project-lint.ts`.
 *
 * @module
 */

import type { TSESTree } from "@typescript-eslint/types";

import type { ProjectRule } from "./project-lint-types.ts";

/** A node that can carry the `readonly` modifier. */
type ReadonlyCarrier =
  | TSESTree.PropertyDefinition
  | TSESTree.TSAbstractPropertyDefinition
  | TSESTree.TSIndexSignature
  | TSESTree.TSParameterProperty
  | TSESTree.TSPropertySignature;

/** The built-in types that only wrap another in a read-only view. */
const READONLY_TYPE_NAMES = new Set<string>(["ReadonlyArray", "ReadonlyMap", "ReadonlySet"]);

/** Whether `object.property` is `globalThis` and a read-only collection type name. */
function isReadonlyMember(object: TSESTree.Node, property: TSESTree.Node): boolean {
  return (
    object.type === "Identifier" &&
    object.name === "globalThis" &&
    property.type === "Identifier" &&
    READONLY_TYPE_NAMES.has(property.name)
  );
}

/**
 * Whether `node` names a read-only collection type, bare as `ReadonlyMap` or
 * through `globalThis` as `globalThis.ReadonlyMap`, in a type name or in a
 * heritage clause expression.
 */
function isReadonlyTypeName(node: TSESTree.Node): boolean {
  if (node.type === "Identifier") {
    return READONLY_TYPE_NAMES.has(node.name);
  }
  if (node.type === "TSQualifiedName") {
    return isReadonlyMember(node.left, node.right);
  }
  if (node.type === "MemberExpression") {
    return !node.computed && isReadonlyMember(node.object, node.property);
  }
  return false;
}

/**
 * `restricted-types` - bans the `readonly` modifier and type operator, and the
 * `ReadonlyArray`, `ReadonlyMap` and `ReadonlySet` types, as a type reference,
 * a heritage clause (`extends`, `implements`), or a `globalThis.` name.
 */
export const restrictedTypesRule: ProjectRule = {
  meta: {
    type: "suggestion",
    docs: { description: "Disallow the readonly keyword" },
    schema: [],
    messages: { readonly: "Do not use the readonly keyword." },
  },
  create(context) {
    function checkModifier(node: ReadonlyCarrier): void {
      if (node.readonly) {
        context.report({ node, messageId: "readonly" });
      }
    }
    function checkHeritage(node: TSESTree.TSClassImplements | TSESTree.TSInterfaceHeritage): void {
      if (isReadonlyTypeName(node.expression)) {
        context.report({ node, messageId: "readonly" });
      }
    }
    return {
      PropertyDefinition: checkModifier,
      TSAbstractPropertyDefinition: checkModifier,
      TSMappedType(node: TSESTree.TSMappedType): void {
        if (node.readonly !== undefined && node.readonly !== false) {
          context.report({ node, messageId: "readonly" });
        }
      },
      TSIndexSignature: checkModifier,
      TSParameterProperty: checkModifier,
      TSPropertySignature: checkModifier,
      TSTypeReference(node: TSESTree.TSTypeReference): void {
        if (isReadonlyTypeName(node.typeName)) {
          context.report({ node, messageId: "readonly" });
        }
      },
      TSInterfaceHeritage: checkHeritage,
      TSClassImplements: checkHeritage,
      TSTypeOperator(node: TSESTree.TSTypeOperator): void {
        if (node.operator === "readonly") {
          context.report({ node, messageId: "readonly" });
        }
      },
    };
  },
};
