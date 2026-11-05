import {createRequire} from 'node:module';import assert from 'node:assert/strict';import fs from 'node:fs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const output=process.env.COMMENT_EVIDENCE_DIR || '/tmp/loommark-comment-panel/';fs.mkdirSync(output,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:1350,height:900}});const checks=[];const errors=[];page.on('pageerror',e=>errors.push(String(e)));
try {
await page.goto(process.env.COMMENT_HARNESS_URL || 'http://127.0.0.1:18735/debug/comments.html');await page.locator('.lmp-rail .lmp-thread').first().waitFor();
const rail=page.locator('.lmp-rail');const floating=page.locator('.lmp-floating');
await rail.locator('[data-thread-id="t1"]').getByRole('button',{name:'↳ 补充一条回复',exact:true}).click();await rail.getByRole('textbox',{name:'评论内容'}).fill('Draft A');
await page.locator('.lm-comment-badge').first().click();assert.equal(await floating.getByRole('textbox',{name:'评论内容'}).inputValue(),'Draft A');
await floating.getByRole('textbox',{name:'评论内容'}).fill('Synchronized draft');assert.equal(await rail.getByRole('textbox',{name:'评论内容'}).inputValue(),'Synchronized draft');checks.push('sidebar and float compose exactly the same visible draft');
await page.keyboard.press('Escape');await page.locator('.lm-comment-badge').last().click();await page.keyboard.press('Escape');await page.locator('.lm-comment-badge').first().click();assert.equal(await floating.getByRole('textbox',{name:'评论内容'}).inputValue(),'Synchronized draft');checks.push('close and thread switching retain unsent body');
const other=rail.locator('[data-thread-id="t2"]');await other.getByRole('button',{name:'删除讨论',exact:true}).click();await other.getByRole('button',{name:'确认删除',exact:true}).click();await page.waitForFunction(()=>!window.canonicalSource.includes('@comment c2'));assert.equal(await floating.getByRole('textbox',{name:'评论内容'}).inputValue(),'Synchronized draft');checks.push('deleting another thread does not close or discard active draft');
await page.evaluate(()=>window.dispatchEvent(new MessageEvent('message',{data:{...window.harnessInit,text:window.canonicalSource,revision:window.hostRevision}})));await page.locator('.lm-comment-badge').first().click();assert.equal(await floating.getByRole('textbox',{name:'评论内容'}).inputValue(),'Synchronized draft');checks.push('Webview reinitialization restores draft');
await page.reload();await page.locator('.lm-comment-badge').first().click();assert.equal(await floating.getByRole('textbox',{name:'评论内容'}).inputValue(),'Synchronized draft');checks.push('saved Webview state restores draft after reload');
await floating.getByRole('button',{name:'取消',exact:true}).click();await page.keyboard.press('Escape');await rail.locator('[data-thread-id="t1"]').getByRole('button',{name:'↳ 补充一条回复',exact:true}).click();assert.equal(await rail.getByRole('textbox',{name:'评论内容'}).inputValue(),'');checks.push('explicit cancellation clears draft');
assert.deepEqual(errors,[]);fs.writeFileSync(output+'draft-results.json',JSON.stringify({checks,pageErrors:errors},null,2));console.log(JSON.stringify({checks,pageErrors:errors}));
}catch(e){await page.screenshot({path:output+'draft-failure.png'});throw e}finally{await browser.close()}
