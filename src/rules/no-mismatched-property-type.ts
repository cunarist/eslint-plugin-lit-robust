import type { Type } from "@typescript/native/sync";
import type { TSESTree } from "@typescript-eslint/types";

import {
  classMembers,
  type ClassNode,
  docsUrl,
  findDecorator,
  isLitComponent,
  keyName,
  type LitRule,
  type LitRuleContext,
  objectKeyName,
  staticPropertiesEntries,
  variableOf,
} from "#helpers";
import { checkTemplates, type FileTypes, requestTypes } from "#types";

/** What Lit's default converter makes of an attribute, by the `type` option. */
type Conversion = "STRING" | "NUMBER" | "BOOLEAN" | "JSON";

/** The `type` values Lit's default converter treats apart from a string. */
const CONVERSIONS = new Map<string, Conversion>([
  ["Number", "NUMBER"],
  ["Boolean", "BOOLEAN"],
  ["Object", "JSON"],
  ["Array", "JSON"],
]);

/** Each conversion, for messages. */
const RESULTS = new Map<Conversion, string>([
  ["STRING", "a string"],
  ["NUMBER", "a number"],
  ["BOOLEAN", "a boolean"],
  ["JSON", "parsed JSON"],
]);

/** A reactive property that an attribute is converted into. */
interface Converted {
  key: TSESTree.Node;
  name: string;
  conversion: Conversion;
  /** Where the declared type is read. */
  declared: TSESTree.Node;
  /** A `converter` option that may still leave reading to the default. */
  converter: TSESTree.Node | null;
}

/** How the options of a property read an attribute. */
interface Reading {
  conversion: Conversion;
  converter: TSESTree.Node | null;
}

/** The conversion a `type` option selects, or `null` when it cannot be told. */
function conversionOf(context: LitRuleContext, type: TSESTree.Node): Conversion | null {
  // A local name could stand for any of them.
  if (type.type !== "Identifier" || (variableOf(context, type)?.defs.length ?? 0) > 0) {
    return null;
  }
  return CONVERSIONS.get(type.name) ?? "STRING";
}

/** How an attribute is read, or `null` when the default converter may not read it. */
function reading(context: LitRuleContext, options: TSESTree.Node | undefined): Reading | null {
  const result: Reading = { conversion: "STRING", converter: null };
  if (options === undefined) {
    return result;
  }
  if (options.type !== "ObjectExpression") {
    return null;
  }
  for (const entry of options.properties) {
    if (entry.type === "SpreadElement" || entry.computed) {
      return null;
    }
    const { value } = entry;
    switch (objectKeyName(entry.key)) {
      case "type": {
        const conversion = conversionOf(context, value);
        if (conversion === null) {
          return null;
        }
        result.conversion = conversion;
        break;
      }
      case "attribute":
        if (value.type !== "Literal" || value.value === false) {
          return null;
        }
        break;
      case "state":
        if (value.type !== "Literal" || value.value === true) {
          return null;
        }
        break;
      case "converter":
        result.converter = value;
        break;
      default:
        break;
    }
  }
  return result;
}

/** Where a member declares its type: a setter's parameter counts over the rest. */
function declaredType(node: ClassNode, name: string): TSESTree.Node | null {
  let field: TSESTree.Node | null = null;
  for (const member of classMembers(node)) {
    if (!("key" in member) || member.computed || member.static || keyName(member.key) !== name) {
      continue;
    }
    if (member.type !== "MethodDefinition") {
      field = member.key;
    } else if (member.kind === "set") {
      return member.value.params[0] ?? null;
    }
  }
  return field;
}

