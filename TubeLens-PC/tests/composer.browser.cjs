// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

async function openEditor(t, variant, url, editor) {
  const browser = await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true,args:['--host-resolver-rules=MAP * ~NOTFOUND']});
  t.after(()=>browser.close());
  const page = await browser.newPage({locale:'ko-KR',viewport:{width:360,height:640}});
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  t.after(()=>assert.deepEqual(errors,[]));
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:
    '<!doctype html><body style="margin:12px;padding-top:270px"><textarea id="unrelated"></textarea><form>'+editor+'</form>'}));
  await page.goto('https://www.youtube.com/'+url);
  await page.evaluate(()=>{
    window.sent=[];window.posted=0;
    document.addEventListener('submit',e=>{e.preventDefault();posted++;});
    // Only the fixture exposes the closed shadow tree to locator assertions.
    const attach=Element.prototype.attachShadow;
    Element.prototype.attachShadow=function(init){return attach.call(this,{...init,mode:'open'});};
    const settings={target:'ko',model:'example',enabled:false,consent:true};
    globalThis.browser={runtime:{id:'test',onMessage:{addListener(){}},sendMessage:async m=>{
      if(m.type!=='translate')return {ok:false};
      sent.push(m);
      return new Promise(resolve=>{window.answer=value=>resolve({ok:true,translations:[value]});});
    }},storage:{local:{get:async()=>({settings})},onChanged:{addListener(){}}}};
  });
  const root=path.join(__dirname,'..',variant);
  const files=require(path.join(root,'manifest.json')).content_scripts.find(s=>s.js.includes('content.js'));
  for(const file of files.js)await page.addScriptTag({path:path.join(root,file)});
  return page;
}
for(const variant of ['extension','firefox']){
  test(variant+' keeps the same translate button during successive IME compositions',async t=>{
    const page=await openEditor(t,variant,'watch?v=vid','<ytd-commentbox><div id="reply" contenteditable="true"></div></ytd-commentbox>');
    await page.fill('#reply','오');
    const ui=page.locator('[data-tubelens-draft]');
    const original=await ui.locator('.pill').elementHandle();
    const input=await page.context().newCDPSession(page);
    for(const syllable of ['늘','도']){
      for(const text of [syllable.normalize('NFD').slice(0,1),syllable]){
        await input.send('Input.imeSetComposition',{text,selectionStart:1,selectionEnd:1});
        assert.ok(await original.evaluate(button=>button.isConnected && !!button.getClientRects().length));
      }
      await input.send('Input.insertText',{text:syllable});
      assert.equal(await ui.count(),1);
      assert.ok(await original.evaluate(button=>button.isConnected));
    }
    assert.equal(await page.evaluate(()=>sent.length),0);
    await page.fill('#reply','');
    await ui.waitFor({state:'detached'});
  });
  test(variant+' translates only on a real request, inserts into a reply and never posts',async t=>{
    const page=await openEditor(t,variant,'shorts/example','<ytd-commentbox><div id="contenteditable-root" contenteditable="true"></div></ytd-commentbox>');
    const ui=page.locator('[data-tubelens-draft]');
    await page.fill('#unrelated','private');
    assert.equal(await ui.count(),0);
    const editor=page.locator('#contenteditable-root');
    await editor.fill('정말 좋아요');
    await ui.locator('.pill').click();
    assert.equal(await ui.locator('select').inputValue(),'en');
    await ui.locator('select').selectOption('ja');
    const run=ui.locator('.row button').first();
    await run.evaluate(b=>b.click());
    assert.equal(await page.evaluate(()=>sent.length),0);
    await run.click();
    await page.waitForFunction(()=>sent.length===1);
    assert.deepEqual(await page.evaluate(()=>[sent[0].kind,sent[0].target,sent[0].texts]),['draft','ja',['정말 좋아요']]);
    await page.evaluate(()=>answer('本当にいいですね！'));
    await ui.locator('output').waitFor();
    assert.equal(await editor.innerText(),'정말 좋아요');
    await ui.getByText('입력란에 넣기').click();
    assert.equal(await editor.innerText(),'本当にいいですね！');
    assert.equal(await page.evaluate(()=>posted),0);
    assert.equal(await ui.count(),0);
  });
  test(variant+' chat draft is preserved on edit or navigation while awaiting a response',async t=>{
    const page=await openEditor(t,variant,'live_chat?v=example','<yt-live-chat-text-input-field-renderer><textarea id="chat"></textarea></yt-live-chat-text-input-field-renderer>');
    const ui=page.locator('[data-tubelens-draft]');
    const editor=page.locator('#chat');
    for(const navigate of [false,true]){
      await editor.fill('original');
      await ui.locator('.pill').click();
      await ui.locator('.primary').click();
      await page.waitForFunction(n=>sent.length===n,navigate?2:1);
      await page.evaluate(nav=>{
        if(nav)history.replaceState({},'', '/live_chat?v=different');
        else document.querySelector('#chat').value='changed';
        answer('do not insert');
      },navigate);
      if(navigate)await ui.waitFor({state:'detached'});
      else {
        await ui.getByText(/초안이 바뀌/).waitFor();
        await ui.locator('header button').click();
      }
      assert.equal(await editor.inputValue(),navigate?'original':'changed');
    }
  });
}
