/**
 * Asking TypeScript about a file's templates through one virtual copy of the
 * file. Each question becomes an expression of its own in an extra `${...}` at
 * the end of the template it is about:
 *
 *     html`<x-a .size=${this.size}></x-a>${
 *     (null! as HTMLElementTagNameMap["x-a"]).size=(this.size)
 *     }`
 *
 * An expression there sees exactly what the template's own bindings see: the
 * same scope, the same `this`, the same narrowing, inside nested functions and
 * nested templates alike. The rest of the file stays as the author wrote it.
 */

import type { Expression, Node } from "@typescript/native/ast";
import type { Project, Type } from "@typescript/native/sync";

import type { SourceRange } from "#helpers";

import type { Native } from "./connection.ts";
import type { TemplateBinding, TemplateModel } from "./template-model.ts";

/** An expression to type-check where a template stands. */
export interface Question {
  template: TemplateModel;
  /** The expression, as source text. `bindingText` of the file gives a binding's own. */
  value: string;
  /** What `value` is assigned to, such as `propertyText(element, "size")`. */
  target?: string;
  /** Instead of `target`, a call up to `value`, its last argument, such as `f("size", `. */
  call?: string;
  /** The binding whose expression `value` holds, if any. */
  binding?: TemplateBinding;
}

/** An error TypeScript reports for a question. */
export interface TypeProblem {
  /** TypeScript's error number, such as 2322 for a value that does not fit. */
  code: number;
  /** TypeScript's whole message, its explanation lines included. */
  message: string;
  /** `VALUE` when it is inside `value`, `TARGET` for the rest, such as a value that does not fit. */
  part: "TARGET" | "VALUE";
}

/** Reads the type an expression resolved to. */
export type ReadType = () => Type | null;

/** What TypeScript says about a question. Read it only in the report step. */
export interface Answer {
  /** The errors the question causes, without those the author's code has anyway. */
  problems: TypeProblem[];
  /** The type of `value`, as it is where it stands. */
  type: ReadType;
  /** The type `target` or the parameter of `call` takes, the write type of a property. */
  expected: ReadType;
}

/** A question in the virtual text, with where each part of it is. */
export interface PlacedQuestion {
  question: Question;
  answer: Answer;
  start: number;
  valueStart: number;
  valueEnd: number;
  end: number;
}

/** Finds where an offset of the author's file ended up. */
export type ToVirtualOffset = (offset: number) => number;

/** The virtual copy of a file. */
export interface VirtualText {
  text: string;
  placed: PlacedQuestion[];
  toVirtualOffset: ToVirtualOffset;
  /** Where the deliberate error is that proves TypeScript reports any. */
  canary: number;
}

/** An error in every file, so that a file without one is known to be silenced. */
const CANARY = "\n;(null! as { lit: 1 }).canary;\n";

/** An unread answer, before TypeScript is asked. */
export function emptyAnswer(): Answer {
  return { problems: [], type: () => null, expected: () => null };
}

/** Builds a file's virtual copy with its questions in place. */
export function virtualText(text: string, asked: Map<Question, Answer>): VirtualText {
  const questions = [...asked].toSorted(
    ([left], [right]) => left.template.node.range[1] - right.template.node.range[1],
  );
  const placed: PlacedQuestion[] = [];
  const shifts: Shift[] = [];
  let virtual = "";
  let copied = 0;
  for (const [question, answer] of questions) {
    // Just before the closing backtick. The new lines keep a `@ts-ignore`
    // above the template from reaching the question.
    const at = question.template.node.quasi.range[1] - 1;
    virtual += `${text.slice(copied, at)}\${\n`;
    copied = at;
    const start = virtual.length;
    virtual += question.call ?? (question.target === undefined ? "" : `${question.target}=`);
    const valueStart = virtual.length;
    virtual += `(${question.value})`;
    const valueEnd = virtual.length;
    virtual += question.call === undefined ? "" : ")";
    placed.push({ question, answer, start, valueStart, valueEnd, end: virtual.length });
    virtual += "\n}";
    shifts.push({ at, by: virtual.length - at });
  }
  virtual += text.slice(copied);
  return {
    text: asked.size === 0 ? text : virtual + CANARY,
    placed,
    toVirtualOffset: (offset) => offset + (shifts.findLast(({ at }) => at <= offset)?.by ?? 0),
    canary: virtual.length,
  };
}

/** How far the author's text moved from an offset on. */
interface Shift {
  at: number;
  by: number;
}

/** The deepest node that covers a range of a file: the expression written there. */
function nodeAt(root: Node, start: number, end: number): Node {
  let node = root;
  let inner: Node | undefined = root;
  while (inner !== undefined) {
    node = inner;
    inner = node.forEachChild((child) =>
      child.pos <= start && child.end >= end ? child : undefined,
    );
  }
  return node;
}

/** The type of the expression that spans exactly a range of a file. */
export function typeAt(
  { program, checker }: Project,
  path: string,
  range: SourceRange,
): Type | null {
  const root = program.getSourceFile(path);
  return root === undefined ? null : checker.getTypeAtLocation(nodeAt(root, ...range));
}

/** Whether a node is the parenthesized expression a question's `value` stands in. */
function isValue(node: Node): node is Expression {
  return "expression" in node;
}

/** The type that is expected of the expression that spans exactly a range of a file. */
function expectedAt({ program, checker }: Project, path: string, range: SourceRange): Type | null {
  const root = program.getSourceFile(path);
  const node = root === undefined ? null : nodeAt(root, ...range);
  return node !== null && isValue(node) ? (checker.getContextualType(node) ?? null) : null;
}

/** An error as `Diagnostic` holds it, with its whole message. */
interface FoundError {
  start: number;
  end: number;
  code: number;
  message: string;
}

/** The errors in a range, by number and message. */
function errorsIn(errors: FoundError[], start: number, end: number): FoundError[] {
  return errors.filter((error) => error.start >= start && error.end <= end);
}

/**
 * The errors a question causes. An error the binding's expression also has
 * where the author wrote it is the author's own, which `tsc` reports.
 */
function problemsOf(
  errors: FoundError[],
  { question, start, valueStart, end }: PlacedQuestion,
  toVirtualOffset: ToVirtualOffset,
): TypeProblem[] {
  const [from, to] = question.binding?.expression.range ?? [0, 0];
  const own = errorsIn(errors, toVirtualOffset(from), toVirtualOffset(to));
  return errorsIn(errors, start, end)
    .filter(({ code, message }) =>
      own.every((error) => error.code !== code || error.message !== message),
    )
    .map((error) => ({
      code: error.code,
      message: error.message,
      part: error.start < valueStart ? "TARGET" : "VALUE",
    }));
}

/** Fills every answer. Answers whether TypeScript reports errors in the file at all. */
export function answerQuestions(
  native: Native,
  project: Project,
  path: string,
  virtual: VirtualText,
): boolean {
  const errors = project.program.getSemanticDiagnostics(path).map((error) => ({
    start: error.pos,
    end: error.end,
    code: error.code,
    message: native.flattenDiagnosticMessage(error, "\n"),
  }));
  for (const placed of virtual.placed) {
    const { answer, valueStart, valueEnd } = placed;
    answer.problems = problemsOf(errors, placed, virtual.toVirtualOffset);
    answer.type = (): Type | null => typeAt(project, path, [valueStart, valueEnd]);
    answer.expected = (): Type | null => expectedAt(project, path, [valueStart, valueEnd]);
  }
  return errors.some((error) => error.start >= virtual.canary);
}
