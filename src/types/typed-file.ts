/**
 * One linted file as all typed rules see it together. Every rule takes part
 * in 2 steps, so that one virtual text and one request serve them all:
 *
 * 1. `ask`: each rule looks at the templates and asks its questions.
 * 2. `report`: with TypeScript's answers in, each rule reports. What it can
 *    only ask now goes through `afterAnswers`, in one more round.
 *
 * Both run at the first `Program:exit` of the file, for every typed rule that
 * is on. A file without a markup template never reaches TypeScript.
 */

import type { RuleVisitor } from "@eslint/core";
import type { Project } from "@typescript/native/sync";
import type { TSESTree } from "@typescript-eslint/types";
import { extname } from "node:path";

import { type LitRuleContext, lintedRealPath, markupKind, type SourceRange } from "#helpers";

import {
  type Connection,
  errorText,
  isAlive,
  isUnavailable,
  startTypes,
  stopTypes,
} from "./connection.ts";
import type { FileTypes } from "./elements.ts";
import { type CheckedText, withProject } from "./projects.ts";
import {
  type Answer,
  answerQuestions,
  emptyAnswer,
  type Question,
  typeAt,
  type VirtualText,
  virtualText,
} from "./questions.ts";
import { buildTemplateModel, type TemplateBinding, type TemplateModel } from "./template-model.ts";

/** The files TypeScript syntax can be written in. */
const TYPESCRIPT_EXTENSIONS = new Set<string>([".ts", ".mts", ".cts", ".tsx"]);

/** Something typed rules could not check, and why. */
export interface Gap {
  /** `FILE` when nothing in the file could be checked. */
  scope: "BINDING" | "FILE";
  range: SourceRange;
  /** The end of a sentence that starts with what was not checked. */
  reason: string;
}

/** Asks TypeScript a question. The answer is filled in before the report step. */
export type AskQuestion = (question: Question) => Answer;

/** Records what could not be checked, for `no-uncheckable-binding` to report. */
export type AddGap = (range: SourceRange, reason: string) => void;

/** Gives the source text of a binding's expression. */
export type BindingText = (binding: TemplateBinding) => string;

/** A file in the ask step. */
export interface TypedFile {
  /** The file's markup templates, nested ones included. */
  templates: TemplateModel[];
  bindingText: BindingText;
  /** Asks in the ask step, or in a report step for the one given to `afterAnswers`. */
  ask: AskQuestion;
  /** Adds a report step, run once the questions asked during this one are answered. */
  afterAnswers: AfterAnswers;
  addGap: AddGap;
}

/** The report step of a rule, called with the file's types only when there are any. */
export type ReportTypes = (types: FileTypes) => void;

/** Adds a report step that needs the answers to questions of an earlier one. */
export type AfterAnswers = (report: ReportTypes) => void;

/** The ask step of a rule. Returns its report step. */
export type TypedCheck = (file: TypedFile) => ReportTypes;

/** Questions that share one request, with the report steps that read the answers. */
interface Round {
  asked: Map<Question, Answer>;
  reports: ReportTypes[];
}

/** Receives every gap of a file once all rules have reported. */
export type ReportGaps = (gaps: Gap[]) => void;

/** What the typed rules of one file share. */
interface FileState {
  templates: Map<TSESTree.Node, TemplateModel | null>;
  checks: TypedCheck[];
  gaps: Gap[];
  /** Where a rule asked for types apart from any template. */
  requested: SourceRange | null;
  finished: boolean;
}

/** The state of each file, by its syntax tree, which both hosts make anew per run. */
const states = new WeakMap<object, FileState>();

/** The state shared by the rules that lint one file. */
function stateOf(context: LitRuleContext): FileState {
  const { ast } = context.sourceCode;
  const known = states.get(ast);
  if (known !== undefined) {
    return known;
  }
  const state: FileState = {
    templates: new Map(),
    checks: [],
    gaps: [],
    requested: null,
    finished: false,
  };
  states.set(ast, state);
  return state;
}

/** Adds a gap in a binding, once when several rules miss the same thing. */
function addGapOnce(gaps: Gap[], range: SourceRange, reason: string): void {
  if (!gaps.some((gap) => gap.range === range && gap.reason === reason)) {
    gaps.push({ scope: "BINDING", range, reason });
  }
}

