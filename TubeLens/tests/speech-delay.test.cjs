// SPDX-License-Identifier: GPL-3.0-only
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {test} = require('node:test');
const vm = require('node:vm');

const source = readFileSync(require.resolve('../app/src/main/assets/mobile/speech-delay.js'), 'utf8');
const origin = 'https://www.youtube.com';
const step = .25;
const initial = 100;

function chatDocument(pathname = '/live_chat_replay') {
  const rows = [];
  const doc = {location: {origin, pathname}, querySelectorAll: () => rows};
  return {
    doc,
    add(display = 'block', priority = '') {
      const row = {
        id: String(rows.length + 1),
        ownerDocument: doc,
        isConnected: true,
        nodeType: 1,
        matches: () => true,
        querySelectorAll: () => [],
        closest: selector => selector === '.tubelens-result' ? null : row,
        querySelector: selector => ({textContent: selector}),
        getAttribute: () => null,
        hasAttribute: () => false,
        style: {
          getPropertyValue: () => display,
          getPropertyPriority: () => priority,
          setProperty(_name, nextDisplay, nextPriority) {
            display = nextDisplay;
            priority = nextPriority;
          },
        },
      };
      rows.push(row);
      return row;
    },
  };
}

function fixture({delayChat = false, live = delayChat, chatPath, hidden = false, pip = false, ready = () => true} = {}) {
  const captureDefinition = /^  function videoTexture\(canvas,\s*video\)\s*\{[\s\S]*?^  \}/m;
  assert.match(source, captureDefinition);
  const script = source.replace(captureDefinition,
    '  function videoTexture(canvas,video){return mockTexture(canvas,video);}');

  let clock = 0, timer, observer, box, captureReleased = 0, playCount = 0;
  const rendered = [], notices = [], restored = [], encodes = [];
  let failFrame = false, interval;
  const processor = {connect() {}, disconnect() { this.disconnected = true; }};
  const input = {connect() {}, disconnect() { this.disconnected = true; }};
  const context = {
    sampleRate: 4096 / step,
    currentTime: 0,
    createScriptProcessor: () => processor,
    createMediaStreamSource: () => input,
  };
  const video = Object.assign(new EventTarget(), {
    currentTime: initial,
    currentSrc: 'blob:source',
    videoWidth: 320,
    videoHeight: 180,
    parentElement: {},
    isConnected: true,
    seekable: {length: 1, start: () => 0, end: () => 1_000},
    playbackRate: 1,
    readyState: 4,
    volume: .5,
    muted: false,
    paused: false,
    pause() { this.paused = true; },
    async play() { ++playCount; this.paused = false; },
    after(element) { box = element; },
  });
  const chat = chatDocument(chatPath);
  const iframe = {contentDocument: chat.doc};
  const existing = chat.add();
  const scope = {
    AbortController,
    location: {origin},
    navigator: {hardwareConcurrency: 8},
    performance: {now: () => clock},
    window: new EventTarget(),
    setInterval(update, ms) { timer = update; interval = ms; return 1; },
    clearInterval() { timer = undefined; },
    mockTexture(canvas, sourceVideo) {
      return {
        draw() { canvas.stamp = sourceVideo.currentTime; },
        pixels: () => Uint8Array.from({length: 128}, (_, i) => i === 64 ? 255 : 0),
        release() { ++captureReleased; },
      };
    },
    async createImageBitmap(blob) {
      return {stamp: blob.stamp, close() {}};
    },
    document: {
      hidden,
      documentElement: {hasAttribute: name => name === 'data-tl-pip' && pip},
      querySelector: () => iframe,
      createElement(tag) {
        if (tag === 'div') return {
          style: {},
          setAttribute() {},
          attachShadow: () => ({append() {}}),
          remove() { this.removed = true; },
        };
        return {
          style: {},
          getContext: () => ({drawImage(frame) { rendered.push(frame.stamp); }}),
          toBlob(callback, type, quality) {
            encodes.push({width: this.width, height: this.height, type, quality});
            callback(failFrame ? null : {stamp: this.stamp, size: 64});
          },
        };
      },
    },
    MutationObserver: class {
      constructor(callback) { this.callback = callback; }
      observe() { observer = this; }
      disconnect() { observer = undefined; }
    },
  };
  vm.runInNewContext(script, scope);
  const handle = scope.TLMobileDelay.start({
    video, context, delayChat, live, ready,
    onRestore: time => restored.push(time),
    stream: {getAudioTracks: () => [{}]},
    valid: () => true,
    notify: value => notices.push(value),
  });

  async function tick(ms = 42) {
    clock += ms;
    timer?.();
    await Promise.resolve();
  }

  return {
    video, context, handle, chat, iframe, existing, notices, rendered, restored, encodes, interval, tick,
    breakEncoder() { failFrame = true; },
    visibility(state) { scope.document.hidden = state.hidden; pip = state.pip; },
    get current() { return scope.TLMobileDelay.current(video); },
    get playCount() { return playCount; },
    get captureReleased() { return captureReleased; },
    get boxRemoved() { return box.removed; },
    get observerConnected() { return Boolean(observer); },
    get audioDisconnected() { return processor.disconnected && input.disconnected; },
    get audioHandler() { return processor.onaudioprocess; },
    insert(row) { observer.callback([{target: row, addedNodes: [row]}]); },
    async sample(left = .75, right = .5) {
      if (!video.paused && !video.ended) video.currentTime += step;
      context.currentTime += step;
      const captured = [new Float32Array(4096).fill(left), new Float32Array(4096).fill(right)];
      const written = [new Float32Array(4096), new Float32Array(4096)];
      processor.onaudioprocess?.({
        playbackTime: context.currentTime,
        inputBuffer: {numberOfChannels: 2, getChannelData: channel => captured[channel]},
        outputBuffer: {getChannelData: channel => written[channel]},
      });
      await tick(step * 1_000);
      return written.map(channel => channel[0]);
    },
  };
}

