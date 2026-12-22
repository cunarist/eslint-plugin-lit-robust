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
  /** What the bind sets, which decides the message and whether it is fixed. */
  kind: "host" | "extra" | "receiver";
}

/** The message each kind of bind is reported with. */
const MESSAGE_IDS = {
  host: "bind",
  extra: "bindArguments",
  receiver: "bindReceiver",
} as const;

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
  if (first?.type !== "ThisExpression") {
    return { method, kind: "receiver" };
  }
  return { method, kind: call.arguments.length === 1 ? "host" : "extra" };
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
      bindReceiver:
        "Unexpected `.bind` in `@{{event}}`. It sets a different `this` than the host Lit would use. If that is intended, call `{{method}}` explicitly in an arrow.",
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
              messageId: MESSAGE_IDS[bound.kind],
              data: { event: attribute.name.slice(1), method },
              // Extra bound arguments or another `this` are reported only,
              // since dropping the call would change the call.
              fix: bound.kind === "host" ? (fixer) => fixer.replaceText(call, method) : null,
            });
          }
        });
      },
    };
  },
};
