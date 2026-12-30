/**
 * Following a value to the source that runs: the class behind an element, its
 * base classes, and the mixins between them. The types say what an element
 * looks like, but not which attribute sets which property, since a `.d.ts`
 * file has no decorators. That is only in the source:
 *
 * - the TypeScript of the project, or of a package that ships it;
 * - for a declaration file, the JavaScript next to it.
 *
 * Nothing is ever executed. What cannot be followed answers why.
 */

import type {
  CallExpression,
  Class,
  Expression,
  Function as FunctionNode,
  FunctionBody,
  Statement,
} from "oxc-parser";

import {
  type Binding,
  declarationName,
  isLitBase,
  loadModule,
  type ModuleFile,
  resolveExport,
  resolveLocal,
} from "#helpers";

/** A node a value can come from. */
export type ValueNode = Expression | Class | FunctionNode;

/** Where a node is written. */
export interface SourceScope {
  module: ModuleFile;
  /** What the parameters and locals of the function around it stand for, as in a mixin. */
  locals: Map<string, Located<ValueNode>>;
  /** The statements it stands among, where compiled code goes on setting a class up. */
  statements: (Statement | ModuleFile["program"]["body"][number])[];
}

/** A node with where it is written. Its offsets are those of `scope.module`. */
export interface Located<T> {
  scope: SourceScope;
  node: T;
}

/** What a value turned out to be. */
export type Followed =
  | { kind: "VALUE"; value: Located<ValueNode> }
  /** `LitElement` or `ReactiveElement` itself, or one of the browser's classes. */
  | { kind: "BASE"; base: "LIT" | "NATIVE" }
  | { kind: "UNRESOLVED"; reason: string };

/** How many steps one value is followed, so that a cycle ends. */
const MAX_STEPS = 64;

/** The browser's own element classes. */
const NATIVE_CLASS: RegExp = /^HTML\w*Element$/u;

/** A declaration file's name, split around what its JavaScript is named after. */
const DECLARATION_FILE: RegExp = /\.d\.(?<kind>[cm]?)ts$/u;

/** The scope of a module's top level. */
export function moduleScope(module: ModuleFile): SourceScope {
  return { module, locals: new Map(), statements: module.program.body };
}

/** An answer that a value cannot be followed. */
function unresolved(reason: string): Followed {
  return { kind: "UNRESOLVED", reason };
}

/** An expression without the TypeScript and parentheses around it. */
export function unwrap(node: ValueNode): ValueNode {
  let inner = node;
  while (
    inner.type === "ParenthesizedExpression" ||
    inner.type === "TSAsExpression" ||
    inner.type === "TSSatisfiesExpression" ||
    inner.type === "TSNonNullExpression" ||
    inner.type === "TSTypeAssertion"
  ) {
    inner = inner.expression;
  }
  return inner;
}

/** What a name or `ns.Name` is bound to at the top level of its file, or `null`. */
export function referencedBinding({ module }: SourceScope, node: ValueNode): Binding | null {
  if (node.type === "Identifier") {
    return resolveLocal(module, node.name);
  }
  if (node.type !== "MemberExpression" || node.computed || node.object.type !== "Identifier") {
    return null;
  }
  const namespace = resolveLocal(module, node.object.name);
  return namespace?.kind === "namespace"
    ? resolveExport(namespace.module, node.property.name)
    : null;
}

/** The declaration in the JavaScript next to a declaration file, or `null`. */
function shippedBinding(binding: Binding & { kind: "declaration" }): Binding | null {
  const module = loadModule(binding.module.path.replace(DECLARATION_FILE, ".$<kind>js"));
  const name = declarationName(binding.node);
  if (module === null) {
    return null;
  }
  const isDefault = binding.module.program.body.some(
    (statement) =>
      statement.type === "ExportDefaultDeclaration" && statement.declaration === binding.node,
  );
  if (isDefault || name === null) {
    return resolveExport(module, "default");
  }
  return resolveExport(module, name) ?? resolveLocal(module, name);
}

/** Follows a declaration to the value that runs. */
export function followBinding(binding: Binding | null, steps = 0): Followed {
  if (binding?.kind !== "declaration") {
    return unresolved("its class cannot be found in the source");
  }
  if (isLitBase(binding)) {
    return { kind: "BASE", base: "LIT" };
  }
  if (steps > MAX_STEPS) {
    return unresolved("its class refers to itself");
  }
  const { module, node } = binding;
  if (DECLARATION_FILE.test(module.path)) {
    const shipped = shippedBinding(binding);
    return shipped === null
      ? unresolved("its package ships no JavaScript next to its types")
      : followBinding(shipped, steps + 1);
  }
  const scope = moduleScope(module);
  if (node.type !== "VariableDeclarator") {
    return { kind: "VALUE", value: { scope, node } };
  }
  return node.init === null
    ? unresolved("its class is assigned at runtime")
    : follow({ scope, node: node.init }, steps + 1);
}