test('delayed playback queues stereo audio, renders on its output timeline, and honors mute', async () => {
  const f = fixture();
  assert.equal(f.current, f.handle);
  assert.equal(f.video.muted, true);
  assert.equal(f.handle.muted, false);
  assert.deepEqual(await f.sample(.25, -.5), [0, 0]);
  for (let i = 1; i < 39; ++i) await f.sample();
  assert.equal(f.handle.waiting, true);
  assert.equal(f.handle.time(), initial);
  assert.deepEqual(f.rendered, [initial]);
  assert.deepEqual(await f.sample(), [.125, -.25]);
  assert.equal(f.handle.waiting, false);
  assert.equal(f.handle.time(), initial);
  assert.equal(f.video.currentTime, initial + 10);
  assert.deepEqual(await f.sample(), [.375, .25]);
  assert.equal(f.handle.time(), initial + step);
  assert.equal(f.rendered.at(-1), initial + step);

  f.handle.setMuted(true);
  assert.deepEqual(await f.sample(), [0, 0]);
  assert.equal(f.handle.time(), initial + 2 * step);
  f.handle.setMuted(false);
  assert.deepEqual(await f.sample(), [.375, .25]);
  assert.equal(f.video.muted, true);
  f.handle.stop();
});

test('pause freezes buffered audio and play resumes it before stop restores direct playback', async () => {
  const f = fixture();
  for (let i = 0; i < 41; ++i) await f.sample();
  const position = f.handle.time();
  const live = f.video.currentTime;
  f.handle.pause();
  assert.equal(f.video.paused, true);
  assert.equal(f.handle.paused, true);
  assert.deepEqual(await f.sample(), [0, 0]);
  await f.tick(5_000);
  assert.equal(f.handle.active, true);
  assert.equal(f.handle.time(), position);
  assert.equal(f.video.currentTime, live);

  await f.handle.play();
  assert.equal(f.playCount, 1);
  assert.equal(f.handle.paused, false);
  assert.deepEqual(await f.sample(), [.375, .25]);
  const resumed = f.handle.time();
  assert.equal(resumed, position + step);
  f.handle.stop();
  assert.equal(f.handle.active, false);
  assert.equal(f.current, undefined);
  assert.equal(f.video.currentTime, resumed);
  assert.equal(f.video.muted, false);
  assert.equal(f.video.paused, false);
  assert.equal(f.audioHandler, null);
  assert.equal(f.audioDisconnected, true);
  assert.equal(f.captureReleased, 1);
  assert.equal(f.boxRemoved, true);
  f.handle.stop();
  assert.equal(f.captureReleased, 1);
  assert.ok(!f.notices.includes('fallback'));
});

