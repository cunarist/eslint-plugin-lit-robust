import { testRule } from "#testing";

import { restrictedTypesRule } from "./project-lint-restricted-types.ts";

testRule("restricted-types", restrictedTypesRule, {
  valid: [
    // allows plain mutable types
    "let a: string[] = []; let b: Map<string, number>; let c: Set<string>;",
    "interface A { name: string }",

    // allows a namespaced or similarly named type
    "let a: Foo.Array<string>; let b: ReadonlyThing<string>;",
  ],
  invalid: [
    // rejects the readonly modifier
    {
      code: "interface A { readonly name: string }",
      errors: [{ messageId: "readonly" }],
    },
    {
      code: "class A { readonly name = ''; constructor(readonly id: string) {} }",
      errors: [{ messageId: "readonly" }, { messageId: "readonly" }],
    },

    // rejects the readonly type operator
    {
      code: "let a: readonly string[];",
      errors: [{ messageId: "readonly" }],
    },

    // rejects heritage clauses
    ...["ReadonlyArray", "ReadonlyMap", "ReadonlySet"].flatMap((name) => [
      {
        code: `interface A extends ${name}<string> {}`,
        errors: [{ messageId: "readonly" }],
      },
      {
        code: `class A implements ${name}<string> {}`,
        errors: [{ messageId: "readonly" }],
      },
      {
        code: `interface A extends globalThis.${name}<string> {}`,
        errors: [{ messageId: "readonly" }],
      },
      {
        code: `let a: globalThis.${name}<string>;`,
        errors: [{ messageId: "readonly" }],
      },
    ]),

    // rejects each read-only wrapper type
    ...["ReadonlyArray", "ReadonlyMap", "ReadonlySet"].map((name) => ({
      code: `let a: ${name}<string>;`,
      errors: [{ messageId: "readonly" }],
    })),
  ],
});