/** The value a function body declares or returns, by the names it declares. */
function bodyScope(outer: SourceScope, body: FunctionBody): SourceScope {
  const scope: SourceScope = {
    module: outer.module,
    locals: new Map(outer.locals),
    statements: body.body,
  };
  for (const statement of body.body) {
    if (statement.type === "ClassDeclaration" && statement.id !== null) {
      scope.locals.set(statement.id.name, { scope, node: statement });
    } else if (statement.type === "VariableDeclaration") {
      for (const { id, init } of statement.declarations) {
        if (id.type === "Identifier" && init !== null) {
          scope.locals.set(id.name, { scope, node: init });
        }
      }
    }
  }
  return scope;
}

/** Follows a mixin call, such as `Mixin(Base)`, to the class it returns. */
function followCall({ scope, node }: Located<CallExpression>, steps: number): Followed {
  const callee = follow({ scope, node: node.callee }, steps);
  if (callee.kind !== "VALUE") {
    return callee.kind === "BASE" ? unresolved("its class is computed at runtime") : callee;
  }
  const { node: called, scope: outer } = callee.value;
  if (
    (called.type !== "ArrowFunctionExpression" &&
      called.type !== "FunctionExpression" &&
      called.type !== "FunctionDeclaration") ||
    called.body === null
  ) {
    return unresolved("its class is computed at runtime");
  }
  const locals = new Map(outer.locals);
  for (const [index, parameter] of called.params.entries()) {
    const argument = node.arguments[index];
    if (
      parameter.type === "Identifier" &&
      argument !== undefined &&
      argument.type !== "SpreadElement"
    ) {
      locals.set(parameter.name, { scope, node: argument });
    }
  }
  if (called.body.type !== "BlockStatement") {
    return follow({ scope: { ...outer, locals }, node: called.body }, steps);
  }
  const inner = bodyScope({ ...outer, locals }, called.body);
  const last = called.body.body.at(-1);
  return last?.type === "ReturnStatement" && last.argument !== null
    ? follow({ scope: inner, node: last.argument }, steps)
    : unresolved("its class is computed at runtime");
}

/**
 * Follows an expression through names, imports, and mixin calls to the class,
 * function, or literal it stands for.
 */
export function follow({ scope, node: written }: Located<ValueNode>, steps = 0): Followed {
  if (steps > MAX_STEPS) {
    return unresolved("its class refers to itself");
  }
  const node = unwrap(written);
  switch (node.type) {
    case "Identifier": {
      const local = scope.locals.get(node.name);
      if (local !== undefined) {
        return follow(local, steps + 1);
      }
      const binding = referencedBinding(scope, node);
      return binding === null && NATIVE_CLASS.test(node.name)
        ? { kind: "BASE", base: "NATIVE" }
        : followBinding(binding, steps + 1);
    }
    case "MemberExpression":
      return followBinding(referencedBinding(scope, node), steps + 1);
    case "CallExpression":
      return followCall({ scope, node }, steps + 1);
    default:
      return { kind: "VALUE", value: { scope, node } };
  }
}

/** A class with its base classes, from the most derived one up. */
export interface ClassChain {
  classes: Located<Class>[];
  /** What the last class extends, or why that is not known. */
  end: Exclude<Followed, { kind: "VALUE" }>;
}

/** Walks from a class up to the browser's or Lit's own base class. */
export function classChain(start: Followed): ClassChain {
  const classes: Located<Class>[] = [];
  let followed = start;
  while (followed.kind === "VALUE") {
    const { scope, node } = followed.value;
    if (
      (node.type !== "ClassDeclaration" && node.type !== "ClassExpression") ||
      classes.length > MAX_STEPS
    ) {
      return {
        classes,
        end: { kind: "UNRESOLVED", reason: "its class is computed at runtime" },
      };
    }
    classes.push({ scope, node });
    followed =
      node.superClass === null
        ? { kind: "BASE", base: "NATIVE" }
        : follow({ scope, node: node.superClass });
  }
  return { classes, end: followed };
}
