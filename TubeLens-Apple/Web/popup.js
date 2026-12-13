// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const el = id => document.getElementById(id);
const flags = ['enabled','captions','comments','chat','dual','allowAutoCaptions'];
const fields = ['language','engine','auto','cc','comment','live','original','hint','link','withdraw','providerLabel',
  'captionPriorityLabel','captionPriorityHint','captionAdd','captionReset','captionAutoLabel','captionAutoHint'];
const field = document.querySelector('fieldset');
const statusText = text => { el('status').textContent = text; };
const providers = ['chatgpt','api','anthropic','gemini','xai','openrouter'];
const apiNames = {anthropic:'Anthropic Claude', gemini:'Google Gemini', xai:'xAI Grok', openrouter:'OpenRouter'};
let state, attempt = 0, copy, targets, renderedPriority;
let pendingChange = Promise.resolve();
const t = key => copy[key] || key;
const save = () => browser.storage.local.set({settings:{
  ...state, captionPriority:normalizeCaptionPriority(state.captionPriority),
  allowAutoCaptions:state.allowAutoCaptions === true
}});
const provider = () => providers.includes(state.provider) ? state.provider : '';
const setupPrompt = () => t(provider() === 'chatgpt' ? 'setupChat' : provider() ? 'setupPersonal' : 'chooseProvider');
const client = 'kr.tubelens.safari';
const sameSetup = latest => latest?.provider === provider() && latest?.setupID === state.setupID &&
  (latest?.consentID || '') === state.consentID;
const normalizeCaptionPriority = value => Array.isArray(value) ?
  [...new Set(value.filter(code => typeof code === 'string' && Object.hasOwn(targets,code)))] : [];

function changeSetting(key, update) {
  const id = attempt;
  pendingChange = pendingChange.then(async () => {
    const {settings:latest} = await browser.storage.local.get('settings');
    if (id !== attempt) return false;
    if (!sameSetup(latest)) { await start(); return false; }
    state = {...state, ...latest, [key]:update(latest[key])};
    await save();
    if (id !== attempt) return false;
    render(true);
    return true;
  }).catch(() => {
    if (id === attempt) storageError();
    return false;
  });
  return pendingChange;
}

function storageError() {
  render(false, true);
  statusText(t('storageError'));
}

const updateCaptionPriority = update => changeSetting('captionPriority', value => update(normalizeCaptionPriority(value)));

function renderCaptionPriority() {
  const priority = normalizeCaptionPriority(state.captionPriority);
  if (renderedPriority === priority.join(',')) return;
  renderedPriority = priority.join(',');
  const menu = el('captionLanguage');
  const list = el('captionPriorityList');
  const focused = document.activeElement;
  const focusCode = focused?.dataset?.captionCode;
  let focusButton;
  list.replaceChildren(...priority.map((code,index) => {
    const item = document.createElement('li');
    const row = document.createElement('div');
    row.className = 'caption-priority-row';
    const name = document.createElement('span');
    name.dir = 'auto';
    name.textContent = targets[code];
    row.append(name);
    for (const [label,symbol,offset,disabled] of [
      ['captionMoveUp','↑',-1,index === 0],
      ['captionMoveDown','↓',1,index === priority.length - 1],
      ['captionRemove','×',0,false]
    ]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = symbol;
      button.disabled = disabled;
      button.dataset.captionCode = code;
      button.dataset.captionAction = label;
      button.setAttribute('aria-label',t(label).replace('%s',targets[code]));
      if (code === focusCode && !disabled && (!focusButton || label === focused.dataset.captionAction)) {
        focusButton = button;
      }
      button.onclick = () => updateCaptionPriority(current => {
        const from = current.indexOf(code);
        const to = from + offset;
        if (from < 0 || to < 0 || to >= current.length) return current;
        current.splice(from,1);
        if (offset) current.splice(to,0,code);
        return current;
      });
      row.append(button);
    }
    item.append(row);
    return item;
  }));
  const available = Object.entries(targets).filter(([code]) => !priority.includes(code));
  menu.replaceChildren(new Option(t('captionChoose'),''),
    ...available.map(([code,name]) => new Option(name,code)));
  menu.value = '';
  menu.disabled = !available.length;
  el('captionAdd').disabled = true;
  el('captionReset').disabled = !priority.length;
  if (focusCode || focused === el('captionAdd') || (focused === el('captionReset') && !priority.length)) {
    (focusButton || (menu.disabled ? el('captionReset') : menu)).focus();
  }
}

