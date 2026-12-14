// SPDX-License-Identifier: GPL-3.0-only
'use strict';

// Adapted from TubeLens mobile/page.js. The player owns all timed-text requests.
(() => {
  if (window !== window.top) return;

  const maximum = 2 * 1024 * 1024;
  let active = false;
  let generation = 0;
  let priority = [], allowAuto = false, wanted = '', applied = false, attempts = 0, timer;
  let activeId = '', activationUsed = false, activatingUntil = 0;
  let lastTrack = '', announcedKey = '', loadedKey = '';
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

  const eligible = item => item && (!item.auto || allowAuto);
  const key = item => item ? JSON.stringify([item.lang.toLowerCase(), item.auto]) : '';
  const ad = player => player.matches('.ad-showing,.ad-interrupting');
  const ccButton = player => player.querySelector('.ytp-subtitles-button[aria-pressed]');
  function subtitlesOn(player) {
    const on = player.isSubtitlesOn?.();
    if (typeof on === 'boolean') return on;
    const pressed = ccButton(player)?.getAttribute('aria-pressed');
    return pressed === 'true' ? true : pressed === 'false' ? false : null;
  }
  function playable(player, id) {
    return player.isConnected && !ad(player) &&
      !player.closest('[hidden],[inert],[aria-hidden="true"]') &&
      player.getPlayerResponse?.()?.videoDetails?.videoId === id;
  }
  function prepare(id) {
    if (activeId === id) return;
    activeId = id;
    activationUsed = false;
    activatingUntil = 0;
    wanted = lastTrack = announcedKey = loadedKey = '';
    applied = false;
    attempts = 0;
    clearTimeout(reloadTimer);
    blockAuto(null);
  }
  function announce(player, id, item, confirmed) {
    const detail = JSON.stringify({id, lang: item?.lang || '', auto: !!item?.auto, confirmed});
    if (lastTrack === detail) return;
    clearTimeout(reloadTimer);
    lastTrack = detail;
    announcedKey = key(item);
    document.dispatchEvent(new CustomEvent('tubelens-pc-caption-selected', {detail}));
    if (!confirmed || !announcedKey || loadedKey === announcedKey) return;
    reloadTimer = setTimeout(() => {
      try {
        if (!active || document.hidden || videoId() !== id || lastTrack !== detail ||
            !playable(player, id) || subtitlesOn(player) !== true || loadedKey === announcedKey) return;
        const current = describe(player.getOption('captions','track'));
        if (eligible(current) && key(current) === announcedKey) player.setOption?.('captions','reload',true);
      } catch {}
    }, 1800);
  }
  function activate(player) {
    const button = ccButton(player);
    const click = button?.getAttribute('aria-pressed') === 'false' && !button.disabled &&
      button.getAttribute('aria-disabled') !== 'true' ? () => button.click() : null;
    if (typeof player.toggleSubtitles === 'function') return () => {
      try { player.toggleSubtitles(); }
      catch { if (subtitlesOn(player) === false) click?.(); }
    };
    if (click) return click;
    if (typeof player.loadModule === 'function') return () => player.loadModule('captions');
  }
  function select(player, source) {
    const info = {languageCode: source.lang};
    for (const field of ['vssId','vss_id','kind','id','name','displayName','languageName']) {
      if (['string','number'].includes(typeof source.t[field])) info[field] = source.t[field];
    }
    player.setOption('captions','track',info);
  }

  // Turn captions on once after an eligible source becomes available. Keep later
  // CC and source changes made by the viewer until the video or preference changes.
  function choose() {
    if (!active || document.hidden) return;
    try {
      const id = videoId();
      prepare(id);
      if (!id) return;
      for (const player of document.querySelectorAll('#movie_player,#shorts-player,.html5-video-player')) {
        if (!playable(player, id) || !player.getOption || !player.getClientRects().length ||
            getComputedStyle(player).visibility !== 'visible') continue;
        let on = subtitlesOn(player);
        if (on === null) continue;
        const response = player.getPlayerResponse();
        const listed = response.captions?.playerCaptionsTracklistRenderer?.captionTracks;
        const tracks = listed?.length ? listed : player.getOption('captions','tracklist');
        const candidates = Array.from(tracks || [], describe).filter(eligible).sort((a,b) => a.rank - b.rank);
        const best = candidates[0];
        if (!on) {
          blockAuto(null);
          const enable = !activationUsed && best && activate(player);
          if (!enable) {
            if (Date.now() >= activatingUntil) {
              loadedKey = '';
              announce(player, id, null, false);
            }
            return;
          }
          activationUsed = true;
          activatingUntil = Date.now() + 1800;
          announce(player, id, best, false);
          if (!active || document.hidden || videoId() !== id || !playable(player, id)) return;
          if (subtitlesOn(player) === false) enable();
          on = subtitlesOn(player);
          if (!on) return;
        }
        activationUsed = true;
        activatingUntil = 0;
        const current = describe(player.getOption('captions','track'));
        blockAuto(current?.auto && !allowAuto ? player : null);
        const desired = key(best);
        if (wanted !== desired) { wanted = desired; applied = false; attempts = 0; }
        if (wanted && key(current) === wanted) applied = true;
        if (best && !applied && attempts < 3 && player.setOption) {
          announce(player, id, best, false);
          attempts++;
          if (!active || document.hidden || videoId() !== id || !playable(player, id) || subtitlesOn(player) !== true) return;
          select(player, best);
          const selected = describe(player.getOption('captions','track'));
          if (eligible(selected) && key(selected) === wanted && subtitlesOn(player) === true) {
            applied = true;
            announce(player, id, selected, true);
          }
        } else {
          const selected = eligible(current) && candidates.some(item => key(item) === key(current)) ? current : null;
          announce(player, id, selected, !!selected);
        }
        return;
      }
    } catch {}
  }

  document.addEventListener('click', event => {
    if (!active || !event.isTrusted) return;
    const button = event.target.closest?.('.ytp-subtitles-button[aria-pressed="true"]');
    const player = button?.closest('#movie_player,#shorts-player,.html5-video-player');
    const id = videoId();
    if (!id || !player || !playable(player, id)) return;
    prepare(id);
    activationUsed = true;
    activatingUntil = 0;
    clearTimeout(reloadTimer);
  }, true);

  document.addEventListener('tubelens-pc-caption-loaded', () => {
    loadedKey = announcedKey;
    clearTimeout(reloadTimer);
  });
  document.addEventListener('tubelens-pc-caption-config', event => {
    let detail;
    try { detail = event.detail; } catch { return; }
    if (typeof detail !== 'string' || detail.length > 512) return;
    let config;
    try { config = detail === 'off' ? null : JSON.parse(detail); } catch { return; }
    if (config && !Array.isArray(config.priority)) return;
    generation++;
    active = !!config;
    if (config) {
      const nextPriority = config.priority.length ? config.priority : ['ko','ja','en'];
      const nextAuto = config.auto === true;
      if (JSON.stringify(nextPriority) !== JSON.stringify(priority) || allowAuto !== nextAuto) {
        wanted = '';
        applied = false;
        attempts = 0;
      }
      priority = nextPriority;
      allowAuto = nextAuto;
    }
    lastTrack = announcedKey = loadedKey = '';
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
