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

/** A call on `this` that an arrow does nothing but forward to. */
interface Forwarded {
  /** The `this.method` callee, which replaces the whole arrow when it is fixed. */
  callee: TSESTree.MemberExpression;
  /** Whether the arrow takes the event and passes it on, so binding the method changes nothing. */
  passesEvent: boolean;
}

/** The call an arrow's body is made of, when it holds nothing else. */
function onlyCall(body: TSESTree.ArrowFunctionExpression["body"]): TSESTree.CallExpression | null {
  if (body.type === "CallExpression") {
    return body;
  }
  if (body.type !== "BlockStatement" || body.body.length !== 1) {
    return null;
  }
  const [statement] = body.body;
  if (statement?.type === "ReturnStatement") {
    return statement.argument?.type === "CallExpression" ? statement.argument : null;
  }
  if (statement?.type === "ExpressionStatement") {
    return statement.expression.type === "CallExpression" ? statement.expression : null;
  }
  return null;
}

/** Whether the arguments are exactly the parameters, passed through in order. */
function passesThrough(
  params: TSESTree.ArrowFunctionExpression["params"],
  args: TSESTree.CallExpression["arguments"],
): boolean {
  if (params.length !== args.length || params.length > 1) {
    return false;
  }
  const [param] = params;
  const [arg] = args;
  if (param === undefined || arg === undefined) {
    return true;
  }
  return param.type === "Identifier" && arg.type === "Identifier" && param.name === arg.name;
}

/** The method an arrow only forwards to, or null when it does anything more. */
function forwardedMethod(arrow: TSESTree.ArrowFunctionExpression): Forwarded | null {
  if (arrow.async) {
    return null;
  }
  const call = onlyCall(arrow.body);
  if (call === null || call.optional || !passesThrough(arrow.params, call.arguments)) {
    return null;
  }
  const callee = call.callee;
  if (
    callee.type !== "MemberExpression" ||
    callee.computed ||
    callee.optional ||
    callee.object.type !== "ThisExpression"
  ) {
    return null;
  }
  return { callee, passesEvent: arrow.params.length === 1 };
}

/**
 * `no-wrapper-arrow-in-template` - rejects an event binding whose value is an
 * arrow that only forwards to a method on `this`.
 *
 * Lit calls a declarative event listener with `this` set to the host
 * (`options.host` in lit-html), so `@click=${this.onClick}` already runs with
 * the right `this`. The wrapper only allocates a new closure on every render,
 * which makes Lit swap the listener each time. Only a wrapper that already
 * passes the event on is fixed, because binding a zero-parameter wrapper's
 * method would hand it the event as a new first argument.
 */
export const noWrapperArrowInTemplateRule: LitRule = {
  meta: {
    type: "suggestion",
    docs: {
      description: "Disallow arrow functions in event bindings that only forward to a method",
      url: docsUrl("no-wrapper-arrow-in-template"),
    },
    fixable: "code",
    schema: [],
    messages: {
      wrapper:
        "Unexpected wrapper arrow in `@{{event}}`. Lit already calls the listener with `this` as the host, so bind `{{method}}` directly.",
      dropsEvent:
        "Unexpected wrapper arrow in `@{{event}}`. Lit already calls the listener with `this` as the host, but binding `{{method}}` directly would pass it the event as its first argument. Check that the method accepts that, then bind it directly.",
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
            const arrow = node.quasi.expressions[index];
            if (arrow?.type !== "ArrowFunctionExpression") {
              continue;
            }
            const forwarded = forwardedMethod(arrow);
            if (forwarded === null) {
              continue;
            }
            const method = context.sourceCode.text.slice(...forwarded.callee.range);
            context.report({
              node: arrow,
              messageId: forwarded.passesEvent ? "wrapper" : "dropsEvent",
              data: { event: attribute.name.slice(1), method },
              // A wrapper that drops the event is reported only, since the
              // method would start receiving an argument it never got.
              fix: forwarded.passesEvent ? (fixer) => fixer.replaceText(arrow, method) : null,
            });
          }
        });
      },
    };
  },
};
