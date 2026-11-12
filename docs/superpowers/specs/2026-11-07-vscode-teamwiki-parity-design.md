# VS Code LoomMark / 5173 Parity Design

## Intent

Make the VS Code custom editor's Markdown surface look and feel like the TeamWiki workbench running at `http://127.0.0.1:5173`, especially its source-backed WYSIWYG ("即时渲染") mode. The user explicitly chose **complete visual and functional parity** over a limited Core-only integration or an embedded TeamWiki page.

The VS Code `TextDocument` remains the source of truth. VS Code continues to own file I/O, undo integration, comments tree, links, images, and diagnostics. The Webview owns presentation and editing interactions through LoomMark Core and the ported TeamWiki presentation assets.

## Reference and current state

Reference is the TeamWiki app running in a local Vite preview, built bundle `index-Nb48cpNc.js` / `index-CVOjBDya.css`. The workbench uses:

- `createLoomMarkEditor` from LoomMark Core 0.2.0.
- `createShironeEditorExtensions({ mode: 'wysiwyg', renderComponent, renderFencedCode, fencedCodeTheme })` for live block previews and reveal-on-edit behavior.
- `MarkdownDocumentParser`, `SyntaxRegistry`, `HtmlRenderer`, and `createShironeBehaviors()` to turn component source into the same HTML as the reader.
- Shirone M3 CSS: 27 stylesheets under `shirone-theme`, plus `mc-engine.js` for Material tokens.
- Expressive Code / KaTeX / Mermaid previews supplied by `shirone-extensions.js`.
- A LoomMark Core mini editor in the comment composer, also in WYSIWYG mode.

Ported assets are attributed to the 5173 TeamWiki source cited above. `webview/shirone/shirone-theme/*.css`, `webview/shirone/mc-engine.js`, and `webview/shirone/extensions.js` are local copies adapted for the VS Code Webview. Runtime imports are extension-local; no TeamWiki checkout path is bundled.

The current VS Code adapter uses `mode: 'components'`, imports only Core's editor CSS plus a small VS Code theme override, and renders comments with a custom panel and a mini editor that lacks semantic component previews.

## Goals

- The main editor renders Shirone components, fenced code, images, and math as live previews while preserving editable Markdown source and cursor/source reveal behavior.
- `loommark.theme` exposes LoomMark and Shirone M3; Shirone M3 is the default. Both the main editor and comment composers share the active presentation.
- The comment mini editor uses the same WYSIWYG extension and theme renderer as 5173, keeps `Ctrl/Cmd+Enter` submit, and remains isolated from the main editor.
- Thread creation, reply, edit, delete, color, renumber, status, and reattach continue to use Core's `CommentController` and the authoritative VS Code document.
- Ported presentation assets live in the extension's Webview bundle; F5 loads the compiled `dist` without TeamWiki's dev server or workspace files.

## Non-goals

- Do not embed the TeamWiki React application, its Lab toolbar, file explorer, collaboration server, or navigation diagnostics.
- Do not replace VS Code's document synchronization, comments tree, link/image resolution, or extension settings with browser equivalents.
- Do not publish a VSIX or remote package; the user tests by opening the existing directory and pressing F5.

## Anti-goals

- A second Markdown syntax parser or comment model that can drift from Core.
- A visual approximation that drops source reveal on selection or silently renders untrusted HTML.
- A build that appears complete in source while F5 still loads stale `dist` assets.

## Constraints

- Continue in the `comment-panel-20261105` task worktree. Do not create another worktree.
- Use esbuild's current Webview IIFE bundle and VS Code Webview CSP. Assets must be bundled or emitted into `dist`; no direct imports from TeamWiki's source tree at runtime.
- Preserve existing `HostToWebview` protocol fields and add new optional fields only where needed for presentation configuration.
- Keep heavy builds under the development guard's `capped.sh`; verify `npm run check` and `npm run compile` before reporting availability.
- Only the user's explicit confirmation marks the work complete; visual review happens in the F5 debug host.

## Approaches considered

1. **Core-only WYSIWYG switch (rejected):** Replace `mode: 'components'` with `mode: 'wysiwyg'` and add a little CSS. Small and quick, but Core has no `renderComponent`, so semantic blocks fall back to generic preview shells and the 5173 visual language is missing.
2. **Port the complete presentation layer into the VS Code Webview (chosen):** Copy the TeamWiki presentation modules and CSS into the extension, adapt their host callbacks to the VS Code protocol, and bundle their dependencies. This preserves the existing VS Code document host while matching the reference implementation's renderer, styles, and WYSIWYG behavior. It requires adding renderer dependencies and a CSP-safe asset strategy.
3. **Embed the 5173 page in an iframe (rejected):** The page needs its own workspace state, React app, and file API; a VS Code custom editor would then duplicate document authority or need a bridge to drive TeamWiki's editor. It also conflicts with the existing F5 testing path and would not make the extension self-contained.

