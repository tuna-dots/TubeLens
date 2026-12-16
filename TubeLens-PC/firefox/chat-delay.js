// SPDX-License-Identifier: GPL-3.0-only
'use strict';

function tubeLensChatDelay(signal, changed = () => {}) {
  const clockAttribute = 'data-tubelens-pc-chat-clock';
  const heldAttribute = 'data-tubelens-pc-chat-held';
  const lease = 1500;
  if (window === window.top) {
    let generation = 0;
    return {
      clock(input, output) {
        if (!Number.isFinite(input) || !Number.isFinite(output) || input < 0 || output < -1) return;
        document.documentElement?.setAttribute(clockAttribute, `${generation},${input},${output},${Date.now() + lease}`);
      },
      reset() {
        generation++;
        document.documentElement?.removeAttribute(clockAttribute);
      },
    };
  }

  let parentRoot;
  if (/^\/live_chat(?:_replay)?\/?$/.test(location.pathname)) {
    try { parentRoot = window.top.document.documentElement; } catch { /* Cross-origin chat. */ }
  }
  if (!parentRoot) return {clock() {}, reset() {}};

  const selector = [
    'yt-live-chat-text-message-renderer',
    'yt-live-chat-paid-message-renderer',
    'yt-live-chat-paid-sticker-renderer',
    'yt-live-chat-membership-item-renderer',
    'yt-live-chat-sponsorships-gift-purchase-announcement-renderer',
    'yt-live-chat-sponsorships-gift-redemption-announcement-renderer',
  ].join(',');
  const held = new Map();
  let known = new WeakMap();
  let current, timeout;
  const deleted = '[is-deleted],[deleted]';

  function identity(row) {
    return [row.getAttribute('id'), row.getAttribute('data-message-id'),
      row.querySelector('#author-name')?.textContent, row.querySelector('#message')?.textContent].join('\0');
  }

  function release(row) {
    row.removeAttribute(heldAttribute);
    if (held.delete(row)) changed();
  }

  function reset() {
    current = null;
    clearTimeout(timeout);
    timeout = null;
    rows.disconnect();
    for (const row of held.keys()) release(row);
    known = new WeakMap();
  }

  function consider(row) {
    if (!row.isConnected || row.ownerDocument !== document) {
      release(row);
      return;
    }
    const key = identity(row);
    let entry = known.get(row);
    // YouTube may replace the text with a moderation notice in the same row.
    if (!entry || (entry.key !== key && !row.matches(deleted))) {
      entry = {key, due: current.input};
      known.set(row, entry);
    }
    if (entry.due !== null && current.output < entry.due) {
      const previous = held.get(row);
      if (!previous) row.setAttribute(heldAttribute, '');
      held.set(row, entry);
      if (previous !== entry) changed();
    } else {
      entry.due = null;
      release(row);
    }
  }

  const rows = new MutationObserver(records => {
    const fresh = readClock();
    if (!fresh) { reset(); return; }
    if (fresh.generation !== current.generation || fresh.input < current.input) {
      updateClock();
      return;
    }
    current = fresh;
    const changed = new Set();
    for (const record of records) {
      const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      if (target?.closest('.tubelens-pc-result')) continue;
      const ancestor = target?.closest(selector);
      if (ancestor) changed.add(ancestor);
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1 || node.matches('.tubelens-pc-result')) continue;
        if (node.matches(selector)) changed.add(node);
        for (const row of node.querySelectorAll(selector)) changed.add(row);
      }
    }
    for (const row of changed) consider(row);
    revealDue();
  });

  function readClock() {
    const values = parentRoot.getAttribute(clockAttribute)?.split(',').map(Number);
    if (values?.length !== 4 || !values.every(Number.isFinite)) return null;
    const [generation, input, output, expires] = values;
    const remaining = expires - Date.now();
    if (input < 0 || output < -1 || remaining <= 0 || remaining > lease) return null;
    return {generation, input, output, remaining};
  }

  function revealDue() {
    for (const [row, entry] of held) {
      if (entry.due <= current.output) entry.due = null;
      if (entry.due === null || !row.isConnected || row.ownerDocument !== document) release(row);
    }
  }

  function updateClock() {
    const next = readClock();
    if (!next) { reset(); return; }
    if (current && (next.generation !== current.generation || next.input < current.input)) reset();
    if (!current) {
      for (const row of document.querySelectorAll(selector)) known.set(row, {key: identity(row), due: null});
      rows.observe(document, {subtree: true, childList: true, characterData: true, attributes: true,
        attributeFilter: ['id', 'data-message-id', 'is-deleted', 'deleted']});
    }
    current = next;
    revealDue();
    if (timeout === null || timeout === undefined) {
      timeout = setTimeout(() => {
        timeout = null;
        updateClock();
      }, next.remaining);
    }
  }

  const marker = new MutationObserver(updateClock);
  function connect() {
    marker.observe(parentRoot, {attributes: true, attributeFilter: [clockAttribute]});
    updateClock();
  }
  const disconnect=()=>{marker.disconnect();reset();};
  signal?.addEventListener('abort',disconnect,{once:true});
  window.addEventListener('pagehide',disconnect,{signal});
  window.addEventListener('pageshow', connect,{signal});
  connect();
  return {
    clock() {}, reset,
    heldRows: () => held.entries(),
    isHeld: row => held.has(row),
    // A due row can still use its result after release. A clock reset or a
    // recycled renderer invalidates the old entry before it can be displayed.
    valid(row, entry) {
      const fresh = readClock();
      return fresh && fresh.generation === current?.generation && fresh.input >= current.input &&
        known.get(row) === entry && row.isConnected && row.ownerDocument === document &&
        !row.matches(deleted) && identity(row) === entry.key;
    },
  };
}
