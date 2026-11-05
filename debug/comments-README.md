# Comment panel browser checks

The fixture loads the production `dist/webview.js` bundle and supplies a local in-memory VS Code
message bridge. It acknowledges edits and keeps draft state in sessionStorage for reload tests.
It does not emulate the VS Code extension host, filesystem or native undo stack.

After building, serve this checkout on loopback (for example `python3 -m http.server 18735 --bind
127.0.0.1`) and run the browser scripts through DevGuard's capped wrapper. Set
`PLAYWRIGHT_MODULE` to an existing Playwright module and `CHROMIUM_EXECUTABLE` to an installed
Chromium executable if those are not discoverable by default. Optional variables:
`COMMENT_HARNESS_URL` (defaults to `http://127.0.0.1:18735/debug/comments.html`) and
`COMMENT_EVIDENCE_DIR` (directory ending with `/`, defaults to `/tmp/loommark-comment-panel/`).

- `scripts/comment-panel-acceptance.mjs`: thread operations, Core undo/redo, selection creation,
  sidebar/float, dark/narrow screenshots.
- `scripts/comment-panel-edge-acceptance.mjs`: legacy/diagnostic/orphan fixtures, inert raw HTML,
  pending typing and stale edit protection.
- `scripts/comment-panel-drafts-acceptance.mjs`: synchronized draft text, switching, unrelated
  deletion, reinitialization/reload and explicit cancellation.

These files are excluded from the VSIX. Actual VS Code install and host behavior are separate
local acceptance steps.
