# Reference Comment Panel Implementation Plan

> Execute inline in the isolated comment-panel-20261105 task.

- [x] Add Webview panel adapter: Core controller subscriptions, sidebar/float cards, safe Markdown rendering, operations and composers.
- [x] Integrate editor lifetime, host Add Comment, public Core dependency, version and style.
- [x] Validate TypeScript, existing tests, browser interactions and reference screenshots at wide/narrow viewports.
- [ ] Freeze source and build a local VSIX with receipt and content/hash probes.

## Validation checkpoint

- TypeScript check and existing Node suite: 14/14 pass.
- Real Chromium using the production Webview bundle: 18 primary operation/layout checks,
  7 edge cases, 6 draft lifecycle cases, all pass; no page exceptions.
- Screenshot evidence: `reference-wide.png`, `reference-narrow.png`, `reference-dark.png`
  under the task build directory. Sidebar and float visually reviewed against the user reference.
- Independent review found unsent-draft loss and divergent duplicate textareas. Fixed with
  per-discussion/message drafts, synchronized visible values, saved Webview state, and targeted
  browser regressions. Minor suggestion to recolor card badges/quote borders deferred because
  the reference uses amber number badges and a shared indigo quote border.
- Closed component WYSIWYG and document-end summary stay outside this UI change.
- Real VS Code host installation, native document undo stack and two-editor focus switching
  remain user local acceptance; the browser bridge verifies Core editor undo/redo only.
- Final package hash/commit/content probes are recorded in the external build receipt and
  acceptance report; packaging must not modify the frozen source.
