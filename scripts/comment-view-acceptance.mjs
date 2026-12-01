// Browser acceptance for the VS Code comments view (`body.loommark-comments-view`), driven through
// debug/comments.html with the production dist bundle. Every mutation must reach the Markdown source.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const output = process.env.COMMENT_EVIDENCE_DIR || '/tmp/loommark-comment-view/';
const url = process.env.COMMENT_HARNESS_URL || 'http://127.0.0.1:18735/debug/comments.html';
fs.mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE, args: ['--no-sandbox'] });
const checks = [];
const errors = [];
const check = name => { checks.push(name); console.log('PASS', name); };

async function view(source, { width = 360, dark = false } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  page.on('pageerror', error => errors.push(String(error)));
  await page.addInitScript(({ source, dark }) => {
    if (source !== undefined) window.fixtureSource = source;
    const mark = () => {
      if (!document.body) return false;
      document.body.classList.add('loommark-comments-view');
      if (dark) {
        document.body.classList.add('vscode-dark');
        // Representative VS Code Dark Modern values; the harness defaults are light.
        const style = document.createElement('style');
        style.textContent = ':root{--vscode-editor-background:#1f1f1f!important;--vscode-editor-foreground:#cccccc!important;--vscode-foreground:#cccccc!important;--vscode-sideBar-background:#181818!important;--vscode-widget-border:#454545!important;--vscode-editorWidget-background:#202020!important;--vscode-descriptionForeground:#9d9d9d!important;--vscode-focusBorder:#0078d4!important}';
        document.head.append(style);
      }
      return true;
    };
    if (!mark()) { const observer = new MutationObserver(() => { if (mark()) observer.disconnect(); }); observer.observe(document, { childList: true, subtree: true }); }
  }, { source, dark });
  await page.goto(url);
  await page.locator('.lmp-rail').waitFor();
  await page.evaluate(() => Promise.all(document.getAnimations().map(animation => animation.finished.catch(() => undefined))));
  await page.waitForTimeout(400);
  return page;
}
const source = page => page.evaluate(() => window.canonicalSource);
const until = (page, predicate, arg) => page.waitForFunction(predicate, arg, { timeout: 8000 });
async function typeInto(page, scope, text) {
  const content = scope.locator('.lmp-mini-editor-host .cm-content').first();
  await content.click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type(text);
}
async function menu(page, target, label) {
  await target.click({ button: 'right' });
  await page.getByRole('menuitem', { name: label, exact: true }).click();
}

