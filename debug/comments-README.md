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

- `scripts/comment-view-acceptance.mjs`: the separate VS Code comments view
  (`body.loommark-comments-view`): rich replies via button and Ctrl/Cmd+Enter, inline edit, context
  menu renumber/color/delete, resolve/filter/reopen, draft survival across a Webview reload and
  explicit cancel, legacy and diagnostic fixtures, inert raw HTML, dark and narrow layouts.
  It replaces the earlier in-editor rail scripts, which no longer match the UI.

These files are excluded from the VSIX. Actual VS Code install and host behavior are separate
local acceptance steps.
