// Documents that once stopped the editor from rendering, opened and edited in a real desktop VS Code.
// Run it like undo.mjs; see docs/DEVELOPMENT.md.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { open } from './harness.mjs';

const initial = `# Tools

PDF++ and C++ are words with signs. HTML is one without.

| Tool | Written in |
| --- | --- |
| PDF++ | C++ |

:::tip[About PDF++]
PDF++ is not written in C++. It is no HTML page either.
:::

*[PDF++]: a plugin for reading PDF files
*[HTML]: HyperText Markup Language

<!-- @anchor t1 -->Discussed<!-- @end t1 --> line

<!-- @thread t1 status="open" -->
<!-- @comment c1 thread="t1" author="A" at="2026-11-05T14:43:00Z"
Is PDF++ faster than C++?

:::note
PDF++ again
:::
-->

Last line
`;
const extension = process.env.EXTENSION_DIR || new URL('../..', import.meta.url).pathname;
let v;
try {
  v = await open({ ext: extension, initial });
  if (process.env.SHOT) await v.page.waitForTimeout(1500), await v.page.screenshot({ path: `${process.env.SHOT}-open.png` });
  assert.equal(await v.text(), initial, 'the whole document is in the editor');
  assert.equal(await v.frame.locator('.cm-loommark-table').count(), 1, 'the table is rendered');
  const words = await v.frame.locator('.cm-loommark-abbreviation').allTextContents();
  assert.deepEqual([...new Set(words)].sort(), ['HTML', 'PDF++'], 'abbreviations in the text are marked');
  const tip = v.frame.locator('.cm-content .m3-admonition, .cm-content [class*="admonition"]').first();
  assert.match(await tip.innerText({ timeout: 5000 }), /PDF\+\+ is not written in C\+\+/, 'the tip is rendered');
  await v.frame.locator('.loommark-discussions-fab').click();
  let comment = '';
  for (let i = 0; i < 40 && !comment; i++) {
    for (const f of v.page.frames()) comment ||= (await f.locator('.lmp-rail .lmp-comment-body').allInnerTexts().catch(() => [])).join();
    await v.page.waitForTimeout(250);
  }
  assert.match(comment, /Is PDF\+\+ faster than C\+\+\?[^]*PDF\+\+ again/, 'the comment and its component are shown');
  await v.focusEnd();
  await v.page.keyboard.type('More about C++ and PDF++, F# and A* too');
  await v.page.waitForTimeout(900);
  const typed = `${initial}More about C++ and PDF++, F# and A* too`;
  assert.equal(await v.text(), typed);
  assert.equal(await v.warning(), '');
  await v.page.keyboard.press('Control+s');
  await v.page.waitForTimeout(900);
  assert.equal(fs.readFileSync(v.file, 'utf8'), typed, 'saved');
  await v.page.keyboard.press('Control+z');
  await v.page.waitForTimeout(900);
  assert.equal(await v.text(), initial, 'undo');
  if (process.env.SHOT) await v.page.screenshot({ path: `${process.env.SHOT}-edited.png` });
  console.log('PASS words with signs render and can be edited');
} catch (error) {
  if (process.env.SHOT && v) await v.page.screenshot({ path: `${process.env.SHOT}-failed.png` });
  console.log('FAIL words with signs render and can be edited\n     ', String(error).slice(0, 900));
  process.exitCode = 1;
}
await v?.close();
process.exit();
