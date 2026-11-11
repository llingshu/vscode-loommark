# Comment Rich Editor Plan

## Goal

Use a compact LoomMark Core editor for comment creation, replies, and message edits. Keep the existing comment controller as the source mutation path, make orphan reattachment instructions clear, and make the sidebar toggle visually communicate collapse/expand.

The LoomMark / Shirone M3 presentation choice is shared with the main editor. The adapter reads Core's `defaultTheme` and `shironeMonochromeTheme` tokens; Core's `EditorConfiguration.theme` remains responsible for its existing editor palettes.

## Approach

Mount `createLoomMarkEditor` in each visible composer with the active LoomMark configuration and a larger embedded editor viewport. Keep its outline, background and card image options aligned with the main editor. Read its source text when submitting and synchronize duplicate composers shown in the sidebar and floating card. The main document editor remains the authority for selecting a new anchor; an orphan thread's reattach control consumes that current selection.

## Tasks

1. Add a compact composer editor lifecycle to `webview/comment-panel.ts`, pass editor configuration/resource context from `webview/main.ts`, and update mini editors when configuration changes.
2. Add compact editor sizing and theme-compatible styles in `webview/comment-panel.css`; replace the textarea composer while preserving drafts, edit/reply/create operations, and keyboard submit.
3. Improve reattachment guidance and use directional collapse/expand icons and accessible labels for the persistent sidebar toggle.
4. Run TypeScript checking and compile through the project capped-command wrapper so the VS Code F5 launch can use the updated bundle.

## Acceptance

- Create, edit, and reply use a compact LoomMark Core editor.
- Duplicate composers show the same Markdown source and retain drafts through rerenders.
- Reattachment requires an active non-empty selection in the main document and explains that action at the orphan card.
- Sidebar toggle has an explicit chevron state and accurate accessible label.
- The updated worktree is directly runnable with the existing F5 launch configuration.
