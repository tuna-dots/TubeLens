// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const [html, locales, compatible, script] = await Promise.all(['settings.html', 'locales.js', 'compatible.js', 'settings.js'].map(
  file => readFile(new URL('../extension/' + file, import.meta.url), 'utf8')));
const strings = vm.runInNewContext(locales + '\nclientStrings');
const modelList = {ok: true, models: [{name: 'Fixture', slug: 'fixture'}]};

async function panel({settings, apiUsage, language = 'en', userAgent = '', respond} = {}) {
  const elements = new Map();
  const messages = [];
  const saves = [];
  function createElement(tagName) {
    return {
      tagName, checked: false, disabled: false, hidden: false, value: '', textContent: '',
      dataset: {}, children: [],
      get lastElementChild() { return this.children.at(-1); },
      add(child) { this.append(child); },
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) {
        this.children = children;
        if (this.tagName === 'select') this.value = children[0]?.value ?? '';
      },
      querySelectorAll() {
        return this.children.flatMap(node => node.tagName === 'button' ? [node] : node.querySelectorAll());
      },
      setAttribute(name, value) { this[name] = value; },
      removeAttribute(name) { delete this[name]; },
    };
  }
  const document = {
    documentElement: {},
    createElement,
    getElementById(id) {
      assert.ok(html.includes(`id="${id}"`), `Unknown settings element ${id}`);
      if (!elements.has(id)) elements.set(id, createElement(html.match(new RegExp(`<(\\w+)[^>]* id="${id}"`))[1]));
      return elements.get(id);
    },
    querySelectorAll(selector) {
      assert.equal(selector, '[data-key]');
      return Array.from(html.matchAll(/<[^>]+data-key="([^"]+)"[^>]*>/g), ([tag, key]) => {
        const id = tag.match(/ id="([^"]+)"/)?.[1];
        const node = id ? this.getElementById(id) : {};
        node.dataset = {key};
        return node;
      });
    },
  };
  let stored={enabled:false,...settings};
  let storageListener;
  const chrome = {
    storage: {local: {
      get: async () => ({settings:structuredClone(stored),apiUsage:structuredClone(apiUsage)}),
      set: async value => { saves.push(structuredClone(value)); },
    }, onChanged: {addListener: listener => { storageListener=listener; }}},
    runtime: {getManifest: () => ({version: '0.1.4'}), sendMessage: async message => {
      messages.push(structuredClone(message));
      if (message.type === 'saveSettings'){
        const custom=Object.hasOwn(message.patch,'translationPrompt')?respond?.(message):null;
        if(custom)return custom;
        const oldValue=stored;
        stored={...stored,...message.patch};
        if(message.patch.consent)stored.consentProvider=message.provider;
        saves.push({settings:structuredClone(stored)});
        storageListener({settings:{oldValue,newValue:stored}},'local');
        return {ok:true};
      }
      if (message.type==='logout'||message.type==='switchProvider'){
        const oldValue=stored;
        const custom=respond?.(message);
        stored=custom?.settings??{...stored,provider:message.choice??message.provider,binding:message.binding+1,
          consent:false,consentProvider:null,enabled:false,model:''};
        saves.push({settings:structuredClone(stored)});
        storageListener({settings:{oldValue,newValue:stored}},'local');
        return custom??{ok:true,settings:structuredClone(stored)};
      }
      const custom = respond?.(message);
      if(custom) return custom;
      if(message.type==='updateInfo')return {ok:true,state:'unconfigured'};
      if(message.type==='protectionStatus')return {ok:true,protections:[]};
      return modelList;
    }},
  };
  const context = {
    chrome, URL, document, navigator: {languages: [language], userAgent},
    Option: class { constructor(text, value) { Object.assign(this, {text, value}); } },
  };
  vm.runInNewContext(locales + '\n' + compatible + '\n' + script, context);
  await new Promise(resolve => setImmediate(resolve));
  const element = id => document.getElementById(id);
  return {
    element, messages, saves, document,
    protectionChanged:async()=>{
      storageListener({protectionChanged:{newValue:1}},'local');
      await new Promise(resolve=>setImmediate(resolve));
    },
    change: async (id, key, value) => {
      element(id)[key] = value;
      await element(id).onchange();
    },
    click: id => element(id).onclick(),
    updateSettings: patch => {
      const oldValue=stored;
      stored={...stored,...patch};
      storageListener({settings:{oldValue,newValue:stored}},'local');
    },
  };
}

