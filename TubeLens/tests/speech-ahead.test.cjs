// SPDX-License-Identifier: GPL-3.0-only
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {test} = require('node:test');
const vm = require('node:vm');

const source = readFileSync(require.resolve('../app/src/main/assets/mobile/speech-ahead.js'), 'utf8');
const origin = 'https://www.youtube.com';
const initial = 100;
const url = 'blob:' + origin + '/mock-audio';

function ranges(...entries) {
  return {length: entries.length, start: i => entries[i][0], end: i => entries[i][1]};
}

function media(positions) {
  const calls = [];
  return Object.assign(new EventTarget(), {
    ...positions, calls, paused: true, ended: false, muted: false, seeking: false,
    pause() { calls.push('pause'); this.paused = true; },
    async play() {
      calls.push('play');
      this.paused = false;
      this.dispatchEvent(new Event('play'));
    },
    removeAttribute(name) { calls.push('remove ' + name); delete this[name]; },
    load() { calls.push('load'); },
  });
}

function fixture(options = {}) {
  let now = 0, tick, eligible = true, ready = options.ready ?? true;
  const video = media({
    currentTime: initial, currentSrc: 'blob:original', duration: 200, readyState: 4, playbackRate: 1,
    ...options.video,
  });
  video.paused = false;
  const decoder = media({currentTime: 0, buffered: options.buffered ?? ranges([90, 140])});
  const events = [], notices = [], chatUpdates = [], players = new Map();
  const input = {disconnect() { events.push('disconnect'); }};
  const window = new EventTarget();
  window.wrappedJSObject = {
    __tlDelayedAudio: {
      open(target) { assert.equal(target, video); return options.url ?? url; },
      close(value) { assert.equal(value, url); events.push('close'); },
    },
  };
  const scope = {
    AbortController,
    window,
    location: {origin},
    performance: {now: () => now},
    setInterval(fn) { tick = fn; return 1; },
    clearInterval() { tick = undefined; },
    document: {createElement(tag) { assert.equal(tag, 'audio'); return decoder; }},
  };
  vm.runInNewContext(source, scope);
  const handle = scope.TLAudioAhead.open({
    video, players,
    context: {createMediaElementSource(element) { assert.equal(element, decoder); return input; }},
    valid: () => eligible,
    ready: () => ready,
    notify: value => notices.push(value),
    onFallback: () => events.push('fallback'),
    onTail: () => events.push('tail'),
    live: options.live ?? false, delayChat: options.delayChat ?? false,
    chatDelay: (inputTime, outputTime) => ({
      update() { chatUpdates.push([inputTime(), outputTime()]); },
      stop() { events.push('chat stop'); },
    }),
  });
  return {
    video, decoder, handle, input, players, events, notices, chatUpdates,
    get running() { return Boolean(tick); },
    set ready(value) { ready = value; },
    invalidate() { eligible = false; },
    advance(ms = 100) { now += ms; tick?.(); },
    moveDecoder(time) { decoder.currentTime = time; this.advance(); },
  };
}

function assertClosed(f) {
  assert.equal(f.handle.active, false);
  assert.equal(f.handle.waiting, false);
  assert.equal(f.players.has(f.video), false);
  assert.equal(f.running, false);
  assert.equal(f.decoder.paused, true);
  assert.equal(f.decoder.src, undefined);
  assert.deepEqual(f.decoder.calls.slice(-3), ['pause', 'remove src', 'load']);
  assert.equal(f.events.filter(event => event === 'disconnect').length, 1);
  assert.equal(f.events.filter(event => event === 'close').length, 1);
}

test('starts only with supported original media and a same-origin audio URL', () => {
  for (const options of [
    {video: {currentSrc: origin + '/video'}},
    {video: {playbackRate: 2}},
    {video: {mediaKeys: {}}},
    {url: 'blob:https://other.example/mock-audio'},
  ]) {
    const f = fixture(options);
    assert.equal(f.handle, null);
    assert.equal(f.video.paused, false);
    assert.equal(f.running, false);
  }
});

test('releases presentation at ten seconds once captions are ready and preserves its clock', () => {
  const f = fixture({ready: false, buffered: ranges([80, 90], [100.05, 140])});
  assert.equal(f.players.get(f.video), f.handle);
  assert.equal(f.handle.input, f.input);
  assert.equal(f.video.paused, true);
  f.advance();
  assert.equal(f.decoder.currentTime, 100.05 + .001);
  assert.equal(f.decoder.paused, false);
  f.moveDecoder(initial + 9.9);
  assert.equal(f.notices.at(-1), 9);
  assert.equal(f.handle.waiting, true);
  f.moveDecoder(initial + 10);
  assert.equal(f.handle.waiting, true);
  f.ready = true;
  f.advance();
  assert.equal(f.handle.waiting, false);
  assert.equal(f.video.paused, false);
  assert.equal(f.handle.time(), initial);
  assert.equal(f.decoder.currentTime, initial + 10);
  f.handle.setMuted(true);
  assert.equal(f.video.muted, true);
  f.handle.stop();
  assertClosed(f);
});

