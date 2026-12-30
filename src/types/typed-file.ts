/**
 * One linted file as all typed rules see it together. Every rule takes part
 * in 2 steps, so that one virtual text and one request serve them all:
 *
 * 1. `ask`: each rule looks at the templates and asks its questions.
 * 2. `report`: with TypeScript's answers in, each rule reports.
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
  ask: AskQuestion;
  addGap: AddGap;
}

/** The report step of a rule, called with the file's types only when there are any. */
export type ReportTypes = (types: FileTypes) => void;

/** The ask step of a rule. Returns its report step. */
export type TypedCheck = (file: TypedFile) => ReportTypes;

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
    file,
    typeAt: (path, [start, end]) =>
      path === file.path
        ? typeAt(project, path, [toVirtualOffset(start), toVirtualOffset(end)])
        : typeAt(project, path, [start, end]),
  };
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
  const { native } = connection;
  const asked = new Map<Question, Answer>();
  const file: TypedFile = {
    templates,
    bindingText: ({ expression }) => context.sourceCode.text.slice(...expression.range),
    ask: (question) => {
      const answer = emptyAnswer();
      asked.set(question, answer);
      return answer;
    },
    addGap: (range, reason) => {
      state.gaps.push({ scope: "BINDING", range, reason });
    },
  };
  try {
    const reports = state.checks.map((check) => check(file));
    const virtual = virtualText(context.sourceCode.text, asked);
    let reason = "";
    const unavailable = withProject(connection, { path, text: virtual.text }, (project) => {
      if (asked.size > 0 && !answerQuestions(native, project, path, virtual)) {
        reason = "TypeScript reports no errors in it, as `@ts-nocheck` asks";
      }
      const types = liveTypes(
        connection,
        project,
        { path, text: context.sourceCode.text },
        virtual,
      );
      for (const report of reports) {
        report(types);
      }
    });
    return unavailable?.reason ?? reason;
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
