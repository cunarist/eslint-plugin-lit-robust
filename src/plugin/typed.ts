/**
 * `eslint-plugin-lit-robust/typed` - the same plugin, with TypeScript started
 * on import. Oxlint configs that turn on typed rules load this entry, because
 * on Linux a process can no longer be started once Oxlint lints files. Anything
 * else loads the main entry, which never starts TypeScript on its own.
 *
 * @module
 */

import { startTypes } from "#types";

export { default } from "./index.ts";

startTypes();
