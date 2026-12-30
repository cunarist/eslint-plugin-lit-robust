import type { TSESTree } from "@typescript-eslint/types";

import { type LitRule, markupKind, rangeLoc } from "#helpers";
import { type ExpectedError, spanOf, testRule } from "#testing";

import { buildTemplateModel } from "./template-model.ts";

/** A rule that reports every element, attribute, and other binding of a model. */
const probeRule: LitRule = {
  meta: {
    type: "problem",
    docs: { description: "Report what a template model holds" },
    schema: [],
    messages: { found: "{{what}}" },
  },
  create(context) {
    return {
      TaggedTemplateExpression(node: TSESTree.TaggedTemplateExpression): void {
        const kind = markupKind(node, context);
        if (kind === null) {
          return;
        }
        const { elements, bindings } = buildTemplateModel(node, kind);
        for (const { tag, namespace, parent, tagRange, attributes } of elements) {
          const loc = rangeLoc(context.sourceCode, tagRange);
          const inside = parent === null ? "" : ` in ${parent.tag ?? "?"}`;
          const what = `${namespace} ${tag ?? "?"}${inside}`;
          context.report({ loc, messageId: "found", data: { what } });
          for (const attribute of attributes) {
            const strings = JSON.stringify(attribute.strings);
            context.report({
              loc: rangeLoc(context.sourceCode, attribute.range),
              messageId: "found",
              data: { what: `${attribute.kind} ${attribute.name} ${strings}` },
            });
          }
        }
        for (const { kind: place, attribute, expression, element } of bindings) {
          if (attribute === null) {
            const what = `${place} in ${element?.tag ?? "?"}`;
            context.report({ node: expression, messageId: "found", data: { what } });
          }
        }
      },
    };
  },
};

/** What the probe reports for some text of the code. */
function found(code: string, at: string, what: string): ExpectedError {
  return { messageId: "found", data: { what }, ...spanOf(code, at) };
}

/** What the probe reports for a code, in order. */
function all(...whats: string[]): ExpectedError[] {
  return whats.map((what) => ({ messageId: "found", data: { what } }));
}

const KINDS =
  'import { html } from "lit";\nhtml`<x-a id="q" .fooBar=${1} ?on=${2} @my-Event=${3} class="a ${4} &amp; ${5}" ${6}>${7}</x-a><!-- ${8} -->`;';
const SPACES =
  'import { svg } from "lit";\nsvg`<g viewBox=${1}><foreignObject><p></p></foreignObject></g>`;';
const TAGS =
  'import { html } from "lit/static-html.js";\nhtml`<${10} .a=${11}><i></i></${10}><x-${12}><b></b></x-${12}><i></i>`;';
const LOST =
  'import { html } from "lit";\nhtml`<template><b a=${1}></b></template><table>${2}<tr></tr></table><p x${3}=${4}></p>`;';

testRule("template-model", probeRule, {
  valid: ['import { css } from "lit";\ncss`p { color: ${1}; }`;'],
  invalid: [
    // Each kind of binding, names in the author's case, and decoded text.
    {
      code: KINDS,
      errors: [
        found(KINDS, "x-a", "HTML x-a"),
        found(KINDS, 'id="q"', 'ATTRIBUTE id ["q"]'),
        found(KINDS, ".fooBar=${1}", 'PROPERTY fooBar ["",""]'),
        found(KINDS, "?on=${2}", 'BOOLEAN_ATTRIBUTE on ["",""]'),
        found(KINDS, "@my-Event=${3}", 'EVENT my-Event ["",""]'),
        found(KINDS, 'class="a ${4} &amp; ${5}"', 'ATTRIBUTE class ["a "," & ",""]'),
        found(KINDS, "${6}", 'ELEMENT  [""]'),
        found(KINDS, "7", "CHILD in x-a"),
        found(KINDS, "8", "COMMENT in ?"),
      ],
    },
    // An `svg` template is SVG until `<foreignObject>`.
    {
      code: SPACES,
      errors: all(
        "SVG g",
        'ATTRIBUTE viewBox ["",""]',
        "SVG foreignObject in g",
        "HTML p in foreignObject",
      ),
    },
    // Tags that are bindings, whole or in part, still nest what they hold.
    {
      code: TAGS,
      errors: all(
        "HTML ?",
        "TAG in ?",
        'PROPERTY a ["",""]',
        "HTML i in ?",
        "TAG in ?",
        "HTML ?",
        "TAG in ?",
        "HTML b in ?",
        "TAG in ?",
        "HTML i",
      ),
    },
    // Contents of `<template>`, text a table moves out, and a name in pieces.
    {
      code: LOST,
      errors: all(
        "HTML template",
        "HTML b in template",
        'ATTRIBUTE a ["",""]',
        "HTML table",
        "CHILD in ?",
        "HTML tr in table",
        "HTML p",
        'ELEMENT  ["",""]',
        "LOST in ?",
        "LOST in ?",
      ),
    },
  ],
});
