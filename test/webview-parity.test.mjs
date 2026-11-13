import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const repoRoot = new URL('..', import.meta.url).pathname;
async function read(relativePath) {
  return readFile(join(repoRoot, relativePath), 'utf8');
}

test('the Shirone presentation comes from the Core preset, with no copy in this repository', async () => {
  const [wysiwyg, build, pkg] = await Promise.all([read('webview/wysiwyg.ts'), read('esbuild.mjs'), read('package.json')]);
  const entries = await readdir(join(repoRoot, 'webview'));
  assert.ok(!entries.includes('shirone'), 'webview/shirone moved into @llingshu/loommark-core/shirone');
  assert.ok(!entries.includes('starlight-api-link-shim.js'));
  assert.match(wysiwyg, /from '@llingshu\/loommark-core\/shirone'/);
  assert.match(wysiwyg, /import '@llingshu\/loommark-core\/shirone\.css'/);
  assert.match(wysiwyg, /createShironePreset\(/);
  // Core's build already handles Starlight's Node-only modules.
  assert.doesNotMatch(build, /starlight/i);
  assert.match(build, /'\/shirone': 'dist\/shirone\.js'/);
  const dependencies = JSON.parse(pkg).dependencies;
  for (const bundledByCore of ['starlight-codeblocks', 'js-sha1']) assert.equal(dependencies[bundledByCore], undefined, bundledByCore);
});

test('main editor and comment composer share the 5173 WYSIWYG presentation', async () => {
  const [main, panel, wysiwyg] = await Promise.all([
    read('webview/main.ts'),
    read('webview/comment-panel.ts'),
    read('webview/wysiwyg.ts'),
  ]);

  assert.match(wysiwyg, /export function createWysiwygExtension\(\): Extension \{\s*return shirone\.extension;/);
  assert.match(main, /createWysiwygExtension\(\)/);
  assert.match(main, /katex\.min\.css/);
  assert.match(main, /applyShironePresentation\(root, theme/);
  assert.match(main, /enhanceCodeBlocks/);
  assert.match(panel, /createWysiwygExtension\(\)/);
  assert.match(panel, /applyShironePresentation\(host/);
  assert.match(panel, /enhanceCodeBlocks/);
  assert.match(panel, /Mod-Enter/);
  assert.match(main, /shirone-m3/);
});

test('Shirone preview interactions are available in the VS Code Webview', async () => {
  const [pkg, build, extension, wysiwyg, main, panel] = await Promise.all([
    read('package.json'),
    read('esbuild.mjs'),
    read('src/extension.ts'),
    read('webview/wysiwyg.ts'),
    read('webview/main.ts'),
    read('webview/comment-panel.ts'),
  ]);

  // The preset's optional peer libraries are pinned here and resolved from this project.
  const dependencies = JSON.parse(pkg).dependencies;
  assert.equal(dependencies.mermaid, '12.0.0');
  assert.equal(dependencies['@panzoom/panzoom'], '^4.6.2');
  for (const peer of ['expressive-code', '@expressive-code/core', '@material/material-color-utilities']) assert.ok(dependencies[peer], peer);
  assert.match(build, /resolveDir: process\.cwd\(\)/);
  // What the interactions need from the Webview's content security policy.
  assert.match(extension, /frame-src https:/);
  assert.match(extension, /media-src \$\{webview\.cspSource\} https: data:/);
  assert.match(extension, /connect-src https:/);
  assert.match(extension, /worker-src blob:/);
  assert.match(extension, /wasm-unsafe-eval/);
  assert.match(extension, /unsafe-eval/);
  // Layers appended outside the editor root keep light tokens.
  assert.match(wysiwyg, /shirone\.applyScheme\(document\.documentElement, \{ dark: false \}\)/);
  assert.match(wysiwyg, /shirone\.attach\(root\)/);
  assert.match(main, /editor\?\.refresh\(\)/);
  assert.match(panel, /mini\.refresh\(\)/);
});

test('Shirone M3 defaults use a monochrome palette without card fill', async () => {
  const [pkg, panelCss] = await Promise.all([
    read('package.json'),
    read('webview/comment-panel.css'),
  ]);

  const settings = JSON.parse(pkg).contributes.configuration.properties;
  assert.equal(settings['loommark.theme'].default, 'shirone-m3');
  assert.deepEqual(settings['loommark.cardBackgroundColors'].default, []);
  assert.equal(settings['loommark.cardMode'].default, 'card');
  assert.equal(settings['loommark.tableStyle'].default, 'grid');
  assert.equal(settings['loommark.orderedListStyle'].default, 'decimal');
  assert.equal(settings['loommark.keyboardEditing'].default, true);
  assert.match(panelCss, /\.lmp-mini-editor-host\.loommark-workspace \{/);
  assert.match(panelCss, /height:clamp\(180px,24vh,280px\)/);
});

test('a live VS Code light/dark switch reapplies the presentation to both editor surfaces', async () => {
  const main = await read('webview/main.ts');
  assert.match(main, /new MutationObserver\([\s\S]*?vscode-dark[\s\S]*?applyConfiguration\(latestConfiguration\)[\s\S]*?\.observe\(document\.body, \{ attributes: true, attributeFilter: \['class'\] \}\)/);
  const apply = main.match(/function applyConfiguration\([^)]*\): void \{([\s\S]*?)\n\}/);
  assert.ok(apply, 'shared configuration path');
  for (const step of ['applyPresentationTheme(', 'editor?.refresh()', 'commentPanel?.updateConfiguration(', 'enhanceCodeBlocks(root)']) assert.ok(apply[1].includes(step), step);
  assert.match(main, /latestConfiguration = message;\s*applyPresentationTheme\(message\.presentationTheme\);/);
});