test('releases at seventeen seconds without captions and regulates the decoder lead', () => {
  const f = fixture({ready: false});
  f.advance();
  f.moveDecoder(initial + 16);
  assert.equal(f.handle.waiting, true);
  f.moveDecoder(initial + 17);
  assert.equal(f.handle.waiting, false);
  assert.equal(f.video.paused, false);
  f.moveDecoder(initial + 18.1);
  assert.equal(f.decoder.paused, true);
  f.video.currentTime += 1;
  f.advance();
  assert.equal(f.decoder.paused, false);
  f.handle.stop();
});

test('missing buffered audio falls back and restores the original once', () => {
  const f = fixture({buffered: ranges([60, 99], [105, 130])});
  for (let i = 0; i < 4; ++i) f.advance(1_000);
  assert.equal(f.handle.waiting, true);
  assert.equal(f.decoder.calls.includes('play'), false);
  f.advance(500);
  assert.equal(f.handle.active, true);
  f.advance(100);
  assertClosed(f);
  assert.equal(f.video.paused, false);
  assert.deepEqual(f.video.calls, ['pause', 'play']);
  assert.equal(f.events.at(-1), 'fallback');
  f.advance(1_000);
  f.decoder.dispatchEvent(new Event('error'));
  assert.equal(f.events.filter(event => event === 'fallback').length, 1);
});

test('an audio error falls back, while a failed validity check cancels without restarting playback', () => {
  const failed = fixture();
  failed.advance();
  failed.decoder.dispatchEvent(new Event('error'));
  assertClosed(failed);
  assert.equal(failed.events.at(-1), 'fallback');
  assert.equal(failed.video.paused, false);

  const cancelled = fixture();
  cancelled.advance();
  cancelled.invalidate();
  cancelled.advance();
  assertClosed(cancelled);
  assert.equal(cancelled.video.currentTime, initial);
  assert.deepEqual(cancelled.video.calls, ['pause']);
  assert.ok(!cancelled.events.includes('fallback'));
});

test('user pause keeps warm-up suspended and resuming preserves the prepared lead', async () => {
  const f = fixture();
  f.advance();
  f.moveDecoder(initial + 6);
  f.handle.pause();
  assert.equal(f.handle.paused, true);
  assert.equal(f.decoder.paused, true);
  for (let i = 0; i < 30; ++i) f.advance(1_000);
  assert.equal(f.handle.active, true);
  assert.equal(f.handle.waiting, true);
  assert.equal(f.video.paused, true);
  await f.handle.play();
  assert.equal(f.handle.paused, false);
  assert.equal(f.decoder.paused, false);
  assert.equal(f.video.paused, true);
  f.moveDecoder(initial + 10);
  assert.equal(f.video.paused, false);
  f.handle.pause();
  assert.equal(f.handle.paused, true);
  f.handle.stop();
  assertClosed(f);
  assert.equal(f.video.paused, true);
});

test('explicit stop during warm-up restores the original without seeking', () => {
  const f = fixture();
  f.advance();
  f.moveDecoder(initial + 6);
  f.handle.stop();
  assertClosed(f);
  assert.equal(f.video.currentTime, initial);
  assert.equal(f.video.paused, false);
  assert.ok(!f.events.includes('fallback'));
});

test('seeking or changing the source releases the decoder without overwriting presentation time', () => {
  for (const change of [
    f => f.video.dispatchEvent(new Event('seeking')),
    f => { f.video.currentSrc = 'blob:replacement'; f.advance(); },
  ]) {
    const f = fixture();
    f.advance();
    f.video.currentTime = 150;
    change(f);
    assertClosed(f);
    assert.equal(f.video.currentTime, 150);
    assert.deepEqual(f.video.calls, ['pause']);
    assert.ok(!f.events.includes('fallback'));
  }
});

test('a short remaining tail releases warm-up and presentation can finish on its own', () => {
  const f = fixture({video: {duration: initial + 4}});
  f.advance();
  f.moveDecoder(initial + 3.75);
  f.advance();
  assert.deepEqual(f.events, ['tail']);
  assert.equal(f.handle.waiting, false);
  assert.equal(f.decoder.paused, true);
  f.video.currentTime = initial + 4;
  f.video.ended = true;
  f.video.paused = true;
  f.advance();
  assertClosed(f);
  assert.equal(f.video.currentTime, initial + 4);
  assert.deepEqual(f.video.calls, ['pause', 'play']);
});

test('live chat uses decoder arrival and presentation clocks only when requested', () => {
  for (const live of [false, true]) {
    const f = fixture({live, delayChat: true});
    f.advance();
    f.moveDecoder(initial + 3);
    f.moveDecoder(initial + 10);
    assert.deepEqual(f.chatUpdates, live ? [[initial + 3, -Infinity], [initial + 10, initial]] : []);
    f.handle.stop();
    assert.equal(f.events.includes('chat stop'), live);
  }
});
