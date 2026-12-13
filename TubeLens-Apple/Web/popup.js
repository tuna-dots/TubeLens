// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const el = id => document.getElementById(id);
const flags = ['enabled','captions','comments','chat','dual'];
const fields = ['language','engine','auto','cc','comment','live','original','hint','link','withdraw','providerLabel'];
const field = document.querySelector('fieldset');
const statusText = text => { el('status').textContent = text; };
let state, attempt = 0, copy;
const t = key => copy[key] || key;
const save = () => browser.storage.local.set({settings:{...state}});
const provider = () => state.provider === 'api' ? 'api' : 'chatgpt';
const setupPrompt = () => t(provider() === 'api' ? 'setupAPI' : 'setupChat');
const client = 'kr.tubelens.safari';

function render(ready, busy = false) {
  el('provider').value = provider();
  el('notice').textContent = t(provider() === 'api' ? 'apiNotice' : 'chatNotice');
  el('target').value = state.target;
  el('model').value = state.model;
  for (const id of flags) el(id).checked = state[id] === true;
  el('autoState').textContent = t(state.enabled ? 'autoOn' : 'autoOff');
  el('autoHint').textContent = t('autoHint');
  for (const id of ['captions','comments','chat']) el(id).disabled = !state.enabled;
  el('link').hidden = ready;
  el('link').disabled = busy;
  el('provider').disabled = busy;
  el('withdraw').hidden = !state.consent;
  el('withdraw').disabled = busy;
  field.disabled = !ready || busy;
}

async function reset(nextProvider = provider()) {
  const id = ++attempt;
  state = {...state, provider:nextProvider, enabled:false, consent:false, model:'', connection:''};
  render(false, true);
  await save();
  if (id === attempt) render(false);
}

async function connect(explicit) {
  const id = ++attempt;
  render(false, true);
  statusText(t('loading'));
  const request = {type:'models', provider:provider()};
  if (!explicit) request.connection = state.connection;
  const result = await browser.runtime.sendNativeMessage(client,request).catch(()=>null);
  if (attempt !== id) return;
  if (!result?.ok || !result.connection || !result.models?.length) {
    if (result?.error === 'signed_out') await reset();
    statusText(result?.error === 'signed_out' ? (explicit ? setupPrompt() : t('credentialChanged')) : t('checkModels'));
    render(false);
    return;
  }
  if (state.connection !== result.connection) {
    if (!explicit) {
      await reset();
      statusText(t('credentialChanged'));
      return;
    }
    state.enabled = false;
  }
  state.connection = result.connection;
  state.consent = true;
  el('model').replaceChildren(...result.models.map(model => new Option(model.name, model.slug)));
  if (!result.models.some(model => model.slug === state.model)) state.model = result.models[0].slug;
  await save();
  if (id !== attempt) return;
  render(true);
  statusText(t('ready'));
}

async function start() {
  const response = await fetch('locale.json');
  if (!response.ok) throw Error('Locale');
  const {messages, targets} = await response.json();
  const preferred = (navigator.languages || [navigator.language]).map(language => {
    const locale = new Intl.Locale(language);
    return locale.language === 'zh' ? 'zh-' + locale.maximize().script : locale.language;
  }).find(code => Object.hasOwn(messages, code)) ?? 'en';
  copy = {...messages.en, ...messages[preferred]};
  document.documentElement.lang = preferred;
  document.documentElement.dir = preferred === 'ar' ? 'rtl' : 'ltr';
  for (const id of fields) el(id).textContent = t(id);
  for (const [id,name] of Object.entries(targets)) el('target').add(new Option(name,id));
  for (const id of ['chatgpt','api']) el('provider').add(new Option(t(id),id));

  const {settings} = await browser.storage.local.get('settings');
  state = {consent:false, enabled:false, captions:true, chat:false, comments:false, dual:true,
           target:preferred, model:'', connection:'', provider:'chatgpt', ...settings};
  for (const id of [...flags,'model','target']) el(id).onchange = async () => {
    state[id] = flags.includes(id) ? el(id).checked : el(id).value;
    render(true);
    await save();
  };
  const storageError = () => {
    render(false, true);
    statusText(t('storageError'));
  };
  el('link').onclick = () => connect(true).catch(storageError);
  el('withdraw').onclick = () => reset().then(() => statusText(t('withdrawn'))).catch(storageError);
  el('provider').onchange = event => reset(event.target.value).then(() => statusText(setupPrompt())).catch(storageError);
  render(false);
  if (state.consent && state.connection) await connect(false);
  else statusText(setupPrompt());
}
start().catch(() => statusText(copy?.storageError ?? 'Check Safari storage settings.'));
