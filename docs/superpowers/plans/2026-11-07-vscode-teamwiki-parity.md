# VS Code LoomMark / 5173 Parity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Port the TeamWiki 5173 WYSIWYG presentation layer into the VS Code Webview while preserving the VS Code document host.

**Architecture:** Bundle the reference Shirone theme, semantic renderer, fenced-code renderer, and WYSIWYG editor extension in `webview/shirone`. Share the extension factory between the main editor and comment composers. Keep `TextDocument` synchronization, links, images, and comment actions in the existing VS Code host.

**Tech Stack:** TypeScript, LoomMark Core 0.2.0, CodeMirror 6, Expressive Code, KaTeX, Mermaid, Shirone M3 CSS, esbuild, VS Code Webview.

**Spec:** `docs/superpowers/specs/2026-11-07-vscode-teamwiki-parity-design.md`

## Global Constraints

- Work only in the `comment-panel-20261105` task worktree.
- Preserve the F5 entrypoint and rebuild `dist` after source changes.
- `shirone-m3` remains the default `loommark.theme`; `loommark` remains selectable.
- All renderer assets must be bundled from extension-local files; no TeamWiki paths in the runtime bundle.
- Run compilers and tests through `capped.sh` with `DEVGUARD_TASK=comment-panel-20261105` and the current claim.
- Do not declare the task ready; only the user can confirm completion.

## Review Focus

- Restored Webview state receives an `init` message without presentation fields it never had: `applyPresentationTheme` must fall back to `shirone-m3`.
- A comment mini editor must not dispatch document edits or paste/link callbacks into the main document channel.
- Component render HTML must keep source offsets unique when the same component appears twice in one document.
- Fenced-code previews must degrade to Core's normal code view when an Expressive Code dependency is unavailable.
- Theme changes must refresh both the main editor and every mounted mini editor without leaking listeners.

### Task 1: Port reference assets

**Files:**
- Create: `webview/shirone/shirone-theme/*`, `webview/shirone/mc-engine.ts`, `webview/shirone/extensions.ts`, `webview/shirone/index.css`
- Modify: `package.json`

**Interfaces:**
- Produces: `registerShironeExtensions(registry)`, `createShironeBehaviors()`, `getExpressiveCodeCachedHtml(code, language, meta, theme)`, `applyShironeScheme(target, options)`, and `ensureExpressiveCodeStyles(root)`.

- [x] **Step 1:** Copy the reference CSS and modules, rewriting TeamWiki-relative imports to extension-local paths. The Starlight `?url` runtime asset is bundled as a Blob module for the Webview.
- [x] **Step 2:** Add browser renderer dependencies matching TeamWiki versions and verify module resolution with `npm run check`.
- [x] **Step 3:** Attribute the asset port in the design spec; commit follows the user's completion confirmation.

### Task 2: Share WYSIWYG editor factory

**Files:**
- Create: `webview/wysiwyg.ts`
- Modify: `webview/main.ts`, `webview/comment-panel.ts`

**Interfaces:**
- Consumes: `HtmlRenderer`, `MarkdownDocumentParser`, `SyntaxRegistry`, `createShironeBehaviors`, `getExpressiveCodeCachedHtml`, `applyShironeScheme`.
- Produces: `createWysiwygExtension(options: { theme: PresentationTheme; dark: boolean }): Extension`.

- [x] **Step 1:** Build the parser/renderer adapter that maps a `ShironeComponentRange` to trusted presentation HTML, including unique option and tabs IDs.
- [x] **Step 2:** Replace both `createShironeEditorExtensions({ mode: 'components' })` call sites with `createWysiwygExtension`.
- [x] **Step 3:** Apply Shirone scheme tokens to the root and mini-editor hosts on init, configuration changes, and theme changes.
- [x] **Step 4:** Run `npm run check`; expected: no TypeScript errors.
- [x] **Step 5:** Verify the WYSIWYG integration with the full test suite; commit follows the user's completion confirmation.

### Task 3: Build and probe F5 bundle

**Files:**
- Modify: `dist/webview.js`, `dist/webview.css`, `dist/extension.js`, `README.md`

**Interfaces:**
- Consumes: `npm run compile`, which writes the F5-loaded `dist` bundle.
- Produces: compiled extension and Webview assets.

- [x] **Step 1:** Run `npm run check`, `npm test`, and `npm run compile` under `capped.sh`; expected: each command exits zero.
- [x] **Step 2:** Probe `dist/webview.js` and `dist/webview.css` for `mode: "wysiwyg"`, `cm-loommark-shirone-wysiwyg`, `lm-theme-shirone`, `shirone-m3`, KaTeX and Expressive Code assets.
- [x] **Step 3:** Document the F5 path and known visual gaps in the shared ledger; leave the task awaiting user verification.

### Task 4: Match dynamic 5173 preview interactions

**Files:**
- Modify: `webview/shirone/interactions.js`, `webview/wysiwyg.ts`, `webview/main.ts`, `webview/comment-panel.ts`, `src/extension.ts`, `webview/shirone/shirone-theme/viewer.css`, `test/webview-parity.test.mjs`, `test/webview-runtime.test.mjs`

**Interfaces:**
- Produces: `installShironeInteractions(document, root)` with one debounced widget refresh controller, theme-aware Mermaid rendering, popover/media/tab controls, and CSP-safe GitHub card enrichment.

- [x] **Step 1:** Add RED assertions for interactive widgets, dynamic refresh, theme defaults, and configuration refresh; run the full test suite and inspect every failure.
- [x] **Step 2:** Replace the static preview shell with extension-local Mermaid, media, tab, file tree, spoiler, abbreviation, content note, lightbox, and GitHub card behavior; scope dialog listeners to each transient dialog.
- [x] **Step 3:** Apply 5173's hue 315 / tonalSpot / spec 2025 defaults, refresh both editor surfaces on configuration changes, and add the viewer CSS for classic LoomMark tabs and details.
- [x] **Step 4:** Run `npm run check`, `npm test`, and `npm run compile` under `capped.sh`; probe the generated `dist` files for the compiled interaction and style assets.
- [x] **Step 5:** Record the new capabilities in the design and shared ledger; leave the task awaiting user F5 verification.

### Task 4a: Bring the 5173 code block plugin set into the Webview

**Files:** `webview/shirone/extensions.js`, `webview/wysiwyg.ts`, `webview/starlight-api-link-shim.js`, `esbuild.mjs`, `src/extension.ts`, `package.json`, `test/webview-parity.test.mjs`

- [x] Import the same Starlight Codeblocks 1.2.0 rendering plugins as 5173, with browser adapters for Node-only helpers and bundled client modules.
- [x] Start client interactions for cached Core previews as well as newly rendered hosts.
- [x] Permit Shiki WebAssembly and clicked JavaScript runnable blocks under Webview CSP.
- [x] Compare focus, annotations, swatches and runnable code against 5173 in Chromium with Webview-style CSP; check annotation popover and Worker output.
- [x] Update dependency attribution and regenerate the debug `dist` used by F5.

### Task 5: Self-review

**Files:**
- Review: final `git diff` and compiled bundle probes.

- [x] **Step 1:** Check that no runtime import points at TeamWiki or `p0006-wiki`.
- [x] **Step 2:** Check that `TextDocument` remains the sole source authority and comment controller mutations are unchanged.
- [x] **Step 3:** Check that no unowned build output or new development directory was created.
- [x] **Step 4:** Report implementation, functional checks, and visual checks separately; do not claim visual parity without F5 evidence.