let page;
try {
  page = await view();
  const original = await source(page);
  assert.equal(await page.locator('.lmp-rail .lmp-thread').count(), 2);
  check('comments view lists the model threads without touching the source');
  const card = page.locator('.lmp-rail [data-thread-id="t1"]');

  await card.getByRole('button', { name: 'Add a reply', exact: true }).click();
  await typeInto(page, card, 'Reply with **bold**');
  await page.keyboard.press('Control+Enter');
  await until(page, () => window.canonicalSource.includes('Reply with **bold**'));
  await card.locator('strong').filter({ hasText: 'bold' }).first().waitFor();
  check('Ctrl+Enter submits a rich reply into the Markdown source');

  await card.getByRole('button', { name: 'Add a reply', exact: true }).click();
  await typeInto(page, card, 'Button reply');
  await card.getByRole('button', { name: 'Reply', exact: true }).click();
  await until(page, () => window.canonicalSource.includes('Button reply'));
  check('reply button submits');

  await card.getByRole('button', { name: 'Edit comment' }).filter({ hasText: 'Button reply' }).click();
  await typeInto(page, card, 'Edited reply');
  await page.keyboard.press('Control+Enter');
  await until(page, () => window.canonicalSource.includes('Edited reply') && !window.canonicalSource.includes('Button reply'));
  check('inline edit replaces the message body');

  await menu(page, card.locator('.lmp-thread-head'), 'Change number');
  await card.getByLabel('Comment number').fill('7');
  await card.getByRole('button', { name: 'Save', exact: true }).click();
  await until(page, () => /number="?7/.test(window.canonicalSource));
  check('context menu renumbers the thread');

  await menu(page, card.locator('.lmp-thread-head'), 'Change colour');
  await card.getByLabel('Comment colour').fill('#7c3aed');
  await card.getByRole('button', { name: 'Save', exact: true }).click();
  await until(page, () => window.canonicalSource.toLowerCase().includes('7c3aed'));
  check('context menu changes the thread color');

  await card.getByRole('button', { name: 'Mark resolved', exact: true }).click();
  await until(page, () => window.canonicalSource.includes('resolved'));
  await page.getByText('Resolved', { exact: true }).first().click();
  assert.equal(await page.locator('.lmp-rail .lmp-thread').count(), 1);
  await card.getByRole('button', { name: 'Reopen', exact: true }).click();
  await until(page, () => !window.canonicalSource.includes('resolved'));
  await page.getByText('All', { exact: true }).first().click();
  check('resolve, filter and reopen');

  await menu(page, card.locator('.lmp-message').filter({ hasText: 'Edited reply' }), 'Delete this');
  await card.getByRole('button', { name: 'Delete', exact: true }).click();
  await until(page, () => !window.canonicalSource.includes('Edited reply'));
  check('context menu deletes one message');

  const other = page.locator('.lmp-rail [data-thread-id="t2"]');
  await menu(page, other.locator('.lmp-thread-head'), 'Delete thread');
  await other.getByRole('button', { name: 'Delete', exact: true }).click();
  await until(page, () => !window.canonicalSource.includes('@thread t2'));
  assert.equal(await page.locator('.lmp-rail .lmp-thread').count(), 1);
  check('context menu deletes a whole thread');
  assert.notEqual(await source(page), original);
  await page.screenshot({ path: output + 'view-light.png' });

  const remaining = () => page.locator('.lmp-rail .lmp-thread').first();
  const openReply = () => remaining().getByRole('button', { name: 'Add a reply', exact: true }).click();
  const composerText = () => page.locator('.lmp-rail .lmp-mini-editor-host .cm-content').first().innerText();
  await openReply();
  await typeInto(page, remaining(), 'Unsent draft');
  await page.waitForTimeout(300);
  await page.reload();
  await remaining().waitFor();
  assert.equal((await source(page)).includes('Unsent draft'), false);
  await openReply();
  await page.locator('.lmp-rail .lmp-mini-editor-host').first().waitFor();
  assert.match(await composerText(), /Unsent draft/);
  check('unsent reply draft survives a Webview reload without being written');
  await page.locator('.lmp-rail').getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.reload();
  await remaining().waitFor();
  await openReply();
  await page.locator('.lmp-rail .lmp-mini-editor-host').first().waitFor();
  assert.doesNotMatch(await composerText(), /Unsent draft/);
  check('cancel discards the draft');
  await page.close();

  const legacySource = 'Legacy target.\n<<<[16]7c3aed\nOld **formatted** note.\n<<<';
  page = await view(legacySource);
  await page.locator('.lmp-legacy').waitFor();
  await page.locator('.lmp-rail strong').filter({ hasText: 'formatted' }).waitFor();
  assert.equal(await source(page), legacySource);
  check('legacy annotation is readable and the source stays unchanged');
  await page.close();

  const brokenSource = 'Target<!-- @anchor t1 --><!-- @anchor t1 -->\n<!-- @comment c1 thread=t1\nNote\n-->';
  page = await view(brokenSource);
  await page.locator('.lmp-rail .lmp-thread').first().waitFor();
  await page.getByRole('button', { name: 'Mark resolved', exact: true }).first().click();
  await page.locator('.lmp-error').first().waitFor();
  assert.equal(await source(page), brokenSource);
  check('format diagnostics block writes');
  await page.close();

  const unsafe = 'Plain target.\n\n<!-- @anchor t1 -->Thread target<!-- @end t1 -->\n<!-- @thread t1 status="open" -->\n<!-- @comment c1 thread="t1"\n<script>window.__loommarkCommentXss=true</script>\n\n<img src=x onerror="window.__loommarkCommentXss=true">\n\n[bad](javascript:alert(1))\n-->';
  page = await view(unsafe);
  await page.locator('.lmp-rail .lmp-thread').first().waitFor();
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => window.__loommarkCommentXss), undefined);
  assert.equal(await page.locator('.lmp-rail script, .lmp-rail [onerror], .lmp-rail a[href^="javascript:"]').count(), 0);
  check('raw HTML and javascript links in comments stay inert');
  await page.close();

  page = await view(undefined, { dark: true });
  await page.screenshot({ path: output + 'view-dark.png' });
  const contrast = await page.locator('.lmp-rail .lmp-thread').first().evaluate(el => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
  assert.notEqual(contrast[0], contrast[1]);
  check('dark comments view renders');
  await page.close();

  page = await view(undefined, { width: 240 });
  assert.equal(await page.locator('.lmp-rail').evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
  await page.screenshot({ path: output + 'view-narrow.png' });
  check('narrow comments view has no horizontal overflow');
  await page.close();

  assert.deepEqual(errors, []);
  check('no browser exceptions');
  fs.writeFileSync(output + 'results.json', JSON.stringify({ checks, errors }, null, 2));
} catch (error) {
  if (page && !page.isClosed()) { await page.screenshot({ path: output + 'failure.png' }); fs.writeFileSync(output + 'failure.txt', await page.locator('body').innerText()); }
  console.error('errors', errors);
  throw error;
} finally {
  await browser.close();
}
