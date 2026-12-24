# LoomMark

[![CI](https://github.com/llingshu/vscode-loommark/actions/workflows/ci.yml/badge.svg)](https://github.com/llingshu/vscode-loommark/actions/workflows/ci.yml)
[![Visual Studio Marketplace](https://img.shields.io/visual-studio-marketplace/v/llingshu.loommark)](https://marketplace.visualstudio.com/items?itemName=llingshu.loommark)
[![License: MIT](https://img.shields.io/badge/license-MIT-2f7d76.svg)](LICENSE)

LoomMark is a source-preserving Markdown editor for Visual Studio Code. It combines a continuous
CodeMirror editing surface with progressive rich rendering while keeping the exact Markdown text
as the only source of truth.

LoomMark does not parse a document into a rich-text model and serialize the whole document back to
Markdown. Visual features are CodeMirror decorations layered over the original text. Opening a
file must not format, normalize, escape, or otherwise rewrite it.

<p align="center">
  <a href="https://github.com/llingshu/vscode-loommark/releases/download/v0.6.3/loommark-promo.mp4"><img src="docs/images/film-cover.png" alt="LoomMark film, 48 seconds: typing, source view, heading cards, rendered blocks and comments" width="760"></a>
</p>

<p align="center">
  <sub>48-second film, downloads as MP4 (17 MB). Made with <a href="https://github.com/Vincentwei1021/video-shotcraft">video-shotcraft</a>. Music: “Cat Walk” by Arulo (Mixkit).</sub>
</p>

## Highlights

- Continuous editing with normal cursor movement, selection, undo, IME composition, and fast input.
- Progressive rendering for headings, emphasis, strong text, strikethrough, links, and inline code.
- Card mode: each heading's section is visually set apart — a soft tint, a colored accent bar, or
  a nested bordered card, so it is obvious which heading you're under. Cycle styles from the
  editor title bar; colors are customizable.
- Optional background imagery: a fixed, rotating, or per-document image behind the editor, and a
  separate stable image per heading section in tint/card mode.
- Fenced code blocks with language-aware highlighting, line numbers, copy controls, and language
  selection.
- GFM tables that render as real tables, editable in place or as expand-to-source widgets, in a
  bordered grid or a booktabs-style three-line layout.
- Inline and block image preview, including images in a sibling folder or wrapped in `<...>`.
- Paste an image from the clipboard to save it and insert a Markdown image link, honoring VS
  Code's own `markdown.copyFiles.destination` setting.
- Inline and display math rendered with KaTeX.
- Clickable task-list checkboxes, styled nested bullets, blockquotes, and horizontal rules.
- Tab/Shift+Tab indent and outdent lines, turning a list item into a nested sub-list. Nested
  ordered lists renumber automatically (`1, a, i` cycling by default).
- Outline connector lines between nested list items, with the cursor's ancestor chain lit up
  in color.
- `#tag` chips that stay part of the editable text.
- Backslash escapes (`\*`, `\#`, `\!`, ...) turn off Markdown syntax for a single character.
- Find and replace inside the editor (Ctrl/Cmd+F), styled like VS Code's native find widget.
- Obsidian-style `[[wiki links]]` and `[[target|label]]` without conversion to standard links.
- Workspace-wide file completion inside `[[...]]` — any file, not just Markdown.
- Ctrl/Cmd + click navigation for relative Markdown links and wiki links.
- An in-editor outline drawer that opens from a floating control, plus a native Explorer outline,
  both generated from source text.
- Source-backed comment threads with inline highlights and numbered badges, plus a native Explorer
  view for replies, status, color, and numbering. Existing `<<<...>>>` annotations remain readable.
- Minimal VS Code `WorkspaceEdit` synchronization with stale-update protection.
- Cursor position is remembered and restored when reopening a document.
- Reading position is remembered too: returning to a recreated editor restores the same visible
  document location, including after layout-affecting rich rendering has settled, and restores
  editor focus so typing can continue immediately.
- Built-in diagnostics command for inspecting the Webview, synchronization state, links, completion,
  and code-block decorations.

See [the Core 0.2.0 integration map](docs/loommark-core-feature-map.md) for the boundary between
shared editor features and VS Code host services.

## Gallery

### Rendered While You Write

Containers, steps, alerts and code blocks render in place in the Shirone presentation. Click into
any of them and its Markdown source opens where it stands; the file on disk is never rewritten.

<p align="center">
  <img src="docs/images/overview.png" alt="LoomMark rendering a tip box, numbered steps and a titled code block in place" width="760">
</p>

### Code Blocks

Each fence can choose a frame (`none`, `code`, `terminal`, `macos`), a theme (`shirone`,
`expressive-code`) and a colour scheme (`auto`, `light`, `dark`).

<p align="center">
  <img src="docs/images/code-blocks.png" alt="A titled code block with a highlighted line, a terminal window frame and a warning alert" width="760">
</p>

### Comment Threads

Comments live in the Markdown source. Highlights and numbered badges mark them in the editor, and
the LoomMark Discussions view lists the threads with their replies.

<p align="center">
  <img src="docs/images/comments.png" alt="A highlighted phrase with a numbered comment badge and its thread in the LoomMark Discussions view" width="760">
</p>

### Nested Card Mode

Heading sections can remain plain, use colored accent rails, take a tint, or form nested Cards while
preserving the exact Markdown source beneath the editor surface. (Shown with custom
`loommark.cardBackgroundColors` and `loommark.cardBorderColors`; the Shirone default is a neutral
outline without fill.)

<p align="center">
  <img src="docs/images/card-mode-off.png" alt="LoomMark with Card Mode off" width="48%">
  <img src="docs/images/card-mode-accent.png" alt="LoomMark Card Mode with colored accent rails" width="48%">
</p>

<p align="center">
  <img src="docs/images/card-mode-tint.png" alt="LoomMark Card Mode with nested tinted sections" width="48%">
  <img src="docs/images/card-mode-card.png" alt="LoomMark Card Mode with nested bordered sections" width="48%">
</p>

### Lists And Math

Nested list guides remain visible across continuation paragraphs, task items keep their state, and
inline or display mathematics renders in place.

<p align="center">
  <img src="docs/images/lists-and-math.png" alt="LoomMark nested list guides, display mathematics and task items" width="720">
</p>

## Changelog

### 0.6.1

- Find and replace reaches tables; the find panel is readable in the Shirone presentation.
- Tables with code wrap inside the card; many-column tables scroll sideways.
- Comment UI in English; Shirone credited, with its licence notice included.

### 0.6.0

See [CHANGELOG.md](CHANGELOG.md) for the full list.


- Added reference-style Webview comment sidebar and floating thread cards with inline composers,
  filtering and thread/message controls, backed by the Core controller.

- Replaced the old annotation side cards with LoomMark Core threaded-comment decorations and a
  native VS Code Comments tree. Thread changes are applied as undoable document edits; orphaned
  threads can be attached to a new text selection.
- Enabled LoomMark Core 0.2.0's Shirone component recognition while preserving source rendering until
  a VS Code resource-aware component renderer is supplied.

### 0.5.9

- Prevented connection warnings from scrolling the editor back to the top when they receive focus.

### 0.5.8

- Fixed reconnecting Webviews that could remain blank after sending a second `ready` message.
- Added panel/Webview lifecycle details to `LoomMark: Copy Editor Diagnostics`.

### 0.5.7

- Fixed a startup race where the extension sent the initial document before the Webview had
  installed its message listener, leaving the editor stuck on the unsaved-connection warning.

### 0.5.6

- Deferred Wiki indexing and image resource resolution until after the editor's first render, and
  cached the workspace file index to improve opening speed.
- Prevented duplicate Webview initialization and added one-click performance diagnostics with
  ordered Host/Webview timing events.

### 0.5.5

- Native HTML in Markdown now renders safely for common block and inline elements while preserving
  the original source for editing. Fenced `html` code remains literal code.
- Fixed oversized formulas, inaccurate heading jumps, skipped vertical cursor movement, annotation
  block/list rendering issues, and an oversized find widget.

### 0.5.4

- Standalone images now default to a centered, framed figure with their `[]` alt text as a
  caption. The optional title accepts `"no-center"` and `"no-frame"` to opt out.
- Annotation blocks now anchor their stripe and numbered badge to standalone rendered images,
  matching the existing table, code-block, and display-math behavior.
- Added an image gallery covering rich rendering and Card mode variants.

### 0.5.3

- Restored editors retain both the cursor and the reading position. LoomMark saves a scroll
  position plus a visible-line anchor, so switching back to a document or recreating its Webview
  returns to the same place even when cards, images, or wrapping have changed its height.

### 0.5.2

- Fixed restored LoomMark tabs after an Extension Host restart. A tab that VS Code retained without
  a live custom-editor provider is now closed and recreated automatically, establishing a new
  `TextDocument` synchronization channel before the editor accepts ongoing work.
- Fixed fenced code blocks containing Markdown-looking headings. Their contents now remain code:
  they do not create heading styling, heading Cards, or outline entries.

### 0.5.1

- Fixed a critical data-loss risk after an Extension Host restart. Existing Markdown tabs now
  recreate their Webview instead of retaining a detached in-memory editor; edits reconnect to the
  authoritative VS Code `TextDocument` before they can appear saved.
- Added explicit persistence protection: a rejected document write or an unacknowledged sync now
  blocks further editing, reports the failure, and offers recovery-text copying rather than
  silently accepting edits that have not reached disk.
- Fixed **Open Source Editor** to resolve the current custom-editor tab instead of a stale tab
  remembered before the Extension Host restart.

### 0.5.0

- Extracted the reusable CodeMirror Markdown editor kernel into the open-source
  [`@llingshu/loommark-core`](https://github.com/llingshu/loommark-core) package. LoomMark now
  concentrates on VS Code integration while other hosts can use the same source-preserving editor
  behavior without copying the implementation.
- Added experimental annotation blocks: source-backed `<<<[N]` and `>>>[N]` notes attach to the
  preceding document line or block, retain persistent IDs and optional fixed colors, and render as
  responsive left/right margin cards.
- Improved dense annotation handling: notes sharing a target merge into one card, display a compact
  target badge, collapse based on per-side visible density, and reveal a minimal connector only for
  the active note.
- Added `source` as an ordered-list label mode, alongside the default `cycle` and hierarchical
  `decimal` modes.

## Source Fidelity

The `TextDocument` owned by VS Code is the persistence authority. LoomMark follows these rules:

1. Opening a document never changes it.
2. Decorations change presentation, not text.
3. Unsupported syntax remains original source text.
4. Only direct user input or an explicit command may create a document edit.
5. Host acknowledgements cannot overwrite newer local typing.
6. Formatting, if introduced, must be explicit, previewable, and undoable.

This matters for Markdown dialects, repository conventions, external generators, note-taking
workflows, embedded HTML, deliberate escapes, and tools that depend on exact source layout.

## Installation

Install **LoomMark** from the
[Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=llingshu.loommark),
or install a packaged VSIX:

```bash
code --install-extension artifacts/loommark.vsix
```

Markdown files open with LoomMark by default. Use **Reopen Editor With...** to select another
editor for an individual document, or disable `loommark.openByDefault`.

## Commands

| Command | Purpose |
| --- | --- |
| `LoomMark: Open Source Editor` | Reopen the current document in VS Code's default text editor. |
| `LoomMark: Focus Markdown Outline` | Open Explorer and focus LoomMark's native outline. |
| `LoomMark: Copy Editor Diagnostics` | Copy structured runtime diagnostics for bug reports. |
| `LoomMark: Toggle Heading Card Mode` | Cycle `loommark.cardMode` through off/tint/accent/card. Also in the editor title bar. |
| `LoomMark: Add Comment` | Create a thread on the current Markdown selection. |
| `LoomMark: Reply to Comment` | Reply to a thread or a selected message from the Comments view. |
| `LoomMark: Edit Comment` | Edit the selected message. |
| `LoomMark: Delete Comment` | Delete the selected message. |
| `LoomMark: Delete Comment Thread` | Delete the selected thread and its comments. |
| `LoomMark: Resolve or Reopen Comment` | Change the selected thread's status. |
| `LoomMark: Change Comment Color` | Set the selected thread's color. |
| `LoomMark: Change Comment Number` | Change the selected thread's display number. |
| `LoomMark: Attach Comment to Selection` | Reattach an orphaned thread to the current text selection. |

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `loommark.openByDefault` | `true` | Associate `*.md` and `*.markdown` with LoomMark at user scope. |
| `loommark.theme` | `shirone-m3` | Select the LoomMark or Shirone M3 presentation. Existing `vscode`, `crepe`, `frame`, and `nord` values remain readable for settings compatibility. |
| `loommark.table` | `rich` | Edit table cells in place (`rich`) or expand to Markdown source on cursor entry (`source`). |
| `loommark.tableStyle` | `grid` | Render tables as a bordered `grid` or a booktabs-style three-line `ruled` table. |
| `loommark.orderedListStyle` | `decimal` | Cycle arabic/letters/roman numbering (`cycle`), or show the source marker (`source`) or hierarchical `decimal` numbering. |
| `loommark.listGuides` | `true` | Show connector lines between nested list items and their continuation content. |
| `loommark.cardMode` | `card` | Heading section visualization: `off`, `tint`, `accent`, or `card`. Also cycled from the editor title bar. |
| `loommark.cardBackgroundColors` | six-hue palette | Colors to cycle per heading level for the Card background fill. Empty draws no background. |
| `loommark.cardBorderColors` | six-hue palette | Colors to cycle per heading level for Card/accent borders and rails. Empty draws no border. |
| `loommark.cardBackgroundStrength` | `0.06` | Amount of heading accent mixed into the translucent Card surface. |
| `loommark.cardBorderStrength` | `0.52` | Accent strength in Card borders; lower values are quieter and more neutral. |
| `loommark.cardImage.enabled` | `false` | Draw an independently selected, stable image inside each heading section (`card` and `tint` modes only). |
| `loommark.cardImage.path` | `""` | Card image file or directory; empty reuses `loommark.background.path`. |
| `loommark.cardImage.opacity` | `0.72` | Card image opacity from 0 to 1. |
| `loommark.cardImage.blur` | `4` | Card image blur radius in pixels. |
| `loommark.cardImage.saturation` | `0.75` | Card image color saturation multiplier. |
| `loommark.cardImage.overlay` | `0.18` | Editor-theme overlay above each Card image. |
| `loommark.background.enabled` | `false` | Enable an optional image behind the editor. |
| `loommark.background.path` | `""` | Image file or directory. This machine-specific path is not synchronized to other devices. |
| `loommark.background.selection` | `daily` | Directory selection mode: `fixed`, `onOpen`, `daily`, or `perDocument`. |
| `loommark.background.opacity` | `0.72` | Background image opacity from 0 to 1. |
| `loommark.background.blur` | `14` | Background blur radius in pixels. |
| `loommark.background.saturation` | `0.7` | Background color saturation multiplier. |
| `loommark.background.overlay` | `0.42` | Editor-theme overlay opacity; higher values improve readability. |
| `loommark.keyboardEditing` | `true` | Let the cursor enter rendered images, tables, and math with the keyboard. When off, they are edited on click. |
| `loommark.outline` | `both` | Show the outline in `both`, `editor`, `explorer`, or turn it `off`. |
| `loommark.syncDelay` | `180` | Debounce duration in milliseconds before syncing local typing to VS Code. |

## Wiki Links

LoomMark preserves and renders both common wiki-link forms:

```md
[[notes/project]]
[[notes/project|Project notes]]
```

Typing `[[` opens completion for **any file in the workspace**, not just Markdown — scripts,
configs, images, and so on. Candidates are relative to the current document; Markdown files omit
their `.md`/`.markdown` extension (Obsidian-style), other files keep theirs since it identifies
the file type. The list refreshes when files are created, deleted, or renamed. Ctrl/Cmd + click
opens a target; an extensionless wiki link resolves as `.md`, one with an extension opens as-is.

## Code Blocks

Fenced code blocks use the language following the opening fence:

````md
```typescript
const message: string = "hello";
```
````

The code-block UI is a view layer. Copy does not include fences. Changing the language selector is
an explicit, undoable edit to the opening fence only. Terminal-like languages receive restrained
window chrome; other languages use neutral controls.

## Card Mode

`loommark.cardMode` visually sets apart each heading's section — the heading itself plus
everything under it, up to the next heading of the same or shallower level. A sub-heading's
section nests inside its parent's, so a deeply nested section reads as several levels layered
inside each other, one per ancestor heading. This is presentation only and never touches the
document text, the same as every other progressive-rendering feature. Cycle through the four
modes with the `$(layers)` button in the editor title bar, or `LoomMark: Toggle Heading Card Mode`:

- `off` — no heading visualization.
- `tint` — a soft background color wash per section, no borders. The lightest-touch option.
- `accent` — a colored left border bar per heading level, plus a faint background tint.
- `card` (default) — each section wrapped in a bordered, rounded card. Content (paragraphs, code
  blocks, blockquotes) is padded inward from the card's own border rather than sitting flush
  against it, so nested code blocks and quotes keep their own visual boundary.

Background fill and border/rail color are controlled independently: `loommark.cardBackgroundColors`
and `loommark.cardBorderColors` each cycle their own list of colors per heading level, defaulting
to the same built-in six-hue palette. Each hue is treated as an accent token: Card surfaces mix
only a small amount into a translucent editor-colored base, while borders use a muted
accent/foreground mixture — `loommark.cardBackgroundStrength` and `loommark.cardBorderStrength`
tune how strongly each shows. Set either color list to an empty array to draw no color at all for
that layer (a border-only or background-only Card, or neither, while keeping the same content
inset and geometry) rather than falling back to the default palette.

Nested cards use dedicated boundary widgets for their rounded top and bottom edges, while line
decorations draw the continuous side rails and background layers between those boundaries. Cards
that close together receive progressively offset bottom spacing, so each heading level keeps a
distinct rounded edge without rewriting the Markdown source.

## Image Backgrounds

LoomMark can select a fixed or rotating image without modifying the Markdown document. Set
`loommark.background.path` to an image or a directory and enable `loommark.background.enabled`.
Windows paths may use `C:\\Users\\name\\Pictures\\loommark`; network shares may use
`//server/share/folder` or an escaped UNC path such as `\\\\server\\share\\folder` in JSON.
The extension host resolves the selected local file through VS Code's Webview resource API. A
separate theme-colored overlay keeps text legible independently of image blur, saturation, and
opacity.

`loommark.background.path` (and `loommark.cardImage.path`) also accept an `https://` URL, loaded
directly by the Webview instead of being resolved as a local file — useful for a shared team image
without distributing it alongside the workspace. A URL is always a single fixed image;
`loommark.background.selection`'s directory-rotation modes only apply to a local directory.

Card images are configured separately with `loommark.cardImage.*` and work in both the `card` and
`tint` `loommark.cardMode` styles (not `accent` or `off`). Each heading section chooses a stable
image from the directory using the document and heading identity, so editing or reopening the
document does not reshuffle its appearance. Leave `loommark.cardImage.path` empty to reuse the
global background directory. Card images use a dedicated layer below editor content and are clipped
to the same inset geometry as the active mode's own borders/bands rather than being repeated on
individual editor lines.

## Rendered Widgets

Tables, images, and math render as widgets rather than plain decorated text. By default the text
cursor can step into them with the keyboard for mouse-free editing; disable
`loommark.keyboardEditing` to skip them and edit only on click.

## Tables

GFM tables render as real `<table>` elements. `loommark.table` controls how cells are edited:

- `rich` (default) — click a cell to edit its raw Markdown in place. Enter or clicking elsewhere
  commits the change, Escape cancels. Arrow keys move to the adjacent cell (Up/Down always; Left/Right
  once the caret reaches that side of the current cell's text), and Tab/Shift+Tab does the same in
  reading order, wrapping to the next/previous row. Tab past the last cell of the last row adds a
  new row. `Alt+Shift+Up`/`Down`/`Left`/`Right` inserts an empty row above/below or column
  left/right of the current cell. Inline and display math (`$...$`, `$$...$$`) inside a cell
  renders with KaTeX like it does everywhere else.
- `source` — the whole table expands to Markdown source when the cursor enters it, matching the
  edit style used for headings and emphasis.

`loommark.tableStyle` switches the visual style between a bordered `grid` (default) and a
booktabs-style three-line `ruled` table (heavy top/bottom rules, a header rule, light row
separators, no vertical lines).

## Images

`![alt](path)` renders inline or, on its own line, as a centered block image in an independent
bordered container. Add presentation tokens in the optional title only to opt out:
`![alt](path "no-center")` keeps the block aligned to the source column,
`![alt](path "no-frame")` removes its container, and `"no-center no-frame"` disables both.
Other title text remains accepted and has no visual effect. Relative paths resolve
against the document's own directory and may climb into a sibling folder (`../assets/x.png`) as
long as the target stays inside the document's workspace folder; documents opened outside any
workspace can only reach their own directory. Paths with spaces or special characters can be
wrapped in angle brackets: `![alt](<../My Assets/figure 1.png>)`. Remote `http(s):` and `data:`
sources are used as-is. An image that fails to load shows a placeholder instead of breaking the
line. Click an image to edit its Markdown source; Ctrl/Cmd + click opens it instead, whether the
image is rendered or shown as source. The raw source gets a highlighted background and a
link-colored destination while the cursor is inside it, so it stays easy to find.

Pasting an image from the clipboard saves it to disk and inserts a Markdown image link at the
cursor. The destination folder reuses VS Code's own `markdown.copyFiles.destination` setting (the
same one the built-in Markdown editor uses for dropped/pasted files), so existing configuration
like:

```json
"markdown.copyFiles.destination": { "**/*": "assets/" }
```

applies unchanged — no separate LoomMark setting to configure. With nothing configured, the image
saves next to the document. The file is named `image.png` (or the appropriate extension for the
clipboard's image type), with `-1`, `-2`, ... appended if that name is already taken.

## Math

Math is rendered locally with [KaTeX](https://katex.org/) — no network request is made. Inline
math uses `$...$` and display math uses `$$...$$` (including multi-line blocks). Currency-like
text (`$5`, `$10`) is left as plain text. Invalid LaTeX shows KaTeX's inline error instead of
breaking the editor.

## Lists

Tab and Shift+Tab indent/outdent the current line (or every selected line) by 4 spaces, which is
how a list item becomes a nested sub-list — nesting is purely indentation, the same as CommonMark.
Four spaces, not two: CommonMark only recognizes a nested item once its content reaches its
parent's own content column, which for an ordered marker like `1. ` is 3+ characters (more for
`10. `, `100. `, and so on); 2 spaces satisfies bullet markers but not ordered ones, and a
too-shallow nested ordered item is parsed as a continuation paragraph of its parent instead of a
real sub-list — which also breaks Enter part way through typing it, since there is no list for
Enter to continue. Use Tab rather than typing spaces by hand to always get a valid amount.
Shift+Enter at the end of a list item's own marker line indents the new line to match, for the
same reason — pressing it again from that new (now correctly indented) line just continues
matching its indent, without adding another level.

Nested ordered lists use hierarchical `decimal` numbering by default (`1, 2, 2.1, 2.2, 2.2.1`).
`loommark.orderedListStyle` can instead choose `source` to show the Markdown marker exactly as
written, or `cycle` (arabic, then letters, then lowercase roman numerals per level — `1, a, i` —
repeating every three levels). Click a label to edit its source number.

`loommark.listGuides` (default on) draws a connector line between a list item, its nested
children, and any indented continuation content underneath it (a paragraph, blockquote, or code
block). Guides stay visible at all times, including on the line the cursor is on — there is no
raw source to reveal, only blank space, so there is nothing to switch to. Guides are gray by
default; the cursor's own line, each of its direct ancestor items' lines, and — if the cursor is
on one of several lines belonging to the same multi-line item's own paragraph (for example after
a Shift+Enter soft line break) — the whole run of those lines together, all light up in color, one
per level, while sibling branches and unrelated content stay gray even when they happen to share
part of the same connector.

## Tags

A standalone `#word` or `#nested/tag` renders as a pill. The `#` stays part of the editable text
since it carries meaning, unlike heading or emphasis markers. Heading markers (`# Heading`),
hashes in the middle of a word (`foo#bar`), and numeric references (`#123`) are not treated as
tags.

## Comment threads

Select text in the LoomMark editor and use **LoomMark: Add Comment**, or the + button in
**LoomMark Discussions** in VS Code Explorer. Each thread shows its target quote, Markdown
messages and replies. Click a numbered badge in the document to open that thread in Explorer.
The outline and comment buttons open their respective views in VS Code Explorer.

The discussion view offers number, color, delete, locate and resolve/reopen controls. Each
message has edit, delete and reply actions. Replies use a LoomMark editor; Ctrl/Cmd+Enter sends.
The All / Open / Resolved tabs filter the view without changing the Markdown.

**LoomMark Discussions** in Explorer uses the same thread cards and LoomMark reply editor.
It follows the active LoomMark document. Select text in the document before using its + button
or reattaching an orphaned thread. Its edits are checked against the current document revision
and synchronized with the main editor.

All source operations use LoomMark Core's public comment controller and the existing document
synchronization. Comment changes participate in the editor's undo history. The Explorer Comments
tree view remains available for navigation and commands.

Existing `<<<...>>>` / `>>>...>>>` annotations remain readable as legacy messages, and are never
rewritten merely by opening a document. Orphaned threads show a missing-anchor state; select a
new target in the document and use the locate/reattach button to bind them. Files with comment
syntax diagnostics display the diagnostics and block comment writes until they are repaired.

## Search And Replace

Ctrl/Cmd+F opens a find panel inside the editor with case-sensitive, regular-expression, and
whole-word toggles, plus replace and replace-all. Escape closes it.

## Escaping

A backslash before CommonMark's escapable punctuation (``!"#$%&'()*+,-./:;<=>?@[\]^_`{|}~``) hides
the backslash and renders the character as plain text instead of live Markdown syntax:
`\*not bold\*`, `\#not a tag`, `\![not an image](x.png)`. Escapes are ignored inside code, matching
CommonMark.

## Privacy

LoomMark processes documents locally inside VS Code. It includes no analytics, advertising,
telemetry, remote document service, or background upload. External links open only after an explicit
user action.

Rendering a document loads what the document itself references: remote images (`https://` URLs),
the repository details of a GitHub card (a request to `api.github.com`), and the cover picture of
a YouTube card (`i.ytimg.com`). Embedded video players (YouTube, Bilibili, AcFun) load only after
you press play. A document without such references makes no network request.

## Development

Requirements: Node.js 20 or later and VS Code 1.95 or later.

```bash
npm ci
npm run check
npm run build
```

Press `F5` to launch an Extension Development Host. Use `npm run watch` while editing. Package the
same artifact used for both registries with:

```bash
npm run package
```

Detailed documentation:

- [Architecture](docs/ARCHITECTURE.md)
- [Editor technology](docs/EDITOR_TECHNOLOGY.md)
- [Development and debugging](docs/DEVELOPMENT.md)
- [Publishing](docs/PUBLISHING.md)
- [Contributing](CONTRIBUTING.md)

## Limitations

- Host synchronization currently applies the smallest single contiguous replacement. Concurrent
  overlapping edits from another editor are not rebased.
- Progressive rendering intentionally covers a defined Markdown subset. Unimplemented syntax stays
  visible and editable rather than being discarded.
- Only one LoomMark custom editor is supported per text document.
- The complete language-data bundle increases the Webview bundle size; language splitting remains
  future optimization work.

## Acknowledgements

LoomMark is built with [CodeMirror 6](https://codemirror.net/),
[Lezer](https://lezer.codemirror.net/), [mdast](https://github.com/syntax-tree/mdast),
[KaTeX](https://katex.org/), and the
[Visual Studio Code Extension API](https://code.visualstudio.com/api).

The Shirone presentation comes from **[Shirone](https://github.com/LyraVoid/Shirone)** by saicaca
and matsuzaka-yuki (MIT): its component styles, Material colour engine and component markup are
copied or adapted from that theme. Code blocks are rendered with
**[Expressive Code](https://expressive-code.com/)** and
**[Starlight Codeblocks](https://github.com/ewels/starlight-codeblocks)**, highlighted by
[Shiki](https://shiki.style/); diagrams use [Mermaid](https://mermaid.js.org/). Thanks to their
authors. See
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt)
for dependency license information.

## Citation And License

Use [CITATION.cff](CITATION.cff) to cite LoomMark. The project is released under the
[MIT License](LICENSE).