## Architecture

Add a focused Webview presentation layer:

- `webview/shirone/presentation.ts` owns `SyntaxRegistry` registration, `MarkdownDocumentParser`, `HtmlRenderer`, theme objects, and `renderComponent`.
- `webview/shirone/code-preview.ts` owns Expressive Code / KaTeX / Mermaid preview HTML and the `renderFencedCode` callback.
- `webview/shirone/theme.css` and copied `shirone-theme/*.css` own the reference visual language. `webview/shirone/scheme.ts` owns Material token application.
- `webview/wysiwyg.ts` returns the exact `createShironeEditorExtensions({ mode: 'wysiwyg', ... })` instance and the fenced-code theme selector, shared by the main editor and mini composers.
- `webview/main.ts` and `webview/comment-panel.ts` consume that factory. `src/extension.ts` unchanged except for any new optional presentation setting.

Renderer HTML is trusted output from the ported parser and renderer. User Markdown itself remains escaped by Core's `HtmlRenderer`; raw HTML from documents is unchanged from existing Core behavior. No `iframe` or remote script loading is added.

## Delivery steps

1. Copy the reference Shirone theme CSS, `mc-engine.js`, and `shirone-extensions.js` into the extension Webview tree, preserving import order and converting only host-specific paths.
2. Add the required browser-safe renderer dependencies to `package.json`, resolve them from the existing TeamWiki checkout when needed, and pin versions in the lockfile.
3. Add `webview/wysiwyg.ts` and switch the main editor from `mode: 'components'` to `mode: 'wysiwyg'` with component and code callbacks.
4. Switch comment mini editors to the same WYSIWYG factory, keep their compact configuration and `Mod-Enter` submit, and align theme tokens.
5. Build `dist`, run TypeScript checks, and probe the compiled Webview bundle for WYSIWYG and Shirone assets. Visual differences are checked by the user in F5.
6. Record the available candidate in the existing development ledger without marking it user-accepted or ready.

## Acceptance

- F5 in the existing directory opens the updated editor without installing a VSIX.
- Markdown source remains canonical; typing, clicking a preview, and revealing source still edit the same `TextDocument`.
- Shirone components, code blocks, images, and comments show the 5173 presentation language under the default Shirone M3 theme.
- LoomMark remains selectable and keeps the classic presentation.
- The comment composer is a LoomMark Core WYSIWYG editor with `Ctrl/Cmd+Enter` submit and existing thread operations.
- `npm run check` and `npm run compile` pass; compiled `dist` contains the new renderer assets.

## Known adaptation risks

Mermaid, GitHub cards, media playback, tabs, file trees, popovers, spoilers, lightboxes, and fullscreen diagram controls use an extension-local interaction layer with a debounced `MutationObserver`; their colors follow the live M3 tokens. The Starlight Codeblocks 1.2.0 plugin set from 5173 now renders inside the Webview. The build substitutes its Node-only module loader, SHA-1 helper, and code-link card helper with browser equivalents, and bundles its prebuilt client modules. Explicit JavaScript `runnable` blocks use a Blob Worker. This requires `blob:`, WebAssembly and `unsafe-eval` in the Webview CSP; the latter applies to the Webview as a whole, so only trusted Markdown should be used with **Run code**. Visual parity still requires the user's F5 check.

## Codeblocks visual and interaction audit (2026-11-08)

With the same Markdown in Chromium, 5173 and the compiled Webview each rendered four Expressive Code blocks, one annotation, one color swatch and one runnable block. Clicking the annotation opened the same popover text in both. Clicking **Run code** produced `Hello from an isolated worker` in both, including with a Webview-style CSP. Without `wasm-unsafe-eval`, Shiki failed to load; without `unsafe-eval`, Starlight's JavaScript Worker displayed an EvalError. The CSP was adjusted from those observed failures. Screenshots: `/tmp/loommark-starlight-reference.png` and `/tmp/loommark-starlight-plugin.png`. These are standalone browser harness checks, not a VS Code F5 acceptance.

## Visual audit after the first F5 feedback (2026-11-08)

The first candidate omitted the 5173 live editor's typography, heading, code frame and preview shell rules, and did not bundle its Outfit and JetBrains Mono fonts. The VS Code comment rail also used the Shirone document surface as its own background, making it gray instead of the reference's paper color. These omissions explain the user's report that the overall view looked different despite WYSIWYG behavior being present.

The extension now bundles those fonts and ports the 5173 Shirone live editor section into `webview/shirone/editor-parity.css`. The comment rail uses the reference paper palette in light mode; the comment composer has the reference bar/body/footer structure and compact text padding. A standalone Chromium harness loaded the compiled `dist/webview.js` and `dist/webview.css` with the same sample source as 5173. At 900px width, the sidebar reserves space and the source area is 490px wide; the 5173 source area at 1440px was 498px. Both rendered H1 at 30px/700, H2 at 24px/700, and the admonition body at 16px Outfit. Light and dark Webview screenshots and a comment edit state were checked. This is browser evidence for the compiled Webview, not a VS Code F5 screenshot.

