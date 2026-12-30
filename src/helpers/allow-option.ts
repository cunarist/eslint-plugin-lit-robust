/** The `allow` option of the rules that report unknown names. */

import { matchesGlob } from "node:path";

/** Tells whether a name passes. */
type NameTest = (name: string) => boolean;

/** Reads whether a rule's `allow` option, names and `*` patterns, lets a name pass. */
export function allowOption(options: unknown[]): NameTest {
  const [option] = options;
  const allow: unknown =
    typeof option === "object" && option !== null ? Reflect.get(option, "allow") : [];
  const patterns = Array.isArray(allow)
    ? allow.filter((item): item is string => typeof item === "string")
    : [];
  return (name) => patterns.some((pattern) => matchesGlob(name, pattern));
}
