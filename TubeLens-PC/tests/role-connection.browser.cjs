// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');
const folder = path.resolve(__dirname, '..', 'extension');

for(const recovering of [false,true])test(recovering?
  'a successful Gemini test restores both roles without starting paid speech':
  'a new Windows OpenAI connection populates the role settings without enabling paid speech', {timeout: 20000}, async t => {
  const browser = await chromium.launch({executablePath: process.env.TL_BROWSER, headless: true});
  t.after(() => browser.close());
  const page = await browser.newPage({locale:'ko-KR',userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/138.0.0.0'});
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  await page.route('**/*', route => {
    const u=new URL(route.request().url());
    if(u.origin!=='https://fixture.test') return route.abort();
    if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'});
    if(!/^\/[\w-]+\.(?:js|html|css)$/.test(u.pathname))return route.abort();
    return route.fulfill({path:path.join(folder,u.pathname.slice(1))});
  });
  await page.goto('https://fixture.test/');
  await page.evaluate(recovering=>{
    const hook=()=>{const all=[];return {addListener:fn=>all.push(fn),emit:(...args)=>all.forEach(fn=>fn(...args))}};
    const onChanged=hook(),onMessage=hook();
    const store=window.saved={settings:{provider:'api',binding:1,target:'ko',consent:true,consentProvider:'api',enabled:false}};
    const models=[{slug:'gpt-6.3-astra',name:'Astra'},{slug:'gpt-5.4-mini',name:'Mini'}];
    if(recovering){
      window.connected=true;
      store.sessionProfile=crypto.randomUUID();
      const model='gemini-flash-latest';
      Object.assign(store.settings,{provider:'gemini',consentProvider:'gemini',model,autoFailures:{[model]:{reason:'paused',count:3}}});
      models.splice(0,models.length,{slug:model,name:'Gemini Flash Latest'});
    }
    window.calls=[];
    const runtime={
      onInstalled:hook(),onStartup:hook(),onMessage,id:'test',getURL:n=>location.origin+'/'+n,getManifest:()=>({version:'0.1.46'}),
      sendMessage:m=>new Promise(resolve=>onMessage.emit(structuredClone(m),{id:'test',url:runtime.getURL('settings.html')},reply=>resolve(structuredClone(reply)))),
      connectNative:()=>{
        const result=hook(),drop=hook();
        return {onMessage:result,onDisconnect:drop,disconnect:()=>drop.emit(),postMessage:m=>{
          const {id,type}=m;
          window.calls.push(type);
          let response={ok:true};
          if(type==='apiTest')response={ok:true,translations:['도시 산책'],requestCount:1};
          if(type==='apiConnect') {window.connected=true; response.models=models;}
          if(type==='models')response=window.connected?{ok:true,models}:{ok:false,error:'signed_out'};
          if(type==='speechInfo') response={ok:true,local:false,api:!!(window.connected && m.profile && m.profile===store.sessionProfile),gemini:!!(window.connected && m.geminiProfile && m.geminiProfile===store.sessionProfile)};
          setTimeout(()=>result.emit({id,...response}),8);
        }};
      }
    };
    const local={get:async()=>structuredClone(store),set:async obj=>{
      const change={};
      for(const [key,newValue] of Object.entries(obj)){
        change[key]={oldValue:store[key],newValue};store[key]=structuredClone(newValue);
      }
      setTimeout(()=>onChanged.emit(structuredClone(change),'local'),0);
    }};
    window.browser={runtime,action:{onClicked:hook(),setBadgeText:async()=>{}},tabs:{},storage:{local,onChanged}};
  },recovering);
  for(const f of ['compatible','update-notes-state','update-history','recommend','role-router','background'])
    await page.addScriptTag({path:path.join(folder,f+'.js')});
  await page.addInitScript(()=>{if(top!==window)window.browser=top.browser});
  await page.evaluate(()=>{const f=document.createElement('iframe');f.src='/settings.html';document.body.append(f)});
  const ui=page.frameLocator('iframe');
  if(recovering){
    await ui.locator('#apiTest:enabled').waitFor();
    await ui.locator('#roleStatus').filter({hasText:'3회'}).waitFor({state:'attached'});
    assert.equal(await ui.locator('#roleModel-caption').isDisabled(),true);
    await ui.locator('#apiTest').click();
    await ui.locator('#roleModel-caption:enabled').waitFor({state:'attached'});
    await ui.locator('#roleModel-speech:enabled').waitFor({state:'attached'});
    await ui.locator('#roleModes button').nth(1).click();
    assert.match(await ui.locator('#roleModel-speech option:checked').textContent(),/Google Gemini API · gemini-flash-latest/);
    assert.match(await ui.locator('#roleModel-caption option:checked').textContent(),/gemini-flash-latest/);
    assert.equal(await ui.locator('#roleApply').isEnabled(),false);
    assert.equal(await page.evaluate(()=>Boolean(saved.settings.rolePlan)),false);
    assert.equal(await page.evaluate(()=>calls.filter(t=>t==='apiTest').length),1);
    assert.equal(await page.evaluate(()=>calls.some(t=>t==='speech'||t==='translate')||saved.settings.enabled),false);
    assert.deepEqual(errors,[]);
    return;
  }
  const key=ui.locator('#key');
  await key.fill('mock-connection-credential-not-valid');
  await ui.locator('#useKey').click();
  const mode=ui.locator('#roleModes button').nth(2);
  await page.waitForFunction(()=>window.connected);
  await ui.locator('#roleModel-speech:enabled').waitFor();
  assert.ok(await ui.locator('#releaseHistory .tl-release').count()>=21);
  assert.deepEqual(errors,[]);
  assert.equal(await mode.isEnabled(),true);
  await mode.click();
  assert.equal(await ui.locator('#roleModel-speech').isEnabled(),true);
  assert.match(await ui.locator('#roleModel-speech option:checked').textContent(),/astra/i);
  assert.equal(await ui.locator('#roleApply').isEnabled(),false);
  assert.equal(await page.evaluate(()=>Boolean(saved.settings.rolePlan||saved.settings.enabled)),false);
  assert.equal(await page.evaluate(()=>calls.some(t=>['speech','translate','apiTest'].includes(t))),false);
});
