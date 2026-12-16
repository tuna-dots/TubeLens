// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const script = (await Promise.all(['recommend.js', 'roles-ui.js'].map(file =>
  readFile(new URL('../extension/' + file, import.meta.url), 'utf8')))).join('\n');
const tick = () => new Promise(resolve => setImmediate(resolve));

function panel({provider = 'anthropic', language = 'en', extraCandidates = [], speechStatus} = {}) {
  let candidates = [
    {provider: 'api', model: 'gpt-5-nano'},
    {provider: 'anthropic', model: 'claude-opus-4'},
    {provider: 'api', model: 'whisper-1'},
    ...extraCandidates,
  ];
  const element = () => ({
    children: [],
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
    setAttribute(name, value) { this[name] = value; },
  });
  const elements = new Map();
  const el = id => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  const scope = {provider, binding: 5};
  let confirm = false, reloads = 0, reads = 0, imports = 0, plan = null, custom = null, catalog = 1;
  const calls = [];
  const context = vm.createContext({
    document: {createElement: element},
    Option: class {
      constructor(text, value) { Object.assign(this, {text, value}); }
    },
    confirm: () => confirm,
    location: {reload: () => { reloads++; }},
  });
  vm.runInContext(script, context);
  const editor = context.TLRoleSettings.create({
    el, language, providerName: id => id, onReadinessChange() {},
    async read() {
      reads++;
      return {ok: true, candidates, plan, custom, importReady: !imports, speechStatus};
    },
    async importKey() {
      imports++;
      if (provider === 'api') editor.sync({scope: {...scope, binding: 6}, catalog, busy: false, revision: 1});
      return {ok: true};
    },
    async save(origin, next) {
      calls.push([origin, next]);
      plan = next;
      if (next?.mode === 'custom') custom = next.roles;
      return {ok: true, settings: {enabled: true}};
    },
  });
  const sync = (busy = false) => editor.sync({scope, catalog, busy, revision: 1});
  sync();
  return {
    el, scope, calls, sync,
    allowImport: () => { confirm = true; },
    imports: () => imports,
    reloads: () => reloads,
    reads: () => reads,
    reloadCatalog: () => { catalog++; sync(); },
    removeSpeech: async () => {
      candidates = candidates.filter(candidate => !candidate.roles?.includes('speech'));
      await editor.refresh();
    },
    revoke: async provider => { plan = {...plan, revoked: [provider]}; await editor.refresh(); },
    ready: () => editor.ready(plan),
    approve() {
      el('roleConsent').checked = true;
      el('roleConsent').onchange();
    },
  };
}

test('text roles preview presets, preserve custom choices and require disclosure on apply or reset', async () => {
  const p = panel({language: 'ko'});
  await tick();
  assert.equal(p.el('roleAssignments').children.length, 6);
  assert.equal(p.el('roleHeading').textContent, '역할별 모델');
  const [realtime, balanced, quality, custom] = p.el('roleModes').children;
  const [, select] = p.el('roleAssignments').children[0].children;
  assert.equal(select.children.some(option => option.text.includes('whisper')), false);
  quality.onclick();
  assert.equal(p.el('roleApply').disabled, true);
  select.value = '0';
  select.onchange();
  assert.equal(custom['aria-pressed'], 'true');
  const customChoice = select.value;
  realtime.onclick();
  balanced.onclick();
  custom.onclick();
  assert.equal(select.value, customChoice);
  assert.equal(p.calls.length, 0);
  p.approve();
  await p.el('roleApply').onclick();
  await tick();
  assert.equal(p.calls[0][0], p.scope);
  assert.equal(p.calls[0][1].mode, 'custom');
  assert.equal(Object.hasOwn(p.calls[0][1].roles, 'speech'), false);
  assert.equal(p.el('roleStatus').textContent, '적용했습니다.');
  assert.equal(p.el('roleConsent').checked, false);
  assert.equal(p.ready(), true);
  quality.onclick();
  p.approve();
  await p.el('roleApply').onclick();
  await tick();
  custom.onclick();
  assert.equal(select.value, customChoice);
  p.el('roleReset').onclick();
  assert.equal(p.calls.length, 2);
  assert.equal(p.el('roleApply').disabled, true);
  p.approve();
  await p.el('roleApply').onclick();
  await tick();
  assert.equal(p.calls[2][1], null);
});

test('the role panel explains a speech helper failure while allowing text roles', async () => {
  const p = panel({language: 'ko', speechStatus: 'helper'});
  await tick();
  const select = name => p.el('roleAssignments').children.flatMap(row => row.children).find(el => el.id === `roleModel-${name}`);
  assert.equal(select('caption').disabled, false);
  assert.equal(select('speech').disabled, true);
  assert.match(p.el('roleSpeechNote').textContent, /PC 연결 프로그램을 업데이트/);
  p.el('roleModes').children[1].onclick();
  assert.equal(p.el('roleApply').disabled, true);
  p.approve();
  await p.el('roleApply').onclick();
  assert.equal(Object.hasOwn(p.calls[0][1].roles, 'speech'), false);
});