function render(ready, busy = false) {
  const name = provider();
  el('provider').value = name;
  el('notice').hidden = !name;
  el('notice').textContent = name === 'chatgpt' ? t('chatNotice') : name === 'api' ? t('apiNotice') :
    name ? t('personalNotice').replace('%s', apiNames[name]) : '';
  if (name === 'openrouter') el('notice').textContent += ' ' + t('routerNotice');
  el('target').value = state.target;
  el('model').value = state.model;
  for (const id of flags) el(id).checked = state[id] === true;
  renderCaptionPriority();
  el('autoState').textContent = t(state.enabled ? 'autoOn' : 'autoOff');
  el('autoHint').textContent = t('autoHint');
  for (const id of ['captions','comments','chat']) el(id).disabled = !state.enabled;
  el('link').hidden = ready || !name;
  el('link').disabled = busy || !name;
  el('provider').disabled = busy;
  el('withdraw').hidden = !state.consent;
  el('withdraw').disabled = busy;
  field.disabled = !ready || busy;
}

async function reset(nextProvider = provider()) {
  const id = ++attempt;
  state = {...state, provider:nextProvider, enabled:false, consent:false, model:'', connection:'',
           consentProvider:'', consentID:'', setupID:crypto.randomUUID()};
  el('model').replaceChildren();
  render(false, true);
  await save();
  if (id === attempt) render(false);
}

async function connect(explicit) {
  const name = provider();
  if (!name) return;
  const id = ++attempt;
  render(false, true);
  statusText(t('loading'));
  if (!sameSetup((await browser.storage.local.get('settings')).settings)) {
    if (id === attempt) await start();
    return;
  }
  if (id !== attempt) return;
  const request = {type:'models', provider:name};
  if (!explicit) request.connection = state.connection;
  const result = await browser.runtime.sendNativeMessage(client,request).catch(()=>null);
  const latest = (await browser.storage.local.get('settings')).settings;
  if (attempt !== id) return;
  if (!sameSetup(latest)) {
    await start();
    return;
  }
  if (!result?.ok || result.provider !== name || !result.connection || !result.models?.length) {
    if (result?.error === 'signed_out') await reset();
    statusText(result?.error === 'signed_out' ? (explicit ? setupPrompt() : t('credentialChanged')) : t('checkModels'));
    render(false);
    return;
  }
  state = {...state, ...latest};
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
  state.consentProvider = name;
  if (explicit) state.consentID = crypto.randomUUID();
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
  const {messages, targets:languages} = await response.json();
  targets = languages;
  renderedPriority = undefined;
  const preferred = (navigator.languages || [navigator.language]).map(language => {
    const locale = new Intl.Locale(language);
    return locale.language === 'zh' ? 'zh-' + locale.maximize().script : locale.language;
  }).find(code => Object.hasOwn(messages, code)) ?? 'en';
  copy = {...messages.en, ...messages[preferred]};
  document.documentElement.lang = preferred;
  document.documentElement.dir = preferred === 'ar' ? 'rtl' : 'ltr';
  for (const id of fields) el(id).textContent = t(id);
  el('target').replaceChildren(...Object.entries(targets).map(([id,name]) => new Option(name,id)));
  el('provider').replaceChildren(new Option(t('chooseProvider'),''), ...providers.map(id => new Option(apiNames[id] || t(id),id)));

  const {settings} = await browser.storage.local.get('settings');
  state = {consent:false, enabled:false, captions:true, chat:false, comments:false, dual:true,
           target:preferred, model:'', connection:'', provider:'', consentProvider:'', consentID:'',
           ...settings, captionPriority:normalizeCaptionPriority(settings?.captionPriority),
           allowAutoCaptions:settings?.allowAutoCaptions === true};
  if (state.consent && (!provider() || state.consentProvider !== provider() || !state.consentID)) {
    await reset();
  }
  for (const id of [...flags,'model','target']) el(id).onchange = () => {
    const next = flags.includes(id) ? el(id).checked : el(id).value;
    return changeSetting(id, () => next);
  };
  el('captionLanguage').onchange = () => { el('captionAdd').disabled = !el('captionLanguage').value; };
  el('captionAdd').onclick = () => {
    const code = el('captionLanguage').value;
    if (!Object.hasOwn(targets,code)) return;
    return updateCaptionPriority(current => current.includes(code) ? current : [...current,code]);
  };
  el('captionReset').onclick = () => updateCaptionPriority(() => []);
  el('link').onclick = () => connect(true).catch(storageError);
  el('withdraw').onclick = () => reset().then(() => statusText(t('withdrawn'))).catch(storageError);
  el('provider').onchange = event => reset(event.target.value).then(() => statusText(setupPrompt())).catch(storageError);
  render(false);
  if (state.consent && state.connection) await connect(false);
  else statusText(setupPrompt());
}
start().catch(() => statusText(copy?.storageError ?? 'Check Safari storage settings.'));
