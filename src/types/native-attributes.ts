/**
 * The attributes the browser itself knows, by element. The lists come from
 * `html-element-attributes` and `svg-element-attributes`, which follow the
 * specifications, obsolete names included. What they leave out is added here,
 * from MDN's compatibility data: names from newer or smaller specifications,
 * the namespaced names, and all of MathML.
 */

import { htmlElementAttributes } from "html-element-attributes";
import { svgElementAttributes } from "svg-element-attributes";

import type { Namespace } from "./template-model.ts";

/** The key both packages list the attributes of every element under. */
const EVERY = "*";

/** The attributes of any element, whatever its language. */
const SHARED: string[] = [
  "autofocus",
  "class",
  "exportparts",
  "id",
  "lang",
  "nonce",
  "part",
  "role",
  "slot",
  "style",
  "tabindex",
  "elementtiming",
  "xmlns",
];

/** The HTML attributes `html-element-attributes` lacks. */
const MORE_HTML = new Map<string, string[]>([
  [
    EVERY,
    [
      "anchor",
      "containertiming",
      "contextmenu",
      "focusgroup",
      "focusgroupstart",
      "headingoffset",
      "headingreset",
      "virtualkeyboardpolicy",
    ],
  ],
  ["a", ["attributionsrc", "interestfor"]],
  ["area", ["attributionsrc", "interestfor"]],
  ["audio", ["controlslist", "disableremoteplayback", "loading"]],
  ["body", ["bottommargin", "leftmargin", "rightmargin", "topmargin"]],
  ["button", ["interestfor"]],
  ["embed", ["align", "name"]],
  ["fencedframe", ["allow", "height", "width"]],
  ["form", ["rel"]],
  ["hr", ["color"]],
  ["iframe", ["browsingtopics", "credentialless", "csp"]],
  ["img", ["attributionsrc", "controls"]],
  ["input", ["capture", "incremental", "switch", "webkitdirectory"]],
  [
    "marquee",
    [
      "behavior",
      "bgcolor",
      "direction",
      "height",
      "hspace",
      "loop",
      "scrollamount",
      "scrolldelay",
      "truespeed",
      "vspace",
      "width",
    ],
  ],
  ["meta", ["property"]],
  ["script", ["attributionsrc"]],
  ["tbody", ["bgcolor"]],
  ["template", ["for", "shadowrootreferencetarget", "shadowrootslotassignment"]],
  ["tfoot", ["bgcolor"]],
  ["thead", ["bgcolor"]],
  ["video", ["controlslist", "disablepictureinpicture", "disableremoteplayback", "loading"]],
]);

/** The SVG attributes `svg-element-attributes` lacks. */
const MORE_SVG = new Map<string, string[]>([
  [
    EVERY,
    [
      "clip",
      "font-width",
      "requiredExtensions",
      "systemLanguage",
      "transform-origin",
      "xlink:actuate",
      "xlink:arcrole",
      "xlink:href",
      "xlink:role",
      "xlink:show",
      "xlink:title",
      "xlink:type",
      "xml:base",
      "xml:lang",
      "xml:space",
      "xmlns:xlink",
    ],
  ],
  ["a", ["interestfor"]],
  ["feImage", ["fetchpriority", "referrerpolicy"]],
  ["image", ["decoding", "fetchpriority", "referrerpolicy"]],
  ["script", ["async", "defer", "fetchpriority", "referrerpolicy"]],
]);

/** The MathML attributes, by element. */
const MATHML = new Map<string, string[]>([
  [
    EVERY,
    [
      "dir",
      "displaystyle",
      "href",
      "intent",
      "arg",
      "mathbackground",
      "mathcolor",
      "mathsize",
      "mathvariant",
      "scriptlevel",
    ],
  ],
  ["a", ["hreflang", "target", "type"]],
  ["annotation", ["encoding", "src"]],
  ["annotation-xml", ["encoding", "src"]],
  ["maction", ["actiontype", "selection"]],
  ["math", ["alttext", "display"]],
  ["menclose", ["notation"]],
  ["mfrac", ["denomalign", "linethickness", "numalign"]],
  ["mmultiscripts", ["subscriptshift", "superscriptshift"]],
  [
    "mo",
    [
      "accent",
      "fence",
      "form",
      "largeop",
      "lspace",
      "maxsize",
      "minsize",
      "movablelimits",
      "rspace",
      "separator",
      "stretchy",
      "symmetric",
    ],
  ],
  ["mover", ["accent"]],
  ["mpadded", ["depth", "height", "lspace", "voffset", "width"]],
  ["ms", ["lquote", "rquote"]],
  ["mspace", ["depth", "height", "width"]],
  ["msub", ["subscriptshift"]],
  ["msubsup", ["subscriptshift", "superscriptshift"]],
  ["msup", ["superscriptshift"]],
  [
    "mtable",
    [
      "align",
      "columnalign",
      "columnlines",
      "columnspacing",
      "frame",
      "framespacing",
      "rowalign",
      "rowlines",
      "rowspacing",
      "width",
    ],
  ],
  ["mtd", ["columnalign", "columnspan", "rowalign", "rowspan"]],
  ["mtr", ["columnalign", "rowalign"]],
  ["munder", ["accentunder"]],
  ["munderover", ["accent", "accentunder"]],
]);

/** The HTML lists of the package, by element. */
const HTML = new Map<string, string[]>(Object.entries<string[]>(htmlElementAttributes));

/** The SVG lists of the package, by element. */
const SVG = new Map<string, string[]>(
  Object.entries(svgElementAttributes).map(([tag, names]) => [tag, [...names]]),
);

/** The lists of each language: the package's and the additions. */
const LISTS = new Map<Namespace, Map<string, string[]>[]>([
  ["HTML", [HTML, MORE_HTML]],
  ["SVG", [SVG, MORE_SVG]],
  ["MATHML", [MATHML]],
]);

/**
 * The attributes the browser knows on an element, in their exact case. A
 * custom element has those of every HTML element.
 */
export function nativeAttributes(namespace: Namespace, tag: string): string[] {
  const names = [...SHARED];
  for (const list of LISTS.get(namespace) ?? []) {
    names.push(...(list.get(EVERY) ?? []), ...(list.get(tag) ?? []));
  }
  return names;
}