test('caption readiness can extend warm-up until the audio buffer reaches its limit', async () => {
  const f = fixture({ready: () => false});
  for (let i = 0; i < 71; ++i) assert.deepEqual(await f.sample(), [0, 0]);
  assert.equal(f.handle.waiting, true);
  assert.equal(f.handle.time(), initial);
  assert.deepEqual(await f.sample(), [.375, .25]);
  assert.equal(f.handle.waiting, false);
  assert.equal(f.video.currentTime, initial + 18);
  f.handle.stop();
});

test('the ended source drains delayed audio and lets the tail pause independently', async () => {
  const f = fixture();
  for (let i = 0; i < 40; ++i) await f.sample();
  f.video.ended = true;
  f.video.paused = true;
  f.video.dispatchEvent(new Event('ended'));
  assert.equal(f.handle.paused, false);
  f.handle.pause();
  assert.equal(f.handle.paused, true);
  assert.deepEqual(await f.sample(), [0, 0]);
  await f.handle.play();
  assert.equal(f.handle.paused, false);
  assert.equal(f.playCount, 0);
  for (let i = 0; i < 39; ++i) assert.deepEqual(await f.sample(), [.375, .25]);
  assert.deepEqual(await f.sample(), [0, 0]);
  assert.equal(f.handle.active, false);
  assert.equal(f.video.muted, false);
  assert.equal(f.video.currentTime, initial + 10);
});

test('seeking cancels delay without restoring the old position', async () => {
  const f = fixture();
  for (let i = 0; i < 40; ++i) await f.sample();
  f.video.currentTime = 500;
  f.video.dispatchEvent(new Event('seeking'));
  assert.equal(f.handle.active, false);
  assert.equal(f.video.currentTime, 500);
  assert.equal(f.video.muted, false);
  assert.equal(f.captureReleased, 1);
});

test('chat arriving during warm-up appears when delayed playback reaches its arrival time', async () => {
  const f = fixture({delayChat: true, chatPath: '/live_chat'});
  assert.equal(f.existing.style.getPropertyValue('display'), 'block');
  for (let i = 0; i < 4; ++i) await f.sample();
  const arriving = f.chat.add('flex', 'important');
  f.insert(arriving);
  assert.deepEqual([...f.handle.heldChat(f.chat.doc)], [arriving]);
  assert.equal(f.handle.isChatHeld(arriving), true);
  assert.equal(arriving.style.getPropertyValue('display'), 'none');
  assert.equal(arriving.style.getPropertyPriority('display'), 'important');
  for (let i = 4; i < 43; ++i) await f.sample();
  assert.equal(f.handle.time(), initial + .75);
  assert.equal(arriving.style.getPropertyValue('display'), 'none');
  await f.sample();
  assert.equal(f.handle.time(), initial + 1);
  assert.equal(arriving.style.getPropertyValue('display'), 'flex');
  assert.equal(arriving.style.getPropertyPriority('display'), 'important');
  assert.equal(f.handle.isChatHeld(arriving), false);

  const pending = f.chat.add('grid');
  f.insert(pending);
  assert.equal(pending.style.getPropertyValue('display'), 'none');
  f.handle.stop();
  assert.equal(pending.style.getPropertyValue('display'), 'grid');
  assert.equal(pending.style.getPropertyPriority('display'), '');
  assert.equal(f.observerConnected, false);
});

