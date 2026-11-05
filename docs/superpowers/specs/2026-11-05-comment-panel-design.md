# Reference comment panel adaptation

User reference: second screenshot, TeamWiki thread sidebar plus draggable floating card.
User instructed continuation after the recommended Webview migration approach. Keep the existing TypeScript/DOM stack; do not embed the TeamWiki application or change Core.

## Scope and approach
Reproduce card hierarchy: numbered badge and status; renumber/color/delete/locate/resolve tools; quoted source; author/time and Markdown message; edit/delete/reply; inline reply composer. Sidebar has all/open/resolved tabs and counts. Badge opens a floating card; both surfaces use the same Core controller/model. Float can be dragged and closed; Escape closes. Narrow windows show the sidebar as an overlay.

Core remains authoritative for parsing, anchors and all mutations. Webview controller mutations enter the editor's existing synchronization and undo flow. Host Add Comment opens the Webview composer on its selection. Retain Explorer tree as a supplementary view. Block ambiguous edits on diagnostics; preserve drafts across refresh and failed actions. No automatic format migration.

Alternatives considered: importing TeamWiki React components brings private renderer dependencies; native Explorer tree cannot match reference. Selected: TypeScript DOM adapter using public Core controller with CSS and SVG icons matching reference.

## Acceptance
Verify real browser at wide and narrow widths; create/reply/edit/delete, status/color/number and source preservation; sidebar/float synchronization, long text, empty state, diagnostics, keyboard close and drag. Run typecheck and current Node tests. Deliver only a local VSIX, with bundle/manifest/hash checks; user tests actual VS Code installation.
