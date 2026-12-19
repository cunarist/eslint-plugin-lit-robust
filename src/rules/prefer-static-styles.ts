import type { TSESTree } from "@typescript-eslint/types";

import {
  docsUrl,
  isHtmlTemplate,
  keyName,
  type LitRule,
  type LitRuleContext,
  type ParsedElement,
  parseTemplate,
  rangeLoc,
  templateSource,
  variableOf,
  walkElements,
} from "#helpers";

/** A quick test for a `<style>` start tag, before parsing the template. */
const STYLE_TAG: RegExp = /<\s*style[\s>]/iu;

/** Global object names available in browsers. */
const GLOBAL_OBJECTS: ReadonlySet<string> = new Set(["globalThis", "window", "self"]);

/** Read a string written without interpolation. */
function staticString(node: TSESTree.Node | undefined): string | null {
  if (node?.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? null;
  }
  return node?.type === "Literal" && typeof node.value === "string" ? node.value : null;
}

/** Read a member name without interpreting dynamic bracket keys. */
function memberName(node: TSESTree.MemberExpression): string | null {
  return node.computed ? staticString(node.property) : keyName(node.property);
}

/** Match a browser global without matching a local variable with the same name. */
function isGlobal(node: TSESTree.Node, name: string, context: LitRuleContext): boolean {
  if (node.type === "Identifier") {
    return node.name === name && (variableOf(context, node)?.defs.length ?? 0) === 0;
  }
  if (node.type !== "MemberExpression" || memberName(node) !== name) {
    return false;
  }
  const root = node.object;
  return (
    root.type === "Identifier" &&
    GLOBAL_OBJECTS.has(root.name) &&
    (variableOf(context, root)?.defs.length ?? 0) === 0
  );
}

export const preferStaticStylesRule: LitRule = {
  meta: {
    type: "suggestion",
    docs: {
      description: "Enforce declarative stylesheets in Lit templates and scripts",
      url: docsUrl("prefer-static-styles"),
    },
    schema: [],
    messages: {
      style:
        "Unexpected `<style>` element in a template; move the rules into `static styles` so they are parsed once and shared.",
      imperativeStyle:
        "Unexpected imperative stylesheet creation. Use Lit static styles, a CSS file, or a style element in plain HTML.",
    },
  },
  create(context) {
    return {
      NewExpression(node: TSESTree.NewExpression): void {
        if (isGlobal(node.callee, "CSSStyleSheet", context)) {
          context.report({ node, messageId: "imperativeStyle" });
        }
      },
      CallExpression(node: TSESTree.CallExpression): void {
        const callee = node.callee;
        const tag = staticString(node.arguments[0]);
        if (
          callee.type === "MemberExpression" &&
          memberName(callee) === "createElement" &&
          tag?.toLowerCase() === "style" &&
          isGlobal(callee.object, "document", context)
        ) {
          context.report({ node, messageId: "imperativeStyle" });
        }
      },
      TaggedTemplateExpression(node: TSESTree.TaggedTemplateExpression): void {
        if (!isHtmlTemplate(node, context)) {
          return;
        }
        const source = templateSource(node);
        if (!STYLE_TAG.test(source.text)) {
          return;
        }
        walkElements(parseTemplate(source.text), (element: ParsedElement) => {
          const location = element.sourceCodeLocation;
          if (element.tagName !== "style" || location === null || location === undefined) {
            return;
          }
          const tag = location.startTag ?? location;
          context.report({
            loc: rangeLoc(context.sourceCode, source.toSourceRange(tag.startOffset, tag.endOffset)),
            messageId: "style",
          });
        });
      },
    };
  },
};
