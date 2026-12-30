/**
 * The CSS a `css` template produces is its cooked text, with JavaScript
 * escapes applied. This decodes raw template text and records where each
 * character came from, so a report can point back into the file.
 */

/** Decoded text, and the raw offset of each character and of the end. */
export interface Cooked {
  text: string;
  origins: number[];
}

/** One decoded escape or plain character: its text and the raw length it used. */
interface Decoded {
  text: string;
  length: number;
}

/** The escapes that stand for a control character. */
const CONTROL_ESCAPES = new Map<string, string>([
  ["b", "\b"],
  ["f", "\f"],
  ["n", "\n"],
  ["r", "\r"],
  ["t", "\t"],
  ["v", "\v"],
  ["0", "\0"],
]);

/** The code point written by hex digits, or nothing when they are not a code point. */
function fromHex(digits: string): string {
  const code = Number.parseInt(digits, 16);
  return Number.isNaN(code) || code > 0x10_ff_ff ? "" : String.fromCodePoint(code);
}

/** Decodes the escape whose backslash is at `at`. */
function decodeEscape(raw: string, at: number): Decoded {
  const next = raw.charAt(at + 1);
  if (next === "x") {
    return { text: fromHex(raw.slice(at + 2, at + 4)), length: 4 };
  }
  if (next === "u" && raw.charAt(at + 2) === "{") {
    const close = raw.indexOf("}", at);
    return { text: fromHex(raw.slice(at + 3, close)), length: close - at + 1 };
  }
  if (next === "u") {
    return { text: fromHex(raw.slice(at + 2, at + 6)), length: 6 };
  }
  // A backslash at the end of a line continues it.
  if (next === "\r" && raw.charAt(at + 2) === "\n") {
    return { text: "", length: 3 };
  }
  if (next === "\n" || next === "\r") {
    return { text: "", length: 2 };
  }
  return { text: CONTROL_ESCAPES.get(next) ?? next, length: 2 };
}

/** Applies the JavaScript escapes of raw template text. */
export function cook(raw: string): Cooked {
  let text = "";
  const origins: number[] = [];
  let at = 0;
  while (at < raw.length) {
    const decoded =
      raw.charAt(at) === "\\" ? decodeEscape(raw, at) : { text: raw.charAt(at), length: 1 };
    // One origin per UTF-16 unit.
    origins.push(...Array.from<number>({ length: decoded.text.length }).fill(at));
    text += decoded.text;
    at += decoded.length;
  }
  origins.push(raw.length);
  return { text, origins };
}
