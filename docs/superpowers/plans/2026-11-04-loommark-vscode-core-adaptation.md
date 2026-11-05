# LoomMark VS Code Core Adaptation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Adapt the VS Code extension to LoomMark Core 0.2.0, replacing the old annotation cards with Core-rendered threaded comments and a native VS Code thread view.

**Architecture:** The Webview uses `createLoomMarkEditor({ comments })` for comment decorations and reports text selection/open-thread events to the host after pending edits are acknowledged. The extension host uses `@llingshu/loommark-core/pure` to parse models and mutate source, commits each mutation with `WorkspaceEdit`, and refreshes a Tree View from the authoritative `TextDocument`. Shirone component recognition leaves Markdown source visible until a VS Code resource-aware renderer is supplied.

**Tech Stack:** TypeScript, VS Code Custom Text Editor API, CodeMirror 6, LoomMark Core 0.2.0, esbuild, VS Code VSIX.

**Spec:** `docs/superpowers/specs/2026-11-04-loommark-vscode-full-core-and-threaded-comments-design.md`

## Global Constraints

- Core API version is `0.2.0`; use its public `/pure` and main entry exports.
- Do not duplicate Core comment parsing, serialization, numbering, or decorations in the extension.
- All host-side document mutations go through VS Code `WorkspaceEdit` and remain undoable.
- Preserve existing document source, image/link/Wiki resolution, and Webview sync behavior.
- Legacy `<<<...>>>` annotations remain readable; do not silently migrate them.
- Do not publish the extension or Core package; deliver a locally testable VSIX.

## Review Focus

1. **Two custom editors open at once:** selection, active thread, and Tree View must remain scoped to the invoking document; cover with host integration smoke steps.
2. **Undo/redo after host command:** reply, status, and renumber operations must restore exact Markdown and reparse to the prior model; cover in extension host/manual verification.
3. **Legacy and malformed comment files:** legacy notes remain visible, and diagnostic/duplicate-ID files must not be destructively rewritten; cover with sample documents.
4. **Webview reload and external edits:** controller and Tree View recover from authoritative document text without duplicate subscriptions or stale state; cover with reload/edit smoke steps.
5. **Component and fenced-code content with comments:** Shirone component recognition must preserve VS Code links, images, and block comment targets; closed-component replacement stays disabled until a VS Code-aware renderer exists.

---

### Task 1: Wire Core 0.2.0 into the Webview editor

**Files:**
- Modify: `package.json`, `package-lock.json` (Core dependency/API floor)
- Modify: `webview/main.ts` (Core comment controller and Shirone extensions)
- Modify: `webview/vscode-theme.css` (host theme adjustments only where Core styles need VS Code tokens)
- Remove: `webview/annotation-extension.ts`, `webview/annotation.css` after replacement is verified

**Interfaces:**
- Consumes: Core `createLoomMarkEditor`, `createShironeEditorExtensions`, `CommentThread`, `CommentModel`.
- Produces: editor initialization with `comments.onOpen(thread)` and a request/response selection protocol carrying UTF-16 `from`/`to` offsets plus the Webview's current source snapshot.

- [x] **Step 1: Add protocol tests for the new Webview messages**

Test `isWebviewMessage` accepts valid selection/open-thread events and rejects non-integer, negative, reversed, or malformed values.

- [x] **Step 2: Run protocol tests and verify failure**

Run the focused Node test file introduced alongside `src/protocol.ts`; expected failure is the unrecognized message types.

- [x] **Step 3: Add typed selection and open-thread messages**

Modify `src/protocol.ts` with `requestCommentSelection { requestId }`, `commentSelection { requestId, from, to, source }`, and `commentOpen { threadId }`; validate safe integer ranges and non-empty IDs in `isWebviewMessage`.

- [x] **Step 4: Initialize the Core controller and Shirone component recognition**

In `webview/main.ts`, replace `annotationExtension()` with `comments: { onOpen }` and `extensions: [createShironeEditorExtensions({ mode: 'components' })]`. On `requestCommentSelection`, reply with the current Core editor selection and full source snapshot only after local sync settles. Keep `onSync`, image/link handlers, restored state, and configuration wiring unchanged.

- [x] **Step 5: Verify old annotation rendering is no longer loaded**

Build the Webview bundle and inspect its metafile for the Core comment controller and Shirone extension; confirm the legacy hand-built annotation extension is absent from the bundle.

---

### Task 2: Add a document-scoped Comments Tree View and source operations

**Files:**
- Create: `src/comment-view-model.ts` (pure Core model to Tree item projection)
- Create: `src/comment-view.ts` (TreeDataProvider, document binding)
- Modify: `src/extension.ts` (register provider, commands, active document routing, editor messaging)
- Modify: `src/protocol.ts` (host message to reveal/select a thread)
- Modify: `package.json` (view and command contributions)
- Test: `test/comment-view.test.mjs` (Tree item ordering, reply nesting, labels, empty/orphan/diagnostic states)

