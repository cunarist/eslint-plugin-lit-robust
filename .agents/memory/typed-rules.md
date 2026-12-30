---
description: How typed rules reach TypeScript 7 (own dependency, /typed entry, one virtual text per file), what was measured, and the traps found
---

Lead decisions of 2026-12-30, while the user was away. The code is `src/types/`.

**Dependency.** `@typescript/native` is an npm alias of `typescript@~7.1.2`, the
name Microsoft uses for running 7 beside 6. Under its own name it would become
the `typescript` that `typescript-eslint` finds, which refuses 7. `~`, because
the API may change in any minor version. This repo's `typescript` 6
devDependency is only for `@typescript-eslint/parser`.

**Start.** Oxlint reserves 6 GiB of address space per thread in one mapping
after it loads plugins and before the first `create`. Linux refuses to fork a
process with a mapping larger than RAM plus swap (`spawn ENOMEM`), which 16
threads on 76 GiB hit, and by the same arithmetic 4 threads on 16 GiB. Choices:

| Choice                      | Result                                                                      |
| --------------------------- | --------------------------------------------------------------------------- |
| Start on every plugin load  | Works, but costs about 60 ms and a process with no typed rule on            |
| Start at the first question | Fails under Oxlint as above. Kept as the fallback, since ESLint never fails |
| Second entry, `/typed`      | Works, and costs nothing for everyone else. Chosen                          |
| WebAssembly build           | 53 MB more, no file system of its own, 9.7 s against 0.7 s for caponents    |

`all` holds the typed rules, so it stays every rule. This repo lints itself with
`all` through the main entry: it has no templates, and a file without one never
starts TypeScript.

**One virtual text per file.** A question is an expression in an extra `${}` at
the end of its template, so scope, `this` and narrowing are the author's. The
text ends in a deliberate error. A file where TypeScript does not report it has
`@ts-nocheck`, and is a gap.

**Traps.** `snapshot.update` applies a `fileSystem` layer to a loaded project
only with `ensurePrograms`. Snapshots do not watch the disk, so `projects.ts`
compares modification times per file. A request is a round trip of about 0.5 ms,
and a new snapshot costs a new checker, 15 to 60 ms, so a saved file without
questions uses the shared one.

**Without a template.** `no-mismatched-property-type` reads classes, so it calls
`requestTypes` for a file with reactive properties and no markup.

**Slots and property types.** Both follow `lit-analyzer --strict` on what stays
silent: an element that documents no slots, and `null` in a property type.

**Ask only for errors.** `types.typeAt(types.file.path, expression.range)` gives
the type of a bound value where it stands, with the same literals as a question.
A property binding passes when that type fits the property's (`at-hand.ts`). What
does not pass is asked in a second round, for TypeScript's message. So is what the
types at hand cannot settle exactly: object literals, functions, generic calls,
and properties that are readonly, not public or written through a setter. A
wrong shortcut here loses reports silently, so compare old and new builds over
many value forms and property kinds before changing it. `listenerEvent` reads the
event from the overloads of the element's `addEventListener`. The API cannot
fill in type parameters, so an event inside a generic type is a gap.

**Bindings.** `renderedValue` turns a bound type into what Lit renders. A
directive is any `DirectiveResult<C>` of lit-html, and `C` gives its `render`
and `update`, so no directive is known by name. A contextual type does not keep
the literal in `live("on")`, since `update` in lit-html infers `string` first.
Asking about the text with `"on" as const` does. In lit-html 3 a `null` or
`undefined` attribute is written as an empty text, never as `"undefined"`, and
`nothing` in one part removes the whole attribute.

**Converters.** `src/types/converters.ts` reads signatures only, never a name or a
body (user's rule). One plain signature gives its return type at once. A generic or
overloaded one is called by TypeScript, through `typeof import("file").name`, so it
has to be exported. `satisfies unknown` around the call keeps the property's type
from choosing the type argument. The questions are known only once the first round
has types, so `afterAnswers` adds a second round. Only files with such a converter
or a value that already failed pay for it, about 35 ms each.

**Native words (user's request, 2026-12-30).** `src/types/native-values.ts` takes
the closed lists from `@markuplint/html-spec`, the only source that says whether
an attribute takes just a list. `vscode-html-languageservice` has no such mark and
an old `inputmode`, and `html-validate` takes 12 MB. A false report is worse than a
miss, so an attribute whose type depends on another, or that the data marks as
experimental, deprecated or non-standard, is not checked. `OPEN_IN_BROWSERS` names
the few where browsers know more words than the standard allows. The package asks for
Node 24, but CI runs it on 22.18, and npm and pnpm only warn. Version 4 has no such
limit and older data.

**Editors (tested 2026-12-30 with `oxlint --lsp` 1.88).** Push and pull diagnostics,
exact ranges after emoji, unsaved edits, the `lint` block of `vite.config.ts`, and a
config that gains the plugin while the server runs all work. A file opens in about 1 s
in memona and vemium, and an edit takes 60 to 230 ms. The TypeScript process ends with
the server, after `kill -9` too. Two limits come from Oxlint, which lints only the
edited file and gives a rule no other text. After an edit to an element, the pages that
use it update on their next edit, and only once the element is saved.
