/**
 * Type-aware checks of Lit templates: the shared TypeScript process, the model
 * of a template's elements and bindings, and the questions a rule can ask
 * about them. A typed rule needs only `checkTemplates`.
 */

export { startTypes, stopTypes } from "./connection.ts";
export * from "./elements.ts";
export type { Answer, Question, TypeProblem } from "./questions.ts";
export type * from "./template-model.ts";
export * from "./typed-file.ts";
