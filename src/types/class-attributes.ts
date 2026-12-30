/**
 * The attributes one class of an element's class chain declares, read from
 * its source the way Lit reads them when the class is defined.
 */

import type { Class, ClassElement, Expression } from "oxc-parser";

import { litDecoratorName } from "#helpers";

import {
  type ClassSetup,
  classSetup,
  hasUnreadDecorators,
  isPropertyDecorator,
  type LocatedString,
  moduleFacts,
} from "./class-setup.ts";
import { follow, type Located, referencedBinding, type ValueNode } from "./class-source.ts";
import { attributeName, objectEntries, type Options, propertyKey } from "./property-options.ts";

/** A reactive property, as a class declares it to Lit. */
export interface ReactiveProperty {
  name: string;
  /** The attribute Lit observes for it, or `null` when it has none. */
  attribute: string | null;
  /** The class that declares it. */
  owner: Located<Class>;
  /** The class member that declares it, or `null` when only `properties` or compiled code does. */
  member: ClassElement | null;
  /**
   * Its options as written, by name: `type`, `converter`, `state`,
   * `reflect`, `useDefault` and so on. Each can be in another file.
   */
  options: Options;
}

/** What one class says about its attributes. */
export interface ClassAttributes {
  properties: ReactiveProperty[];
  /** Attributes it observes or reads itself, which set no reactive property. */
  names: Set<string>;
  /** The members whose attribute the source does not settle, and why. */
  unsettled: Map<string, string>;
  /** Whether it computes the names of attributes at runtime. */
  computed: boolean;
  /** Why there can be properties that were not found, or `null`. */
  gap: string | null;
}

/** The methods of an element that read an attribute by name. */
const ATTRIBUTE_READERS = new Set<string>([
  "getAttribute",
  "getAttributeNode",
  "hasAttribute",
  "toggleAttribute",
]);

/** The attributes the browser gives a form-associated custom element. */
const FORM_ATTRIBUTES: string[] = ["disabled", "form", "name", "readonly"];

/** The files that are compiled output. */
const JAVASCRIPT_FILE: RegExp = /\.[cm]?js$/u;

/** Reads one class. */
class ClassReader {
  found: ClassAttributes = {
    properties: [],
    names: new Set(),
    unsettled: new Map(),
    computed: false,
    gap: null,
  };
  #owner: Located<Class>;
  #setup: ClassSetup;

  constructor(owner: Located<Class>) {
    this.#owner = owner;
    this.#setup = classSetup(owner);
    const { scope } = owner;
    if (JAVASCRIPT_FILE.test(scope.module.path) && hasUnreadDecorators(scope)) {
      this.found.gap = "its package is compiled in a form that hides its properties";
    }
    for (const member of owner.node.body.body) {
      this.#readMember(member);
    }
    for (const { member, decorators } of this.#setup.members) {
      this.#readDecorators(member, decorators, null);
    }
    this.#readStatics();
    this.#readOwnCalls();
  }

