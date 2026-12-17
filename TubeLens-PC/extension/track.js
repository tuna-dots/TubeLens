// SPDX-License-Identifier: GPL-3.0-only
'use strict';

const TubeLensTrack = (() => {
  const MAX_TRACK_BYTES = 16 * 1024 * 1024;
  const MAX_ROWS = 80_000;
  const MAX_CUE_DURATION = 120;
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

  function cueLowerBound(rows, time) {
    let first = 0;
    let last = rows.length;
    while (first < last) {
      const middle = first + Math.floor((last - first) / 2);
      if (rows[middle].start < time) first = middle + 1;
      else last = middle;
    }
    return first;
  }

  // Callers keep cues sorted and discard durations over MAX_CUE_DURATION.
  function cueWindow(rows, now, ahead) {
    const result = [];
    for (let i = cueLowerBound(rows, now - MAX_CUE_DURATION); i < rows.length; i++) {
      const row = rows[i];
      if (row.start > now + ahead) break;
      if (row.end > now) result.push(row);
    }
    return result;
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
    const cues = track?.cues;
    for (let i = 0; cues && i < cues.length && rows.length < MAX_ROWS; i++) {
      const cue = cues[i];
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

  function visibleChat(element, boundary, ahead = false) {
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
    if (ahead) {
      // Only extend the active scrollport. A closed thread or a clipped
      // nested container must never inherit the extra vertical range.
      if (!boundary || !boundary.contains(row)) return false;
      if (boundary !== doc.documentElement && !intersect(area, clippingRect(boundary))) return false;
      const distance = area.bottom - area.top;
      area.top = area.bottom;
      area.bottom += distance;
    }
    if (!intersect(area, row.getBoundingClientRect())) return false;

    const root = doc.documentElement;
    const rootStyle = view.getComputedStyle(root);
    const bodyScrollsViewport = doc.scrollingElement === doc.body ||
      (rootStyle.overflowX === 'visible' && rootStyle.overflowY === 'visible');
    let fixedToViewport = false;
    for (let node = row; node; node = node.parentElement || node.getRootNode?.().host) {
      const style = view.getComputedStyle(node);
      // YouTube's custom text elements can shadow HTMLElement.hidden with
      // a truthy member even when no HTML hidden attribute is present.
      if (node.hasAttribute('hidden') || style.display === 'none' || style.visibility === 'hidden' ||
          style.visibility === 'collapse' || style.opacity === '0' || style.contentVisibility === 'hidden') return false;
      // The viewport bounds root scrolling. The document's box moves as the page
      // scrolls, so using its client size here would clip visible content twice.
      // A viewport-fixed panel also escapes overflow clips on its ancestors.
      if (ahead && node === boundary) return true;
      if (node !== row && node !== root && !fixedToViewport && !(node === doc.body && bodyScrollsViewport)) {
        const [overflowX, overflowY = overflowX] = (style.overflow || '').split(/\s+/);
        const clipX = CLIPPING_OVERFLOW.test(style.overflowX || overflowX);
        const clipY = CLIPPING_OVERFLOW.test(style.overflowY || overflowY);
        if ((clipX || clipY) && !intersect(area, clippingRect(node), clipX, clipY)) return false;
      }
      if (style.position === 'fixed' && node.offsetParent === null) fixedToViewport = true;
      if (node === boundary) return true;
    }
    return !boundary;
  }

  // Skip whole social messages before batching. This is a limited heuristic.
  function sensitiveSocialText(value) {
    const text = value.normalize('NFKC').replace(/[\u200B-\u200D\u2060\uFEFF]/g, '');
    return /[\p{L}\p{N}._%+-]{1,64}@[\p{L}\p{N}.-]{1,190}\.\p{L}{2,}/u.test(text) ||
      /(?:^|\D)(?:\+?\d[ ().-]{0,3}){8,14}\d(?!\d)/.test(text) ||
      /(?:sk-(?:proj-)?|github_pat_|gh[pousr]_)[a-zA-Z0-9_-]{16,}/.test(text);
  }

  function splitCaptionText(text, durations, lang) {
    const fragments = Array(durations.length).fill('');
    if (!fragments.length || !text) return fragments;
    fragments[0] = text;
    if (fragments.length === 1 || typeof Intl.Segmenter !== 'function') return fragments;

    const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    const language = typeof lang === 'string' ? lang.toLowerCase().split(/[-_]/, 1)[0] : '';
    const wordStarts = new Set();
    if (/^(?:ja|zh|yue|th|lo|km|my)$/.test(language)) {
      const words = new Intl.Segmenter(language, { granularity: 'word' });
      for (const word of words.segment(text)) {
        if (word.isWordLike) wordStarts.add(word.index);
      }
    }

    const boundaries = [{ offset: 0, width: 0 }];
    const byStrength = [[], [], []];
    const opening = /^[\p{Ps}\p{Pi}]/u;
    const closing = /^[\p{Pe}\p{Pf},.:;!?%‰٪、。，！？；：،؛؟۔।॥៖]/u;
    const sentenceEnd = /[\p{Sentence_Terminal}…][\p{Pe}\p{Pf}"']*$/u;
    const phraseEnd = /[,;:、，；：،؛៖—–][\p{Pe}\p{Pf}"']*$/u;
    const measurementUnit = /^(?:°[CF]|ns|ms|s|m|min|h|[kMG]?Hz|mm|cm|km|mg|kg|g|ml|mL|L|ℓ|µm|μm|kW|W|MB|GB|TB|USD|EUR|JPY|KRW)(?=\s|[\p{P}]|$)/u;
    const article = {
      en: /(?:^|\s)(?:the|a|an|my|your|his|her|our|their)$/iu,
      es: /(?:^|\s)(?:el|la|los|las|un|una|unos|unas)$/iu,
      fr: /(?:^|\s)(?:le|la|les|un|une|des)$/iu,
      de: /(?:^|\s)(?:der|die|das|den|dem|des|ein|eine|einen|einem|einer)$/iu,
      it: /(?:^|\s)(?:il|lo|la|gli|le|un|una)$/iu,
      pt: /(?:^|\s)(?:o|a|os|as|um|uma|uns|umas)$/iu,
    }[language];
    const dependentWord = /^(?:수|줄|것(?:이|은|을|도|만|처럼)?|거(?:예요|야|죠|라|라고|라서)?|데|게|적|지|때|뿐|중)(?=\s|[,.!?…]|$)/u;
    const closelyLinked = [
      [/(?:^|\s)수$/u, /^(?:있|없)/u],
      [/(?:^|\s)줄$/u, /^(?:알|몰|모르)/u],
      [/(?:^|\s)(?:것(?:이)?|거)$/u, /^같/u],
      [/[아어여해]$/u, /^(?:보(?:다|고|면|세요|자|니까|는)|봤|주(?:다|고|세요|면|는)|줬|주세요|두(?:다|고|면|세요)|뒀|놓(?:다|고|면|으세요)|놨)/u],
      [/야$/u, /^(?:하|합|한|할|해|했|되|돼|됐)/u],
      [/고$/u, /^있/u],
    ];
    let width = 0;
    let previous = '';
    let afterSpace = false;
    for (const { segment, index } of graphemes.segment(text)) {
      if (/^\s+$/u.test(segment)) {
        afterSpace = true;
        continue;
      }
      const afterPunctuation = /^[、。，！？；：،؛؟۔।॥៖]$/u.test(previous) ||
        (wordStarts.size > 0 && /^[\p{Pe}\p{Pf}]$/u.test(previous));
      if (width && (afterSpace || wordStarts.has(index) || afterPunctuation) &&
          !opening.test(previous) && !closing.test(segment)) {
        const tail = text.slice(Math.max(0, index - 32), index).trimEnd();
        const strength = sentenceEnd.test(tail) ? 2 : phraseEnd.test(tail) ? 1 : 0;
        // Keep common Korean grammatical groups together, even when a cue is short.
        const hangul = previous.charCodeAt(0) - 0xac00;
        const modifier = hangul >= 0 && hangul < 11172 && [0, 4, 8].includes(hangul % 28);
        const head = language === 'ko' && strength === 0 ? text.slice(index, index + 24) : '';
        const joined = head && ((modifier && dependentWord.test(head)) ||
          closelyLinked.some(([before, after]) => before.test(tail) && after.test(head)));
        const number = afterSpace && /\p{Nd}$/u.test(tail);
        const measurement = number && measurementUnit.test(text.slice(index, index + 10));
        const groupedNumber = number && /[\u00a0\u202f]/u.test(text[index - 1]) &&
          /^\p{Nd}{3}(?!\p{Nd})/u.test(text.slice(index, index + 8));
        if (!joined && !measurement && !groupedNumber && !(strength === 0 && article?.test?.(tail))) {
          byStrength[strength].push(boundaries.length);
          boundaries.push({ offset: index, width });
        }
      }
      previous = segment;
      afterSpace = false;
      width++;
    }
    boundaries.push({ offset: text.length, width });
    const last = boundaries.length - 1;
    if (last === 1) return fragments;

    const weights = durations.map(duration => Number.isFinite(duration) && duration > 0 ? duration : 0);
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    const average = width / fragments.length;
    const enoughWords = last >= fragments.length;
    const lowerBound = (indices, before) => {
      let lo = 0;
      let hi = indices.length;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (before(indices[mid])) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    };

    let start = 0;
    let elapsed = 0;
    for (let slot = 0; slot < fragments.length - 1; slot++) {
      elapsed += weights[slot];
      const target = total ? width * (elapsed / total) : average * (slot + 1);
      // When there are enough words, leave at least one for every remaining slot.
      const min = enoughWords || slot === 0 ? start + 1 : start;
      const max = enoughWords ? last - (fragments.length - 1 - slot) : last;
      let best = min;
      let bestScore = Infinity;
      const consider = (candidate, strength) => {
        if (candidate < min || candidate > max) return;
        const single = candidate === start + 1 && boundaries[candidate].width - boundaries[start].width < average / 2;
        const score = Math.abs(boundaries[candidate].width - target) + (single && !strength ? average * 0.22 : 0) -
          strength * average * 0.28;
        if (score < bestScore || (score === bestScore && candidate > best)) {
          best = candidate;
          bestScore = score;
        }
      };
      if (!enoughWords) {
        consider(start, 0);
        consider(last, 0);
      }
      for (const [strength, indices] of byStrength.entries()) {
        const from = lowerBound(indices, index => index < min);
        const to = lowerBound(indices, index => index <= max);
        if (from === to) continue;
        const near = lowerBound(indices, index => boundaries[index].width < target);
        const right = Math.min(to - 1, Math.max(from, near));
        consider(indices[right], strength);
        if (right > from) consider(indices[right - 1], strength);
        if (indices[right] === start + 1 && right + 1 < to) consider(indices[right + 1], strength);
      }
      fragments[slot] = text.slice(boundaries[start].offset, boundaries[best].offset);
      start = best;
    }
    fragments[fragments.length - 1] = text.slice(boundaries[start].offset);
    return fragments;
  }

  // Authored cues carry editorial timing. Missing punctuation alone is not
  // evidence that the next cue belongs to the same sentence.
  const linkingEnd = /[,،、，､﹐﹑՝⹁]$/u;
  const dialogueStart = /^(?:\p{Dash_Punctuation}|>>|[►▶♪♫]|[\p{Ps}\p{Pi}"']|[\p{L}\p{M}\p{N} ._'’-]{1,24}[:：](?!\d))/u;
  const sentenceStops = /(?:\.{2,}|\.(?=[\p{Pe}\p{Pf}"']*(?:\s|$))|(?:(?!\.)[\p{Sentence_Terminal}…])+)[\p{Pe}\p{Pf}"']*/gu;
  // Short grammatical bridges supplement the shared punctuation and timing
  // rules. Unrecognised languages keep their cue boundaries by default.
  const bridges = {
    en: /^(?:because|which|whose|whom|whereas|although|unless|while|with|without|into|from|of|through|about|was|were|is|are|has|have|had|will|would|could|should|can|must)\s/iu,
    es: /^(?:que|porque|aunque|mientras|para|con|sin|del?)\s/iu,
    pt: /^(?:que|porque|embora|enquanto|para|com|sem|de)\s/iu,
    fr: /^(?:que|qui|dont|avec|parce que|sans|pendant|pour|de)\s/iu,
    de: /^(?:weil|dass|damit|obwohl|wenn|während|mit|ohne|von)\s/iu,
    it: /^(?:che|perché|mentre|senza|con|di|per)\s/iu,
    ru: /^(?:что|чтобы|потому что|котор(?:ый|ая|ое|ые)|без|для)\s/iu,
    tr: /^(?:için|çünkü|rağmen|olarak|gibi)\s/iu,
    vi: /^(?:vì|rằng|để|với|của|mặc dù)\s/iu,
    id: /^(?:karena|yang|dengan|tanpa|untuk|dari)\s/iu,
    ar: /^(?:لأن|الذي|التي|الذين|حيث|بدون|إلى)\s/u,
    hi: /^(?:क्योंकि|जिसे|जिसने|जिससे|ताकि|के लिए)\s/u,
    th: /^(?:เพราะว่า|เพื่อที่จะ|ซึ่ง|เนื่องจาก)/u,
    zh: /^(?:所以|但是|而且|的话|的时候)/u,
  };
  function continuesCue(left, right, language) {
    if (dialogueStart.test(right) || /[\p{Pe}\p{Pf}"'…:：;；؛]$/u.test(left)) return false;
    if (linkingEnd.test(left) || /^[,،、，]/u.test(right)) return true;
    if (language === 'ja') return /(?:[をへがのは]|には|から|ので|けれども|ながら|という|として|について|にとって|ために|ように)$/u.test(left);
    if (language === 'ko') return /(?:[을를]|에서|지만|면서|니까|려고|때문에|위해서|는데|그리고)$/u.test(left);
    if (language === 'zh' && /[的把被和与從从給给]$/u.test(left)) return true;
    if (language === 'en' && /(?:^|\s)(?:a|an|the|to|of|with|for|from|if|because|that|my|your|our|their|is|are|was|were|will|would|could|should|must|can)$/iu.test(left)) return true;
    // A capitalized new cue is normally a fresh thought. A numeral can
    // continue "paid / 3.5 euros", but never join a numbered list.
    if (/^\p{Lu}/u.test(right)) return false;
    if (/^\p{N}/u.test(right) && !/^\p{N}+[.)、:](?!\p{N})/u.test(right)) return /\p{Ll}$/u.test(left);
    return Object.hasOwn(bridges,language) && bridges[language].test(right);
  }

  // Keep the original cue slots. A cue may contain the end of one sentence
  // and the start of another; only those fragments share its time budget.
  function sentenceRows(rows, lang, auto = false) {
    const language = String(lang || '').toLowerCase().split(/[-_]/,1)[0];
    const result = [];
    let unit, previous;
    const compactScript = /^(?:ja|zh)$/.test(language) || (!auto && /^(?:yue|th|km|lo|my)$/.test(language));
    const speaker = /^(?:[-–—]\s|>>|[\p{L}\p{M} .'-]{1,24}[:：]\s)/u;
    const standalone = /^(?:[\[(【（].*[\])】）]|[♪♫].*|.*[♪♫])$/u;
    const endings = !auto ? sentenceStops : /(?:[.!?…]+(?=[”’"')\]]*(?:\s|$))|[。！？]+)[”’"')\]」』】]*/gu;
    const abbrev = /(?:^|\s)(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|e\.g|i\.e|[A-Z]|(?:[A-Z]\.)+[A-Z])\.$/i;
    for (const raw of rows) {
      const {start,end,value} = raw;
      if (!value || end <= start) continue;
      const same = previous && start === previous.start && end === previous.end;
      if (same && previous.value === value) continue;
      const gap = start - (previous?.end ?? start);
      if (unit) {
        const stop = auto
          ? (!same && (gap > .8 || gap < -.15)) || start-unit.start > 36 || unit.durations.length >= 16
          : (!same && (gap > .35 || gap < -.05)) || end-unit.start > 10 || unit.durations.length >= 3 ||
            !continuesCue(previous.value, value, language);
        if (stop || speaker.test(value) || standalone.test(value) || unit.value.length+value.length+1>1200) unit=null;
      }
      const row = {start,end,value,parts:[]};
      result.push(row);
      previous = row;
      function add(piece,complete) {
        piece=piece.trim();
        if (!piece) return;
        if (!unit) unit={value:'',start,last:start,durations:[]};
        const compact = compactScript && !/[A-Za-z0-9]$/.test(unit.value) || /^[,.;:?!、。！？]/.test(piece);
        unit.value += (unit.value && !compact ? ' ' : '') + piece;
        unit.last=start;
        row.parts.push({unit,index:unit.durations.length});
        unit.durations.push((end-start)*piece.length/value.length);
        if(complete)unit=null;
      }
      let from=0;
      for (const match of value.matchAll(endings)) {
        const stop=match.index+match[0].length;
        const piece=value.slice(from,stop);
        if (match[0]==='.' && abbrev.test(piece) && (auto || !/(?:^|\s)(?:a|i)\.$/i.test(piece))) continue;
        add(piece,true);
        from=stop;
      }
      add(value.slice(from),standalone.test(value));
    }
    return result;
  }

  function translatedCue(row, lookup, target) {
    if (!row.parts) return lookup(row.value);
    const output=[];
    for (const {unit,index} of row.parts) {
      const text=lookup(unit.value);
      if(!text)return;
      if(text===unit.value && row.parts.length===1)return row.value;
      if(unit.text!==text || unit.target!==target){
        unit.text=text;
        unit.target=target;
        unit.chunks=splitCaptionText(text,unit.durations,target);
      }
      // A very short translation may have fewer words than time slots.
      let n=index;
      while(n>0&&!unit.chunks[n])n--;
      if(unit.chunks[n])output.push(unit.chunks[n].trim());
    }
    return output.join(/^(?:ja|zh|yue|th|lo|km|my)(?:[-_]|$)/i.test(target)?'':' ');
  }

  return { MAX_TRACK_BYTES, MAX_ROWS, MAX_CUE_DURATION, cueLowerBound, cueWindow, sentenceRows, translatedCue, splitCaptionText, decodeTrack, videoId, nativeTrack, nativeRows, normalizeText, LIVE_CHAT_ROWS, visibleChat, sensitiveSocialText };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = TubeLensTrack;
