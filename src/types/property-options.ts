/**
 * Reading the options object of a reactive property, and the attribute Lit
 * derives from it.
 */

import type { Expression, PropertyKey } from "oxc-parser";

import { follow, type Located, type ValueNode } from "./class-source.ts";

/** The options of a property as written, by name. */
export type Options = Map<string, Located<Expression>>;

/** The name of a member or an object entry, or `null` when it is computed. */
export function propertyKey(key: PropertyKey, computed: boolean): string | null {
  if (key.type === "Literal") {
    return String(key.value);
  }
  if (key.type === "PrivateIdentifier") {
    return `#${key.name}`;
  }
  return key.type === "Identifier" && !computed ? key.name : null;
}

/** The entries of an object literal, spread ones included, or `null` when it is computed. */
export function objectEntries(located: Located<ValueNode>): Options | null {
  const followed = follow(located);
  if (followed.kind !== "VALUE" || followed.value.node.type !== "ObjectExpression") {
    return null;
  }
  const { scope, node } = followed.value;
  const entries: Options = new Map();
  for (const entry of node.properties) {
    if (entry.type === "SpreadElement") {
      const { argument } = entry;
      if (argument.type === "MemberExpression" && argument.object.type === "Super") {
        continue;
      }
      const spread = objectEntries({ scope, node: argument });
      if (spread === null) {
        return null;
      }
      for (const [name, value] of spread) {
        entries.set(name, value);
      }
      continue;
    }
    const name = propertyKey(entry.key, entry.computed);
    if (name === null) {
      return null;
    }
    entries.set(name, { scope, node: entry.value });
  }
  return entries;
}

/** The value of an option that is a literal, or `undefined` for anything else. */
function literalOption(options: Options, name: string): string | boolean | undefined {
  const option = options.get(name);
  const followed = option === undefined ? null : follow(option);
  const node = followed?.kind === "VALUE" ? followed.value.node : null;
  if (node?.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? undefined;
  }
  return node?.type === "Literal" &&
    (typeof node.value === "string" || typeof node.value === "boolean")
    ? node.value
    : undefined;
}

/**
 * The attribute Lit observes for a property, `null` for none, or `undefined`
 * when the source does not settle it.
 */
export function attributeName(name: string, options: Options): string | null | undefined {
  if (options.has("state")) {
    const state = literalOption(options, "state");
    if (state !== false) {
      return state === true ? null : undefined;
    }
  }
  if (!options.has("attribute")) {
    return name.toLowerCase();
  }
  const attribute = literalOption(options, "attribute");
  switch (attribute) {
    case true:
      return name.toLowerCase();
    case false:
      return null;
    default:
      return attribute;
  }
}
