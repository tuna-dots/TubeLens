// SPDX-License-Identifier: GPL-3.0-only
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');
const source = name => fs.readFileSync(path.join(__dirname,'../Web',name),'utf8');
const settings = {enabled:true,consent:true,captions:true,comments:true,chat:true,dual:true,target:'ko',
  model:'example',connection:'session',provider:'chatgpt',consentProvider:'chatgpt',consentID:'chatgpt-consent'};
const watch = 'https://m.youtube.com/watch?v=example';
function bridge(){
  const requests = [];
  let value = {...settings}, changed, dispatch;
  const browser = {storage:{onChanged:{addListener:f=>changed=f},local:{
    get:async()=>({settings:value}),set:async v=>{value=v.settings;changed(v,'local');}
  }},runtime:{id:'test-id',onMessage:{addListener:f=>dispatch=f},sendNativeMessage:async(host,m)=>{
    requests.push(m);
    return {ok:true,translations:m.texts.map(t=>'T '+t),unrelated:'ignored'};
  }}};
  vm.runInNewContext(source('background.js'),{URL,browser});
  const call = (msg={},sender={})=>new Promise(resolve=>dispatch({
    type:'translate',kind:'title',target:'ko',texts:['hello'],provider:settings.provider,
    connection:settings.connection,model:settings.model,consentID:settings.consentID,...msg
  },{id:'test-id',url:watch,frameId:0,tab:{url:watch},...sender},resolve));
  return {call,requests,browser,update:v=>browser.storage.local.set({settings:{...value,...v}})};
}
test('only approved YouTube messages cross the native boundary',async()=>{
  const {call,requests,update,browser}=bridge();
  assert.deepEqual(JSON.parse(JSON.stringify(await call())),{ok:true,translations:['T hello']});
  assert.equal(requests[0].model,'example');
  assert.equal(requests[0].connection,'session');
  assert.equal(requests[0].provider,'chatgpt');
  for(const bad of [{type:'models'},{kind:'settings'},{texts:Array(13).fill('text')},{texts:['a','b']},
     {kind:'chat'},{target:'en'},{model:'unexpected'},{connection:'fake'},{texts:['a'.repeat(6001)]}])assert.equal((await call(bad)).ok,false);
  for(const bad of [{frameId:2},{id:'bad'},{tab:{incognito:true}},{tab:{url:'https://www.youtube.com/consent'}},
    {url:'https://m.youtube.com.example.org/watch?v=test'},{url:'https://accounts.google.com/login'}])
      assert.equal((await call({},bad)).ok,false);
  assert.equal(requests.length,1);
  assert.equal((await call({kind:'chat'},{frameId:4,url:'https://www.youtube.com/live_chat?v=example'})).ok,true);
  await update({enabled:false});
  assert.equal((await call({kind:'captions'})).ok,false);
  assert.equal((await call({kind:'description'})).ok,true);
  await update({consent:false});
  assert.equal((await call()).ok,false);
  await update({consent:true});
  browser.runtime.sendNativeMessage=async()=>{await update({consent:false});return {ok:true,translations:['late']};};
  assert.equal((await call()).ok,false);
  await update({consent:true});
  browser.runtime.sendNativeMessage=async()=>({error:'signed_out'});
  assert.equal((await call()).ok,false);
  assert.equal((await browser.storage.local.get()).settings.connection,'');
});
test('provider changes reject old consent, models, credentials and queued requests', async()=>{
  const {call,requests,update,browser}=bridge();
  const send=browser.runtime.sendNativeMessage;
  browser.runtime.sendNativeMessage=async(...args)=>({...await send(...args),key:'sk-fake-test-key'});
  let approved = settings;
  for (const provider of ['api','anthropic','gemini','xai','openrouter','chatgpt']) {
    const queued = approved;
    await update({provider});
    assert.equal((await call({...queued})).ok,false);
    approved = {provider, consentProvider:provider, consentID:provider+'-fresh',
      connection:provider === 'chatgpt' ? 'session' : provider+'-paired', model:provider+'-model'};
    await update({...approved,enabled:false});
    const count = requests.length;
    assert.equal((await call({...queued})).ok,false);
    assert.equal((await call({...approved, kind:'captions'})).ok,false);
    assert.equal(requests.length,count);
    const reply = await call({...approved,key:'sk-fake-test-key'});
    assert.equal(requests.at(-1).provider,provider);
    assert.equal(requests.at(-1).connection,approved.connection);
    assert.equal(requests.at(-1).model,approved.model);
    assert.equal(requests.at(-1).key,undefined);
    assert.deepEqual(Object.keys(reply).sort(),['ok','translations']);
  }
  await update({provider:'unknown',consentProvider:'unknown'});
  assert.equal((await call({...approved,provider:'unknown'})).ok,false);
  await update({provider:'chatgpt',consentProvider:'',consentID:''});
  assert.equal((await call({consentID:''})).ok,false);
});
test('all 17 popup languages contain the same translations as English',()=>{
  const {targets,messages}=JSON.parse(source('locale.json'));
  assert.equal(Object.keys(targets).length,17);
  assert.deepEqual(Object.keys(targets).sort(),Object.keys(messages).sort());
  for (const language of Object.values(messages)) {
    assert.deepEqual(Object.keys(language).sort(),Object.keys(messages.en).sort());
    assert.ok(Object.values(language).every(value=>typeof value==='string' && value.trim()));
  }
});
test('the popup uses the device language and reloads models only after consent',async()=>{
  const {messages,targets}=JSON.parse(source('locale.json'));
  for(const [language,expected,direction] of [['ar-SA','ar','rtl'],['zh-TW','zh-Hant','ltr']]){
    class Element {
      constructor(){this.children=[];this.dataset={};}
      append(child){this.children.push(child);}
      replaceChildren(...children){this.children=children;}
      setAttribute(){}
    }
    const elements=new Map();
    const element=id=>{
      if(!elements.has(id)) elements.set(id,new Element());
      return elements.get(id);
    };
    const document={documentElement:{},getElementById:element,querySelector:element,createElement:()=>new Element()};
    const modelRequests=[];
    const legacy = expected === 'ar';
    let stored=legacy ? {settings:{provider:'chatgpt', consent:true, enabled:true, connection:'legacy', model:'old'}} : {};
    const browser={storage:{local:{
      get:async()=>stored,set:async value=>{stored=value;}
    }},runtime:{sendNativeMessage:async(_,message)=>{
      modelRequests.push(message);
      return {ok:true,provider:message.provider,connection:message.provider+'-session',models:[{name:'Fixture',slug:message.provider+'-model'}]};
    }}};
    const openPopup = () => vm.runInNewContext(source('popup.js'),{
      document,browser,crypto:webcrypto,navigator:{languages:[language]},
      Option:class { constructor(name,value){Object.assign(this,{name,value});} },
      fetch:async()=>({ok:true,json:async()=>({messages,targets})})
    });
    await openPopup();
    assert.equal(document.documentElement.lang,expected);
    assert.equal(document.documentElement.dir,direction);
    assert.equal(element('notice').textContent,legacy ? messages[expected].chatNotice : '');
    if (legacy) {
      assert.equal(stored.settings.consent,false);
      assert.equal(stored.settings.enabled,false);
      assert.equal(stored.settings.model,'');
    } else {
      assert.equal(element('link').disabled,true);
    }
    assert.equal(modelRequests.length,0);
    await element('provider').onchange({target:{value:'api'}});
    assert.equal(element('notice').textContent,messages[expected].apiNotice);
    assert.equal(stored.settings.consent,false);
    assert.equal(modelRequests.length,0);
    await element('link').onclick();
    assert.equal(modelRequests[0].provider,'api');
    assert.equal(stored.settings.consent,true);
    assert.equal(stored.settings.enabled,false);
    assert.equal(element('autoState').textContent,messages[expected].autoOff);
    assert.equal(element('captions').disabled,true);
    assert.equal(element('allowAutoCaptions').checked,false);
    assert.equal(element('captionLanguage').children.length,18);
    assert.deepEqual(Array.from(stored.settings.captionPriority),[]);
    element('enabled').checked=true;
    await element('enabled').onchange();
    assert.equal(element('autoState').textContent,messages[expected].autoOn);
    assert.equal(element('comments').disabled,false);
    for (const code of ['ja','en','zh-Hant']) {
      element('captionLanguage').value=code;
      element('captionLanguage').onchange();
      await element('captionAdd').onclick();
    }
    assert.deepEqual(Array.from(stored.settings.captionPriority),['ja','en','zh-Hant']);
    assert.equal(element('captionLanguage').children.length,15);
    const priorityAction = (index,action) => element('captionPriorityList').children[index].children[0].children[action];
    assert.equal(priorityAction(0,1).disabled,true);
    assert.equal(priorityAction(2,2).disabled,true);
    await priorityAction(2,1).onclick();
    await priorityAction(0,3).onclick();
    assert.deepEqual(Array.from(stored.settings.captionPriority),['zh-Hant','en']);
    assert.equal(stored.settings.target,expected);
    element('target').value='ja';
    await element('target').onchange();
    assert.deepEqual(Array.from(stored.settings.captionPriority),['zh-Hant','en']);
    element('allowAutoCaptions').checked=true;
    await element('allowAutoCaptions').onchange();
    assert.equal(stored.settings.allowAutoCaptions,true);

    const previousModelCalls = modelRequests.length;
    stored.settings.captionPriority.push('bogus','zh-Hant',3);
    await openPopup();
    assert.equal(modelRequests.length,previousModelCalls + 1);
    assert.deepEqual(Array.from(stored.settings.captionPriority),['zh-Hant','en']);
    assert.equal(element('allowAutoCaptions').checked,true);
    assert.equal(element('target').value,'ja');
    await element('captionReset').onclick();
    assert.deepEqual(Array.from(stored.settings.captionPriority),[]);
    assert.equal(element('captionLanguage').children.length,18);
    assert.equal(element('allowAutoCaptions').checked,true);
    const oldID = stored.settings.consentID;
    await element('provider').onchange({target:{value:'openrouter'}});
    assert.equal(element('notice').textContent,messages[expected].personalNotice.replace('%s','OpenRouter')+' '+messages[expected].routerNotice);
    assert.equal(stored.settings.enabled,false);
    assert.equal(stored.settings.consent,false);
    assert.equal(stored.settings.model,'');
    assert.equal(modelRequests.length,previousModelCalls + 1);
    await element('link').onclick();
    assert.equal(modelRequests.at(-1).provider,'openrouter');
    assert.equal(stored.settings.model,'openrouter-model');
    assert.notEqual(stored.settings.consentID,oldID);
    await element('withdraw').onclick();
    assert.equal(stored.settings.enabled,false);
    assert.equal(stored.settings.consent,false);
    assert.equal(stored.settings.connection,'');
  }
});
test('manifest keeps Safari access within the two YouTube hosts',()=>{
  const manifest=JSON.parse(source('manifest.json'));
  assert.deepEqual(manifest.permissions,['storage','nativeMessaging']);
  assert.equal(manifest.background.persistent,false);
  assert.equal(manifest.content_scripts[0].world,'MAIN');
  assert.equal(manifest.content_scripts[1].world,'ISOLATED');
  for(const script of manifest.content_scripts){
    assert.deepEqual(script.matches,['https://www.youtube.com/*','https://m.youtube.com/*']);
    for(const h of ['www','m']) for(const p of ['login','accounts','logout','signin','consent'])
      assert.ok(script.exclude_matches.includes('https://'+h+'.youtube.com/'+p+'*'));
    for(const file of script.js)new vm.Script(source(file));
  }
});
if(process.env.TL_WEBKIT){
  const {webkit} = require('playwright');
  let browser;
  test.before(async()=>{browser=await webkit.launch({headless:true});});
  test.after(async()=>{await browser?.close();});
  for(const [width,height] of [[320,640],[390,844],[820,1180],[1440,900]]){
    test('WebKit popup, consent, captions, controls and comments '+width, {timeout:25000},async()=>{
      const context=await browser.newContext({viewport:{width,height},locale:'en-US',isMobile:width<1000,hasTouch:width<1000});
      const page=await context.newPage();
      const errors=[];
      page.on('pageerror',error=>errors.push(String(error)));
      page.setDefaultTimeout(4200);
      try {
        await context.route('**/*',async route=>{
          const u=new URL(route.request().url());
          if(u.host==='fixture.invalid'){
            const file=u.pathname.slice(1);
            if(!['popup.html','popup.css','popup.js','locale.json'].includes(file))return route.abort();
            return route.fulfill({contentType:{html:'text/html',css:'text/css',js:'application/javascript',json:'application/json'}[file.split('.')[1]],body:source(file)});
          }
          if(!['m.youtube.com','www.youtube.com'].includes(u.host))return route.abort();
          if(u.pathname==='/watch')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0} #movie_player{position:relative;width:100%;height:180px} ytm-watch-metadata,ytm-comment-renderer{display:block} h1{font-size:18px}</style><div id="movie_player"><video playsinline></video><div class="ytp-caption-window-container">CC</div></div><ytm-watch-metadata><h1>Title</h1><div class="description-text">Description</div></ytm-watch-metadata><ytm-comment-renderer><span class="comment-text">Comment</span></ytm-comment-renderer><yt-live-chat-text-message-renderer><span id="message">Chat</span></yt-live-chat-text-message-renderer>'});
          if(u.pathname==='/api/timedtext')return route.fulfill({json:{events:[{tStartMs:0,dDurationMs:6000,segs:[{utf8:u.searchParams.has('kind')?'ASR':'Caption'}]}]}});
          return route.abort();
        });
        await page.addInitScript(s=>{
          window.stored=null;window.calls=[];window.nativeCalls=[];
          window.browser={storage:{local:{get:async()=>({settings:location.host==='fixture.invalid'?window.stored:s}),
            set:async v=>{window.stored=v.settings;}},onChanged:{addListener:f=>{window.changeSettings=f;}}},
            runtime:{sendNativeMessage:async(_,message)=>{
                window.nativeCalls.push(message);
                return {ok:true,provider:message.provider,connection:message.provider==='api'?'api-paired':'paired',models:[{slug:'x',name:'Demo'}]};
              },
              sendMessage:async m=>{window.calls.push(m);return {ok:true,translations:m.texts.map(t=>'T '+t)};}}};
        },settings);
        await page.goto('https://fixture.invalid/popup.html');
        await page.selectOption('#provider','chatgpt');
        await page.click('#link');
        await page.waitForSelector('fieldset:enabled');
        assert.equal(await page.locator('#target option').count(),17);
        assert.equal(await page.isChecked('#enabled'),false);
        await page.check('#enabled');
        await page.check('#comments');
        assert.equal(await page.evaluate(()=>stored.comments && stored.enabled && stored.consent),true);
        await page.selectOption('#provider','api');
        assert.equal(await page.evaluate(()=>stored.consent||stored.enabled||!!stored.connection),false);
        assert.equal(await page.evaluate(()=>nativeCalls.length),1);
        await page.click('#link');
        await page.waitForSelector('fieldset:enabled');
        assert.equal(await page.evaluate(()=>stored.provider==='api' && stored.connection==='api-paired' && stored.consent),true);
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
        await page.click('#withdraw');
        assert.equal(await page.evaluate(()=>stored.consent||stored.enabled||!!stored.connection),false);
        await page.goto(width>=1000?watch.replace('//m.','//www.'):watch);
        await page.addStyleTag({content:source('content.css')});
        for(const js of ['capture.js','track.js','content.js'])await page.addScriptTag({content:source(js)});
        await page.getByText('T Comment',{exact:true}).waitFor();
        await page.getByRole('button',{name:'Translate title'}).click();
        await page.getByText('T Title',{exact:true}).waitFor();
        await page.getByRole('button',{name:'Translate description'}).click();
        await page.getByText('T Description',{exact:true}).waitFor();
        await page.evaluate(async()=>{
          for(const q of ['&kind=asr',''])await (await fetch('/api/timedtext?v=example&lang=ja'+q)).text();
        });
        await page.getByText('T Caption',{exact:true}).waitFor();
        assert.equal(await page.locator('.tubelens-pc-caption .tubelens-pc-original').count(),0);
        assert.equal(await page.evaluate(()=>calls.some(m=>m.texts.includes('ASR'))),false);
        assert.equal(await page.locator('.ytp-caption-window-container').isVisible(),false);
        await page.evaluate(()=>{history.pushState({},'', '/live_chat?v=example');document.dispatchEvent(new Event('yt-navigate-finish'));});
        await page.getByText('T Chat',{exact:true}).waitFor();
        await page.evaluate(()=>changeSettings({settings:{newValue:{consent:false}}},'local'));
        await page.locator('.tubelens-pc-result').first().waitFor({state:'detached'});
        assert.deepEqual(errors,[]);
      } finally {await context.close();}
    });
  }
}
