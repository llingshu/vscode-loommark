import * as esbuild from 'esbuild';
import { writeFile } from 'node:fs/promises';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const watch = process.argv.includes('--watch');
const production = process.argv.includes('--production');
const require = createRequire(import.meta.url);
const common = {
  bundle: true,
  minify: production,
  metafile: production,
  sourcemap: !production,
  logLevel: 'info',
};

// @llingshu/loommark-core is consumed via `npm link` (it isn't published yet — see the kernel's
// own README), a symlink to a *separate* project directory with its own independent node_modules.
// Its peerDependencies declaration only guarantees a single shared copy under a real registry
// install; a symlinked, unrelated project root has no shared ancestor for npm to hoist a
// single copy into, so without this alias this project's own @codemirror/state (used directly
// by webview/annotation-extension.ts) and the copy loommark-core resolves internally (from its
// own devDependencies) would be two separate instances — exactly the reference-identity bug
// peerDependencies exists to prevent. Aliasing forces every import of these specifiers,
// regardless of which file does the importing, to resolve to this project's own single copy.
const singleInstance = [
  '@codemirror/autocomplete',
  '@codemirror/commands',
  '@codemirror/lang-markdown',
  '@codemirror/language',
  '@codemirror/language-data',
  '@codemirror/search',
  '@codemirror/state',
  '@codemirror/view',
  '@lezer/highlight',
  '@lezer/markdown',
];
const alias = Object.fromEntries(singleInstance.map((name) => [name, require.resolve(name)]));

// Starlight Codeblocks' render plugins are browser-capable, but their shared
// module loader reads prebuilt client files from Node's filesystem. The Webview
// initializes those client modules from its own bundle instead.
const starlightBrowser = {
  name: 'starlight-browser',
  setup(build) {
    build.onResolve({ filter: /^starlight-(?:client-modules|javascript-runtime)$/ }, (args) =>
      ({ path: args.path, namespace: 'starlight-browser' }));
    build.onResolve({ filter: /(?:^|\/)client-modules\.ts$/ }, (args) =>
      args.importer.includes('starlight-codeblocks') ? { path: 'client-modules', namespace: 'starlight-browser' } : undefined);
    build.onResolve({ filter: /(?:^|\/)api-links\.ts$/ }, (args) =>
      args.importer.endsWith('/expressive-code/code-links.ts')
        ? { path: join(process.cwd(), 'webview/starlight-api-link-shim.js') } : undefined);
    build.onResolve({ filter: /(?:^|\/)code-tabs\.ts$/ }, (args) =>
      args.importer.endsWith('/expressive-code/expandable.ts')
        ? { path: 'code-tabs-meta', namespace: 'starlight-browser' } : undefined);
    build.onResolve({ filter: /^node:(?:crypto|path)$/ }, (args) =>
      args.importer.includes('starlight-codeblocks') ? { path: args.path, namespace: 'starlight-browser' } : undefined);
    build.onLoad({ filter: /.*/, namespace: 'starlight-browser' }, (args) => {
      if (args.path === 'starlight-javascript-runtime') return {
        contents: `export default ${JSON.stringify(readFileSync('node_modules/starlight-codeblocks/dist/runtimes/javascript.mjs', 'utf8'))};`,
        loader: 'js',
      };
      if (args.path === 'starlight-client-modules') {
        const dir = join(process.cwd(), 'node_modules/starlight-codeblocks/dist/client');
        const files = readdirSync(dir).filter(name => /^scb-[\w-]+\.[\w-]+\.js$/.test(name));
        return {
          contents: `${files.map((name, index) => `import init${index} from ${JSON.stringify(join(dir, name))};`).join('\n')}
            const clients = [${files.map((name, index) => `[${JSON.stringify(name.match(/^scb-([\w-]+)\./)[1])}, init${index}]`).join(',')}];
            export function refreshStarlightClients() {
              for (const [feature, init] of clients) {
                if (document.querySelector('[data-scb-' + feature + ']')) init();
              }
            }`,
          loader: 'js', resolveDir: process.cwd(),
        };
      }
      if (args.path === 'client-modules') return { contents: 'export const clientJsModules = () => [];', loader: 'js' };
      if (args.path === 'code-tabs-meta') return { contents: "export const TABS_META = 'scbTabs';", loader: 'js' };
      if (args.path === 'node:crypto') return {
        contents: `import sha1 from 'js-sha1';
          export function createHash(algorithm) {
            if (algorithm !== 'sha1') throw new Error('Unsupported hash');
            let data = '';
            return { update(value) { data += value; return this; }, digest(format) {
              if (format !== 'hex') throw new Error('Unsupported digest');
              return sha1(data);
            } };
          }`,
        loader: 'js', resolveDir: process.cwd(),
      };
      return { contents: `export function relative(from, to) {
        const origin = String(from).replace(/\\/$/, '') + '/';
        return String(to).startsWith(origin) ? String(to).slice(origin.length) : String(to);
      }`, loader: 'js' };
    });
  },
};

// LOOMMARK_CORE_DIR=<core checkout> builds against that checkout's dist instead of the linked
// package, so an unmerged core branch can be tested without relinking node_modules.
const coreDir = process.env.LOOMMARK_CORE_DIR;
const coreOverride = {
  name: 'loommark-core-override',
  setup(build) {
    const targets = { '': 'dist/index.js', '/pure': 'dist/pure.js', '/style.css': 'dist/index.css' };
    build.onResolve({ filter: /^@llingshu\/loommark-core(?:\/pure|\/style\.css)?$/ }, (args) =>
      ({ path: join(coreDir, targets[args.path.slice('@llingshu/loommark-core'.length)]) }));
  },
};
if (coreDir) console.log(`Using loommark-core from ${coreDir}`);

const builds = [
  {
    ...common,
    entryPoints: ['src/extension.ts'],
    outfile: 'dist/extension.js',
    platform: 'node',
    format: 'cjs',
    external: ['vscode'],
  },
  {
    ...common,
    entryPoints: ['webview/main.ts'],
    outfile: 'dist/webview.js',
    platform: 'browser',
    format: 'iife',
    alias,
    plugins: [...(coreDir ? [coreOverride] : []), starlightBrowser],
    // The webview runs in Chromium, which always prefers woff2; drop legacy font fallbacks.
    loader: { '.woff': 'empty', '.woff2': 'dataurl', '.ttf': 'empty' },
  },
];

if (watch) {
  const contexts = await Promise.all(builds.map((options) => esbuild.context(options)));
  await Promise.all(contexts.map((context) => context.watch()));
  console.log('Watching extension and webview bundles...');
} else {
  const results = await Promise.all(builds.map((options) => esbuild.build(options)));
  if (production) {
    const inputs = Object.assign({}, ...results.map((result) => result.metafile?.inputs ?? {}));
    await writeFile('dist/metafile.json', JSON.stringify({ inputs }, null, 2));
  }
}
