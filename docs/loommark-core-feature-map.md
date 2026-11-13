# LoomMark Core 0.2.0 in the VS Code extension

This map describes the extension's host integration. Core owns Markdown parsing, editor decorations and comment mutations; the extension supplies
VS Code services, synchronization and the reference-style comment sidebar/floating cards.

| Core capability | VS Code integration | State |
| --- | --- | --- |
| `createLoomMarkEditor` and `EditorConfiguration` | Webview editor creation; table/list modes, heading cards, themes, sync, cursor/viewport state | Existing integration retained |
| Core `defaultTheme` / `shironeMonochromeTheme` presentation presets | `loommark.theme` selects LoomMark or Shirone M3; the selected Core palette is applied to the main editor, comment surface and mini editor | Enabled by the VS Code host adapter; separate from Core `EditorConfiguration.theme` editor palettes |
| Heading card defaults | Shirone M3 uses no card fill and a neutral outline; LoomMark keeps Core's colored accents. Explicit VS Code card color and strength settings take precedence | Theme-specific host defaults |
| Markdown ranges and decorations | Tables, lists, headings, links, math, images, code blocks and source-aware editing | Core editor bundle |
| `createShironeEditorExtensions({ mode: 'wysiwyg' })` | Source-backed WYSIWYG previews for semantic components and fenced code in the main editor and comment composer | Enabled |
| Shirone preset (`@llingshu/loommark-core/shirone`, `shirone.css`) | One `createShironePreset()` in `webview/wysiwyg.ts` supplies syntax rules, `HtmlRenderer` behaviours, Material 3 tokens, theme CSS, code highlighting, Mermaid, the Starlight Codeblocks plugin set and preview interactions to the main editor and every comment composer | Enabled; the extension keeps no copy of the presentation layer |
| `/pure` `parseComments` | Host Comments Tree is rebuilt from the authoritative `TextDocument` | Enabled |
| `/pure` comment source mutations | Add, reply, edit/delete, resolve/reopen, color, renumber, delete thread, reattach orphaned threads to a selection; changes go through `WorkspaceEdit` | Enabled |
| Main-entry `comments` controller | Hides comment metadata in the editor surface, marks targets, shows number badges, and opens a shared Webview sidebar/floating thread card on badge activation | Enabled |
| Legacy `<<<...>>>` comment parsing | Core maps old annotations into the comment model and keeps them visible in the new editor | Enabled; no automatic migration |
| VS Code image and link services | Image paste, local/remote resource URLs, Wiki completion/navigation remain in the extension host | Host-owned and retained |
| Core reader hooks (`bindCommentReader`, `decorateReaderComments`) | No separate static reader exists in this extension; not used | Not applicable |
| Shirone custom `renderComponent` / `renderFencedCode` callbacks | Supplied by the Core preset; closed components display live previews and reveal Markdown source when edited. The extension uses the preset's `renderComponent` for read-only comment cards | Enabled through the preset |

Core's source package is `0.2.0` and is consumed from the local Core checkout for this local-only
candidate because it has not been published to the remote npm registry. The production Webview and
extension bundles include Core; the VSIX does not load TeamWiki code or require its runtime.

Starlight Codeblocks and its browser shims are bundled inside Core's preset entry. The extension pins the preset's optional peer libraries (Expressive Code, Shiki, Mermaid, Panzoom, Material Color Utilities) in its own `package.json`, and `esbuild.mjs` resolves them from this project. Explicit `runnable` JavaScript blocks execute only after clicking **Run code**, inside a Blob Worker. The Webview CSP permits WebAssembly for Shiki and string evaluation inside that worker. Treat runnable code in a document as executable workspace content.
