// Undo, redo and edit ordering in a real desktop VS Code.
//
//   CODE_BIN=/path/to/code PLAYWRIGHT_MODULE=/path/to/playwright-core node test/vscode/undo.mjs [scenario...]
//
// EXTENSION_DIR tests another build, for example an unpacked VSIX. TRACE=1 prints the key, message
// and document-version timeline of failing scenarios, VERBOSE=1 of all of them.
import fs from 'node:fs';
import { open } from './harness.mjs';

const extension = process.env.EXTENSION_DIR || new URL('../..', import.meta.url).pathname;
const only = process.argv.slice(2);
const results = [];
const v0 = process.env.VERBOSE;
async function scene(name, opts, fn) {
  if (only.length && !only.some((o) => name.includes(o))) return;
  const v = await open({ ext: extension, ...opts });
  const lastChange = (tl) => tl.filter((x) => x.ev === 'docChange' && x.changes).at(-1);
  const st = async () => {
    // Let a slow extension host catch up; editor and document may also legitimately stay apart.
    for (let i = 0; i < 30; i++) {
      if (lastChange(await v.timeline())?.text === (await v.text()).slice(-60)) break;
      await v.page.waitForTimeout(200);
    }
    const tl = await v.timeline();
    const d = lastChange(tl);
    return {
      editor: await v.text(),
      doc: d?.text,
      docReasons: tl
        .filter((x) => x.ev === 'docChange' && x.changes)
        .map((x) => x.reason + x.version)
        .join(','),
      stale: tl.filter((x) => x.ev === '<- syncError').length,
      warning: !!(await v.warning()),
      cursor: await v.cursor(),
      dirty: tl.filter((x) => x.ev === 'docChange').at(-1)?.dirty,
    };
  };
  let problems = [];
  const expect = (label, got, want) => {
    if (JSON.stringify(got) !== JSON.stringify(want))
      problems.push(`${label}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
  };
  try {
    await v.focusEnd();
    await fn(v, st, expect);
  } catch (e) {
    problems.push(String(e).slice(0, 300));
  }
  if (v0 || (problems.length && process.env.TRACE)) await v.print(name);
  console.log(problems.length ? 'FAIL' : 'PASS', name);
  for (const p of problems) console.log('     ', p);
  results.push(problems.length);
  await v.close();
}
const S = 'Start line\n';
const words = async (v, ws, gap = 900) => {
  for (const w of ws) {
    await v.page.keyboard.type(w);
    await v.page.waitForTimeout(gap);
  }
};
const menu = async (v, name) => {
  await v.page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
  await v.page.waitForTimeout(300);
  await v.page.getByRole('menuitem', { name }).first().click();
  await v.page.waitForTimeout(900);
};
const key = async (v, name, gap = 700) => {
  await v.page.keyboard.press(name);
  await v.page.waitForTimeout(gap);
};
const ok = (expect, s, text) => {
  expect('editor', s.editor, text);
  expect('document', s.doc, text.slice(-60));
  expect('stale rejections', s.stale, 0);
  expect('warning', s.warning, false);
};
await scene('undo once', {}, async (v, st, e) => {
  await words(v, ['one ', 'two ', 'three ']);
  await v.page.keyboard.press('Control+z');
  await v.page.waitForTimeout(900);
  ok(e, await st(), S + 'one two ');
});
await scene('redo (Ctrl+Y, Ctrl+Shift+Z)', {}, async (v, st, e) => {
  await words(v, ['one ', 'two ', 'three ']);
  await v.page.keyboard.press('Control+z');
  await v.page.waitForTimeout(500);
  await v.page.keyboard.press('Control+z');
  await v.page.waitForTimeout(500);
  await v.page.keyboard.press('Control+y');
  await v.page.waitForTimeout(500);
  ok(e, await st(), S + 'one two ');
  await v.page.keyboard.press('Control+Shift+Z');
  await v.page.waitForTimeout(900);
  ok(e, await st(), S + 'one two three ');
});
await scene('repeated undo, fast, past the beginning', {}, async (v, st, e) => {
  await words(v, ['one ', 'two ', 'three ']);
  for (let i = 0; i < 8; i++) {
    await v.page.keyboard.press('Control+z');
    await v.page.waitForTimeout(40);
  }
  await v.page.waitForTimeout(900);
  ok(e, await st(), S);
  for (let i = 0; i < 8; i++) {
    await v.page.keyboard.press('Control+y');
    await v.page.waitForTimeout(40);
  }
  await v.page.waitForTimeout(900);
  ok(e, await st(), S + 'one two three ');
});
await scene('undo right after typing', {}, async (v, st, e) => {
  await words(v, ['one ']);
  await v.page.keyboard.type('two');
  await v.page.keyboard.press('Control+z');
  await v.page.waitForTimeout(900);
  ok(e, await st(), S + 'one ');
});
await scene('typing right after undo', {}, async (v, st, e) => {
  await words(v, ['one ', 'two ']);
  await v.page.keyboard.press('Control+z');
  await v.page.keyboard.type('new');
  await v.page.waitForTimeout(900);
  ok(e, await st(), S + 'one new');
});
await scene('external file change, then typing', {}, async (v, st, e) => {
  await words(v, ['one ']);
  await v.page.keyboard.press('Control+s');
  await v.page.waitForTimeout(700);
  fs.writeFileSync(v.file, 'Changed outside\n' + S + 'one ');
  await v.page.waitForTimeout(2500);
  ok(e, await st(), 'Changed outside\n' + S + 'one ');
  await v.page.keyboard.type('more');
  await v.page.waitForTimeout(700);
  ok(e, await st(), 'Changed outside\n' + S + 'one more');
  await v.page.keyboard.press('Control+z');
  await v.page.waitForTimeout(700);
  ok(e, await st(), 'Changed outside\n' + S + 'one ');
});
await scene('undo after an external change: last change first, as in any VS Code editor', {}, async (v, st, e) => {
  await words(v, ['one ', 'two ']);
  await key(v, 'Control+s');
  fs.writeFileSync(v.file, 'Changed outside\n' + S + 'one two ');
  await v.page.waitForTimeout(2500);
  await key(v, 'Control+z');
  ok(e, await st(), S + 'one two ');
  await key(v, 'Control+z');
  ok(e, await st(), S + 'one ');
  await key(v, 'Control+y');
  await key(v, 'Control+y');
  ok(e, await st(), 'Changed outside\n' + S + 'one two ');
});
await scene(
  'external change during unsent typing is protected',
  { settings: { 'loommark.syncDelay': 2000 } },
  async (v, st, e) => {
    await words(v, ['one ']);
    await v.page.waitForTimeout(1600);
    await v.page.keyboard.press('Control+s');
    await v.page.waitForTimeout(700);
    await v.page.keyboard.type('LOCAL');
    fs.writeFileSync(v.file, 'Changed outside\n' + S + 'one ');
    await v.page.waitForTimeout(3500);
    const s = await st();
    e('document keeps external text', s.doc, 'Changed outside\n' + S + 'one ');
    e('editor keeps local text', s.editor, S + 'one LOCAL');
    e('warning shown', s.warning, true);
  },
);
/** Every acknowledgement arrives 600 ms late, as over a slow remote connection. */
const slowAnswers = async (v) => {
  await v.frame.evaluate(() => {
    window.addEventListener(
      'message',
      (ev) => {
        if (ev.data?.type === 'ack' && !ev.data.__late) {
          ev.stopImmediatePropagation();
          const data = { ...ev.data, __late: true };
          setTimeout(
            () =>
              window.dispatchEvent(
                new MessageEvent('message', { data, origin: ev.origin, source: ev.source }),
              ),
            600,
          );
        }
      },
      true,
    );
  });
};
await scene('slow acknowledgement: second edit while the first is in flight', {}, async (v, st, e) => {
  await slowAnswers(v);
  await words(v, ['one ', 'two ', 'three ', 'four '], 260);
  await v.page.waitForTimeout(2500);
  ok(e, await st(), S + 'one two three four ');
});
await scene('slow connection: undo, redo and typing in quick succession', {}, async (v, st, e) => {
  await words(v, ['one ', 'two ', 'three ']);
  await slowAnswers(v);
  await key(v, 'Control+z', 250);
  await key(v, 'Control+z', 250);
  await key(v, 'Control+y', 100);
  await v.page.keyboard.type('new ');
  await key(v, 'Control+z', 60);
  await v.page.keyboard.type('last');
  await v.page.waitForTimeout(2500);
  ok(e, await st(), S + 'one two last');
  await key(v, 'Control+z', 1500);
  await menu(v, /^Undo/);
  ok(e, await st(), S + 'one ');
});
await scene('a file with Windows line ends', { initial: 'Start line\r\nsecond\r\n' }, async (v, st, e) => {
  await words(v, ['one ', 'two ']);
  await key(v, 'Control+z');
  await menu(v, /^Undo/);
  const s = await st();
  e('editor', s.editor, 'Start line\nsecond\n');
  e('stale', s.stale, 0);
  e('unsaved', s.dirty, false);
  await key(v, 'Control+s');
  e('file', fs.readFileSync(v.file, 'utf8'), 'Start line\r\nsecond\r\n');
});
await scene('typing and undo while the extension host is stalled', {}, async (v, st, e) => {
  await words(v, ['one ']);
  v.stall();
  await v.page.waitForTimeout(200);
  await words(v, ['two ', 'three '], 700);
  await v.page.keyboard.press('Control+z');
  await v.page.waitForTimeout(3000);
  ok(e, await st(), S + 'one two ');
});
await scene('Edit menu undo', {}, async (v, st, e) => {
  await words(v, ['one ', 'two ']);
  await menu(v, /^Undo/);
  ok(e, await st(), S + 'one ');
});
await scene('keys and the Edit menu share one history', {}, async (v, st, e) => {
  await words(v, ['one ', 'two ', 'three ', 'four ']);
  const focus = () => v.frame.locator('.cm-content').first().focus();
  const steps = [
    ['key undo', () => key(v, 'Control+z'), 'one two three '],
    ['menu undo', () => menu(v, /^Undo/), 'one two '],
    ['key undo', () => key(v, 'Control+z'), 'one '],
    ['menu redo', () => menu(v, /^Redo/), 'one two '],
    ['key redo', () => key(v, 'Control+y'), 'one two three '],
    ['menu undo', () => menu(v, /^Undo/), 'one two '],
    ['key redo', () => key(v, 'Control+y'), 'one two three '],
  ];
  for (const [label, act, want] of steps) {
    await focus();
    await act();
    const s = await st();
    ok((what, ...rest) => e(`${label}: ${what}`, ...rest), s, S + want);
    e(`${label}: cursor`, s.cursor, (S + want).length);
  }
});
await scene('undo back to the saved text clears the unsaved mark', {}, async (v, st, e) => {
  await words(v, ['one ']);
  await key(v, 'Control+s');
  await words(v, ['two ', 'three ']);
  await key(v, 'Control+z', 60);
  await key(v, 'Control+z');
  const s = await st();
  ok(e, s, S + 'one ');
  e('unsaved', s.dirty, false);
});
await scene('typed and deleted again is not an undo step', {}, async (v, st, e) => {
  await words(v, ['one ', 'two ']);
  await v.page.keyboard.type('x');
  await key(v, 'Backspace', 900);
  await key(v, 'Control+z');
  ok(e, await st(), S + 'one ');
  await menu(v, /^Undo/);
  ok(e, await st(), S);
});

await scene('reopened editor: an earlier undo is not taken back', {}, async (v, st, e) => {
  await words(v, ['one ', 'two ', 'three ']);
  await key(v, 'Control+z');
  await v.reopen();
  await key(v, 'Control+z');
  ok(e, await st(), S + 'one ');
  await v.page.keyboard.type('new ');
  await v.page.waitForTimeout(700);
  await key(v, 'Control+z', 40);
  await key(v, 'Control+z');
  ok(e, await st(), S);
  await key(v, 'Control+y');
  ok(e, await st(), S + 'one ');
});
const T = 'Start line\n\n| a | b |\n| --- | --- |\n| x | y |\n';
await scene('table cell: undo while editing a cell', { initial: T }, async (v, st, e) => {
  const cell = v.frame.locator('.cm-loommark-table td').first();
  await cell.click();
  await v.page.waitForTimeout(300);
  if (!(await v.frame.locator('.is-editing').count())) await cell.dblclick();
  await v.page.waitForTimeout(300);
  e('cell editing', await v.frame.locator('.is-editing').count(), 1);
  await v.page.keyboard.type('123');
  await v.page.keyboard.press('Control+z');
  await v.page.waitForTimeout(500);
  const t = await v.frame
    .locator('.is-editing')
    .innerText()
    .catch(() => '(cell closed)');
  e('cell text after undo', t, 'x');
  await v.page.keyboard.type('Q');
  await v.page.keyboard.press('Control+Enter');
  await v.page.waitForTimeout(900);
  const s = await st();
  e('editor', s.editor, T.replace('| x |', '| xQ |'));
  e('stale', s.stale, 0);
  await v.page.keyboard.press('Control+z');
  await v.page.waitForTimeout(900);
  const s2 = await st();
  e('undo of the cell edit', s2.editor, T);
  e('stale2', s2.stale, 0);
  e('doc2', s2.doc, T.slice(-60));
});
await scene('reopened editor: undo reaches earlier edits', {}, async (v, st, e) => {
  await words(v, ['one ', 'two ']);
  await v.reopen();
  for (const want of [S + 'one ', S, S]) {
    await v.page.keyboard.press('Control+z');
    await v.page.waitForTimeout(700);
    const s = await st();
    e('editor', s.editor, want);
    e('stale', s.stale, 0);
    e('cursor', s.cursor, want.length);
  }
  await v.page.keyboard.press('Control+y');
  await v.page.waitForTimeout(700);
  const s = await st();
  e('redo', s.editor, S + 'one ');
  e('stale', s.stale, 0);
});
await scene('focus on a button in the tab: undo still follows the editor', {}, async (v, st, e) => {
  await words(v, ['one ', 'two ']);
  await v.frame.evaluate(() => document.querySelector('.loommark-discussions-fab').focus());
  await v.page.keyboard.press('Control+z');
  await v.page.waitForTimeout(900);
  ok(e, await st(), S + 'one ');
  await v.frame.locator('.cm-content').first().focus();
  await v.page.keyboard.press('Control+z');
  await v.page.waitForTimeout(900);
  ok(e, await st(), S);
});

const C =
  '# Title\n\n<!-- @anchor t1 -->Core blocks<!-- @end t1 --> tail\n\n<!-- @thread t1 status="open" -->\n<!-- @comment c1 thread="t1" author="A" at="2026-11-05T14:43:00Z"\nhello\n-->\n';
await scene(
  'comments view: undo in the editor takes the comment edit back',
  { initial: C },
  async (v, st, e) => {
    await v.frame.locator('.loommark-discussions-fab').click();
    let side;
    for (let i = 0; i < 60 && !side; i++) {
      for (const f of v.page.frames())
        if (
          await f
            .locator('.lmp-rail .lmp-thread')
            .count()
            .catch(() => 0)
        )
          side = f;
      await v.page.waitForTimeout(250);
    }
    await side.getByRole('button', { name: 'Mark resolved' }).first().click();
    await v.page.waitForTimeout(1200);
    const a = await st();
    e('comment resolved', /status="resolved"/.test(a.editor), true);
    e('stale', a.stale, 0);
    await v.frame.evaluate(() =>
      document.querySelector('#loommark-root > .loommark-editor-root > .cm-editor .cm-content').focus(),
    );
    await v.page.keyboard.press('Control+z');
    await v.page.waitForTimeout(1000);
    ok(e, await st(), C);
  },
);
process.exit(results.some(Boolean) ? 1 : 0);
