import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const repoRoot = new URL('..', import.meta.url).pathname;
const read = name => readFile(`${repoRoot}${name}`, 'utf8');

test('dynamic widget refresh avoids observer feedback loops and keeps one controller', async () => {
  const interactions = await read('webview/shirone/interactions.js');
  assert.match(interactions, /attributeFilter: \["data-ec-theme", "data-loommark-presentation-theme"\]/);
  assert.doesNotMatch(interactions, /attributeFilter:.*data-mermaid-theme/);
  assert.match(interactions, /const scheduleRefresh = \(\) => \{/);
  assert.match(interactions, /observer = new MutationObserver\(scheduleRefresh\)/);
  assert.match(interactions, /if \(interactionsInstalled\) return;/);
  assert.match(interactions, /presentationRoot = document\.body;/);
  assert.match(interactions, /themeSource = document\.getElementById\("loommark-root"\) \?\? presentationRoot;/);
  assert.match(interactions, /currentThemeFingerprint !== theme\.fingerprint/);
});

test('configuration changes refresh both editor surfaces', async () => {
  const [main, panel] = await Promise.all([read('webview/main.ts'), read('webview/comment-panel.ts')]);
  assert.match(main, /editor\?\.updateConfiguration\(\{ \.\.\.configuration, outline: 'off' \}\);\s*mountNavigationButtons\(configuration\.outline !== 'off'\);\s*editor\?\.refresh\(\);/);
  assert.match(main, /message\.type === 'configuration'\) \{\s*perfLog\('configuration-received'\);\s*applyConfiguration\(message\);/);
  assert.match(panel, /mini\.updateConfiguration\(this\.miniConfiguration\(\)\);\s*mini\.refresh\(\);/);
  assert.match(panel, /requestAnimationFrame\(\(\) => enhanceCodeBlocks\(host\)\)/);
});

test('default presentation settings stay consistent in the host and Webview', async () => {
  const [host, panel, pkg] = await Promise.all([
    read('src/extension.ts'), read('webview/comment-panel.ts'), read('package.json'),
  ]);
  assert.match(host, /configuration\.get<string>\('cardMode', 'card'\)/);
  assert.match(host, /configuration\.get<string>\('tableStyle', 'grid'\)/);
  assert.match(host, /configuration\.get<string>\('orderedListStyle', 'decimal'\)/);
  assert.match(panel, /cardMode: 'off'/);
  assert.equal(JSON.parse(pkg).contributes.configuration.properties['loommark.theme'].default, 'shirone-m3');
});

test('WYSIWYG previews render exactly once and do not duplicate copy handlers', async () => {
  const [wysiwyg, extensions, interactions] = await Promise.all([
    read('webview/wysiwyg.ts'), read('webview/shirone/extensions.js'), read('webview/shirone/interactions.js'),
  ]);
  assert.match(extensions, /promoteLongTextMarkerLabels\(host\);/);
  assert.match(wysiwyg, /promoteLongTextMarkerLabels\(host\);/);
  assert.doesNotMatch(wysiwyg, /renderExpressiveCodeHost\(host\)\.then\(\(\) => promoteLongTextMarkerLabels/);
  assert.doesNotMatch(wysiwyg, /installExpressiveCodeInteractions/);
  assert.match(interactions, /target\.matches\("\.copy-btn"\)/);
  assert.match(interactions, /if \(interactionsInstalled\) return;/);
});

test('comment composer Mod-Enter submits the form that currently contains the editor', async () => {
  const panel = await read('webview/comment-panel.ts');
  assert.doesNotMatch(panel, /const form = host\.closest\('form'\)/, 'a form captured at mount time goes stale after re-render');
  assert.match(panel, /Prec\.highest\(keymap\.of\(\[\{ key: 'Mod-Enter', preventDefault: true, run: view => \{\s*const current = view\.dom\.closest\('form'\);[\s\S]*?current\.requestSubmit\(\);/, 'must outrank defaultKeymap insertBlankLine');
});

test('comments view persists drafts with their document across a Webview reload', async () => {
  const main = await read('webview/main.ts');
  assert.match(main, /let sidebarDocumentKey: string \| undefined = savedState\?\.commentDocumentKey;/);
  assert.doesNotMatch(main, /if \(lastEditorState\) vscode\.setState\(\{ \.\.\.lastEditorState, commentPanel: state \}\)/, 'drafts must not depend on editor state reports');
  assert.equal([...main.matchAll(/vscode\.setState\(/g)].length, 1, 'one state writer keeps the document key with the drafts');
  assert.match(main, /function persistState\(next: SavedState\): void \{\s*lastEditorState = sidebarMode \? \{ \.\.\.next, commentDocumentKey: sidebarDocumentKey \} : next;/);
  assert.match(main, /persistState\(\{ \.\.\.lastEditorState, commentPanel: state \}\);/);
});