**Interfaces:**
- Consumes: Core `/pure` `parseComments`, `createCommentThread`, `appendComment`, `editComment`, `deleteComment`, `deleteCommentThread`, `setThreadStatus`, `setCommentColor`, `renumberComment`.
- Produces: a provider that binds one active `TextDocument` and emits host messages `selectComment { threadId }`; commands apply Core-returned source using a single full-document `WorkspaceEdit` and `applyEdit`.

- [x] **Step 1: Write Tree View model tests**

Test open/resolved labels, reply nesting/order, orphan/diagnostic state, and safe handling of duplicate IDs using `parseComments` fixtures.

- [x] **Step 2: Run focused tests and verify failure**

Run `node --test test/comment-view.test.mjs`; expected failure is missing provider/item model.

- [x] **Step 3: Implement `CommentTreeDataProvider`**

Create root thread items sorted by display number/source position and nest replies below their `replyTo` message while preserving Core order. Treat missing/cyclic reply parents as root messages. Use quoted target text as description; show status and diagnostic/orphan context without mutating source. Keep projection pure in `comment-view-model.ts` so it can be tested without the VS Code runtime.

- [x] **Step 4: Bind provider to active custom editor/document lifecycle**

On custom editor activation, set its document and panel; on document text change, parse the authoritative document and refresh the provider. On dispose, clear active binding only if it still points to that panel. Do not store thread state globally by ID alone.

- [x] **Step 5: Implement host mutation helper**

Add one helper that takes `(document, nextSource)`, computes `singleSplice`, applies a `WorkspaceEdit` to that URI, and refreshes only after a successful edit. Reject mutations if Core reports diagnostics that make the target ambiguous.

- [x] **Step 6: Implement create/reply/edit/delete/status/color/renumber/reattach commands**

Create uses the latest selection offsets reported by that panel, prompts for body, creates stable IDs, and calls `createCommentThread`. Other commands use Core `/pure` APIs with the selected thread/message; prompt only for body, color, or number as needed. Each command produces one undoable edit.

- [x] **Step 7: Implement Tree View open/reveal behavior**

Selecting a thread or message sends `selectComment` to the owning Webview; message clicks resolve to the parent thread anchor. Webview handles this with `editor.comments?.select(threadId, true)`. Core badge `onOpen` reveals/selects the corresponding Tree View item.

- [ ] **Step 8: Verify custom-editor command routing** (manual VS Code smoke test remains for the user)

Use the VS Code extension host to test two open LoomMark documents, selection creation, reply, status, undo, and switching active editor. Confirm no operation edits the wrong URI.

---

### Task 3: Finish Core feature mapping, compatibility, and local VSIX

**Files:**
- Modify: `src/extension.ts`, `webview/main.ts`, `src/protocol.ts`, `package.json`
- Modify: `README.md` or `docs/` with current Core feature mapping and local test notes
- Build: task-private VSIX artifact and package receipt

**Interfaces:**
- Consumes: Tasks 1–2 public protocol, host commands, and Core 0.2.0 APIs.
- Produces: local VSIX built from the exact verified commit, with a documented command/feature map.

- [x] **Step 1: Add a Core-to-VS Code feature map**

Document the Core editor defaults, tables/lists, headings, Shirone component recognition, legacy comments, threaded comments, and host-specific callbacks. Mark unsupported/host-owned capabilities explicitly rather than implying complete support.

- [x] **Step 2: Verify backward compatibility fixtures** (automated Core/API fixtures; interactive VS Code open/save remains in the manual smoke step)

Open a legacy `<<<...>>>` document, a modern threaded-comment document, and a malformed/duplicate-ID document. Confirm source is unchanged on open/save, old notes render, modern threads render, and ambiguous actions surface diagnostics.

- [ ] **Step 3: Run focused checks and extension-host smoke verification** (unit tests, type check, and production build pass; interactive extension-host smoke is deferred to user testing)

Run `npm run check`, protocol/provider Node tests, then launch the extension host against fixtures and verify all acceptance paths from the spec, including undo/redo and reload.

- [ ] **Step 4: Build exact local Core dependency and VSIX**

Link the local Core 0.2.0 checkout into this worktree for compilation; build through `guarding-development-work/scripts/capped.sh`. Package with the existing `--no-dependencies` mode after confirming esbuild has bundled Core into both host and Webview outputs.

- [ ] **Step 5: Probe and deliver the VSIX**

Inspect the VSIX manifest and bundle contents for Core 0.2.0 thread APIs, controller, Tree View and commands; record SHA-256 and smoke-test results. Deliver the package path and manual VS Code test steps; do not publish or install automatically.

---

## Self-review

- Spec coverage: Tasks 1–3 cover Core version, host and Webview APIs, native thread UI, old-format compatibility, undoable mutations, Shirone component recognition, local packaging, and non-publication.
- Interface consistency: protocol selection offsets use CodeMirror UTF-16 positions; Core `/pure` also uses UTF-16. Tree selection carries stable thread IDs and all document writes target the bound `TextDocument` URI.
- Failure coverage: focused tests cover protocol validation and Tree model structure; extension-host checks cover multi-document routing, undo, malformed data, reload, and custom editor lifecycle.
- Scope: Core remains owned by its developer; this plan changes only the VS Code extension worktree.
