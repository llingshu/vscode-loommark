// Browser subset of Starlight Codeblocks' api-links.ts, used by code-links.ts.
// The original module also imports Node adapters that the VS Code Webview
// cannot execute. These two exports retain the reference card presentation.
export const apiCardStyles = (cssVar) => `.scb-api-card {
  --scb-float-width: calc(${cssVar('codeblocks.popoverMaxWidth')} + 20px);
}
.scb-api-card > span { display: block; }
.scb-api-card-head {
  margin-bottom: 0.35rem;
  font-family: ${cssVar('codeFontFamily')};
  font-size: 0.78rem;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.scb-api-card-summary { margin-bottom: 0.25rem; }
.scb-api-card-source {
  color: ${cssVar('codeblocks.mutedForeground')};
  font-style: italic;
}
.scb-api-card-source svg {
  width: 1em;
  height: 1em;
  margin-inline-end: 0.4em;
  vertical-align: -0.125em;
  fill: currentColor;
}
.scb-api-card-action { color: ${cssVar('codeblocks.mutedForeground')}; }`;

export const sentences = (...parts) => parts.filter(Boolean)
  .map(part => /[.!?]$/.test(part) ? part : `${part}.`).join(' ');
