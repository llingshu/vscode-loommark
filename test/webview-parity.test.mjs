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

test('Shirone M3 editor isolates every VS Code variable Core reads, like the 5173 page', async () => {
  const coreCss = await readFile(join(repoRoot, 'node_modules/@llingshu/loommark-core/dist/index.css'), 'utf8');
  const parity = await read('webview/shirone/editor-parity.css');
  const read_ = new Set([...coreCss.matchAll(/var\((--vscode-[A-Za-z-]+)/g)].map(match => match[1]));
  const block = parity.match(/\[data-loommark-presentation-theme="shirone-m3"\] \.loommark-editor-root \{([^}]*)\}/);
  assert.ok(block, 'isolation block must exist');
  const declared = new Map([...block[1].matchAll(/(--vscode-[A-Za-z-]+):\s*([^;]+);/g)].map(match => [match[1], match[2].trim()]));
  const reset = new Set(declared.keys());
  // 5173 maps exactly these two to M3 tokens; every other Core variable takes its fallback.
  assert.equal(declared.get('--vscode-editor-background'), 'var(--surface-container-low)');
  assert.equal(declared.get('--vscode-editor-foreground'), 'var(--on-surface)');
  for (const [name, value] of declared) {
    if (!['--vscode-editor-background', '--vscode-editor-foreground'].includes(name)) assert.equal(value, 'initial', name);
  }
  assert.ok(read_.size > 10, 'Core stylesheet must expose its VS Code variables');
  assert.deepEqual([...read_].filter(name => !reset.has(name)), [], 'Core VS Code variables leaking into Shirone M3');
  assert.match(parity, /:where\(\.loommark-workspace\[data-loommark-presentation-theme="shirone-m3"\] \.loommark-editor-root\) \*::after \{\s*box-sizing: border-box;/, "reset must keep zero specificity so component rules still win");
  assert.match(parity, /\.loommark-editor-root \{\s*font-synthesis: none;/);
});

test('ported 5173 source-layer rules load before host corrections and keep the transparent canvas', async () => {
  const main = await read('webview/main.ts');
  const port = await read('webview/shirone/teamwiki-editor.css');
  assert.ok(main.indexOf("./shirone/teamwiki-editor.css") > 0 && main.indexOf("./shirone/teamwiki-editor.css") < main.indexOf("./shirone/editor-parity.css"));
  for (const hook of ['cm-loommark-shirone-spoiler', 'cm-loommark-shirone-component-action', 'cm-loommark-shirone-line-open', 'cm-selectionBackground', 'cm-tooltip']) {
    assert.match(port, new RegExp(`\\[data-loommark-presentation-theme="shirone-m3"\\] \\.${hook}`), hook);
  }
  assert.doesNotMatch(port.replace(/\/\*[\s\S]*?\*\//g, ''), /extension-demo|data-editor-theme/);
  for (const rule of port.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (/(?:\]|\.loommark-editor-root|\.cm-editor)\s*$/.test(rule[1].trim())) assert.doesNotMatch(rule[2], /(?:^|;)\s*background(?:-color)?\s*:/, rule[1]);
  }
});

test('revealed Starlight code lines receive their scheme surface as toolbar siblings', async () => {
  const parity = await read('webview/shirone/editor-parity.css');
  for (const scheme of ['theme-starlight', 'theme-starlight.scheme-light']) {
    const rules = [...parity.matchAll(new RegExp(`\\.cm-loommark-code-toolbar\\.${scheme.replace('.', '\\.')} ~ \\.cm-loommark-code-block-line \\{([^}]*)\\}`, 'g'))];
    assert.ok(rules.some(rule => /--loommark-code-surface:/.test(rule[1]) && /--loommark-code-ink:/.test(rule[1])), scheme);
  }
  assert.match(parity, /\.cm-loommark-code-toolbar\.theme-starlight \.cm-loommark-code-title \{\s*color: var\(--loommark-code-titlebar-ink\);/);
});

test('a live VS Code light/dark switch reapplies the presentation to both editor surfaces', async () => {
  const main = await read('webview/main.ts');
  assert.match(main, /new MutationObserver\([\s\S]*?vscode-dark[\s\S]*?applyConfiguration\(latestConfiguration\)[\s\S]*?\.observe\(document\.body, \{ attributes: true, attributeFilter: \['class'\] \}\)/);
  const apply = main.match(/function applyConfiguration\([^)]*\): void \{([\s\S]*?)\n\}/);
  assert.ok(apply, 'shared configuration path');
  for (const step of ['applyPresentationTheme(', 'editor?.refresh()', 'commentPanel?.updateConfiguration(', 'enhanceCodeBlocks(root)']) assert.ok(apply[1].includes(step), step);
  assert.match(main, /latestConfiguration = message;\s*applyPresentationTheme\(message\.presentationTheme\);/);
});