test('account protection distinguishes a refusal from an account warning and resumes only the selected scope', async () => {
  const refusal={scope:'refusal-scope',provider:'api',level:'normal',
    events:[{at:Date.now(),error:'refusal',model:'fixture',retries:0}]};
  const warning={scope:'warning-scope',provider:'chatgpt',level:'emergency',reason:'account_warning',
    events:[{at:Date.now(),error:'account_warning',model:'fixture',retries:0}]};
  let protections=[refusal,warning];
  const {element,messages}=await panel({respond:message=>{
    if(message.type==='protectionStatus')return {ok:true,protections};
    if(message.type==='protectionResume'){
      protections=[refusal,{...warning,level:'normal'}];
      return {ok:true};
    }
  }});
  const [normal,emergency]=element('protectionRows').children;
  assert.equal(normal.dataset.level,'normal');
  assert.match(normal.children[1].textContent,/Model declined this translation/);
  assert.equal(normal.children.some(node=>node.tagName==='button'),false);
  assert.equal(emergency.dataset.level,'emergency');
  assert.match(emergency.children[1].textContent,/Provider sent an account warning/);
  assert.match(emergency.children[2].textContent,/provider’s guidance before resuming/);
  await emergency.children[3].onclick();
  assert.deepEqual(messages.find(message=>message.type==='protectionResume'),{
    type:'protectionResume',scope:'warning-scope',
  });
  assert.equal(element('protectionRows').children[1].dataset.level,'normal');
});

test('deleting account diagnostic records leaves the pause visible and available for manual resume', async () => {
  let events=[{at:Date.now(),error:'policy',model:'fixture',retries:0}];
  const {element,click,messages}=await panel({language:'ko',respond:message=>{
    if(message.type==='protectionStatus')return {ok:true,protections:[
      {scope:'paused-scope',provider:'gemini',level:'paused',reason:'policy',events},
    ]};
    if(message.type==='protectionClear'){
      events=[];
      return {ok:true};
    }
  }});
  assert.equal(element('protectionClear').hidden,false);
  await click('protectionClear');
  assert.deepEqual(messages.find(message=>message.type==='protectionClear'),{type:'protectionClear'});
  assert.equal(element('protectionClear').hidden,true);
  const [paused]=element('protectionRows').children;
  assert.equal(paused.dataset.level,'paused');
  assert.match(paused.children[1].textContent,/제공업체 정책/);
  assert.equal(paused.children.at(-1).disabled,false);
  assert.equal(element('protectionFeedback').textContent,'진단 기록을 삭제했습니다.');
});

test('automatic translation is a described switch with localized status and help in every UI language', async () => {
  assert.match(html, /<input id="enabled" type="checkbox" role="switch" aria-describedby="autoHint" disabled>/);
  assert.match(html, /<span id="autoStatus" role="status" aria-atomic="true">/);
  assert.equal(Object.keys(strings).length, 17);
  for (const [language, ui] of Object.entries(strings)) {
    for (const key of ['autoTitle', 'autoOn', 'autoOff', 'autoPaused', 'autoHint', 'autoConnect','providerCost','routerPrivacy','getKey','switchHint','updatesTitle','autoInstall','updateHint','applyUpdate',
      'releaseDownloads','updateIdle','updateAvailable','updateRestart','updateManual','updateBusy','updateFailure','updateLastChecked',
      'captionPriorityTitle','captionPriorityHint','captionAutomatic','captionLanguage','captionAdd','captionReset','captionUp','captionDown',
      'captionRemove','captionSameLanguage','captionAutoLabel','captionAutoHint','dual','displayOrder','translationFirst','originalFirst',
      'models_unverified','key_rejected','permission','sample_changed','busy','bad_request','paused','modelUnavailable','apiTitleNotice','usageHeading','usageUnknown',
      'settingsTab','promptTab','promptLabel','promptHint','promptExample','promptWarning','promptSave','promptReset',
      'promptSaved','promptOff','promptFailed']) {
      assert.ok(ui[key]?.trim(), `${language} ${key}`);
    }
    const {element, document} = await panel({language});
    assert.equal(document.documentElement.lang, language);
    assert.equal(document.documentElement.dir, language === 'ar' ? 'rtl' : 'ltr');
    assert.equal(element('autoStatus').textContent, ui.autoOff);
    assert.equal(element('autoConnect').textContent, ui.autoConnect);
  }
});

