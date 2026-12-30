import { vi } from "vite-plus/test";

import { spanOf, testRule } from "#testing";

import { noNullableAttributeBindingRule } from "./no-nullable-attribute-binding.ts";

// The first case of each host starts TypeScript and loads the project.
vi.setConfig({ testTimeout: 20_000 });

const DECLARED = `import { ifDefined } from "lit/directives/if-defined.js";
import { live } from "lit/directives/live.js";
declare const maybe: string | undefined, none: string | null, yes: boolean, some: any;
declare function run(): void;
`;

/** A file whose only template holds the given markup, with the given import from Lit. */
function file(
  markup: string,
  names: string = "html, nothing",
  declared: string = DECLARED,
): string {
  return `import { ${names} } from "lit";\n${declared}html\`${markup}\`;`;
}

const WITHOUT_IF_DEFINED = "declare const none: string | null, yes: boolean;\n";
const WHOLE = file("<a href=${maybe}></a>");
const QUOTED = file('<a href="${none}"></a>', "html, nothing", WITHOUT_IF_DEFINED);
const ADDED = file('<x-a a=${yes ? none : ""}></x-a>', "html", WITHOUT_IF_DEFINED);
const NAMESPACE =
  'import * as lit from "lit";\ndeclare const none: string | null;\nlit.html`<a href=${none}></a>`;';
const PART = file('<a href="/a/${maybe}"></a>');
const DIRECTIVE = file("<a href=${live(maybe)}></a>");
const VOID = file("<a href=${run()}></a>");

testRule("no-nullable-attribute-binding", noNullableAttributeBindingRule, {
  valid: [
    file("<a href=${ifDefined(maybe)}></a>"),
    file("<a href=${none ?? nothing} title=${nothing} rel=${some}></a>"),
    file('<a class="a ${maybe ?? ""}"></a>'),
    // The other kinds of binding take both values as they are.
    file("<a ?hidden=${maybe} .title=${maybe} @click=${undefined}>${maybe}</a>"),
  ],
  invalid: [
    {
      code: WHOLE,
      errors: [
        {
          messageId: "whole",
          data: { type: "undefined", name: "href" },
          ...spanOf(WHOLE, "maybe}"),
          endColumn: spanOf(WHOLE, "maybe}").endColumn - 1,
          suggestions: [{ messageId: "remove", output: file("<a href=${ifDefined(maybe)}></a>") }],
        },
      ],
    },
    // Quotes change nothing.
    {
      code: QUOTED,
      errors: [
        {
          messageId: "whole",
          data: { type: "null", name: "href" },
          suggestions: [
            {
              messageId: "remove",
              output: file(
                '<a href="${none ?? nothing}"></a>',
                "html, nothing",
                WITHOUT_IF_DEFINED,
              ),
            },
          ],
        },
      ],
    },
    // The import comes with the fix, on a custom element too.
    {
      code: ADDED,
      errors: [
        {
          messageId: "whole",
          data: { type: "null", name: "a" },
          suggestions: [
            {
              messageId: "remove",
              output: file(
                '<x-a a=${(yes ? none : "") ?? nothing}></x-a>',
                "html, nothing",
                WITHOUT_IF_DEFINED,
              ),
            },
          ],
        },
      ],
    },
    // There is no list of names to add it to.
    {
      code: NAMESPACE,
      errors: [{ messageId: "whole", data: { type: "null", name: "href" } }],
    },
    // Beside other text, `nothing` would remove that as well.
    {
      code: PART,
      errors: [
        {
          messageId: "part",
          data: { type: "undefined", name: "href" },
          suggestions: [{ messageId: "empty", output: file('<a href="/a/${maybe ?? ""}"></a>') }],
        },
      ],
    },
    // A directive has no value to test.
    {
      code: DIRECTIVE,
      errors: [{ messageId: "whole", data: { type: "undefined", name: "href" } }],
    },
    {
      code: VOID,
      errors: [
        {
          messageId: "whole",
          data: { type: "void", name: "href" },
          suggestions: [{ messageId: "remove", output: file("<a href=${ifDefined(run())}></a>") }],
        },
      ],
    },
  ],
});