/** The reactive properties of a class that the default converter may fill. */
function convertedProperties(context: LitRuleContext, node: ClassNode): Converted[] {
  const found: Converted[] = [];
  const add = (key: TSESTree.Node, name: string | null, options?: TSESTree.Node): void => {
    const how = reading(context, options);
    const declared = name === null ? null : declaredType(node, name);
    if (name !== null && declared !== null && how !== null) {
      found.push({ key, name, declared, ...how });
    }
  };
  for (const member of classMembers(node)) {
    for (const entry of staticPropertiesEntries(member)) {
      if (!entry.computed) {
        add(entry.key, objectKeyName(entry.key), entry.value);
      }
    }
    if (!("decorators" in member) || member.computed) {
      continue;
    }
    const expression = findDecorator(member.decorators ?? [], "property")?.expression;
    if (expression?.type === "CallExpression") {
      add(member.key, keyName(member.key), expression.arguments[0]);
    }
  }
  return found;
}

/** Whether a `converter` option leaves attributes to the default converter. */
function keepsDefault(types: FileTypes, converter: TSESTree.Node): boolean {
  const type = types.typeAt(types.file.path, converter.range);
  if (type === null || (type.flags & types.native.TypeFlags.Any) !== 0) {
    return false;
  }
  const { checker, native } = types;
  return (
    checker.getSignaturesOfType(type, native.SignatureKind.Call).length === 0 &&
    checker.getPropertyOfType(type, "fromAttribute") === undefined
  );
}

/**
 * Whether what a conversion gives can be the declared type. `null`, which a
 * removed attribute gives, is left to the author.
 */
function fits(types: FileTypes, conversion: Conversion, declared: Type): boolean {
  const { checker, native } = types;
  const flags = native.TypeFlags;
  // Not `getNonNullableType`, which turns a type parameter into an intersection.
  const members = (declared.isUnionType() ? declared.getTypes() : [declared]).filter(
    (member) => (member.flags & (flags.Null | flags.Undefined)) === 0,
  );
  if (conversion === "JSON") {
    const primitive =
      flags.StringLike |
      flags.NumberLike |
      flags.BooleanLike |
      flags.BigIntLike |
      flags.ESSymbolLike;
    return members.some((member) => (member.flags & primitive) === 0);
  }
  let converted = checker.getBooleanType();
  if (conversion === "STRING") {
    converted = checker.getStringType();
  } else if (conversion === "NUMBER") {
    converted = checker.getNumberType();
  }
  // Either way round, so that a union of literals takes its wider kind.
  return members.some(
    (member) =>
      (member.flags & flags.TypeParameter) !== 0 ||
      checker.isTypeAssignableTo(converted, member) ||
      checker.isTypeAssignableTo(member, converted),
  );
}

/**
 * `no-mismatched-property-type` - rejects a reactive property whose attribute
 * Lit converts to something the property's type cannot be.
 *
 * Lit's default converter follows the `type` option, not the TypeScript type.
 */
export const noMismatchedPropertyTypeRule: LitRule = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow a property `type` option that disagrees with the declared type",
      url: docsUrl("no-mismatched-property-type"),
    },
    schema: [],
    messages: {
      mismatch:
        "The attribute of `{{name}}` becomes {{result}}, but the property is `{{type}}`; change `type`, add a `converter`, or set `attribute: false`.",
    },
  },
  create(context) {
    const found: Converted[] = [];
    function visit(node: ClassNode): void {
      if (isLitComponent(node, context)) {
        const properties = convertedProperties(context, node);
        found.push(...properties);
        const [first] = properties;
        if (first !== undefined) {
          requestTypes(context, first.key.range);
        }
      }
    }
    const report = (types: FileTypes): void => {
      for (const { key, name, conversion, declared, converter } of found) {
        const type = types.typeAt(types.file.path, declared.range);
        if (
          type === null ||
          (converter !== null && !keepsDefault(types, converter)) ||
          fits(types, conversion, type)
        ) {
          continue;
        }
        const data = {
          name,
          result: RESULTS.get(conversion) ?? "",
          type: types.checker.typeToString(type),
        };
        context.report({ node: key, messageId: "mismatch", data });
      }
    };
    return {
      ...checkTemplates(context, () => report),
      ClassDeclaration(node: TSESTree.ClassDeclaration): void {
        visit(node);
      },
      ClassExpression(node: TSESTree.ClassExpression): void {
        visit(node);
      },
    };
  },
};