test('video and chat delays and creator caption preference have localized labels and descriptions', async () => {
  assert.match(html, /<input id="delayVideo" type="checkbox" role="switch" aria-describedby="delayVideoHint" disabled>/);
  assert.match(html, /<input id="delayChat" type="checkbox" role="switch" aria-describedby="delayChatHint" disabled>/);
  assert.match(html, /<input id="preferCreatorCaptions" type="checkbox" role="switch" aria-describedby="preferCreatorCaptionsHint" disabled>/);
  const ids = ['delayVideoLabel', 'delayVideoHint', 'delayChatLabel', 'delayChatHint',
    'preferCreatorCaptionsLabel', 'preferCreatorCaptionsHint'];
  const english = await panel();
  for (const language of Object.keys(strings)) {
    const {element} = language === 'en' ? english : await panel({language});
    for (const id of ids) {
      assert.ok(element(id).textContent?.trim(), language + ' ' + id);
      if (language !== 'en') assert.notEqual(element(id).textContent, english.element(id).textContent);
    }
  }
});

test('chat delay follows the video delay switch and retains its saved preference', async () => {
  const {element, change, saves, updateSettings} = await panel();
  assert.equal(element('delayVideo').checked, false);
  assert.equal(element('delayVideo').disabled, false);
  assert.equal(element('delayChat').checked, false);
  assert.equal(element('delayChat').disabled, true);
  await change('delayChat', 'checked', true);
  assert.equal(saves.length, 0);

  await change('delayVideo', 'checked', true);
  assert.equal(saves.at(-1).settings.delayVideo, true);
  assert.equal(element('delayChat').disabled, false);
  await change('delayChat', 'checked', true);
  assert.equal(saves.at(-1).settings.delayChat, true);

  await change('delayVideo', 'checked', false);
  assert.equal(saves.at(-1).settings.delayVideo, false);
  assert.equal(saves.at(-1).settings.delayChat, true);
  assert.equal(element('delayChat').disabled, true);
  assert.equal(element('delayChat').checked, true);

  updateSettings({delayVideo: true});
  assert.equal(element('delayChat').disabled, false);
  assert.equal(element('delayChat').checked, true);
});

test('creator caption preference defaults to on and preserves an explicit opt-out', async () => {
  const {element, change, saves} = await panel();
  assert.equal(element('preferCreatorCaptions').checked, true);
  assert.equal(element('preferCreatorCaptions').disabled, false);
  await change('preferCreatorCaptions', 'checked', false);
  assert.equal(saves.at(-1).settings.preferCreatorCaptions, false);

  const restored = await panel({settings:{preferCreatorCaptions:false}});
  assert.equal(restored.element('preferCreatorCaptions').checked, false);
  await restored.change('preferCreatorCaptions', 'checked', true);
  assert.equal(restored.saves.at(-1).settings.preferCreatorCaptions, true);
});

test('the translation prompt tab preserves an unsaved draft through provider and settings changes', async () => {
  const {element,click,messages,updateSettings}=await panel({settings:{translationPrompt:'Use simple terms.'}});
  await click('promptTab');
  assert.equal(element('settingsPanel').hidden,true);
  assert.equal(element('promptTab')['aria-selected'],'true');
  assert.equal(element('promptPanel').hidden,false);
  const field=element('translationPrompt');
  assert.equal(field.value,'Use simple terms.');
  field.value='  Keep product names.\nUse a casual tone.  ';
  field.oninput();
  await click('settingsTab');
  updateSettings({provider:'gemini',binding:1,translationPrompt:'Use a formal tone.'});
  await click('promptTab');
  assert.equal(field.value,'  Keep product names.\nUse a casual tone.  ');
  assert.equal(messages.some(message=>message.type==='saveSettings'),false);
  await click('savePrompt');
  assert.equal(field.value,'Keep product names.\nUse a casual tone.');
  assert.deepEqual(messages.at(-1),{type:'saveSettings',provider:'gemini',binding:1,patch:{translationPrompt:field.value}});
  assert.equal(element('promptStatus').textContent,strings.en.promptSaved);
  assert.equal(element('savePrompt').disabled,true);
  await click('resetPrompt');
  assert.deepEqual(messages.at(-1).patch,{translationPrompt:''});
  assert.equal(field.value,'');
  assert.equal(element('promptStatus').textContent,strings.en.promptOff);
});

test('translation prompt counts UTF-16 units and keeps the draft when a scoped save fails', async () => {
  let failed=true;
  const {element,click,messages,updateSettings}=await panel({settings:{translationPrompt:'Formal tone.'},
    respond:msg=>msg.type==='saveSettings'&&failed?{ok:false,error:'scope'}:null});
  const field=element('translationPrompt'), save=element('savePrompt');
  field.value='🙂'.repeat(500)+'a';
  field.oninput();
  assert.equal(element('promptCount').textContent,'1001 / 1000');
  assert.equal(save.disabled,true);
  await click('savePrompt');
  assert.equal(messages.some(message=>message.type==='saveSettings'),false);
  field.value=field.value.slice(0,-1);
  field.oninput();
  assert.equal(save.disabled,false);
  await click('savePrompt');
  assert.equal(field.value.length,1000);
  assert.equal(element('promptStatus').textContent,strings.en.promptFailed);
  assert.equal(save.disabled,false);
  failed=false;
  await click('savePrompt');
  assert.equal(messages.at(-1).patch.translationPrompt.length,1000);
  updateSettings({translationPrompt:'New saved setting.'});
  assert.equal(field.value,'New saved setting.');
  field.value='   ';
  field.oninput();
  await click('savePrompt');
  assert.equal(messages.at(-1).patch.translationPrompt,'');
  assert.equal(field.value,'');
});

