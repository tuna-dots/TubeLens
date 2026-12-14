// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.join(__dirname,'../app/src/main/assets/mobile');

test('Android draft translation is manual, previewed and scoped to the active comment or live chat frame',async t=>{
  const browser=await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true,args:['--host-resolver-rules=MAP * ~NOTFOUND']});
  t.after(()=>browser.close());
  const p=await browser.newPage({viewport:{width:360,height:660},hasTouch:true,isMobile:true});
  p.setDefaultTimeout(4500);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{
    const attach=Element.prototype.attachShadow;
    Element.prototype.attachShadow=function(init){return attach.call(this,{...init,mode:'open'});};
  });
  await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:
    '<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0">'+
    (r.request().url().includes('live_chat')?
      '<yt-live-chat-message-input-renderer><div id="input" contenteditable style="margin-top:230px"></div></yt-live-chat-message-input-renderer>':
      '<div style="height:220px"></div><ytm-commentbox><textarea id="comment"></textarea></ytm-commentbox><iframe id="chatframe" src="/live_chat?v=vid" width="320" height="320"></iframe>')}));
  await p.goto('https://m.youtube.com/shorts/vid');
  await p.evaluate(()=>{
    window.sent=[];
    window.TubeLens={watch:false,debug:false,log(){},on(fn){window.reply=fn;},ready(fn){fn();},
      destination(){},options:{epoch:1,manual:true,target:'ko',uiLanguage:'ko',on:false},
      send(kind,info){if(kind==='manual'||kind==='settings')sent.push({kind,...info});}};
    window.answer=text=>{
      const m=sent.at(-1);
      reply({op:'manualResult',epoch:m.epoch,batch:m.batch,items:[text]});
    };
  });
  const list=require(path.join(root,'manifest.json')).content_scripts.find(s=>s.js.includes('manual.js')).js;
  for(const file of list.filter(name=>['track.js','composer.js','manual.js'].includes(name)))await p.addScriptTag({path:path.join(root,file)});
  const ui=p.locator('[data-tubelens-draft]');
  await p.fill('#comment','한');
  const first=await ui.locator('.pill').elementHandle();
  const ime=await p.context().newCDPSession(p);
  for(const text of ['ㄱ','그','글']){
    await ime.send('Input.imeSetComposition',{text,selectionStart:1,selectionEnd:1});
    assert.ok(await first.evaluate(el=>el.isConnected && !!el.getClientRects().length));
  }
  await ime.send('Input.insertText',{text:'글'});
  assert.ok(await first.evaluate(el=>el.isConnected));
  await p.fill('#comment','');
  await ui.waitFor({state:'detached'});
  const draft='ㅋㅋㅋㅋㅋ';
  await p.fill('#comment',draft);
  await ui.locator('.pill').tap();
  const language=ui.locator('button.language');
  const languages=ui.locator('.languages');
  assert.match(await language.innerText(),/영어/);
  assert.equal(await language.getAttribute('aria-expanded'),'false');
  await language.tap();
  assert.equal(await language.getAttribute('aria-expanded'),'true');
  assert.equal(await languages.locator('button[data-language]').count(),17);
  await languages.locator('[data-language="ja"]').tap();
  assert.match(await language.innerText(),/일본어/);
  assert.equal(await language.getAttribute('aria-expanded'),'false');
  assert.equal(await p.evaluate(()=>sent.length),0);
  await ui.locator('.primary').tap();
  await p.waitForFunction(()=>sent.length===1);
  assert.deepEqual(await p.evaluate(()=>[sent[0].category,sent[0].target,sent[0].items,TubeLens.options.target]),['draft','ja',[draft],'ko']);
  await p.evaluate(()=>answer('笑笑笑'));
  const preview=ui.locator('output');
  await preview.waitFor();
  assert.equal(await preview.innerText(),'笑笑笑');
  assert.equal(await p.inputValue('#comment'),draft);
  const box=await ui.locator('section').boundingBox();
  assert.ok(box.x>=0 && box.x+box.width<=360 && box.y>=0 && box.y+box.height<=660);

  await language.tap();
  assert.ok(await languages.evaluate(list=>list.scrollHeight>list.clientHeight));
  const lastLanguage=languages.locator('button[data-language]').last();
  assert.equal(await lastLanguage.getAttribute('data-language'),'th');
  await lastLanguage.tap();
  assert.equal(await language.getAttribute('aria-expanded'),'false');
  await preview.waitFor({state:'hidden'});
  assert.equal(await ui.getByText('입력란에 넣기').count(),0);
  assert.equal(await p.evaluate(()=>sent.length),1);
  await ui.locator('.primary').tap();
  await p.waitForFunction(()=>sent.length===2);
  assert.deepEqual(await p.evaluate(()=>[sent[1].target,sent[1].items]),['th',[draft]]);
  await p.evaluate(()=>answer('55555'));
  await preview.waitFor();
  await ui.getByText('입력란에 넣기').tap();
  assert.equal(await p.inputValue('#comment'),'55555');

  const frame=p.frameLocator('iframe');
  const chat=frame.locator('#input');
  await chat.fill('첫 방송');
  await frame.locator('.pill').tap();
  const chatLanguage=frame.locator('button.language');
  await chatLanguage.tap();
  assert.equal(await chatLanguage.getAttribute('aria-expanded'),'true');
  await frame.locator('.languages [data-language="en"]').tap();
  assert.match(await chatLanguage.innerText(),/영어/);
  assert.equal(await chatLanguage.getAttribute('aria-expanded'),'false');
  assert.equal(await p.evaluate(()=>sent.length),2);
  await frame.locator('.primary').tap();
  await p.waitForFunction(()=>sent.length===3);
  assert.deepEqual(await p.evaluate(()=>[sent[2].target,sent[2].items,TubeLens.options.target]),['en',['첫 방송'],'ko']);
  await p.evaluate(()=>answer('First stream'));
  await frame.locator('output').waitFor();
  assert.equal(await chat.innerText(),'첫 방송');
  await frame.getByText('입력란에 넣기').tap();
  assert.equal(await chat.innerText(),'First stream');
  await p.evaluate(()=>{TubeLens.options.localModel=true;});
  await p.fill('#comment','가'.repeat(361));
  await ui.locator('.pill').tap();
  await ui.getByText(/361 \/ 360/).waitFor();
  assert.equal(await p.evaluate(()=>sent.length),3);
  assert.deepEqual(errors,[]);
});
