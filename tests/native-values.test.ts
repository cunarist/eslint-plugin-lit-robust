/** `no-mismatched-binding` on native attributes that take one word of a list. */

import { join } from "node:path";
import { vi } from "vite-plus/test";

import plugin from "#plugin";
import { type ExpectedError, spanOf, testRule, type ValidCase, writeProject } from "#testing";

// The first case of each host starts TypeScript and loads the project.
vi.setConfig({ testTimeout: 20_000 });

const rule = plugin.rules?.["no-mismatched-binding"];
if (rule === undefined) {
  throw new Error("there is no such rule");
}

const root = writeProject(
  new Map([
    ["tsconfig.json", '{ "compilerOptions": { "strict": true, "module": "nodenext" } }'],
    ["src/linted.ts", ""],
  ]),
);
const filename = join(root, "src/linted.ts");

const NAMES = `import { html, LitElement, nothing } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
class XA extends LitElement { accessor type: string = ""; }
declare global { interface HTMLElementTagNameMap { "x-a": XA } }
declare const text: string;
declare const any: any;
declare const flag: boolean;
declare const fits: "email" | "tel";
declare const some: "email" | "txet";
declare const maybe: "email" | undefined;
`;

/** A file with one template. */
function view(markup: string): string {
  return `${NAMES}html\`${markup}\`;`;
}

/** A case that passes. */
function passes(markup: string): ValidCase {
  return { code: view(markup), filename };
}

/** A case with one error. */
interface InvalidCase extends ValidCase {
  errors: ExpectedError[];
}

/** A case that reports the text `text` of the attribute `name` at `place`. */
function refuses(
  markup: string,
  place: string,
  [name, text, words]: [string, string, string],
): InvalidCase {
  const code = view(markup);
  const data = { name, text: `"${text}"`, words };
  return { code, filename, errors: [{ messageId: "word", data, ...spanOf(code, place) }] };
}

const ON_OFF = '"on", "off"';
const LAZY = '"lazy", "eager"';

testRule("native values", rule, {
  valid: [
    // Case counts only where HTML says so, and an empty text is the default.
    passes('<input type="EMAIL"><input TYPE="email"><ol type="a"></ol><ol type="A"></ol>'),
    passes('<input type=""><img crossorigin><img crossorigin="" loading="">'),
    passes('<p contenteditable popover hidden></p><p contenteditable="plaintext-only"></p>'),
    passes('<p inputmode="decimal" dir="auto" draggable="false" spellcheck="true"></p>'),
    // Attributes that take more than a list.
    passes('<a target="frame" rel="any" href="x"></a><input autocomplete="section-a email">'),
    passes('<script type="any/thing"></script><meta http-equiv="any" charset="latin1">'),
    passes('<textarea wrap="off"></textarea><map><area shape="circ"></map>'),
    // What is not known is not judged.
    passes("<input type=${text}><input type=${any}><input type=${`a-${text}`}>"),
    passes("<input type=${fits}><input type=${ifDefined(maybe)}>"),
    passes('<input type=${flag ? "email" : nothing}>'),
    passes("<p draggable=${flag} contenteditable=${flag}></p>"),
    // Elements and bindings that are not the browser's own attributes.
    passes('<x-a type="any" dir="any"></x-a><no-such type="any"></no-such>'),
    passes('<svg><a type="any" dir="any"></a></svg><p type="any"></p>'),
  ],
  invalid: [
    refuses('<ol type="b"></ol>', 'type="b"', ["type", "b", '"1", "a", "A", "i", "I"']),
    refuses('<img loading="lzay">', 'loading="lzay"', ["loading", "lzay", LAZY]),
    refuses("<img LOADING=${some!}>", "some!", ["loading", "email", LAZY]),
    refuses("<form autocomplete=${flag!}></form>", "flag!", ["autocomplete", "false", ON_OFF]),
    refuses("<img loading=la${fits}>", "loading=la${fits}", ["loading", "laemail", LAZY]),
    // Another report on the same attribute is enough.
    {
      code: view("<p hidden=${flag}></p>"),
      filename,
      errors: [
        {
          messageId: "booleanAttribute",
          suggestions: [{ messageId: "useBoolean", output: view("<p ?hidden=${flag}></p>") }],
        },
      ],
    },
  ],
});