test('the display order is saved independently of bilingual visibility and follows external settings changes', async () => {
  const {element, change, saves, updateSettings} = await panel();
  assert.equal(element('displayOrder').value, 'translation-first');
  await change('displayOrder', 'value', 'original-first');
  assert.equal(saves.at(-1).settings.displayOrder, 'original-first');
  await change('dual', 'checked', false);
  assert.equal(element('displayOrder').disabled, true);
  assert.equal(saves.at(-1).settings.displayOrder, 'original-first');
  updateSettings({dual: true, displayOrder: 'translation-first'});
  assert.equal(element('displayOrder').disabled, false);
  assert.equal(element('displayOrder').value, 'translation-first');
  const restored = await panel({settings: {displayOrder: 'original-first'}});
  assert.equal(restored.element('displayOrder').value, 'original-first');
});

test('caption source preference adds, moves, removes and resets languages independently from target', async () => {
  const {element,change,click,saves}=await panel({settings:{target:'ko'}});
  const rows=()=>element('captionPriority').children;
  const add=async code=>{
    element('captionLanguage').value=code;
    await click('captionAdd');
  };
  assert.equal(element('captionAutomatic').hidden,false);
  assert.equal(element('allowAutoCaptions').checked,false);
  await add('ja');
  await add('ko');
  assert.equal(element('captionLanguage').children.some(option=>option.value==='ko'),false);
  await add('ko');
  assert.equal(saves.length,2);
  assert.equal(rows().length,2);
  assert.equal(rows()[0].querySelectorAll('button')[0].disabled,true);
  const up=rows()[1].querySelectorAll('button')[0];
  assert.equal(up['aria-label'],'Move 한국어 up');
  await up.onclick();
  assert.deepEqual(saves.at(-1).settings.captionPriority,['ko','ja']);
  await rows()[1].querySelectorAll('button')[2].onclick();
  assert.deepEqual(saves.at(-1).settings.captionPriority,['ko']);
  await change('allowAutoCaptions','checked',true);
  assert.equal(saves.at(-1).settings.allowAutoCaptions,true);
  assert.equal(saves.at(-1).settings.target,'ko');
  await click('captionReset');
  assert.deepEqual(saves.at(-1).settings.captionPriority,[]);
  assert.equal(element('captionAutomatic').hidden,false);
  assert.equal(element('allowAutoCaptions').checked,true);
});

test('stored caption preferences are sanitized and reflect live changes for the same provider', async () => {
  const {element,updateSettings}=await panel({settings:{
    target:'fr',captionPriority:['ja','ja','zh-Hant','zh','invalid',null],allowAutoCaptions:'true',
  }});
  const names=()=>Array.from(element('captionPriority').children,row=>row.children[0].children[0].textContent);
  assert.deepEqual(names(),['日本語','繁體中文']);
  assert.equal(element('allowAutoCaptions').checked,false);
  updateSettings({captionPriority:['id','de'],allowAutoCaptions:true});
  assert.deepEqual(names(),['Bahasa Indonesia','Deutsch']);
  assert.equal(element('allowAutoCaptions').checked,true);
  assert.equal(element('target').value,'fr');
});

test('connection and selected items leave the master off until explicitly enabled', async () => {
  const {element, change, click, saves} = await panel();
  assert.equal(element('enabled').disabled, true);
  assert.equal(element('autoConnect').hidden, false);
  await change('comments', 'checked', true);
  assert.equal(saves.at(-1).settings.enabled, false);
  await change('consent', 'checked', true);
  await click('login');
  assert.equal(element('enabled').disabled, false);
  assert.equal(element('autoConnect').hidden, true);
  assert.equal(element('comments').checked, true);
  assert.equal(element('autoStatus').textContent, strings.en.autoOff);
  assert.equal(saves.at(-1).settings.enabled, false);
  await change('enabled', 'checked', true);
  assert.equal(element('autoStatus').textContent, strings.en.autoOn);
  assert.equal(saves.at(-1).settings.enabled, true);
  await change('enabled', 'checked', false);
  assert.equal(element('autoStatus').textContent, strings.en.autoOff);
  assert.equal(saves.at(-1).settings.comments, true);
});