  /** Whether an offset is inside the class. */
  #holds(start: number): boolean {
    const { node } = this.#owner;
    return start >= node.start && start < node.end;
  }

  /** Records a property with its options, or why its attribute is not known. */
  #addProperty(name: string, options: Options | null, member: ClassElement | null): void {
    const attribute = options === null ? undefined : attributeName(name, options);
    if (options === null || attribute === undefined) {
      this.found.unsettled.set(name, `the options of its property \`${name}\` are computed`);
      return;
    }
    this.found.properties.push({ name, attribute, owner: this.#owner, member, options });
  }

  /** Reads the decorators of a member. */
  #readDecorators(name: string, decorators: Expression[], member: ClassElement | null): void {
    const { scope } = this.#owner;
    const node = decorators.find((decorator) => isPropertyDecorator(scope, decorator));
    if (node === undefined) {
      const foreign = decorators.some((decorator) => {
        const callee = decorator.type === "CallExpression" ? decorator.callee : decorator;
        return litDecoratorName(referencedBinding(scope, callee)) === null;
      });
      if (foreign) {
        this.found.unsettled.set(name, `a decorator that is not Lit's declares \`${name}\``);
      }
      return;
    }
    const callee = node.type === "CallExpression" ? node.callee : node;
    const [argument] = node.type === "CallExpression" ? node.arguments : [];
    const options =
      argument === undefined || argument.type === "SpreadElement"
        ? new Map()
        : objectEntries({ scope, node: argument });
    if (litDecoratorName(referencedBinding(scope, callee)) === "state") {
      // Lit gives state no attribute, whatever its options say.
      const property = { name, attribute: null, owner: this.#owner, member };
      this.found.properties.push({ ...property, options: options ?? new Map() });
      return;
    }
    this.#addProperty(name, options, member);
  }

  /** Reads a member of the class body. */
  #readMember(member: ClassElement): void {
    if (member.type === "StaticBlock" || member.type === "TSIndexSignature") {
      return;
    }
    const name = propertyKey(member.key, member.computed);
    if (name === null) {
      return;
    }
    if (member.static) {
      if (member.type === "PropertyDefinition" && member.value !== null) {
        this.#setup.statics.set(name, { scope: this.#owner.scope, node: member.value });
      } else if (member.type === "MethodDefinition" && member.kind === "get") {
        this.#readGetter(name, member.value);
      }
      return;
    }
    if (member.decorators.length > 0) {
      const decorators = member.decorators.map(({ expression }) => expression);
      this.#readDecorators(name, decorators, member);
    }
  }

  /** Takes a static getter that only returns a value for that value. */
  #readGetter(name: string, node: ValueNode): void {
    const body = node.type === "FunctionExpression" ? node.body : null;
    const [statement] = body?.body ?? [];
    if (statement?.type === "ReturnStatement" && statement.argument !== null) {
      this.#setup.statics.set(name, { scope: this.#owner.scope, node: statement.argument });
    } else if (name === "properties") {
      this.found.gap = "its `properties` are computed";
    } else if (name === "observedAttributes") {
      this.found.computed = true;
      this.#addNames(node);
    }
  }

  /** Counts every string in a node as an attribute's name. */
  #addNames({ start, end }: ValueNode): void {
    const { strings } = moduleFacts(this.#owner.scope.module.program);
    for (const text of strings.filter((string: LocatedString) => string.start >= start)) {
      if (text.start < end) {
        this.found.names.add(text.value);
      }
    }
  }

  /** Reads `static properties` and `static observedAttributes`. */
  #readStatics(): void {
    const properties = this.#setup.statics.get("properties");
    if (properties !== undefined) {
      const entries = objectEntries(properties);
      if (entries === null) {
        this.found.gap = "its `properties` are computed";
      }
      for (const [name, value] of entries ?? []) {
        this.#addProperty(name, objectEntries(value), null);
      }
    }
    if (this.#setup.statics.has("formAssociated")) {
      for (const name of FORM_ATTRIBUTES) {
        this.found.names.add(name);
      }
    }
    const observed = this.#setup.statics.get("observedAttributes");
    if (observed !== undefined) {
      const followed = follow(observed);
      const list = followed.kind === "VALUE" ? followed.value.node : null;
      const elements = list?.type === "ArrayExpression" ? list.elements : [null];
      for (const element of elements) {
        if (element?.type === "Literal" && typeof element.value === "string") {
          this.found.names.add(element.value);
        } else if (
          element?.type !== "SpreadElement" ||
          element.argument.type !== "MemberExpression" ||
          element.argument.object.type !== "Super"
        ) {
          this.found.computed = true;
          this.#addNames(observed.node);
        }
      }
    }
  }

  /** Reads the calls in the class that name an attribute or declare a property. */
  #readOwnCalls(): void {
    for (const { callee, arguments: args, start } of moduleFacts(this.#owner.scope.module.program)
      .calls) {
      if (!this.#holds(start) || callee.type !== "MemberExpression" || callee.computed) {
        continue;
      }
      const { name } = callee.property;
      if (name === "createProperty") {
        this.found.gap = "it creates properties at runtime";
      }
      if (callee.object.type === "ThisExpression" && ATTRIBUTE_READERS.has(name)) {
        const [first] = args;
        if (first?.type === "Literal" && typeof first.value === "string") {
          this.found.names.add(first.value);
        } else {
          this.found.computed = true;
        }
      }
    }
  }
}

/** What one class declares about its attributes. */
export function classAttributes(owner: Located<Class>): ClassAttributes {
  return new ClassReader(owner).found;
}
