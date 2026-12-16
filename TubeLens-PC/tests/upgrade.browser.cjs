// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
test('an upgraded YouTube tab displays localized notes even before translation is configured',async t=>{
 const browser=await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true,args:['--host-resolver-rules=MAP * ~NOTFOUND']});
 t.after(()=>browser.close());
 for(const build of ['extension','firefox']){
  const p=await browser.newPage({locale:'ko-KR',viewport:{width:360,height:650}});
  const dir=path.join(__dirname,'..',build),manifest=require(path.join(dir,'manifest.json'));
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><body>TubeLens</body></html>'}));
  await p.goto('https://www.youtube.com/');
  await p.addScriptTag({path:path.join(dir,'update-history.js')});
  await p.evaluate(version=>{
   globalThis.browser={runtime:{id:'test',onMessage:{addListener(){}},sendMessage:async m=>{
     if(m.type==='updateNotesClaim')return {ok:true,version,from:'0.1.22',history:TubeLensHistory(m.locale)};
     return {ok:false};
   }},storage:{local:{get:async()=>({})},onChanged:{addListener(){}}}};
  },manifest.version);
  const scripts=manifest.content_scripts.find(s=>s.js.includes('content.js'));
  for(const file of scripts.css)await p.addStyleTag({path:path.join(dir,file)});
  for(const file of scripts.js)await p.addScriptTag({path:path.join(dir,file)});
  assert.deepEqual(errors,[]);
  const note=p.locator('.tubelens-pc-update-toast');
  await note.waitFor({timeout:2000});
  assert.match(await note.innerText(),/업데이트/);
  const bounds=await note.boundingBox();
  assert.ok(bounds.x>=0&&bounds.x+bounds.width<=361&&bounds.y>=0);
  const scroll=note.locator('.tl-notes-scroll');
  assert.ok(await scroll.evaluate(n=>n.scrollHeight>n.clientHeight && n.scrollWidth<=n.clientWidth+1));
  assert.equal(await note.locator('h4 span').textContent(),'이전에 사용한 버전');
  assert.equal(await note.locator('h4 bdi').first().textContent(),'TubeLens '+manifest.version);
  const rect=await note.locator('button').boundingBox();
  await scroll.focus();
  await p.keyboard.press('End');
  await p.waitForFunction(()=>{const n=document.querySelector('.tl-notes-scroll');return n.scrollTop+n.clientHeight>=n.scrollHeight-2;},null,{timeout:2500});
  assert.equal(await note.locator('h4 bdi').last().textContent(),'0.1.1');
  assert.deepEqual(await note.locator('button').boundingBox(),rect);
  await note.locator('button').click();
  await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  assert.equal(await note.count(),0);
  await p.close();
 }
});