test('an existing master preference is paused while disconnected and can be turned off', async () => {
  const {element, change, saves} = await panel({
    settings: {enabled: true, consent: true, captions: false, comments: true, model: 'fixture'},
    respond: () => ({ok: false, error: 'signed_out'}),
  });
  assert.equal(element('enabled').checked, true);
  assert.equal(element('enabled').disabled, false);
  assert.equal(element('autoStatus').textContent, strings.en.autoPaused);
  await change('enabled', 'checked', false);
  assert.equal(element('enabled').disabled, true);
  assert.equal(element('autoStatus').textContent, strings.en.autoOff);
  assert.equal(saves.at(-1).settings.comments, true);
});

test('API quota errors clear the key field and logout clears consent, model and master', async () => {
  let limit = true;
  const {element, change, click, messages, saves} = await panel({
    settings: {provider: 'api'},
    respond: message => message.type === 'apiConnect' && limit ? {ok: false, error: 'quota'} : undefined,
  });
  const key = 'fixture-only-key';
  const enterKey = () => {
    element('key').value = key;
    element('key').oninput();
    assert.equal(element('useKey').disabled, false);
  };
  await change('consent', 'checked', true);
  enterKey();
  await click('useKey');
  assert.deepEqual(messages.at(-1), {type: 'apiConnect', provider:'api', binding:0, key});
  assert.equal(element('status').textContent, strings.en.quota);
  assert.equal(element('key').value, '');
  assert.equal(element('enabled').disabled, true);
  limit = false;
  enterKey();
  await click('useKey');
  await change('enabled', 'checked', true);
  await click('logout');
  assert.deepEqual(messages.at(-1), {type: 'logout',provider:'api',binding:0});
  const {enabled, consent, model} = saves.at(-1).settings;
  assert.deepEqual({enabled, consent, model}, {enabled: false, consent: false, model: ''});
  assert.equal(element('key').value, '');
  assert.equal(element('autoStatus').textContent, strings.en.autoOff);
  assert.ok(!JSON.stringify(saves).includes(key));
});

test('new API services require fresh consent and explicit model selection',async()=>{
  const {element,change,click,messages}=await panel({language:'ko'});
  await change('provider','value','openrouter');
  assert.equal(element('routing').hidden,false);
  assert.match(element('consentText').textContent,/OpenRouter/);
  assert.equal(element('consent').checked,false);
  await change('consent','checked',true);
  element('key').value='sk-or-fixture-only-key';
  await click('useKey');
  assert.equal(element('model').disabled,false);
  assert.equal(element('model').value,'');
  assert.equal(element('enabled').disabled,true);
  await change('model','value','fixture');
  assert.equal(element('enabled').disabled,false);
  await change('provider','value','gemini');
  assert.equal(element('routing').hidden,true);
  assert.equal(element('key').value,'');
  assert.equal(element('consent').checked,false);
  assert.equal(element('model').value,'');
  assert.deepEqual(messages.at(-1),{type:'switchProvider',provider:'openrouter',binding:1,choice:'gemini'});
});

test('returning to the saved cloud provider loads models without entering credentials or enabling automatic translation',async()=>{
  const cloud={provider:'anthropic',consent:true,consentProvider:'anthropic',model:'chosen'};
  const restored={...cloud,binding:5,enabled:false};
  const models=[{name:'First',slug:'first'},{name:'Chosen',slug:'chosen'}];
  const {element,change,click,messages,saves}=await panel({
    userAgent:'Mozilla/5.0 (Windows NT 10.0)',
    settings:{...cloud,binding:3,enabled:true},
    respond:message=>{
      if(message.type==='models')return {ok:true,models};
      if(message.type==='localInfo')return {ok:true,models:[]};
      if(message.type==='switchProvider'){
        return {ok:true,settings:message.choice==='local'
          ?{provider:'local',binding:4,enabled:false,consent:false,model:''}
          :restored};
      }
    },
  });
  assert.equal(element('enabled').checked,true);
  assert.equal(element('keyStorage').textContent,strings.en.encrypted);
  await change('provider','value','local');
  assert.equal(element('enabled').checked,false);
  assert.equal(element('consent').checked,false);
  await change('provider','value','anthropic');
  assert.deepEqual(messages.slice(-2),[
    {type:'switchProvider',provider:'local',binding:4,choice:'anthropic'},
    {type:'models',provider:'anthropic',binding:5},
  ]);
  assert.equal(element('consent').checked,true);
  assert.equal(element('model').value,'chosen');
  assert.equal(element('status').textContent,strings.en.ready);
  assert.equal(element('key').hidden,true);
  assert.equal(element('key').value,'');
  assert.equal(element('enabled').checked,false);
  assert.deepEqual(saves.at(-1),{settings:restored});
  assert.ok(messages.every(message=>!Object.hasOwn(message,'key')));
  await click('logout');
  assert.equal(element('consent').checked,false);
  assert.equal(element('model').value,'');
  assert.deepEqual(messages.at(-1),{type:'logout',provider:'anthropic',binding:5});
});