/** The types of a file for its report steps, with offsets as its author sees them. */
function liveTypes(
  { native }: Connection,
  project: Project,
  file: CheckedText,
  { toVirtualOffset }: VirtualText,
): FileTypes {
  return {
    native,
    checker: project.checker,
    program: project.program,
    file,
    typeAt: (path, [start, end]) =>
      path === file.path
        ? typeAt(project, path, [toVirtualOffset(start), toVirtualOffset(end)])
        : typeAt(project, path, [start, end]),
  };
}

/** Answers a round's questions and runs its reports. Answers why when TypeScript cannot. */
function runRound(
  connection: Connection,
  { path, text }: CheckedText,
  { asked, reports }: Round,
): string {
  const virtual = virtualText(text, asked);
  let reason = "";
  const unavailable = withProject(connection, { path, text: virtual.text }, (project) => {
    if (asked.size > 0 && !answerQuestions(connection.native, project, path, virtual)) {
      reason = "TypeScript reports no errors in it, as `@ts-nocheck` asks";
    }
    const types = liveTypes(connection, project, { path, text }, virtual);
    for (const report of reports) {
      report(types);
    }
  });
  return unavailable?.reason ?? reason;
}

/** Runs both steps of every rule. Answers why when TypeScript has no answers. */
function runChecks(context: LitRuleContext, state: FileState, templates: TemplateModel[]): string {
  const path = lintedRealPath(context);
  if (!TYPESCRIPT_EXTENSIONS.has(extname(path))) {
    return "it is not a TypeScript file";
  }
  const connection = startTypes();
  if (isUnavailable(connection)) {
    return connection.reason;
  }
  let round: Round = { asked: new Map(), reports: [] };
  const file: TypedFile = {
    templates,
    bindingText: ({ expression }) => context.sourceCode.text.slice(...expression.range),
    ask: (question) => {
      const answer = emptyAnswer();
      round.asked.set(question, answer);
      return answer;
    },
    afterAnswers: (report) => {
      round.reports.push(report);
    },
    addGap: (range, reason) => {
      addGapOnce(state.gaps, range, reason);
    },
  };
  try {
    round.reports.push(...state.checks.map((check) => check(file)));
    // Most files need one round. A second one asks about the converters that
    // only the types of the first could tell.
    let reason = "";
    while (round.reports.length > 0 && reason === "") {
      const current = round;
      round = { asked: new Map(), reports: [] };
      reason = runRound(connection, { path, text: context.sourceCode.text }, current);
    }
    return reason;
  } catch (error) {
    if (!isAlive(connection)) {
      stopTypes();
    }
    return `TypeScript failed (${errorText(error)})`;
  }
}

/** Runs the checks of a file once, at the first rule that gets to its end. */
function finishFile(context: LitRuleContext, state: FileState): void {
  if (state.finished) {
    return;
  }
  state.finished = true;
  const templates = [...state.templates.values()].filter((template) => template !== null);
  const range = templates[0]?.node.tag.range ?? state.requested;
  if (range === null) {
    return;
  }
  const reason = runChecks(context, state, templates);
  if (reason !== "") {
    state.gaps.push({ scope: "FILE", range, reason });
  }
}

/**
 * Asks for the file's types although it may have no markup template, for a
 * rule that checks something else. Only a TypeScript file has types to check.
 */
export function requestTypes(context: LitRuleContext, range: SourceRange): void {
  if (TYPESCRIPT_EXTENSIONS.has(extname(lintedRealPath(context)))) {
    stateOf(context).requested ??= range;
  }
}

/**
 * The visitor of a typed rule. `check` runs once per file that has a markup
 * template or asked through `requestTypes`, together with the checks of every
 * other typed rule that is on.
 */
export function checkTemplates(
  context: LitRuleContext,
  check: TypedCheck,
  reportGaps?: ReportGaps,
): RuleVisitor {
  const state = stateOf(context);
  state.checks.push(check);
  return {
    TaggedTemplateExpression(node: TSESTree.TaggedTemplateExpression): void {
      if (!state.templates.has(node)) {
        const kind = markupKind(node, context);
        state.templates.set(node, kind === null ? null : buildTemplateModel(node, kind));
      }
    },
    "Program:exit"(): void {
      finishFile(context, state);
      reportGaps?.(state.gaps);
    },
  };
}