test('replay chat follows the captured video clock while frames are delayed', async () => {
  const f = fixture({delayChat: true, live: false});
  await f.sample();
  const arriving = f.chat.add();
  f.insert(arriving);
  assert.deepEqual([...f.handle.heldChat(f.chat.doc)], [arriving]);
  for (let i = 1; i < 40; ++i) await f.sample();
  assert.equal(f.handle.time(), initial);
  assert.equal(arriving.style.getPropertyValue('display'), 'none');
  await f.sample();
  assert.equal(f.handle.time(), initial + step);
  assert.equal(arriving.style.getPropertyValue('display'), 'block');
  assert.deepEqual([...f.handle.heldChat(f.chat.doc)], []);
  f.handle.stop();
});

test('replacing the chat frame releases held rows and keeps existing rows in the new frame visible', async () => {
  const f = fixture({delayChat: true});
  const pending = f.chat.add('grid');
  f.insert(pending);
  const replacement = chatDocument();
  const existing = replacement.add('flex');
  f.iframe.contentDocument = replacement.doc;
  await f.tick(750);
  assert.equal(pending.style.getPropertyValue('display'), 'grid');
  assert.equal(existing.style.getPropertyValue('display'), 'flex');
  const later = replacement.add();
  f.insert(later);
  assert.equal(later.style.getPropertyValue('display'), 'none');
  f.handle.stop();
  assert.equal(later.style.getPropertyValue('display'), 'block');
});


test('fallback restores the presented timestamp when seekable and keeps direct playback otherwise', async () => {
  for (const seekable of [true, false]) {
    const f = fixture({live: true});
    if (!seekable) f.video.seekable = {length: 0};
    for (let i = 0; i < 42; ++i) await f.sample();
    f.breakEncoder();
    const expected = f.handle.time() + step;
    await f.sample();
    assert.equal(f.handle.active, false);
    assert.equal(f.notices.at(-1), 'fallback');
    assert.equal(f.video.currentTime, seekable ? expected : initial + 43 * step);
    assert.deepEqual(f.restored, seekable ? [expected] : []);
    assert.equal(f.video.muted, false);
    assert.equal(f.video.paused, false);
  }
});

test('JPEG delay skips background video and bounds its encode cadence and quality', async () => {
  const hidden = fixture({hidden: true});
  assert.equal(hidden.handle.active, false);
  assert.equal(hidden.video.muted, false);
  assert.deepEqual(hidden.notices, ['fallback']);
  assert.deepEqual(hidden.encodes, []);

  const visible = fixture();
  assert.ok(visible.interval >= 80);
  assert.deepEqual(visible.encodes, [{width: 320, height: 180, type: 'image/jpeg', quality: .65}]);
  visible.video.currentTime += .04;
  await visible.tick();
  assert.equal(visible.encodes.length, 1);
  visible.handle.stop();
});

test('the delayed player keeps its presentation clock in PiP and releases a hidden background page', async () => {
  const f = fixture();
  for (let i = 0; i < 42; ++i) await f.sample();
  const shown = f.handle.time();
  f.visibility({hidden: true, pip: true});
  assert.deepEqual(await f.sample(), [.375, .25]);
  assert.equal(f.handle.active, true);
  assert.equal(f.handle.time(), shown + step);
  assert.equal(f.rendered.at(-1), shown + step);

  f.visibility({hidden: false, pip: false});
  await f.sample();
  assert.equal(f.handle.active, true);
  assert.equal(f.handle.time(), shown + 2 * step);

  f.visibility({hidden: true, pip: false});
  await f.tick();
  assert.equal(f.handle.active, false);
  assert.equal(f.video.muted, false);
  assert.equal(f.notices.at(-1), 'fallback');

  const startedInPip = fixture({hidden: true, pip: true});
  assert.equal(startedInPip.handle.active, true);
  startedInPip.handle.stop();
});