test('managed installations expose opt-in and manual install, then require a browser restart', async () => {
  const releasePage='https://github.com/tuna-dots/TubeLens/releases';
  const checkedAt=Date.UTC(2026, 0, 1);
  const {element,change,click,messages,saves}=await panel({
    respond: message => ({
      updateInfo:{ok:true,state:'idle',managed:true,enabled:false,manualUrl:releasePage},
      updatePreference:{ok:true,enabled:message.enabled},
      updateCheck:{ok:true,state:'available',managed:true,enabled:true,checkedAt,latestVersion:'0.2.0',
        manualUrl:releasePage+'/tag/desktop-v0.2.0'},
      updateApply:{ok:true,state:'applied',managed:true,enabled:true,checkedAt,latestVersion:'0.2.0'},
    })[message.type],
  });
  assert.equal(element('version').textContent,'Desktop · 0.1.4');
  assert.equal(element('autoInstall').checked,false);
  assert.equal(element('autoInstall').disabled,false);
  assert.equal(element('apply').hidden,true);
  assert.deepEqual(messages.filter(message=>message.type!=='protectionStatus'),[{type:'updateInfo'}]);
  await change('autoInstall','checked',true);
  assert.deepEqual(messages.at(-1),{type:'updatePreference',preference:'autoUpdateEnabled',enabled:true});
  assert.equal(element('autoInstall').checked,true);
  assert.deepEqual(saves,[]);
  await click('check');
  assert.deepEqual(messages.at(-1),{type:'updateCheck'});
  assert.equal(element('apply').hidden,false);
  assert.equal(element('updateLastChecked').hidden,false);
  assert.equal(element('newVersion').href,releasePage+'/tag/desktop-v0.2.0');
  await click('apply');
  assert.deepEqual(messages.at(-1),{type:'updateApply'});
  assert.equal(element('apply').hidden,true);
  assert.ok(element('updateStatus').textContent.includes(strings.en.updateRestart));
});

test('manual updates keep a pinned download link and offer no automatic install', async () => {
  const {element,click}=await panel({respond: message => {
    if(message.type==='updateInfo')return {ok:true,state:'manual',managed:false,enabled:false};
    if(message.type==='updateCheck')return {ok:true,state:'manual',managed:false,enabled:false,latestVersion:'0.2.0',
      manualUrl:'https://example.test/trojan'};
  }});
  assert.equal(element('autoInstall').disabled,true);
  assert.equal(element('check').disabled,false);
  await click('check');
  assert.equal(element('newVersion').href,'https://github.com/tuna-dots/TubeLens/releases');
  assert.equal(element('newVersion').hidden,false);
  assert.equal(element('updateStatus').textContent,strings.en.updateManual+' · 0.2.0');
  assert.equal(element('apply').hidden,true);
});

test('custom HTTPS server is locked after consent, tests require a model and do not enable auto translation',async()=>{
 const base='https://api.example.org/v1';
 const {element,change,click,messages}=await panel({language:'ko',respond:m=>m.type==='apiTest'?{ok:true,translations:['안녕']}:undefined});
 await change('provider','value','custom');
 assert.equal(element('consent').disabled,true);
 element('baseUrl').value=base;
 element('baseUrl').oninput();
 await change('consent','checked',true);
 assert.equal(element('baseUrl').disabled,true);
 assert.match(element('consentText').textContent,/api.example.org/);
 element('manualModel').value='fixture';
 element('key').value='sample-key';
 await click('useKey');
 assert.equal(element('key').value,'');
 assert.equal(messages.find(m=>m.type==='apiConnect').baseUrl,base);
 assert.deepEqual(messages.find(m=>m.type==='apiConnect'),{type:'apiConnect',provider:'custom',binding:1,
   baseUrl:base,key:'sample-key',model:'fixture',target:'ko',selectedModel:''});
 assert.equal(element('model').value,'fixture');
 await click('apiTest');
 assert.match(element('apiReport').textContent,/안녕/);
 assert.equal(element('enabled').checked,false);
 await click('logout');
 assert.equal(element('baseUrl').disabled,false);
});

