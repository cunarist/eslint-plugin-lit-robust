/**
 * Checking the attributes of native HTML elements that take one word of a
 * closed list, such as `type` on `<input>`.
 *
 * The lists come from `@markuplint/html-spec`, which follows the HTML standard
 * and says how each attribute is read. Only an attribute whose whole type is
 * one list is checked, so `target`, which also takes any name, is not.
 */

import htmlSpec from "@markuplint/html-spec";

import { attributeText, type RenderedBindings } from "./attribute-text.ts";
import { isCustomElement } from "./attributes.ts";
import type { ReportAttribute } from "./conversion.ts";
import type { FileTypes } from "./elements.ts";
import type { TemplateElement } from "./template-model.ts";
import type { TypedFile } from "./typed-file.ts";

/** What the data says about one attribute. A shared one is completed by its element. */
type AttributeData = Partial<htmlSpec.Attribute>;

/** Attributes the standard limits to a list, although browsers read other values too. */
const OPEN_IN_BROWSERS = new Set<string>(["accept-charset", "charset", "http-equiv"]);

/** The attributes many elements share, by group. */
const GROUPS = new Map<string, Record<string, AttributeData>>(
  Object.entries(htmlSpec.def["#globalAttrs"]),
);

/** The elements, by name. SVG and MathML names have a prefix. */
const ELEMENTS = new Map(htmlSpec.specs.map((spec) => [spec.name, spec]));

/** The data about an attribute of an HTML element, or `null`. */
function attributeData(tag: string, name: string): AttributeData | null {
  const element = ELEMENTS.get(tag);
  if (element === undefined) {
    return null;
  }
  const own = element.attributes[name];
  // `true` stands for the whole group.
  const used = new Map<string, boolean | readonly string[]>(Object.entries(element.globalAttrs));
  for (const [group, names] of used) {
    const shared = GROUPS.get(group)?.[name];
    const isUsed = typeof names === "boolean" ? names : names.includes(name);
    if (shared !== undefined && isUsed) {
      return { ...shared, ...own };
    }
  }
  return own ?? null;
}

/** The words an attribute takes. */
interface WordList {
  words: string[];
  isCaseSensitive: boolean;
}

/** The closed list of an attribute, or `null` when it is open, new or old. */
function wordList({ tag }: TemplateElement, name: string): WordList | null {
  const data = tag === null || OPEN_IN_BROWSERS.has(name) ? null : attributeData(tag, name);
  const isUnsure =
    data?.experimental === true || data?.deprecated === true || data?.nonStandard === true;
  const type = data?.type;
  return isUnsure || typeof type !== "object" || !("enum" in type)
    ? null
    : { words: [...type.enum], isCaseSensitive: type.caseInsensitive === false };
}

/** The first text that is not in the list. An empty one stands for the default. */
function wrongText({ words, isCaseSensitive }: WordList, texts: string[]): string | null {
  const known = isCaseSensitive ? words : words.map((word) => word.toLowerCase());
  return (
    texts.find(
      (text) => text !== "" && !known.includes(isCaseSensitive ? text : text.toLowerCase()),
    ) ?? null
  );
}

/**
 * Checks what a template writes into those attributes, static ones included.
 * A text that is not known, such as a `string`, passes.
 */
export function checkNativeValues(
  { templates }: TypedFile,
  types: FileTypes,
  rendered: RenderedBindings,
  report: ReportAttribute,
): void {
  const attributes = templates
    .flatMap(({ elements }) => elements)
    .filter((element) => element.namespace === "HTML" && !isCustomElement(element))
    .flatMap((element) => element.attributes)
    .filter(({ kind }) => kind === "ATTRIBUTE");
  for (const attribute of attributes) {
    const name = attribute.name.toLowerCase();
    const list = wordList(attribute.element, name);
    const texts = list === null ? null : attributeText(types, attribute, rendered)?.literals;
    const wrong = list === null || !texts ? null : wrongText(list, texts);
    if (list !== null && wrong !== null) {
      const words = list.words.filter((word) => word !== "").map((word) => `"${word}"`);
      report(attribute, {
        messageId: "word",
        data: { name, text: JSON.stringify(wrong), words: words.join(", ") },
      });
    }
  }
}
