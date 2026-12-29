# Architecture

This document describes LoomMark's current architecture and its safety boundaries.

## System Overview

```text
VS Code TextDocument
        |
        | init / documentChanged / ack
        v
CustomTextEditorProvider  <---->  Webview protocol
        ^                           |
        | minimal WorkspaceEdit     v
        +-------------------- CodeMirror 6
                                      |
                         source-preserving decorations
```

The extension has two runtime bundles:

- `dist/extension.js` runs in the VS Code extension host.
- `dist/webview.js` runs in an isolated VS Code Webview.

`esbuild.mjs` builds both bundles. VS Code is external to the extension-host bundle; browser-side
dependencies are bundled into the Webview artifact.

## Source Of Truth

The VS Code `TextDocument` is the persistence authority. CodeMirror holds an optimistic local copy
for responsive typing, but it does not own saving, dirty state, source control integration, file
watching, or external document updates.

The editor never performs a Markdown-to-rich-model-to-Markdown round trip. CodeMirror's document is
the original source string. Rendering is produced by decorations, syntax highlighting, line
attributes, and widgets.

## Extension Host

[`src/extension.ts`](../src/extension.ts) owns:

- custom editor registration (`loommark.editor`);
- Webview creation, CSP, script/style URIs, and local resource roots;
- default editor associations;
- application of local changes through `WorkspaceEdit`;
- external document change forwarding;
- link resolution and file opening;
- saving pasted clipboard images to disk;
- workspace Markdown discovery for wiki-link completion;
- native Explorer outline registration;
- configuration and diagnostics commands.

The provider supports one custom editor per text document. The active panel and URI are retained for
outline navigation and commands.

## Webview

[`webview/main.ts`](../webview/main.ts) owns:

- the continuous CodeMirror `EditorView`;
- local source state and synchronization generations;
- Markdown and GFM language support;
- syntax highlighting and language-data loading;
- heading, emphasis, link, tag, inline-code, and fenced-code decorations;
- the table, image, list/task, math, and blockquote/rule `StateField`s (built from
  [`webview/markdown-ranges.ts`](../webview/markdown-ranges.ts) and rendered by
  [`webview/widgets.ts`](../webview/widgets.ts));
- keyboard-atomic ranges for rendered widgets, controlled by `loommark.keyboardEditing`;
- wiki-link completion and the in-editor find/replace panel;
- code-block controls;
- in-editor outline rendering;
- list guide connectors and heading card mode (`loommark.listGuides`, `loommark.cardMode`);
- runtime diagnostics collection.

[`webview/style.css`](../webview/style.css) owns presentation. CSS must not be used to encode
document state or cause source edits.

VS Code refocuses the Webview container itself when its tab or the whole window regains focus,
but has no way to know which inner element should receive it back, so it lands on `<body>` —
`main.ts` listens for `window`'s `focus` event and `document`'s `visibilitychange` (both are
registered since it is not guaranteed which one a given VS Code Webview host actually dispatches)
and calls `editor.focus()`, but only when nothing else already holds it (`document.activeElement`
is `<body>` or absent). A browser never draws a text caret in a non-focused editable region, so
skipping this leaves the cursor invisible until the user clicks back into the editor.

## Synchronization Protocol

Message types are defined in [`src/protocol.ts`](../src/protocol.ts).

### Initialization

The Webview sends `ready`. The host replies with `init`, containing:

- exact document text;
- VS Code document revision;
- synchronization delay;
- theme and outline settings;
- Webview resource base URI;
- current wiki-link file candidates.

### Local Editing

1. CodeMirror applies input immediately.
2. `localGeneration` increases.
3. Input is grouped for `loommark.syncDelay` milliseconds.
4. The Webview sends an `edit` snapshot with client and base revisions.
5. For each step the host computes `singleSplice(current, incoming)`.
6. The host applies one minimal `WorkspaceEdit` replacement.
7. The host returns `ack` with the committed text and document revision.

Each pending client revision records the local generation at send time. An acknowledgement may only
correct local text when no newer local generation exists. This prevents stale acknowledgements from
moving the cursor or deleting rapid input.

Edits leave the Webview one at a time ([`src/edit-queue.ts`](../src/edit-queue.ts)). An edit made
before the previous acknowledgement waits, and is sent with the revision that acknowledgement
reports. If the acknowledged text differs from what was sent, something else changed the document
meanwhile; newer local typing then keeps its old base revision so that the host's stale check still
protects that change.

### Undo And Redo

VS Code's history for the `TextDocument` is the only undo history. The Edit menu uses it, it clears
the unsaved mark, and it outlives a Webview whose tab was hidden. CodeMirror's own history still
exists inside Core but receives no keys ([`webview/undo.ts`](../webview/undo.ts)).

- One step in VS Code is one text the Webview sent. `StepHistory` keeps the same steps, so an undo
  shows at once in the editor. The next `edit` message lists what happened as `steps`: texts to apply,
  and `undo` or `redo` commands for the host to run. An undo is never written back as a new edit.