test('same-connection changes update the model, sample notice, target and every translation switch',async()=>{
 const {element,updateSettings,click,messages}=await panel({
   settings:{provider:'deepseek',binding:4,consent:true,consentProvider:'deepseek',model:'first'},
   respond:message=>message.type==='models'?{ok:true,auth:'unverified',models:[
     {slug:'first',name:'First'},{slug:'second',name:'Second'}
   ]}:message.type==='apiTest'?{ok:true,translations:['안녕']}:undefined
 });
 assert.match(element('testCost').textContent,/first.+English/);
 updateSettings({model:'second',target:'ko',enabled:true,captions:false,comments:true,chat:true,
   commentAhead:true,dual:false,allowAutoCaptions:true});
 assert.equal(element('model').value,'second');
 assert.equal(element('target').value,'ko');
 assert.match(element('testCost').textContent,/second.+한국어/);
 for(const id of ['enabled','comments','chat','commentAhead','allowAutoCaptions'])assert.equal(element(id).checked,true);
 for(const id of ['captions','dual'])assert.equal(element(id).checked,false);
 await click('apiTest');
 assert.deepEqual(messages.at(-1),{type:'apiTest',provider:'deepseek',binding:4,model:'second',target:'ko'});
});

test('transient model errors pause and allow retry without saving over the master or model',async()=>{
 let error='quota';
 const {element,click,saves}=await panel({
   settings:{provider:'deepseek',binding:4,consent:true,consentProvider:'deepseek',enabled:true,model:'fixture'},
   respond:message=>message.type==='models'&&(error?{ok:false,error}:{...modelList,auth:'unverified'})
 });
 for(const issue of ['quota','response','host']){
   assert.equal(element('status').textContent,strings.en[issue]||strings.en.failed);
   assert.equal(element('enabled').checked,true);
   assert.equal(element('model').value,'fixture');
   assert.equal(element('autoStatus').dataset.state,'paused');
   assert.equal(element('reload').disabled,false);
   error={quota:'response',response:'host',host:null}[issue];
   await click('reload');
 }
 assert.equal(element('enabled').checked,true);
 assert.equal(element('autoStatus').dataset.state,'on');
 assert.deepEqual(saves,[]);
});

test('model permission changes from any tab pause only that model and preserve connection recovery',async()=>{
 let rejected='permission';
 const {element,click,change,updateSettings}=await panel({
   settings:{provider:'deepseek',binding:4,consent:true,consentProvider:'deepseek',enabled:true,model:'fixture'},
   respond:message=>{
     if(message.type==='models')return {ok:true,auth:'unverified',
       models:[...modelList.models,{name:'Other',slug:'other'}]};
     if(message.type==='apiTest')return {ok:false,error:rejected};
     if(message.type==='apiConnect')return {...modelList,auth:'unverified'};
   }
 });
 assert.equal(element('status').textContent,strings.en.models_unverified);
 await click('apiTest');
 updateSettings({blockedModels:['fixture']});
 assert.equal(element('status').textContent,strings.en.permission);
 assert.equal(element('apiReport').textContent,strings.en.permission);
 assert.equal(element('apiTest').disabled,false);
 assert.equal(element('autoStatus').dataset.state,'paused');
 await change('model','value','other');
 assert.equal(element('autoStatus').dataset.state,'on');
 assert.equal(element('status').textContent,strings.en.models_unverified);
 await change('model','value','fixture');
 assert.equal(element('autoStatus').dataset.state,'paused');
 updateSettings({blockedModels:[]});
 assert.equal(element('autoStatus').dataset.state,'on');
 rejected='key_rejected';
 await click('apiTest');
 assert.equal(element('status').textContent,strings.en.key_rejected);
 assert.equal(element('key').hidden,false);
 assert.equal(element('key').disabled,false);
 assert.equal(element('enabled').checked,true);
 element('key').value='replacement';
 element('key').oninput();
 assert.equal(element('useKey').disabled,false);
 await click('useKey');
 assert.equal(element('status').textContent,strings.en.models_unverified);
});


