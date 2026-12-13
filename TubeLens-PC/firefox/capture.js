// SPDX-License-Identifier: GPL-3.0-only
'use strict';

// Adapted from TubeLens mobile/page.js. The player owns all timed-text requests.
(() => {
  if (window !== window.top) return;

  const maximum = 2 * 1024 * 1024;
  let active = false;
  let generation = 0;
  let priority = [], allowAuto = false, selection = '', applied = '', attempts = 0, timer, lastTrack = '';
  let blockedPlayer, reloadTimer;
  function blockAuto(player) {
    if (blockedPlayer === player) return;
    blockedPlayer?.classList.remove('tubelens-pc-generated-off');
    blockedPlayer = player;
    blockedPlayer?.classList.add('tubelens-pc-generated-off');
  }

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
        !/^(?:asr)?$/i.test(params.get('kind') || '')) return;
    const auto = /^asr$/i.test(params.get('kind')) || /^a\./i.test(vss);
    if (auto && !allowAuto) return;
    return {id, lang, auto, generation};
  }

  function validResponse(url, meta) {
    const response = track(url);
    return response?.lang === meta.lang && response.auto === meta.auto;
  }

  function send(meta, body) {
    if (!active || meta.generation !== generation || meta.id !== videoId() ||
        typeof body !== 'string' || !body.length || body.length > maximum) return;
    document.dispatchEvent(new CustomEvent('tubelens-pc-caption-data', {
      detail: JSON.stringify({id: meta.id, lang: meta.lang, auto: meta.auto, body}),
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
        if (response.ok && validResponse(response.url, meta)) send(meta, await read(response));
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
            if (this.status !== 200 || !validResponse(this.responseURL, meta)) return;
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

  function describe(t) {
    if (!t || typeof t.languageCode !== 'string' || t.translationLanguage || t.translation_language ||
        t.isTranslated || t.is_translated || t.tlang || t.tlangCode) return;
    const base = t.baseUrl || t.base_url || '';
    if (/[?&]tlang(?:Code)?=/i.test(base)) return;
    const auto = /^asr$/i.test(t.kind) || /^a\./i.test(t.vssId || t.vss_id) ||
      !!t.isAutoGenerated || !!t.is_auto_generated || /[?&](?:kind=asr(?:&|$)|vssid=a\.)/i.test(base);
    const lang = t.languageCode;
    try {
      const locale = new Intl.Locale(lang.replace(/_/g, '-'));
      const code = locale.language === 'zh' && (locale.script || locale.region) ?
        'zh-' + locale.maximize().script : locale.language;
      const index = priority.indexOf(code);
      return {lang, auto, t, rank: (auto ? priority.length + 1 : 0) + (index < 0 ? priority.length : index)};
    } catch {}
  }

  // Let YouTube fetch its own tracks. Never turn CC on or continually undo a manual switch.
  function choose() {
    if (!active || document.hidden) return;
    try {
      const id = videoId();
      if (!id) return;
      for (const player of document.querySelectorAll('#movie_player,#shorts-player,.html5-video-player')) {
        if (player.matches('.ad-showing,.ad-interrupting')) continue;
        const response = player.getPlayerResponse?.();
        if (response?.videoDetails?.videoId !== id || !player.getOption) continue;
        if (!(player.isSubtitlesOn?.() ?? player.querySelector('.ytp-subtitles-button[aria-pressed="true"]'))) {
          blockAuto(null);
          return;
        }
        const current = describe(player.getOption('captions','track'));
        blockAuto(current?.auto && !allowAuto ? player : null);
        const available = player.getOption('captions','tracklist');
        const listed = response.captions?.playerCaptionsTracklistRenderer?.captionTracks;
        const tracks = listed?.length ? listed : available;
        if (!tracks?.length) return;
        const best = Array.from(tracks, describe).filter(item => item && (!item.auto || allowAuto))
          .sort((a,b) => a.rank - b.rank)[0];
        const desired = best ? JSON.stringify([id,best.lang,best.auto]) : '';
        if (selection !== desired) { selection = desired; applied = ''; attempts = 0; }
        if (best && current?.lang === best.lang && current.auto === best.auto) applied = desired;
        const change = best && applied !== desired && attempts < 3 && player.setOption;
        // During a track-list change the player may still report the previous language.
        const next = !best || change || !current ? best : current;
        const detail = JSON.stringify({id, lang: next?.lang || '', auto: !!next?.auto});
        if (lastTrack !== detail) {
          clearTimeout(reloadTimer);
          lastTrack = detail;
          document.dispatchEvent(new CustomEvent('tubelens-pc-caption-selected', {detail}));
          // CC can be on before the extension starts or ASR is allowed.
          if (!change && next && (!next.auto || allowAuto)) {
            reloadTimer = setTimeout(() => {
              if (active && !document.hidden && videoId() === id && player.isSubtitlesOn?.()) {
                try { player.setOption?.('captions','reload',true); } catch {}
              }
            }, 1800);
          }
        }
        if (change) {
          attempts++;
          const info = {languageCode: best.lang};
          for (const field of ['vssId','vss_id','kind','id','name','displayName','languageName']) {
            if (['string','number'].includes(typeof best.t[field])) info[field] = best.t[field];
          }
          player.setOption('captions','track',info);
        }
        return;
      }
    } catch {}
  }

  document.addEventListener('tubelens-pc-caption-loaded', () => clearTimeout(reloadTimer));
  document.addEventListener('tubelens-pc-caption-config', event => {
    let detail;
    try { detail = event.detail; } catch { return; }
    if (typeof detail !== 'string' || detail.length > 512) return;
    let config;
    try { config = detail === 'off' ? null : JSON.parse(detail); } catch { return; }
    if (config && !Array.isArray(config.priority)) return;
    generation++;
    active = !!config;
    allowAuto = config?.auto === true;
    priority = config?.priority.length ? config.priority : ['ko','ja','en'];
    selection = applied = lastTrack = '';
    clearInterval(timer);
    clearTimeout(reloadTimer);
    blockAuto(null);
    if (active) {
      choose();
      timer = setInterval(choose, 650);
    }
  });
  document.dispatchEvent(new CustomEvent('tubelens-pc-caption-ready'));
})();
