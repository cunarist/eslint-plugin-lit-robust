import { matchesGlob } from "node:path";

import { docsUrl, type LitRule, rangeLoc } from "#helpers";
import {
  attributeOf,
  checkTemplates,
  type FileTypes,
  knownType,
  nativeAttributes,
  type TemplateAttribute,
  type TemplateElement,
} from "#types";

/** The names authors may choose freely, by how they start. */
const OPEN_PREFIXES: string[] = ["data-", "aria-"];

/** The names and patterns of the rule's `allow` option. */
function allowedNames(options: unknown[]): string[] {
  const [option] = options;
  const allow: unknown =
    typeof option === "object" && option !== null ? Reflect.get(option, "allow") : [];
  return Array.isArray(allow)
    ? allow.filter((item): item is string => typeof item === "string")
    : [];
}

/** The attribute the browser knows by a name on an element, in its exact case, or `null`. */
function nativeName(types: FileTypes, element: TemplateElement, name: string): string | null {
  const names = nativeAttributes(element.namespace, element.tag ?? "");
  if (names.includes(name)) {
    return name;
  }
  const lower = name.toLowerCase();
  const known = names.find((native) => native.toLowerCase() === lower);
  if (known !== undefined) {
    return known;
  }
  // `onclick` and its like are properties of the element too.
  const type = lower.startsWith("on") ? knownType(types, element) : null;
  return type !== null && types.checker.getPropertyOfType(type, lower) !== undefined ? lower : null;
}

/** What is wrong with an attribute, as a report's message. */
interface Problem {
  messageId: string;
  data: Record<string, string>;
}

/** Finds what is wrong with an attribute, or why that is not known. */
function checkAttribute(
  types: FileTypes,
  { element, name: bare, kind, bindings }: TemplateAttribute,
  written: string,
): Problem | string | null {
  const tag = element.tag ?? "";
  // Without a binding, Lit leaves `.a`, `?a` and `@a` as attributes of that name.
  const name = bindings.length === 0 ? written : bare;
  if (kind !== "ATTRIBUTE" && bindings.length === 0) {
    return { messageId: "unbound", data: { name, tag } };
  }
  const native = nativeName(types, element, name);
  if (native !== null) {
    // The HTML parser corrects the case of a written attribute. Lit sets a
    // bound one as it is.
    const isExact = element.namespace === "HTML" || bindings.length === 0 || native === name;
    return isExact ? null : { messageId: "wrongCase", data: { name, tag, known: native } };
  }
  const match = attributeOf(types, element, name);
  switch (match.kind) {
    case "UNKNOWN":
      return match.reason;
    case "UNDECLARED":
    case "NATIVE":
      return { messageId: "unknownAttribute", data: { name, tag } };
    default:
      return null;
  }
}

/**
 * `no-unknown-attribute` - rejects an attribute that neither the element nor
 * the browser knows.
 */
export const noUnknownAttributeRule: LitRule = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow attributes the element does not have",
      url: docsUrl("no-unknown-attribute"),
    },
    schema: [
      {
        type: "object",
        properties: {
          allow: { type: "array", items: { type: "string" }, uniqueItems: true },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      unknownAttribute: "Unknown attribute `{{name}}` on `<{{tag}}>`.",
      wrongCase:
        "Unknown attribute `{{name}}` on `<{{tag}}>`, whose attribute names are case-sensitive. Use `{{known}}`.",
      unbound:
        "`{{name}}` on `<{{tag}}>` has no binding, so Lit leaves it as an attribute that does nothing.",
    },
  },
  create(context) {
    const allowed = allowedNames(context.options);
    const isAllowed = (name: string): boolean =>
      OPEN_PREFIXES.some((prefix) => name.toLowerCase().startsWith(prefix)) ||
      allowed.some((pattern) => matchesGlob(name, pattern));
    return checkTemplates(context, ({ templates, addGap }) => (types) => {
      const attributes = templates
        .flatMap(({ elements }) => elements)
        .filter((element) => knownType(types, element) !== null)
        .flatMap((element) => element.attributes);
      for (const attribute of attributes) {
        const { kind, name, nameRange, bindings } = attribute;
        const written = context.sourceCode.text.slice(...nameRange);
        const isAttribute = kind === "ATTRIBUTE" || kind === "BOOLEAN_ATTRIBUTE";
        if (
          kind === "ELEMENT" ||
          (!isAttribute && bindings.length > 0) ||
          isAllowed(bindings.length === 0 ? written : name)
        ) {
          continue;
        }
        const problem = checkAttribute(types, attribute, written);
        if (typeof problem === "string") {
          addGap(nameRange, problem);
        } else if (problem !== null) {
          context.report({ loc: rangeLoc(context.sourceCode, nameRange), ...problem });
        }
      }
    });
  },
};