test('Gemini clears a stale non-text selection and requires a text-model choice before testing',async()=>{
 const scope={provider:'gemini',binding:7};
 const {element,change,click,messages}=await panel({
   settings:{...scope,consent:true,consentProvider:'gemini',model:'gemini-transcribe',target:'ko',enabled:true},
   respond:message=>message.type==='models'?{ok:true,models:[{slug:'gemini-text',name:'Gemini Text'}]}:
     message.type==='apiTest'?{ok:true,translations:['Test translation']}:undefined
 });
 assert.deepEqual(messages.find(message=>message.type==='saveSettings'),{type:'saveSettings',...scope,
   expectedModel:'gemini-transcribe',patch:{model:''}});
 assert.equal(element('model').value,'');
 assert.equal(element('apiReport').textContent,strings.en.modelUnavailable);
 assert.equal(element('apiTest').disabled,true);
 assert.equal(element('autoStatus').dataset.state,'paused');
 assert.ok(!element('model').children.some(item=>item.value==='gemini-transcribe'));
 await change('model','value','gemini-text');
 assert.equal(element('apiProbe').hidden,false);
 assert.match(element('testCost').textContent,/sample title/);
 await click('apiTest');
 assert.deepEqual(messages.at(-1),{type:'apiTest',...scope,model:'gemini-text',target:'ko'});
 assert.match(element('apiReport').textContent,/Test translation/);
});

test('an incompatible helper gives repair instructions without treating a Gemini key as invalid',async()=>{
 let legacy=true;
 const {element,click,messages,protectionChanged}=await panel({language:'ko',
   settings:{provider:'gemini',binding:1,consent:true,consentProvider:'gemini',model:'fixture',target:'ko'},
   respond:m=>m.type==='apiTest'||legacy&&m.type==='protectionStatus'?{ok:false,error:'invalid'}:undefined});
 assert.match(element('helperStatus').textContent,/PC 연결 프로그램/);
 assert.ok(!messages.some(m=>m.type==='apiTest'));
 await click('apiTest');
 assert.match(element('apiReport').textContent,/다시 등록/);
 assert.equal(messages.filter(m=>m.type==='apiTest').length,1);
 assert.equal(element('key').hidden,true);
 legacy=false;
 await protectionChanged();
 assert.equal(element('protectionFeedback').textContent,'');
 await click('apiTest');
 assert.match(element('apiReport').textContent,/테스트 요청을 처리하지 못했어요/);
});

test('API test shows specific localized failures without displaying provider details', async()=>{
 const expected={
   network:/연결하지 못했어요/,
   server:/제공사 서버에 문제가 있어요/,
   timeout:/응답 시간이 초과됐어요/,
   response:/형식의 번역을 반환하지 않았어요/,
   disabled:/테스트가 취소됐거나/,
   protected_duplicate:/같은 테스트 문장의 재전송/,
   helper_mismatch:/다시 등록/,
 };
 let error;
 const {element,click}=await panel({language:'ko',
   settings:{provider:'gemini',binding:1,consent:true,consentProvider:'gemini',model:'fixture',target:'ko'},
   respond:m=>m.type==='apiTest'?{ok:false,error,message:'raw-provider-detail'}:undefined});
 for(const [code,label] of Object.entries(expected)){
   error=code;
   await click('apiTest');
   assert.match(element('apiReport').textContent,label);
   assert.doesNotMatch(element('apiReport').textContent,/raw-provider-detail/);
 }
 error='a-provider-code-never-display';
 await click('apiTest');
 assert.match(element('apiReport').textContent,/확인할 수 있는 오류 코드/);
});

test('API usage displays actual requests and distinguishes reported zero from unavailable tokens',async()=>{
 const {element}=await panel({
   settings:{provider:'gemini'},
   apiUsage:{
     gemini:{requests:2,inputTokens:0,inputTokensReported:1,totalTokens:5,totalTokensReported:1},
     anthropic:{requests:1}
   }
 });
 assert.equal(element('apiUsage').hidden,false);
 const [anthropic,gemini]=element('apiUsageRows').children;
 assert.match(anthropic.textContent,/Anthropic.*Requests 1.*Total tokens Unknown/);
 assert.match(gemini.textContent,/Google.*Requests 2.*Input tokens 0 reported \(partial\).*Output tokens Unknown.*Total tokens 5 reported \(partial\)/);
});

test('settings check the running helper build before testing and ignore untrusted versions',async()=>{
 let helperVersion='0.1.3';
 const {element,protectionChanged,messages}=await panel({language:'ko',
  respond:m=>m.type==='protectionStatus'?{ok:true,protections:[],helperVersion}:undefined});
 const status=element('helperStatus');
 assert.equal(status.hidden,false);
 assert.match(status.textContent,/TubeLens 0\.1\.4 · PC 0\.1\.3/);
 helperVersion='not-a-version';
 await protectionChanged();
 assert.match(status.textContent,/PC \?/);
 assert.doesNotMatch(status.textContent,/not-a-version/);
 helperVersion='0.1.4';
 await protectionChanged();
 assert.equal(status.hidden,true);
 assert.equal(status.textContent,'');
 assert.ok(!messages.some(m=>m.type==='apiTest'));
});
