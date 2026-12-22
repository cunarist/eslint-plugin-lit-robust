import type { TSESTree } from "@typescript-eslint/types";

import {
  bindingPlaceholder,
  docsUrl,
  enclosingClass,
  isHtmlTemplate,
  type LitRule,
  parseTemplate,
  placeholderIndices,
  templateSource,
  walkElements,
} from "#helpers";

/** A `this.method.bind(...)` call, split into the method and the bind call. */
interface BoundMethod {
  /** The `this.method` member that is bound. */
  method: TSESTree.MemberExpression;
  /** Whether `this` is the only argument, so dropping the bind changes nothing. */
  onlyThis: boolean;
}

/** The method a call binds, or null when the call is not `this.member.bind(...)`. */
function boundMethod(call: TSESTree.CallExpression): BoundMethod | null {
  const callee = call.callee;
  if (
    call.optional ||
    callee.type !== "MemberExpression" ||
    callee.computed ||
    callee.optional ||
    callee.property.type !== "Identifier" ||
    callee.property.name !== "bind"
  ) {
    return null;
  }
  const method = callee.object;
  if (
    method.type !== "MemberExpression" ||
    method.computed ||
    method.optional ||
    method.object.type !== "ThisExpression"
  ) {
    return null;
  }
  const [first] = call.arguments;
  return { method, onlyThis: call.arguments.length === 1 && first?.type === "ThisExpression" };
}

/**
 * `no-bind-in-template` - rejects an event binding whose value is a `.bind`
 * call on a member of `this`.
 *
 * Lit calls a declarative event listener with `this` set to the host
 * (`options.host` in lit-html), so `@click=${this.onClick}` already runs with
 * the right `this`. `.bind` makes a new function on every render, which makes
 * Lit swap the listener each time. Only `.bind(this)` is fixed, because extra
 * arguments are bound too and dropping the call would lose them.
 */
export const noBindInTemplateRule: LitRule = {
  meta: {
    type: "suggestion",
    docs: {
      description: "Disallow `.bind` calls in event bindings",
      url: docsUrl("no-bind-in-template"),
    },
    fixable: "code",
    schema: [],
    messages: {
      bind: "Unexpected `.bind` in `@{{event}}`. Lit already calls the listener with `this` as the host, so bind `{{method}}` directly.",
      bindArguments:
        "Unexpected `.bind` in `@{{event}}`. Lit already calls the listener with `this` as the host, so only the extra arguments need binding. Use an arrow that passes them to `{{method}}`.",
    },
  },
  create(context) {
    return {
      TaggedTemplateExpression(node: TSESTree.TaggedTemplateExpression): void {
        if (enclosingClass(node) === null || !isHtmlTemplate(node, context)) {
          return;
        }
        walkElements(parseTemplate(templateSource(node).text), (element) => {
          for (const attribute of element.attrs) {
            if (!attribute.name.startsWith("@")) {
              continue;
            }
            const [index] = placeholderIndices(attribute.value);
            if (index === undefined || attribute.value !== bindingPlaceholder(index)) {
              continue;
            }
            const call = node.quasi.expressions[index];
            if (call?.type !== "CallExpression") {
              continue;
            }
            const bound = boundMethod(call);
            if (bound === null) {
              continue;
            }
            const method = context.sourceCode.text.slice(...bound.method.range);
            context.report({
              node: call,
              messageId: bound.onlyThis ? "bind" : "bindArguments",
              data: { event: attribute.name.slice(1), method },
              // Extra bound arguments are reported only, since dropping the
              // call would lose them.
              fix: bound.onlyThis ? (fixer) => fixer.replaceText(call, method) : null,
            });
          }
        });
      },
    };
  },
};