- `EditQueue` merges waiting edits but keeps all their steps, so the two histories stay in line.
- A change from the host arrives with the `command` that caused it, if any. An undo from the menu moves
  `StepHistory` too; any other change becomes a step.
- Steps from before the Webview was built are known only to VS Code. The Webview then sends the
  command alone and takes the text the host acknowledges. The same happens whenever the two histories
  turn out not to match: `StepHistory` drops its steps and VS Code decides.
- The keys are taken at `document` in the capture phase. VS Code listens on the Webview's window and
  would undo a second time for the same key press.
- Table cells and input fields use the browser's history for that field.

### External Changes

The host forwards `onDidChangeTextDocument` events as `documentChanged` unless the event belongs to
the client edit currently being applied. The Webview does not apply an external snapshot while a
local timer or unacknowledged edit exists. Overlapping collaborative edits are a documented future
rebase problem.

Both `documentChanged` and a text-bearing `ack` reach `applyHostText`, which uses `singleSplice`
(`src/text.ts`, the same minimal-diff helper the host uses for the opposite direction) to turn the
incoming full document text into one small, targeted `changes` range rather than replacing the
whole document. A full-document replace would make CodeMirror's own selection mapping meaningless
— everything is "deleted and reinserted from scratch" as far as the ChangeSet is concerned — so the
cursor would need to be repositioned by clamping its raw numeric offset against the new length
instead of really being carried through the edit. That breaks the moment an external change shifts
character offsets anywhere before the cursor without moving it (autosave trimming trailing
whitespace on an earlier line, for example): the same numeric offset now points further into the
document than it should, silently moving the cursor forward — potentially onto a different line —
even though nothing at the cursor's own position changed. A targeted change lets CodeMirror map the
existing selection through it like any other edit, so the cursor only moves when the edit actually
touches it.

## Decoration Model

Decorations are presentation and must never dispatch source changes.

- Heading decorations use line classes and hide ATX markers outside the marker position.
- Emphasis decorations hide paired markers while Lezer semantic tags provide typography.
- Links hide syntax ranges, retain real label text, and attach navigation metadata.
- Inline code hides matching backticks and excludes its content from other scanners.
- Fenced code adds line attributes, language parsing, a toolbar widget, line numbers, and a code
  cursor state.
- Tables, images, and math replace their source range with a block or inline widget outside the
  caret; `loommark.table` and `loommark.keyboardEditing` change how and whether the caret can
  re-enter them. Link and image destination text is excluded from emphasis scanning so filenames
  and titles are never partially hidden as italics.
- Tags render as a mark decoration (a pill) without hiding the `#`, since unlike other markers it
  carries meaning.
- List markers, blockquote markers, and horizontal rules follow the same hide-outside/reveal-inside
  model as emphasis.

Decoration ranges must be sorted with `Decoration.set(ranges, true)`. Unsorted ranges cause a
CodeMirror plugin failure. Block widgets cannot be returned from a ViewPlugin; the code toolbar is
therefore provided by a `StateField` through `EditorView.decorations.from()`.

## Parsing Boundaries

Lezer provides Markdown/GFM syntax and nested code-language parsing. Small source scanners are used
where the editor needs exact delimiter ranges or unsupported syntax such as wiki links. Scanners
must exclude fenced and inline-code ranges before producing decorations.

`mdast-util-from-markdown` is used for source-derived outline labels and offsets. It is not used to
serialize the document.

## Links And Resources

Relative links are resolved against the current document URI with `vscode.Uri.joinPath`, preserving
`file`, Remote, WSL, and other URI schemes. Relative paths must not be passed through `Uri.parse`
first because that can turn them into incorrect root-level file URIs.

Wiki links without an extension resolve to `.md`. HTTP, HTTPS, and mail links are opened externally.
The Webview receives a resource base rooted at the document directory and resolves relative image
sources against it for inline and block image preview. Remote `http(s):` and `data:` sources are
used as-is. Image loading remains restricted by `localResourceRoots` and the Webview CSP.

## Security

- The Webview CSP denies all sources by default.
- Scripts require a per-document nonce.
- Local resources are limited to the extension distribution and, when the document belongs to an
  open workspace folder, that folder; otherwise only the document's own directory.
- Rendered text is built through DOM APIs or CodeMirror, not arbitrary `innerHTML` injection.
- Protocol messages are validated before use.
- Diagnostic reports are copied only after an explicit user command.

## Repository Boundaries

- `src/`: extension-host and shared protocol logic.
- `webview/`: browser editor and styles.
- `test/`: inexpensive Node regression tests.
- `scripts/`: release, cleanup, and license tooling.
- `docs/`: architecture, technology, development, and publishing documentation.
- `dist/`, `artifacts/`, `node_modules/`: generated and ignored.
