/**
 * Type-aware checks of Lit templates: the shared TypeScript process, the model
 * of a template's elements and bindings, and the questions a rule can ask
 * about them. A typed rule needs only `checkTemplates`.
 */

export * from "./assignments.ts";
export * from "./asked-bindings.ts";
export { canBeSilenced } from "./at-hand.ts";
export * from "./attributes.ts";
export type { ReactiveProperty } from "./class-attributes.ts";
export type { Located } from "./class-source.ts";
export * from "./conversion.ts";
export type { RenderedBindings } from "./attribute-text.ts";
export { startTypes, stopTypes } from "./connection.ts";
export * from "./elements.ts";
export * from "./events.ts";
export * from "./slots.ts";
export { nativeAttributes } from "./native-attributes.ts";
export { checkNativeValues } from "./native-values.ts";
export type { Answer, Question, TypeProblem } from "./questions.ts";
export type * from "./template-model.ts";
export { isWhole } from "./template-model.ts";
export * from "./listeners.ts";
export * from "./literals.ts";
export * from "./mismatches.ts";
export * from "./rendered.ts";
export * from "./typed-file.ts";
