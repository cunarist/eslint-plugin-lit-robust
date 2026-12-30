/**
 * What compiled JavaScript does to a class after its body: decorator calls
 * such as `__decorate([property()], XA.prototype, "size", void 0)`, and
 * statics assigned from outside, such as `XA.properties = {...}`.
 */

import {
  type CallExpression,
  type Class,
  type Expression,
  type Program,
  Visitor,
} from "oxc-parser";

import { litDecoratorName } from "#helpers";

import {
  type Located,
  referencedBinding,
  type SourceScope,
  unwrap,
  type ValueNode,
} from "./class-source.ts";

/** The decorators compiled code puts on a member of a class. */
export interface CompiledDecorators {
  className: string;
  member: string;
  decorators: Expression[];
}

/** The calls and strings of a module, in source order. */
export interface ModuleFacts {
  calls: CallExpression[];
  strings: LocatedString[];
}

/** A string literal's text and offset. */
export interface LocatedString {
  value: string;
  start: number;
}

/** The facts of each parsed module, which a changed file gets anew. */
const facts = new WeakMap<Program, ModuleFacts>();

/** Collects a module's calls and strings, once. */
export function moduleFacts(program: Program): ModuleFacts {
  const known = facts.get(program);
  if (known !== undefined) {
    return known;
  }
  const found: ModuleFacts = { calls: [], strings: [] };
  new Visitor({
    CallExpression(node): void {
      found.calls.push(node);
    },
    Literal(node): void {
      if (typeof node.value === "string") {
        found.strings.push({ value: node.value, start: node.start });
      }
    },
  }).visit(program);
  facts.set(program, found);
  return found;
}

/** Reads a call as compiled decorators on a class member, or `null`. */
export function compiledDecorators(node: ValueNode): CompiledDecorators | null {
  if (node.type !== "CallExpression") {
    return null;
  }
  const [list, target, key] = node.arguments;
  if (
    list?.type !== "ArrayExpression" ||
    target?.type !== "MemberExpression" ||
    target.computed ||
    target.property.name !== "prototype" ||
    target.object.type !== "Identifier" ||
    key?.type !== "Literal" ||
    typeof key.value !== "string"
  ) {
    return null;
  }
  const decorators = list.elements.filter(
    (element) => element !== null && element.type !== "SpreadElement",
  );
  return { className: target.object.name, member: key.value, decorators };
}

/** The expressions that run as statements of their own, in order. */
function runExpressions({ statements }: SourceScope): Expression[] {
  return statements.flatMap((statement) => {
    if (statement.type !== "ExpressionStatement") {
      return [];
    }
    const { expression } = statement;
    return expression.type === "SequenceExpression" ? expression.expressions : [expression];
  });
}

/** The names a class goes by among the statements around it. */
function classNames({ scope, node }: Located<Class>): Set<string> {
  const names = new Set<string>(node.id === null ? [] : [node.id.name]);
  for (const raw of scope.statements) {
    const statement =
      raw.type === "ExportNamedDeclaration" && raw.declaration !== null ? raw.declaration : raw;
    if (statement.type !== "VariableDeclaration") {
      continue;
    }
    for (const { id, init } of statement.declarations) {
      const value = init === null ? null : unwrap(init);
      if (
        id.type === "Identifier" &&
        (value === node || (value?.type === "Identifier" && names.has(value.name)))
      ) {
        names.add(id.name);
      }
    }
  }
  return names;
}

/** What compiled code adds to a class from outside its body. */
export interface ClassSetup {
  members: CompiledDecorators[];
  /** The statics it assigns, by name. */
  statics: Map<string, Located<Expression>>;
}

/** Reads what the statements around a class add to it. */
export function classSetup(located: Located<Class>): ClassSetup {
  const { scope } = located;
  const names = classNames(located);
  const setup: ClassSetup = { members: [], statics: new Map() };
  for (const expression of runExpressions(scope)) {
    const compiled = compiledDecorators(expression);
    if (compiled !== null && names.has(compiled.className)) {
      setup.members.push(compiled);
    }
    if (
      expression.type === "AssignmentExpression" &&
      expression.left.type === "MemberExpression" &&
      !expression.left.computed &&
      expression.left.object.type === "Identifier" &&
      names.has(expression.left.object.name)
    ) {
      setup.statics.set(expression.left.property.name, { scope, node: expression.right });
    }
  }
  return setup;
}

/** Whether a decorator declares a reactive property. */
export function isPropertyDecorator(scope: SourceScope, node: ValueNode): boolean {
  const callee = node.type === "CallExpression" ? node.callee : node;
  const name = litDecoratorName(referencedBinding(scope, callee));
  return name === "property" || name === "state";
}

/**
 * Whether a module uses Lit's property decorators in a compiled form that
 * `compiledDecorators` does not read, so that some properties are missing.
 */
export function hasUnreadDecorators(scope: SourceScope): boolean {
  const { calls } = moduleFacts(scope.module.program);
  const read = new Set<Expression>(
    calls.flatMap((call) => compiledDecorators(call)?.decorators ?? []),
  );
  return calls.some((call) => !read.has(call) && isPropertyDecorator(scope, call));
}
