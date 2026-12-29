// Starts a desktop VS Code with the extension and a recording probe, and drives the LoomMark editor
// with real key presses. Nothing in the extension is replaced: the probe extension logs every
// TextDocument version, and listeners added to the page log the messages and keys.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const { _electron } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const probe = new URL('./probe', import.meta.url).pathname;
export async function open({ ext, initial = 'Start line\n', settings = {} }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-lab-'));
  const ws = path.join(dir, 'ws');
  fs.mkdirSync(ws);
  const file = path.join(ws, 'a.md');
  fs.writeFileSync(file, initial);
  const logFile = path.join(dir, 'log.jsonl');
  fs.writeFileSync(logFile, '');
  const user = path.join(dir, 'user', 'User');
  fs.mkdirSync(user, { recursive: true });
  fs.writeFileSync(
    path.join(user, 'settings.json'),
    JSON.stringify({
      'security.workspace.trust.enabled': false,
      'workbench.editorAssociations': { '*.md': 'loommark.editor' },
      'workbench.startupEditor': 'none',
      'telemetry.telemetryLevel': 'off',
      'update.mode': 'none',
      'files.autoSave': 'off',
      'extensions.autoUpdate': false,
      'chat.disableAIFeatures': true,
      ...settings,
    }),
  );
  const env = { ...process.env, LOOMMARK_PROBE_LOG: logFile };
  delete env.ELECTRON_RUN_AS_NODE;
  for (const k of Object.keys(env)) if (k.startsWith('VSCODE_')) delete env[k];
  const app = await _electron.launch({
    executablePath: process.env.CODE_BIN,
    env,
    timeout: 60000,
    args: [
      '--no-sandbox',
      '--disable-gpu',
      '--skip-welcome',
      '--skip-release-notes',
      '--disable-workspace-trust',
      `--user-data-dir=${path.join(dir, 'user')}`,
      `--extensions-dir=${path.join(dir, 'exts')}`,
      `--extensionDevelopmentPath=${ext}`,
      `--extensionDevelopmentPath=${probe}`,
      ws,
    ],
  });
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  let frame;
  const find = async () => {
    frame = undefined;
    for (let i = 0; i < 240 && !frame; i++) {
      for (const f of page.frames()) {
        if (
          await f
            .locator('.cm-content')
            .count()
            .catch(() => 0)
        )
          frame = f;
      }
      if (!frame) await page.waitForTimeout(250);
    }
    if (!frame) {
      await page.screenshot({ path: '/tmp/loommark-vscode-test-failure.png' });
      throw new Error('no LoomMark editor; /tmp/loommark-vscode-test-failure.png');
    }
  };
  await find();
  const log = (o) => fs.appendFileSync(logFile, JSON.stringify({ t: Date.now(), ...o }) + '\n');
  // host->webview messages, and key events seen inside the editor
  const hook = () => {
    if (window.__labOn) return;
    window.__labOn = true;
    window.__labLog = [];
    const push = (o) => window.__labLog.push({ t: Date.now(), side: 'webview', ...o });
    window.addEventListener(
      'message',
      (e) => {
        const m = e.data;
        if (m && ['ack', 'documentChanged', 'syncError', 'init'].includes(m.type))
          push({
            ev: '<- ' + m.type,
            rev: m.documentRevision ?? m.revision,
            client: m.clientRevision,
            text: m.text?.slice(-60),
            error: m.error,
          });
      },
      true,
    );
    window.addEventListener(
      'keydown',
      (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.length === 1)
          push({ ev: 'key ' + (e.shiftKey ? 'Shift+' : '') + 'Ctrl+' + e.key, phase: 'capture' });
      },
      true,
    );
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.length === 1)
        push({ ev: 'key reached VS Code forwarder', prevented: e.defaultPrevented });
    });
  };
  const attach = async () => {
    await frame.evaluate(hook);
    // webview -> host messages: VS Code's outer frame passes them on through a MessagePort
    await frame.parentFrame().evaluate(() => {
      window.__labLog = [];
      const post = MessagePort.prototype.postMessage;
      MessagePort.prototype.postMessage = function (message, ...rest) {
        const edit = message?.data?.message;
        if (edit?.type === 'edit')
          window.__labLog.push({
            t: Date.now(),
            side: 'webview',
            ev: '-> edit',
            base: edit.baseRevision,
            client: edit.clientRevision,
            text: edit.text.slice(-60),
          });
        return post.call(this, message, ...rest);
      };
    });
  };
  await attach();
  const text = () =>
    frame.evaluate(() => {
      const v = document.querySelector('#loommark-root > .loommark-editor-root > .cm-editor .cm-content');
      return (v.cmTile?.view ?? v.cmView?.view ?? v.cmView?.rootView?.view).state.doc.toString();
    });
  const cursor = () =>
    frame.evaluate(() => {
      const v = document.querySelector('#loommark-root > .loommark-editor-root > .cm-editor .cm-content');
      return (v.cmTile?.view ?? v.cmView?.view ?? v.cmView?.rootView?.view).state.selection.main.head;
    });
  const warning = () =>
    frame.evaluate(() => {
      const w = document.querySelector('.loommark-connection-warning');
      return w && !w.hidden ? w.innerText : '';
    });
  const timeline = async () => {
    const all = fs.readFileSync(logFile, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
    all.push(...(await frame.evaluate(() => window.__labLog)));
    all.push(...(await frame.parentFrame().evaluate(() => window.__labLog)));
    return all.sort((a, b) => a.t - b.t);
  };
  const print = async (title) => {
    const tl = await timeline();
    console.log('\n### ' + title);
    const t0 = tl[0]?.t;
    for (const { t, ...r } of tl) console.log(String(t - t0).padStart(7), JSON.stringify(r));
  };
  const focusEnd = async () => {
    await frame.locator('.cm-content').first().click();
    await page.keyboard.press('Control+End');
    await page.waitForTimeout(150);
  };
  const stall = () => fs.writeFileSync(path.join(ws, 'stall'), '');
  const reopen = async () => {
    await page.keyboard.press('Control+s');
    await page.waitForTimeout(600);
    fs.writeFileSync(path.join(ws, 'reopen'), '');
    await page.waitForTimeout(1500);
    await find();
    await attach();
    await frame.locator('.cm-content').first().click();
    await page.waitForTimeout(300);
  };
  const close = async () => {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await app.close().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  };
  return {
    app,
    page,
    get frame() {
      return frame;
    },
    reopen,
    stall,
    file,
    text,
    cursor,
    warning,
    timeline,
    print,
    focusEnd,
    close,
    log,
  };
}
