// SPDX-License-Identifier: GPL-3.0-only
'use strict';

// Adapted from TubeLens mobile/page.js. The player owns all timed-text requests.
(() => {
  if (window !== window.top) return;

  // This script runs in the page world. Match TubeLensTrack.MAX_TRACK_BYTES.
  const maximum = 16 * 1024 * 1024;
  let active = false;
  let generation = 0;
  let priority = [], allowAuto = false, wanted = '', applied = false, attempts = 0, timer;
  let activeId = '', activationUsed = false, activatingUntil = 0;
  let lastTrack = '', announcedKey = '', selectionVersion = 0;
  let loaded = false, reloaded = false;
  let blockedPlayer, reloadTimer, activePlayer, candidates = [];
  const playerSelector = '#movie_player,#shorts-player,.html5-video-player';
  const playerVideo = 'data-tubelens-pc-caption-video';
  function markPlayer(player, id) {
    if (activePlayer !== player) activePlayer?.removeAttribute(playerVideo);
    activePlayer = player;
    if (player && player.getAttribute(playerVideo) !== id) player.setAttribute(playerVideo, id);
  }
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
    const fields = urlFields(params);
    if (!id || id !== videoId() || !/^[\w-]{1,32}$/.test(id) || !lang ||
        !/^[a-z]{2,3}(?:-[a-z0-9]{1,8}){0,3}$/i.test(lang) ||
        params.get('type') === 'list' || params.has('tlang') || params.has('tlangCode') ||
        !/^(?:asr)?$/i.test(params.get('kind') || '')) return;
    const auto = /^asr$/i.test(params.get('kind')) || /^a\./i.test(fields.vss);
    if (auto && !allowAuto) return;
    return {id, lang, auto, fields};
  }

  function validResponse(url, meta) {
    const response = track(url);
    return response?.lang === meta.lang && response.auto === meta.auto &&
      JSON.stringify(response.fields) === JSON.stringify(meta.fields);
  }

  // Some watch pages expose the CC button and timed text, but not the
  // player API. Never infer a Shorts player from document order.
  function watchWithoutApi() {
    if (location.pathname !== '/watch' || activePlayer || document.hidden) return;
    const players = document.querySelectorAll('#movie_player');
    const player = players[0];
    if (players.length !== 1 || player.getOption || player.getPlayerResponse || ad(player) ||
        player.closest('[hidden],[inert],[aria-hidden="true"]') || !player.getClientRects().length ||
        !player.querySelector('video') || subtitlesOn(player) !== true) return;
    return player;
  }
  let passiveKey = '', passiveVersion = 0;
  function requestTrack(url, method) {
    const request = track(url, method);
    if (!request) return;
    if (!activePlayer) {
      const player = watchWithoutApi();
      if (!player) return;
      const next = key(request);
      if (passiveKey !== next) { passiveKey = next; passiveVersion++; }
      return {...request, player, generation, passiveVersion};
    }
    if (!playable(activePlayer, request.id)) return;
    const source = resolve(request, candidates);
    if (source) {
      // Selecting a source can start its request before the player reports the change.
      const version = key(source) === announcedKey ? selectionVersion : selectionVersion + 1;
      return {...request, source, generation, version, player:activePlayer};
    }
  }

  function send(meta, body) {
    if (!active || meta.generation !== generation || meta.id !== videoId() ||
        typeof body !== 'string' || !body.length || body.length > maximum) return;
    if (meta.passiveVersion !== undefined) {
      if (meta.passiveVersion !== passiveVersion || watchWithoutApi() !== meta.player) return;
      announce(meta.player, meta.id, meta, false);
      document.dispatchEvent(new CustomEvent('tubelens-pc-caption-data', {
        detail: JSON.stringify({id:meta.id, lang:meta.lang, auto:meta.auto, trackId:trackId(meta), body}),
      }));
      return;
    }
    if (meta.player !== activePlayer || !playable(meta.player, meta.id) || subtitlesOn(meta.player) !== true) return;
    const current = resolve(describe(meta.player.getOption('captions','track')), candidates);
    if (!current || key(current) !== key(meta.source)) return;
    if (key(current) !== announcedKey) {
      if (!applied || meta.version !== selectionVersion + 1) return;
      announce(meta.player, meta.id, current, true);
    }
    if (meta.version !== selectionVersion) return;
    document.dispatchEvent(new CustomEvent('tubelens-pc-caption-data', {
      detail: JSON.stringify({id: meta.id, lang: meta.source.lang, auto: meta.auto, trackId: trackId(meta.source), body}),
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
      const meta = requestTrack(url, init?.method || input?.method);
      if (meta) void result.then(async response => {
        if (response.ok && validResponse(response.url, meta)) send(meta, await read(response));
      }).catch(() => {});
    } catch {}
    return result;
  };

  const originalOpen = XMLHttpRequest.prototype.open;
  const receivers = new WeakMap();
  const encoder = new TextEncoder();
  function sendXhrText(meta, body) {
    if (typeof body === 'string' && body.length <= maximum &&
        (body.length * 3 <= maximum || encoder.encode(body).byteLength <= maximum)) send(meta, body);
  }
  XMLHttpRequest.prototype.open = function (...args) {
    const result = Reflect.apply(originalOpen, this, args);
    const previous = receivers.get(this);
    if (previous) this.removeEventListener('loadend', previous);
    receivers.delete(this);
    try {
      const href = args[1] instanceof URL ? args[1].href : args[1];
      const meta = requestTrack(href, args[0]);
      if (meta) {
        const load = () => {
          receivers.delete(this);
          try {
            if (this.status !== 200 || !validResponse(this.responseURL, meta) ||
                Number(this.getResponseHeader('content-length')) > maximum) return;
            if (['', 'text'].includes(this.responseType)) sendXhrText(meta, this.responseText);
            if (this.responseType === 'json') sendXhrText(meta, JSON.stringify(this.response));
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

  function field(value) {
    return ['string','number'].includes(typeof value) && String(value).length <= 128 ? String(value) : '';
  }
  function urlFields(q) {
    return {vss:field(q.get('vssId') || q.get('vssid') || q.get('vss_id')), name:field(q.get('name')),
      id:field(q.get('trackId') || q.get('track_id') || q.get('id'))};
  }
  function describe(t) {
    if (!t || typeof t.languageCode !== 'string' || t.translationLanguage || t.translation_language ||
        t.isTranslated || t.is_translated || t.tlang || t.tlangCode) return;
    const base = t.baseUrl || t.base_url || '';
    if (/[?&]tlang(?:Code)?=/i.test(base)) return;
    const auto = /^asr$/i.test(t.kind) || /^a\./i.test(t.vssId || t.vss_id) ||
      !!t.isAutoGenerated || !!t.is_auto_generated || /[?&](?:kind=asr(?:&|$)|vssid=a\.)/i.test(base);
    const lang = t.languageCode;
    try {
      const url = urlFields(new URL(base, location.href).searchParams);
      const fields = {vss:field(t.vssId || t.vss_id) || url.vss, name:url.name || field(t.name),
        id:field(t.id ?? t.trackId ?? t.track_id) || url.id};
      const locale = new Intl.Locale(lang.replace(/_/g, '-'));
      const code = locale.language === 'zh' && (locale.script || locale.region) ?
        'zh-' + locale.maximize().script : locale.language;
      const index = priority.indexOf(code);
      return {lang, auto, fields, t, rank: (auto ? priority.length + 1 : 0) + (index < 0 ? priority.length : index)};
    } catch {}
  }

  const eligible = item => item && (!item.auto || allowAuto);
  // Read-only probe, including while caption translation is off. A page can
  // signal that creator captions are available. No track URLs or titles cross worlds.
  document.addEventListener('tubelens-pc-check-creator-cc',event=>{
    const player=event.target;
    try{
      const id=videoId();
      if(!id||!player?.matches?.(playerSelector+',ytm-player')||!playable(player,id))return;
      const listed=player.getPlayerResponse()?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
      const tracks=listed?.length?listed:player.getOption?.('captions','tracklist');
      if(Array.from(tracks||[]).some(t=>describe(t)?.auto===false))event.preventDefault();
    }catch{}
  },true);
  const trackId = item => item && Object.values(item.fields).some(Boolean) ? JSON.stringify(Object.values(item.fields)) : '';
  const key = item => item ? JSON.stringify([item.lang.toLowerCase(), item.auto, trackId(item)]) : '';
  function sameLanguage(a, b) {
    const left = a.toLowerCase(), right = b.toLowerCase();
    return left === right || left.startsWith(right + '-') || right.startsWith(left + '-');
  }
  function resolve(source, items) {
    if (!source) return;
    const language = source.lang.toLowerCase();
    let found, score = -1, exact = false;
    for (const item of items) {
      if (item.auto !== source.auto || !sameLanguage(item.lang, source.lang)) continue;
      const comparable = Object.keys(item.fields).filter(field => item.fields[field] && source.fields[field]);
      if (comparable.some(field => item.fields[field] !== source.fields[field])) continue;
      const exactLanguage = item.lang.toLowerCase() === language;
      if (comparable.length > score || (comparable.length === score && exactLanguage && !exact)) {
        found = item;
        score = comparable.length;
        exact = exactLanguage;
      } else if (comparable.length === score && exactLanguage === exact) found = undefined;
    }
    return found;
  }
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
  function findPlayer(id) {
    const players = [...document.querySelectorAll(playerSelector)].filter(player =>
      playable(player, id) && player.getOption && player.getClientRects().length &&
      getComputedStyle(player).visibility === 'visible');
    if (!location.pathname.startsWith('/shorts/')) return players[0];
    const activeReel = 'ytd-reel-video-renderer[is-active]:not([is-active="false"]),ytm-reel-video-renderer[is-active]:not([is-active="false"])';
    return players.find(player => player.closest(activeReel)) || players[0];
  }
  function prepare(id) {
    if (activeId === id) return;
    activeId = id;
    markPlayer(null);
    candidates = [];
    activationUsed = false;
    activatingUntil = 0;
    wanted = '';
    resetSelection();
    applied = false;
    attempts = 0;
    blockAuto(null);
  }
  function resetSelection() {
    selectionVersion++;
    lastTrack = announcedKey = '';
    loaded = reloaded = false;
    clearTimeout(reloadTimer);
  }
  function announce(player, id, item, confirmed) {
    const nextKey = key(item);
    if (announcedKey !== nextKey) resetSelection();
    announcedKey = nextKey;
    const sourceId = trackId(item);
    const ambiguous = item && candidates.some(other => other !== item && sameLanguage(other.lang, item.lang));
    const detail = JSON.stringify({id, lang: item?.lang || '', auto: !!item?.auto, confirmed, selectionVersion,
      ...(sourceId ? {trackId:sourceId} : {}), ...(ambiguous ? {ambiguous:true} : {})});
    if (lastTrack === detail) return;
    clearTimeout(reloadTimer);
    lastTrack = detail;
    document.dispatchEvent(new CustomEvent('tubelens-pc-caption-selected', {detail}));
    if (!confirmed || !nextKey || loaded || reloaded || lastTrack !== detail) return;
    reloadTimer = setTimeout(() => {
      try {
        if (!active || document.hidden || videoId() !== id || lastTrack !== detail ||
            !playable(player, id) || subtitlesOn(player) !== true || loaded) return;
        const current = describe(player.getOption('captions','track'));
        if (key(resolve(current, candidates)) === nextKey) {
          reloaded = true;
          player.setOption?.('captions','reload',true);
        }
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
    for (const field of ['vssId','vss_id','kind','id','trackId','track_id','name','displayName','languageName']) {
      if (['string','number'].includes(typeof source.t[field])) info[field] = source.t[field];
    }
    if (!info.vssId && !info.vss_id && source.fields.vss) info.vssId = source.fields.vss;
    if (!info.name && source.fields.name) info.name = source.fields.name;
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
      const player = findPlayer(id);
      if (activePlayer !== player) {
        markPlayer(player, id);
        blockAuto(null);
        candidates = [];
        resetSelection();
      }
      if (player) {
        // Never activate or change CC while the watch player is attaching
        // media. Passive timed-text interception remains in place.
        const movie = location.pathname === '/watch' && player.querySelector('video');
        if (movie && movie.readyState < 2 && (movie.currentSrc || movie.src || movie.srcObject)) return;
        let on = subtitlesOn(player);
        if (on === null) return;
        const response = player.getPlayerResponse();
        const listed = response.captions?.playerCaptionsTracklistRenderer?.captionTracks;
        const tracks = listed?.length ? listed : player.getOption('captions','tracklist');
        candidates = Array.from(tracks || [], describe).filter(eligible).sort((a,b) => a.rank - b.rank);
        const best = candidates.find(item => resolve(item, candidates) === item);
        if (!on) {
          blockAuto(null);
          const enable = !activationUsed && best && activate(player);
          if (!enable) {
            if (Date.now() >= activatingUntil) {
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
        const observed = describe(player.getOption('captions','track'));
        blockAuto(observed?.auto && !allowAuto ? player : null);
        const current = resolve(observed, candidates);
        const desired = key(best);
        if (wanted !== desired) { wanted = desired; applied = false; attempts = 0; }
        if (wanted && key(current) === wanted) applied = true;
        if (current && best && current.rank === best.rank && current.lang.toLowerCase() !== best.lang.toLowerCase() &&
            sameLanguage(current.lang, best.lang)) applied = true;
        if (best && !applied && attempts < 3 && player.setOption) {
          announce(player, id, best, false);
          attempts++;
          if (!active || document.hidden || videoId() !== id || !playable(player, id) || subtitlesOn(player) !== true) return;
          select(player, best);
          const selected = resolve(describe(player.getOption('captions','track')), candidates);
          if (eligible(selected) && key(selected) === wanted && subtitlesOn(player) === true) {
            applied = true;
            announce(player, id, selected, true);
          }
        } else {
          announce(player, id, current, !!current);
        }
        return;
      }
    } catch {}
  }

  document.addEventListener('click', event => {
    if (!active || !event.isTrusted) return;
    const button = event.target.closest?.('.ytp-subtitles-button[aria-pressed="true"]');
    const player = button?.closest(playerSelector);
    const id = videoId();
    if (!id || !player || !playable(player, id)) return;
    prepare(id);
    activationUsed = true;
    activatingUntil = 0;
    clearTimeout(reloadTimer);
  }, true);

  document.addEventListener('loadeddata', event => {
    if (active && location.pathname === '/watch' && event.target?.matches?.('video') &&
        event.target.closest(playerSelector)) choose();
  }, true);

  document.addEventListener('tubelens-pc-caption-loaded', event => {
    if (event.detail !== lastTrack) return;
    loaded = true;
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
    resetSelection();
    markPlayer(null);
    candidates = [];
    clearInterval(timer);
    blockAuto(null);
    if (active) {
      choose();
      timer = setInterval(choose, 650);
    }
  });
  document.dispatchEvent(new CustomEvent('tubelens-pc-caption-ready'));
})();
