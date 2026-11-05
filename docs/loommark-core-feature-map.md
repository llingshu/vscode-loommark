# LoomMark Core 0.2.0 in the VS Code extension

This map describes the extension's host integration. Core owns Markdown parsing, editor decorations and comment mutations; the extension supplies
VS Code services, synchronization and the reference-style comment sidebar/floating cards.

| Core capability | VS Code integration | State |
| --- | --- | --- |
| `createLoomMarkEditor` and `EditorConfiguration` | Webview editor creation; table/list modes, heading cards, themes, sync, cursor/viewport state | Existing integration retained |
| Markdown ranges and decorations | Tables, lists, headings, links, math, images, code blocks and source-aware editing | Core editor bundle |
| `createShironeEditorExtensions({ mode: 'components' })` | Recognizes component structure and adds component markers while leaving body Markdown in the normal Core editor surface | Enabled |
| `/pure` `parseComments` | Host Comments Tree is rebuilt from the authoritative `TextDocument` | Enabled |
| `/pure` comment source mutations | Add, reply, edit/delete, resolve/reopen, color, renumber, delete thread, reattach orphaned threads to a selection; changes go through `WorkspaceEdit` | Enabled |
| Main-entry `comments` controller | Hides comment metadata in the editor surface, marks targets, shows number badges, and opens a shared Webview sidebar/floating thread card on badge activation | Enabled |
| Legacy `<<<...>>>` comment parsing | Core maps old annotations into the comment model and keeps them visible in the new editor | Enabled; no automatic migration |
| VS Code image and link services | Image paste, local/remote resource URLs, Wiki completion/navigation remain in the extension host | Host-owned and retained |
| Core reader hooks (`bindCommentReader`, `decorateReaderComments`) | No separate static reader exists in this extension; not used | Not applicable |
| Shirone custom `renderComponent` / `renderFencedCode` callbacks | No VS Code-aware renderer is supplied yet. The extension leaves component source visible so links and images continue using Core's existing resource handlers; closed-component WYSIWYG replacement is not enabled. | Not supplied |

Core's source package is `0.2.0` and is consumed from the local Core checkout for this local-only
candidate because it has not been published to the remote npm registry. The production Webview and
extension bundles include Core; the VSIX does not load TeamWiki code or require its runtime.
