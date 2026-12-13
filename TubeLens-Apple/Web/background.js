// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const api = browser;
const reject = error => ({ok:false, error});
const allowed = url => /^https:\/\/(?:www|m)\.youtube\.com\/(?!signin|login|accounts|logout|consent)/i.test(url || '');
const providers = new Set(['chatgpt','api','anthropic','gemini','xai','openrouter']);
let revision = 0;
api.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.settings) revision++;
});

async function dispatch(m, sender) {
  if (sender.id !== api.runtime.id || !sender.tab || sender.tab.incognito ||
      !allowed(sender.url) || !allowed(sender.tab.url || sender.url) ||
      m?.type !== 'translate') return reject('invalid');
  const u = new URL(sender.url);
  const video = u.pathname === '/watch' ? u.searchParams.get('v') :
    u.pathname.match(/^\/(?:shorts|live)\/([\w-]+)\/?$/)?.[1];
  const {texts, kind} = m;
  if (kind === 'chat' ? !/^\/live_chat(?:_replay)?\/?$/.test(u.pathname) :
      sender.frameId !== 0 || !/^[\w-]{1,32}$/.test(video || '')) return reject('invalid');
  const manual = kind === 'title' || kind === 'description';
  if (!Array.isArray(texts) || !texts.length || texts.length > (manual ? 1 : 12) ||
      texts.some(t => typeof t !== 'string' || !t.trim() || t.length > 6000) ||
      texts.join('').length > 6000) return reject('invalid');
  const at = revision;
  const {settings:s} = await api.storage.local.get('settings');
  if (at !== revision || s?.consent !== true || !s.connection || !s.model || !s.consentID ||
      !providers.has(s.provider) || s.consentProvider !== s.provider ||
      s.provider !== m.provider || s.consentID !== m.consentID ||
      s.connection !== m.connection || s.model !== m.model || s.target !== m.target) return reject('consent');
  if (!manual && (!['comments','chat','captions'].includes(kind) ||
      s.enabled !== true || s[kind] !== true)) return reject('disabled');
  const reply = await api.runtime.sendNativeMessage('kr.tubelens.safari', {
    type:'translate', connection:s.connection, model:s.model, target:s.target, texts, kind,
    provider:s.provider
  });
  if (at !== revision) return reject('disabled');
  if (reply?.ok !== true) {
    if (reply?.error === 'signed_out') {
      const {settings:current} = await api.storage.local.get('settings');
      if (current?.connection === s.connection && current.provider === s.provider &&
          current.consentID === s.consentID && at === revision) {
        await api.storage.local.set({settings:{...current, consent:false, enabled:false, model:'', connection:'',
                                                consentProvider:'', consentID:''}});
      }
    }
    return reject(reply?.error || 'host');
  }
  if (!Array.isArray(reply.translations) || reply.translations.length !== texts.length ||
      reply.translations.some(t => typeof t !== 'string' || t.length > 12000)) return reject('response');
  return {ok:true, translations:reply.translations};
}
api.runtime.onMessage.addListener((msg, sender, respond) => {
  dispatch(msg, sender).then(respond, () => respond(reject('host')));
  return true;
});
