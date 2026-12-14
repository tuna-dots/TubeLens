// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const [html, locales, compatible, script] = await Promise.all(['settings.html', 'locales.js', 'compatible.js', 'settings.js'].map(
  file => readFile(new URL('../extension/' + file, import.meta.url), 'utf8')));
const strings = vm.runInNewContext(locales + '\nclientStrings');
const modelList = {ok: true, models: [{name: 'Fixture', slug: 'fixture'}]};

async function panel({settings, language = 'en', userAgent = '', respond} = {}) {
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
      get: async () => ({settings}),
      set: async value => { saves.push(structuredClone(value)); },
    }, onChanged: {addListener: listener => { storageListener=listener; }}},
    runtime: {getManifest: () => ({version: '0.1.4'}), sendMessage: async message => {
      messages.push(structuredClone(message));
      if (message.type === 'saveSettings'){
        stored={...stored,...message.patch};
        if(message.patch.consent)stored.consentProvider=message.provider;
        saves.push({settings:structuredClone(stored)});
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

test('automatic translation is a described switch with localized status and help in every UI language', async () => {
  assert.match(html, /<input id="enabled" type="checkbox" role="switch" aria-describedby="autoHint" disabled>/);
  assert.match(html, /<span id="autoStatus" role="status" aria-atomic="true">/);
  assert.equal(Object.keys(strings).length, 17);
  for (const [language, ui] of Object.entries(strings)) {
    for (const key of ['autoTitle', 'autoOn', 'autoOff', 'autoPaused', 'autoHint', 'autoConnect','providerCost','routerPrivacy','getKey','switchHint','updatesTitle','autoInstall','updateHint','applyUpdate',
      'releaseDownloads','updateIdle','updateAvailable','updateRestart','updateManual','updateBusy','updateFailure','updateLastChecked',
      'captionPriorityTitle','captionPriorityHint','captionAutomatic','captionLanguage','captionAdd','captionReset','captionUp','captionDown',
      'captionRemove','captionSameLanguage','captionAutoLabel','captionAutoHint','dual','displayOrder','translationFirst','originalFirst']) {
      assert.ok(ui[key]?.trim(), `${language} ${key}`);
    }
    const {element, document} = await panel({language});
    assert.equal(document.documentElement.lang, language);
    assert.equal(document.documentElement.dir, language === 'ar' ? 'rtl' : 'ltr');
    assert.equal(element('autoStatus').textContent, ui.autoOff);
    assert.equal(element('autoConnect').textContent, ui.autoConnect);
  }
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
  assert.deepEqual(messages,[{type:'updateInfo'}]);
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
 assert.equal(element('model').value,'fixture');
 await click('apiTest');
 assert.match(element('apiReport').textContent,/안녕/);
 assert.equal(element('enabled').checked,false);
 await click('logout');
 assert.equal(element('baseUrl').disabled,false);
});
