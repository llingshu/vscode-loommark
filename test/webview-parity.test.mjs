import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const repoRoot = new URL('..', import.meta.url).pathname;
const shironeRoot = join(repoRoot, 'webview/shirone');

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(entries.map(async (entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  }));
  return files.flat();
}

async function read(relativePath) {
  return readFile(join(repoRoot, relativePath), 'utf8');
}

test('Webview presentation assets stay browser-safe and independent of TeamWiki', async () => {
  const assets = await walk(shironeRoot);
  const sourceFiles = assets.filter(path => /\.(?:js|mjs|ts|css)$/.test(path));
  assert.ok(sourceFiles.length > 20, 'Shirone CSS and renderer modules must be present');

  for (const path of sourceFiles.filter(candidate => /\.(?:js|mjs|ts)$/.test(candidate))) {
    const contents = await readFile(path, 'utf8');
    const relativePath = path.slice(repoRoot.length + 1);
    assert.doesNotMatch(contents, /from\s+["']node:/, `${relativePath} must not import Node built-ins`);
    assert.doesNotMatch(contents, /from\s+["']astro/, `${relativePath} must not import Astro build modules`);
    for (const match of contents.matchAll(/from\s+["']([^"']*\.ts)["']/g)) {
      assert.match(match[1], /^\.\.\/\.\.\/node_modules\/starlight-codeblocks\/src\/expressive-code\//,
        `${relativePath} may only import the pinned Starlight browser render plugins from TypeScript`);
    }
    assert.doesNotMatch(contents, /p0006-wiki|TeamWiki/, `${relativePath} must not depend on TeamWiki source paths`);
  }
});

test('main editor and comment composer share the 5173 WYSIWYG presentation', async () => {
  const [main, panel, wysiwyg, extensions] = await Promise.all([
    read('webview/main.ts'),
    read('webview/comment-panel.ts'),
    read('webview/wysiwyg.ts'),
    read('webview/shirone/extensions.js'),
  ]);

  assert.match(wysiwyg, /mode:\s*['"]wysiwyg['"]/);
  assert.equal([...extensions.matchAll(/from "@llingshu\/loommark-core"/g)].length, 1);
  assert.match(wysiwyg, /createShironeBehaviors/);
  assert.match(extensions, /registerShironeExtensions/);
  assert.match(extensions, /ensureExpressiveCodeStyles/);
  assert.match(main, /createWysiwygExtension/);
  assert.match(main, /katex\.min\.css/);
  assert.match(main, /ensureExpressiveCodeStyles/);
  assert.match(main, /installShironeInteractions/);
  assert.match(wysiwyg, /installShironeInteractions/);
  assert.match(main, /enhanceCodeBlocks/);
  assert.match(panel, /createWysiwygExtension/);
  assert.match(panel, /enhanceCodeBlocks/);
  assert.match(panel, /Mod-Enter/);
  assert.match(main, /shirone-m3/);
});

test('Shirone preview interactions are available in the VS Code Webview', async () => {
  const [interactions, pkg, extension, wysiwyg, shironeIndex, viewerCss, main, panel] = await Promise.all([
    read('webview/shirone/interactions.js'),
    read('package.json'),
    read('src/extension.ts'),
    read('webview/wysiwyg.ts'),
    read('webview/shirone/shirone-theme/index.css'),
    read('webview/shirone/shirone-theme/viewer.css'),
    read('webview/main.ts'),
    read('webview/comment-panel.ts'),
  ]);

  const dependencies = JSON.parse(pkg).dependencies;
  assert.equal(dependencies['starlight-codeblocks'], '1.2.0');
  assert.equal(dependencies.mermaid, '12.0.0');
  assert.equal(dependencies['@panzoom/panzoom'], '^4.6.2');
  assert.match(interactions, /mermaid\.render/);
  assert.match(interactions, /data-mermaid-action/);
  assert.match(interactions, /data-video-activate/);
  assert.match(extension, /frame-src https:/);
  assert.match(interactions, /m3-option-group__tab/);
  assert.match(extension, /media-src \$\{webview\.cspSource\} https: data:/);
  assert.match(extension, /connect-src https:/);
  assert.match(extension, /worker-src blob:/);
  assert.match(extension, /wasm-unsafe-eval/);
  assert.match(extension, /unsafe-eval/);
  assert.match(shironeIndex, /@import "\.\/viewer\.css";/);
  assert.match(viewerCss, /cm-loommark-shirone-wysiwyg-header/);
  assert.match(wysiwyg, /style: 'monochrome'/);
  assert.match(wysiwyg, /spec: '2025'/);
  assert.match(wysiwyg, /applyShironeScheme\(document\.documentElement, \{ hue: 315, dark: false, style: 'monochrome'/);
  assert.match(wysiwyg, /enhanceShironeWidgets\(root/);
  assert.match(main, /editor\?\.refresh\(\)/);
  assert.match(panel, /mini\.refresh\(\)/);
  assert.match(interactions, /new MutationObserver\(scheduleRefresh\)/);
  assert.match(interactions, /\["ArrowRight", "ArrowLeft", "Home", "End"\]/);
  assert.match(interactions, /m3-abbreviation__popover/);
  assert.match(interactions, /data-spoiler/);
  assert.match(interactions, /m3-content-note__trigger/);
  assert.match(interactions, /data-mermaid-theme/);
  assert.match(interactions, /api\.github\.com\/repos/);
  assert.match(interactions, /dialog\.addEventListener\("cancel"/);
});

test('Shirone M3 defaults use a monochrome palette without card fill', async () => {
  const [pkg, panelCss] = await Promise.all([
    read('package.json'),
    read('webview/comment-panel.css'),
  ]);

  const settings = JSON.parse(pkg).contributes.configuration.properties;
  assert.equal(settings['loommark.theme'].default, 'shirone-m3');
  assert.deepEqual(settings['loommark.cardBackgroundColors'].default, []);
  assert.equal(settings['loommark.cardMode'].default, 'off');
  assert.equal(settings['loommark.tableStyle'].default, 'ruled');
  assert.equal(settings['loommark.orderedListStyle'].default, 'decimal');
  assert.equal(settings['loommark.keyboardEditing'].default, true);
  assert.match(panelCss, /\.lmp-mini-editor-host\.loommark-workspace \{/);
  assert.match(panelCss, /height:clamp\(180px,24vh,280px\)/);
});