The workbench header, separate derived reader and content model panels, and navigation diagnostics visible at 5173 are still outside the custom editor. F5 in the existing `comment-panel-20261105` directory remains the user's visual acceptance step; no completion confirmation has been recorded.

## Chapter card rails around active code (2026-11-08)

The reported split vertical rails were reproduced with an H1/H2 card containing a `text` fence. Clicking the preview reveals Core's toolbar as a sibling between the opening fence and editable code line. Core paints the card rails on the source lines and code body, but not on that toolbar. The 5173 demo also has a visible split in this state; its local `extension-demo.css` provides a width and mask correction that the Webview had missed.

The Webview now carries the source line's computed card backdrop through the toolbar, preserves the close fence's side rails and nested background layers, and aligns the code body's two border pixels with its adjacent lines. A 1440 px Chromium check sampled both right rail pixels at y=250, 275, 300, 320 and 345; all were the same `rgb(84, 67, 94)` after the fix. This is a local Webview correction. Core and the 5173 demo still have the underlying toolbar gap when chapter borders and source mode meet; that shared behavior should be corrected in Core by its owner. The user has not yet confirmed the VS Code F5 result.

## Side-by-side parity audit (2026-11-11)

Baseline: LoomMark Core `main` 333d49c (0.2.0, the local checkout this extension links) and the
5173 reference at TeamWiki f22c9267d, served by Vite on 127.0.0.1:5173. Both rendered the reference
`INITIAL_SOURCE` document in Chromium. The Webview bundle ran in `debug/comments.html`, clamped to
the 5173 editor pane width (460 px content) inside a 1440 px viewport so both sides cross the same
CSS breakpoints. Blocks were aligned by heading text rather than scroll offset, because virtualized
heights differ. Evidence and scripts: the task's local evidence folder (not in this repository).

Root causes found and fixed. All were host differences, not Core differences:

- Core rules that read `--vscode-*` variables picked up the VS Code theme (red boxed inline code,
  a focus-colored rail on heading labels). The Shirone M3 editor root now resets them, except the two
  editor colors that 5173 maps to M3 tokens.
- 5173's zero-specificity `border-box` reset and `font-synthesis: none` were missing. Admonition
  headers were 16 px taller and code comments had faux italics.
- The editor source layer (inline component markers, directive/fence lines, component chips) and
  the M3 selection/tooltip/panel rules were never ported. They are generated from
  `extension-demo.css` into `webview/shirone/teamwiki-editor.css`, without canvas backgrounds.
- Revealed `theme=starlight color-scheme=dark` code showed a dark title bar over a light body: the
  scheme variables were set on the toolbar, which the sibling code lines cannot inherit.
- A live VS Code light/dark switch left light tokens on a dark page.
- Ctrl/Cmd+Enter in comment composers ran CodeMirror's `insertBlankLine` instead of submitting.

Status:

- PASS (Chromium, light and dark): headings and gutter labels, paragraphs and inline markers, inline
  code, KaTeX, admonitions, nested panels, details, images, Expressive Code frames (code, terminal,
  Starlight dark/light), file and code trees, Mermaid, revealed admonition and code source.
- PASS (functional, comments view harness): thread list, reply composer with rich preview, button
  and Ctrl+Enter submit writing the Markdown source.
- OPEN, intentional, per the user's 2026-11-08 correction: monochrome palette, transparent canvas,
  unfilled content frames and revealed fence lines, and on-surface ink for non-Starlight code
  previews. 5173's default is tonalSpot with tinted surfaces.
- OPEN, intentional: the revealed Starlight tab title is readable here; 5173 paints it
  rgb(54,48,57) on #191a20.
- OPEN, intentional, user decision 2026-11-11 ("保持精简版"): the comments sidebar keeps its
  compact design (icon actions, author per `loommark.comments.showAuthor`, context-menu tools, a
  separate VS Code view) rather than 5173's inline author, status chip and text links.
- PASS (narrow editor, 360 and 520 px): no horizontal overflow across the whole document; the
  theme's sub-640 px rules apply as in 5173. All 14 Mermaid diagram types reach `ready` in both.
- UNVERIFIED: actual VS Code F5 rendering (Webview CSP, real theme variables, font loading) and
  the host-driven badge → sidebar navigation across the two Webviews.
  The in-editor rail acceptance scripts were replaced by `scripts/comment-view-acceptance.mjs`
  (17 checks, passing). Writing it exposed lost drafts in the comments view: its document key was
  not persisted, so the first `init` after a reload discarded every unsent draft. That is now fixed.
