/**
 * The TypeScript process every typed rule shares: one per plugin instance,
 * started once and kept for as long as the host runs.
 *
 * The `typescript` package is loaded on the first start and never before, so a
 * run with no typed rule pays nothing for it. `startTypes` runs in 2 places:
 *
 * - On import of `eslint-plugin-lit-robust/typed`, before any file is linted.
 *   Oxlint needs that entry on Linux. Before the first file it reserves 6 GiB
 *   of address space per thread in a single mapping, and Linux refuses to
 *   start a process from one whose mapping is larger than RAM plus swap. A
 *   plugin has no other moment before that reservation.
 * - On the first question otherwise, which always works under ESLint.
 */

import type {
  API,
  flattenDiagnosticMessage,
  ModifierFlags,
  SignatureKind,
  SymbolFlags,
  TypeFlags,
} from "@typescript/native/sync";
import { createRequire } from "node:module";

/** The part of the `typescript/sync` module in use, which only `start` may load. */
export interface Native {
  API: typeof API;
  ModifierFlags: typeof ModifierFlags;
  SignatureKind: typeof SignatureKind;
  SymbolFlags: typeof SymbolFlags;
  TypeFlags: typeof TypeFlags;
  flattenDiagnosticMessage: typeof flattenDiagnosticMessage;
}

/** The running process, with the module that talks to it. */
export interface Connection {
  native: Native;
  api: API;
}

/** Why something could not be type-checked, as the end of a sentence. */
export interface Unavailable {
  reason: string;
}

/** The shared process, the reason it did not start, or `null` before a start. */
let current: Connection | Unavailable | null = null;

/** Whether an answer is a reason instead. */
export function isUnavailable(value: object): value is Unavailable {
  return "reason" in value;
}

/** Whether a loaded module is `typescript/sync`. */
function isNative(module: unknown): module is Native {
  return typeof module === "object" && module !== null && "API" in module;
}

/** The first line of whatever was thrown. */
export function errorText(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.split("\n")[0] ?? text;
}

/** Why the process did not start, with the way out where there is one. */
function startFailure(error: unknown): Unavailable {
  const text = errorText(error);
  return {
    reason: text.includes("ENOMEM")
      ? "TypeScript could not start this late in an Oxlint run, so load `eslint-plugin-lit-robust/typed` in `jsPlugins` instead of `eslint-plugin-lit-robust`"
      : `TypeScript could not start (${text})`,
  };
}

/** Loads TypeScript and starts its process. */
function start(): Connection | Unavailable {
  try {
    const native: unknown = createRequire(import.meta.url)("@typescript/native/sync");
    if (!isNative(native)) {
      return { reason: "the installed TypeScript has no `typescript/sync`" };
    }
    return { native, api: new native.API({ cwd: process.cwd() }) };
  } catch (error) {
    return startFailure(error);
  }
}

/** The shared process, started now if it is not running yet. Never throws. */
export function startTypes(): Connection | Unavailable {
  current ??= start();
  return current;
}

/** Stops the shared process. The next question starts a new one. */
export function stopTypes(): void {
  const stopped = current;
  current = null;
  if (stopped === null || isUnavailable(stopped)) {
    return;
  }
  try {
    stopped.api.close();
  } catch {
    // Closing talks to the process first, which fails when it has died.
  }
}

/** Whether the process still answers, asked after a request failed. */
export function isAlive({ api }: Connection): boolean {
  try {
    api.getDefaultFormatCodeSettings();
    return true;
  } catch {
    return false;
  }
}
