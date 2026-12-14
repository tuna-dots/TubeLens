// SPDX-License-Identifier: GPL-3.0-only
'use strict';

const TubeLensTrack = (() => {
  const MAX_TRACK_BYTES = 6 * 1024 * 1024;
  const MAX_ROWS = 40_000;
  const MAX_LINE_LENGTH = 2000;
  const DEFAULT_DURATION = 5;
  const LIVE_CHAT_ROWS = 'yt-live-chat-text-message-renderer,yt-live-chat-paid-message-renderer,yt-live-chat-membership-item-renderer';
  const CLIPPING_OVERFLOW = /^(auto|scroll|hidden|clip|overlay)$/;
  const SHORTHAND_DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
  const VTT_ENTITIES = {
    amp: '&',
    apos: "'",
    gt: '>',
    lrm: '\u200e',
    lt: '<',
    nbsp: '\u00a0',
    quot: '"',
    rlm: '\u200f',
  };

  function normalizeText(text) {
    if (typeof text !== 'string') return '';
    return text.normalize('NFC').replace(/[\u200b\ufeff]/g, '').replace(/\s+/gu, ' ').trim();
  }

  function withinTrackLimit(raw) {
    if (typeof raw !== 'string' || raw.length > MAX_TRACK_BYTES) return false;
    if (raw.length * 3 <= MAX_TRACK_BYTES) return true;
    let bytes = 0;
    for (let i = 0; i < raw.length; i++) {
      const point = raw.codePointAt(i);
      if (point > 0xffff) {
        bytes += 4;
        i++;
      } else if (point > 0x7ff) {
        bytes += 3;
      } else {
        bytes += point > 0x7f ? 2 : 1;
      }
      if (bytes > MAX_TRACK_BYTES) return false;
    }
    return true;
  }

  function time(value, scale = 1) {
    if (typeof value === 'string' && SHORTHAND_DECIMAL.test(value.trim())) {
      value = Number(value);
    }
    return Number.isFinite(value) ? value / scale : NaN;
  }

  function addRows(rows, start, duration, text) {
    if (!Number.isFinite(start) || start < 0 || typeof text !== 'string') return;
    const end = start + (Number.isFinite(duration) && duration > 0 ? duration : DEFAULT_DURATION);
    for (const line of text.split(/\r\n?|\n/)) {
      if (rows.length === MAX_ROWS) break;
      let source = normalizeText(line);
      if (source.length > MAX_LINE_LENGTH) {
        source = source.slice(0, MAX_LINE_LENGTH).replace(/[\ud800-\udbff]$/, '').trimEnd();
      }
      if (source) rows.push({ start, end: Number.isFinite(end) ? end : start + DEFAULT_DURATION, source });
    }
  }

  function decodeJson3(raw, rows) {
    const track = JSON.parse(raw);
    if (!Array.isArray(track?.events)) return;
    for (const event of track.events) {
      if (rows.length === MAX_ROWS) break;
      if (!Array.isArray(event?.segs)) continue;
      const text = event.segs.map(seg => typeof seg?.utf8 === 'string' ? seg.utf8 : '').join('');
      addRows(rows, time(event.tStartMs, 1000), time(event.dDurationMs, 1000), text);
    }
  }

  function vttTime(value) {
    const match = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/.exec(value);
    if (!match) return NaN;
    return Number(match[1] || 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(match[4]) / 1000;
  }

  function plainCueText(text) {
    // Cue markup is stripped without using an HTML parser. The result is text.
    return text.replace(/<br\s*\/?>/gi, '\n')
      .replace(/<(?:\/?[a-z][^<>\r\n]*|[\d:.]+)>/gi, '')
      .replace(/&(#(?:x[\da-f]+|\d+)|[a-z]+);/gi, (entity, name) => {
        if (Object.hasOwn(VTT_ENTITIES, name)) return VTT_ENTITIES[name];
        if (name[0] !== '#') return entity;
        const point = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
        if (point === 0 || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return '\ufffd';
        return String.fromCodePoint(point);
      });
  }

  function decodeVtt(raw, rows) {
    const blocks = raw.replace(/\r\n?/g, '\n').split(/\n(?:[ \t]*\n)+/);
    for (const block of blocks) {
      if (rows.length === MAX_ROWS) break;
      const lines = block.split('\n');
      if (/^(?:WEBVTT|NOTE|STYLE|REGION)(?:[ \t]|$)/.test(lines[0])) continue;
      const timingIndex = lines[0].includes('-->') ? 0 : 1;
      const timing = /^\s*(\S+)\s+-->(?:[ \t]+(\S+))?(?:[ \t].*)?$/.exec(lines[timingIndex] || '');
      if (!timing) continue;
      const start = vttTime(timing[1]);
      const end = vttTime(timing[2] || '');
      addRows(rows, start, end - start, plainCueText(lines.slice(timingIndex + 1).join('\n')));
    }
  }

  function xmlText(element) {
    const parts = [];
    let node = element.firstChild;
    while (node) {
      if (node.nodeType === 3 || node.nodeType === 4) {
        parts.push(node.nodeValue);
      } else if (node.nodeType === 1) {
        const name = node.localName.toLowerCase();
        if (name === 'br') {
          parts.push('\n');
        } else if (name !== 'script' && name !== 'style' && node.firstChild) {
          node = node.firstChild;
          continue;
        }
      }
      while (node !== element && !node.nextSibling) node = node.parentNode;
      node = node === element ? null : node.nextSibling;
    }
    return parts.join('');
  }

  function decodeXml(raw, rows) {
    if (/<!\s*doctype\b/i.test(raw)) return;
    const document = new DOMParser().parseFromString(raw, 'application/xml');
    const root = document.documentElement;
    if (document.doctype || !root) return;
    const transcript = root.localName === 'transcript';
    const container = transcript ? root : root.localName === 'timedtext'
      ? Array.from(root.children).find(child => child.localName === 'body')
      : undefined;
    if (!container) return;
    const entryName = transcript ? 'text' : 'p';
    const startAttr = transcript ? 'start' : 't';
    const durationAttr = transcript ? 'dur' : 'd';
    const scale = transcript ? 1 : 1000;
    for (const entry of container.children) {
      if (rows.length === MAX_ROWS) break;
      if (entry.localName !== entryName) continue;
      addRows(rows, time(entry.getAttribute(startAttr), scale), time(entry.getAttribute(durationAttr), scale), xmlText(entry));
    }
  }

  function decodeTrack(raw) {
    if (!withinTrackLimit(raw)) return [];
    const input = raw.trimStart();
    const rows = [];
    try {
      if (input[0] === '{' || input[0] === '[') {
        decodeJson3(input, rows);
      } else if (input[0] === '<') {
        decodeXml(input, rows);
      } else {
        decodeVtt(input, rows);
      }
    } catch {
      return [];
    }
    return rows.sort((left, right) => left.start - right.start);
  }

  function videoId(input) {
    try {
      const url = new URL(input, 'https://www.youtube.com/');
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
      const queryId = url.searchParams.get('v');
      if (queryId && /^[\w-]+$/.test(queryId)) return queryId;
      const path = /^\/(?:shorts|embed|live)\/([^/]+)(?:\/|$)/.exec(url.pathname);
      if (!path) return '';
      const id = decodeURIComponent(path[1]);
      return /^[\w-]+$/.test(id) ? id : '';
    } catch {
      return '';
    }
  }

  function nativeTrack(video) {
    return Array.from(video?.textTracks || []).find(track =>
      track.mode === 'showing' && (track.kind === 'captions' || track.kind === 'subtitles') && track.cues?.length > 0);
  }

  function nativeRows(track) {
    const rows = [];
    for (const cue of Array.from(track?.cues || [])) {
      if (rows.length === MAX_ROWS) break;
      if (typeof cue.text !== 'string') continue;
      const start = time(cue.startTime);
      addRows(rows, start, time(cue.endTime) - start, plainCueText(cue.text));
    }
    return rows.sort((left, right) => left.start - right.start);
  }

  function intersect(area, clip, clipX = true, clipY = true) {
    if (clipX) {
      area.left = Math.max(area.left, clip.left);
      area.right = Math.min(area.right, clip.right);
    }
    if (clipY) {
      area.top = Math.max(area.top, clip.top);
      area.bottom = Math.min(area.bottom, clip.bottom);
    }
    return area.left < area.right && area.top < area.bottom;
  }

  function clippingRect(node) {
    const rect = node.getBoundingClientRect();
    const width = rect.right - rect.left;
    const height = rect.bottom - rect.top;
    const scaleX = node.offsetWidth > 0 ? width / node.offsetWidth : 1;
    const scaleY = node.offsetHeight > 0 ? height / node.offsetHeight : 1;
    const left = rect.left + (node.clientLeft || 0) * scaleX;
    const top = rect.top + (node.clientTop || 0) * scaleY;
    return {
      left,
      top,
      right: left + (Number.isFinite(node.clientWidth) ? node.clientWidth * scaleX : width),
      bottom: top + (Number.isFinite(node.clientHeight) ? node.clientHeight * scaleY : height),
    };
  }

  function visibleChat(element, boundary) {
    const row = element?.closest?.(LIVE_CHAT_ROWS) || element;
    const doc = row?.ownerDocument;
    const view = doc?.defaultView;
    if (!row?.isConnected || !view || view.closed || doc.hidden ||
        (doc.visibilityState && doc.visibilityState !== 'visible')) return false;

    const viewport = view.visualViewport;
    const left = viewport?.offsetLeft ?? 0;
    const top = viewport?.offsetTop ?? 0;
    const width = viewport?.width ?? (doc.documentElement?.clientWidth || view.innerWidth);
    const height = viewport?.height ?? (doc.documentElement?.clientHeight || view.innerHeight);
    const area = { left, top, right: left + width, bottom: top + height };
    if (!intersect(area, row.getBoundingClientRect())) return false;

    for (let node = row; node; node = node.parentElement || node.getRootNode?.().host) {
      const style = view.getComputedStyle(node);
      if (node.hidden || style.display === 'none' || style.visibility === 'hidden' ||
          style.visibility === 'collapse' || style.opacity === '0' || style.contentVisibility === 'hidden') return false;
      if (node !== row) {
        const [overflowX, overflowY = overflowX] = (style.overflow || '').split(/\s+/);
        const clipX = CLIPPING_OVERFLOW.test(style.overflowX || overflowX);
        const clipY = CLIPPING_OVERFLOW.test(style.overflowY || overflowY);
        if ((clipX || clipY) && !intersect(area, clippingRect(node), clipX, clipY)) return false;
      }
      if (node === boundary) return true;
    }
    return !boundary;
  }

  // The lookahead uses the real scroll pane and its visible aperture.
  const hiddenComment='[hidden],[inert],[aria-hidden=true]';
  function hiddenCommentStyle(style){
    return style.display==='none'||style.visibility!=='visible'||style.opacity==='0'||style.contentVisibility==='hidden';
  }
  const scrolls=(node,style)=>/^(auto|scroll|overlay)$/.test(style.overflowY)&&node.scrollHeight>node.clientHeight;

  function commentLookahead(root, visible, hidden = node=>node.closest(hiddenComment)){
    const win=root.ownerDocument.defaultView;
    let pane;
    for(let node=visible.parentElement;node;node=node.parentElement){
      if(scrolls(node,win.getComputedStyle(node))){pane=node;break;}
      if(node===root)break;
    }
    if(!pane)return null;
    const vp=win.visualViewport;
    const left=vp?.offsetLeft??0,top=vp?.offsetTop??0;
    const area={left,top,right:left+(vp?.width??win.innerWidth),bottom:top+(vp?.height??win.innerHeight)};
    if(!intersect(area,clippingRect(pane)))return null;
    for(let node=pane.parentElement;node&&root.contains(node);node=node.parentElement){
      const style=win.getComputedStyle(node);
      const x=CLIPPING_OVERFLOW.test(style.overflowX),y=CLIPPING_OVERFLOW.test(style.overflowY);
      if((x||y)&&!intersect(area,clippingRect(node),x,y))return null;
    }
    const limit=area.bottom+(area.bottom-area.top);
    return node=>{
      if(!pane.contains(node)||hidden(node))return Infinity;
      const rect=node.getBoundingClientRect();
      if(!rect.width||!rect.height||rect.top<area.bottom||rect.top>=limit)return Infinity;
      const next={...area,top:area.bottom,bottom:limit};
      if(!intersect(next,rect))return Infinity;
      for(let parent=node;parent!==pane;parent=parent.parentElement){
        const style=win.getComputedStyle(parent);
        if(hiddenCommentStyle(style)||scrolls(parent,style))return Infinity;
        if(parent===node)continue;
        // Inner clippers move with the row. Keep their clipping in force.
        const x=CLIPPING_OVERFLOW.test(style.overflowX),y=CLIPPING_OVERFLOW.test(style.overflowY);
        if((x||y)&&!intersect(next,clippingRect(parent),x,y))return Infinity;
      }
      return rect.top;
    };
  }

  // Skip whole social messages before batching. This is a limited heuristic.
  function sensitiveSocialText(value) {
    const text = value.normalize('NFKC').replace(/[\u200B-\u200D\u2060\uFEFF]/g, '');
    return /[\p{L}\p{N}._%+-]{1,64}@[\p{L}\p{N}.-]{1,190}\.\p{L}{2,}/u.test(text) ||
      /(?:^|\D)(?:\+?\d[ ().-]{0,3}){8,14}\d(?!\d)/.test(text) ||
      /(?:sk-(?:proj-)?|github_pat_|gh[pousr]_)[a-zA-Z0-9_-]{16,}/.test(text);
  }

  return { decodeTrack, videoId, nativeTrack, nativeRows, normalizeText, LIVE_CHAT_ROWS, visibleChat, sensitiveSocialText, commentLookahead };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = TubeLensTrack;
