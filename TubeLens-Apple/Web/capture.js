// SPDX-License-Identifier: GPL-3.0-only
'use strict';

// Adapted from TubeLens mobile/page.js. The player owns all timed-text requests.
(() => {
  if (window !== window.top) return;

  const maximum = 2 * 1024 * 1024;
  let active = false;
  let generation = 0;

  function videoId() {
    const url = new URL(location.href);
    return url.pathname === '/watch' ? url.searchParams.get('v') :
      url.pathname.match(/^\/(?:shorts|live)\/([\w-]+)(?:\/|$)/)?.[1];
  }

  function track(input, method = 'GET') {
    if (!active || typeof input !== 'string' || !input.includes('/api/timedtext') ||
        String(method).toUpperCase() !== 'GET') return;
    const url = new URL(input, location.href);
    if (url.origin !== location.origin || url.pathname !== '/api/timedtext') return;
    const params = url.searchParams;
    const id = params.get('v');
    const lang = params.get('lang');
    const vss = params.get('vssId') || params.get('vssid') || '';
    if (!id || id !== videoId() || !/^[\w-]{1,32}$/.test(id) || !lang ||
        !/^[a-z]{2,3}(?:-[a-z0-9]{1,8}){0,3}$/i.test(lang) ||
        params.get('type') === 'list' || params.has('tlang') || params.has('tlangCode') ||
        (params.has('kind') && params.get('kind') !== '') || /^a\./i.test(vss)) return;
    return {id, lang, generation};
  }

  function send(meta, body) {
    if (!active || meta.generation !== generation || meta.id !== videoId() ||
        typeof body !== 'string' || !body.length || body.length > maximum) return;
    document.dispatchEvent(new CustomEvent('tubelens-pc-caption-data', {
      detail: JSON.stringify({id: meta.id, lang: meta.lang, body}),
    }));
  }

  async function read(response) {
    if (Number(response.headers.get('content-length')) > maximum || !response.body) return;
    const reader = response.clone().body.getReader();
    const decoder = new TextDecoder();
    let count = 0;
    let body = '';
    try {
      while (count <= maximum) {
        const {done, value} = await reader.read();
        if (done) return body + decoder.decode();
        count += value.byteLength;
        if (count <= maximum) body += decoder.decode(value, {stream: true});
      }
    } finally {
      if (count > maximum) void reader.cancel().catch(() => {});
      else reader.releaseLock();
    }
  }

  const originalFetch = window.fetch;
  window.fetch = function (...args) {
    const result = Reflect.apply(originalFetch, this, args);
    try {
      const [input, init] = args;
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url;
      const meta = track(url, init?.method || input?.method);
      if (meta) void result.then(async response => {
        if (response.ok && track(response.url)?.lang === meta.lang) send(meta, await read(response));
      }).catch(() => {});
    } catch {}
    return result;
  };

  const originalOpen = XMLHttpRequest.prototype.open;
  const receivers = new WeakMap();
  XMLHttpRequest.prototype.open = function (...args) {
    const result = Reflect.apply(originalOpen, this, args);
    const previous = receivers.get(this);
    if (previous) this.removeEventListener('loadend', previous);
    receivers.delete(this);
    try {
      const href = args[1] instanceof URL ? args[1].href : args[1];
      const meta = track(href, args[0]);
      if (meta) {
        const load = () => {
          receivers.delete(this);
          try {
            if (this.status !== 200 || track(this.responseURL)?.lang !== meta.lang) return;
            if (['', 'text'].includes(this.responseType)) send(meta, this.responseText);
            if (this.responseType === 'json') send(meta, JSON.stringify(this.response));
            if (this.responseType === 'arraybuffer' && this.response?.byteLength <= maximum) {
              send(meta, new TextDecoder().decode(this.response));
            }
          } catch {}
        };
        receivers.set(this, load);
        this.addEventListener('loadend', load, {once: true});
      }
    } catch {}
    return result;
  };

  document.addEventListener('tubelens-pc-caption-config', event => {
    let detail;
    try { detail = event.detail; } catch { return; }
    if (detail !== 'on' && detail !== 'off') return;
    const next = detail === 'on';
    if (next !== active) generation++;
    active = next;
  });
  document.dispatchEvent(new CustomEvent('tubelens-pc-caption-ready'));
})();