test('speech presets use speech-specific candidates and users can opt out through Custom', async () => {
  const shared = {provider: 'api', model: 'gpt-6.3-astra'};
  const p = panel({extraCandidates: [
    shared,
    {...shared, roles: ['speech']},
    {provider: 'api', model: 'gpt-transcribe', roles: ['speech']},
    {provider: 'local', model: 'faster-whisper-small', roles: ['speech']},
  ]});
  await tick();
  const [, captions] = p.el('roleAssignments').children[0].children;
  const [label, speech] = p.el('roleAssignments').children.at(-1).children;
  assert.match(label.textContent, /optional/);
  assert.match(p.el('roleSpeechNote').textContent, /TL button.*only after you start.*billed separately/);
  assert.equal(speech.value, '');
  assert.equal(speech.children[0].text, 'Off');
  assert.equal(captions.children.filter(option => option.text.includes(shared.model)).length, 1);
  assert.equal(speech.children.filter(option => option.text.includes(shared.model)).length, 1);
  assert.equal(captions.children.some(option => /gpt-transcribe|faster-whisper/.test(option.text)), false);
  const [realtime, balanced, quality, custom] = p.el('roleModes').children;
  for (const preset of [realtime, balanced, quality]) {
    preset.onclick();
    assert.notEqual(speech.value, '');
  }
  p.approve();
  await p.el('roleApply').onclick();
  await tick();
  assert.equal(p.calls[0][1].mode, 'quality');
  assert.ok(p.calls[0][1].roles.speech);
  speech.value = '';
  speech.onchange();
  assert.equal(custom['aria-pressed'], 'true');
  assert.equal(p.el('roleApply').disabled, true);
  p.approve();
  await p.el('roleApply').onclick();
  await tick();
  assert.equal(p.calls[1][1].mode, 'custom');
  assert.equal(Object.hasOwn(p.calls[1][1].roles, 'speech'), false);
  assert.equal(p.ready(), true);
});

test('unavailable speech does not stop text readiness and can be removed with an empty speech catalog', async () => {
  const localSpeech = {provider: 'local', model: 'faster-whisper-small', roles: ['speech']};
  const p = panel({extraCandidates: [localSpeech]});
  await tick();
  p.el('roleModes').children[0].onclick();
  p.approve();
  await p.el('roleApply').onclick();
  await tick();
  await p.removeSpeech();
  assert.equal(p.ready(), true);
  const [, speech] = p.el('roleAssignments').children.at(-1).children;
  assert.equal(speech.value, 'unavailable');
  assert.match(speech.children.find(option => option.value === speech.value).text, /Unavailable/);
  assert.equal(speech.disabled, false);
  speech.value = '';
  speech.onchange();
  p.approve();
  await p.el('roleApply').onclick();
  await tick();
  assert.equal(Object.hasOwn(p.calls[1][1].roles, 'speech'), false);
});

test('role settings refresh after inventory changes, and a revoked assignment prevents routed automatic translation', async () => {
  const p = panel();
  await tick();
  const before = p.reads();
  p.sync(true);
  p.sync(false);
  assert.equal(p.reads(), before);
  p.reloadCatalog();
  assert.equal(p.reads(), before + 1);
  await tick();
  p.el('roleModes').children[0].onclick();
  p.approve();
  await p.el('roleApply').onclick();
  await tick();
  const provider = p.calls[0][1].roles.caption.provider;
  await p.revoke(provider);
  assert.equal(p.ready(), false);
  const [, select] = p.el('roleAssignments').children[0].children;
  assert.match(select.children[0].text, /Unavailable/);
});

test('prepared API connection requires confirmation and reloads the active API page after a binding change', async () => {
  const p = panel({provider: 'api'});
  await tick();
  assert.equal(p.el('roleImport').hidden, false);
  await p.el('roleImport').onclick();
  assert.equal(p.imports(), 0);
  p.allowImport();
  await p.el('roleImport').onclick();
  assert.equal(p.imports(), 1);
  assert.equal(p.reloads(), 1);
});

test('new speech providers have their own labels, and quality still selects Astra before custom changes', async () => {
  const extras = [['xai','grok-voice-transcribe-2.0'],['groq','whisper-large-v3-turbo'],
    ['deepseek','deepseek-asr'],['qwen','qwen-audio-3.1-asr-flash'],['minimax','asr-1.0'],
    ['glm','glm-asr-2512'],['openrouter','openai/whisper-large-v3']];
  const astra = {provider:'api',model:'gpt-6.3-astra'};
  const p = panel({extraCandidates:[astra,{...astra,roles:['speech']},
    ...extras.map(([provider,model])=>({provider,model,roles:['speech']}))]});
  await tick();
  const select = name => p.el('roleAssignments').children.flatMap(row=>row.children).find(el=>el.id==='roleModel-'+name);
  const speech = select('speech');
  const [,,quality,custom]=p.el('roleModes').children;
  quality.onclick();
  for (const role of ['speech','caption','comment','chat','metadata','draft']) {
    const field=select(role);
    assert.match(field.children.find(item=>item.value===field.value).text,/gpt-6\.3-astra/);
  }
  for (const [provider,model] of extras) {
    const option = speech.children.find(item=>item.text===provider+' · '+model);
    assert.ok(option,provider);
    assert.equal(select('caption').children.some(item=>item.text.includes(model)),false);
    speech.value=option.value;
    speech.onchange();
    assert.equal(custom['aria-pressed'],'true');
  }
  assert.equal(p.el('roleApply').disabled,true);
  p.approve();
  await p.el('roleApply').onclick();
  assert.equal(p.calls[0][1].roles.speech.provider,'openrouter');
  assert.equal(p.calls[0][1].roles.caption.model,astra.model);
});
