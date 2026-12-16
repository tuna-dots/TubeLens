// SPDX-License-Identifier: GPL-3.0-only
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const source = readFileSync(require.resolve('../app/src/main/assets/mobile/speech-buffer.js'), 'utf8');

function fixture(type = 'audio/webm', primed = true) {
  const blobs = new Map();
  let next = 0, copied = 0;
  class TrackedBytes extends Uint8Array {
    slice(...args) { copied += this.byteLength; return super.slice(...args); }
  }
  class SourceBuffer extends EventTarget {
    timestampOffset = 0;
    buffered = {length: 0};
    data = [];
    appendBuffer(bytes) { this.data.push([this.timestampOffset, bytes.at(-1)]); }
    flush() { this.dispatchEvent(new Event('updateend')); }
  }
  class MediaSource extends EventTarget {
    readyState = 'open';
    addSourceBuffer(type) { this.type = type; return this.buffer = new SourceBuffer(); }
  }
  class HTMLVideoElement { isConnected = true; currentTime = 0; }
  const URL = {
    createObjectURL(value) { const id = 'blob:mock/' + ++next; blobs.set(id, value); return id; },
    revokeObjectURL(id) { blobs.delete(id); },
  };
  const window = {};
  const document = new EventTarget();
  const prime = () => document.dispatchEvent(new Event('tl-delay-prime'));
  const release = () => document.dispatchEvent(new Event('tl-delay-release'));
  vm.runInNewContext(source, {window, document, URL, MediaSource, SourceBuffer, HTMLVideoElement, Uint8Array: TrackedBytes});
  if (primed) prime();
  const media = new MediaSource(), video = new HTMLVideoElement();
  video.currentSrc = URL.createObjectURL(media);
  const buffer = media.addSourceBuffer(type);
  return {video, buffer, blobs, api: window.__tlDelayedAudio, prime, release, get copied() { return copied; }};
}

const webmHeader = Uint8Array.of(0x1a, 0x45, 0xdf, 0xa3, 99);
const webmChunk = end => Uint8Array.of(0x1f, 0x43, 0xb6, 0x75, end);

test('only connected, unprotected video with buffered audio can start a reader', () => {
  for (const type of ['video/mp4', 'audio/webm']) {
    const {api, video, buffer} = fixture(type);
    assert.equal(api.open(video), '');
    buffer.appendBuffer(webmHeader);
    buffer.appendBuffer(webmChunk(1));
    if (type === 'video/mp4') assert.equal(api.open(video), '');
    video.mediaKeys = {};
    assert.equal(api.open(video), '');
    video.mediaKeys = null;
    video.isConnected = false;
    assert.equal(api.open(video), '');
  }
});

test('audio mirror snapshots byte ranges, follows new data and closes without revoking original', () => {
  const {api, video, buffer, blobs} = fixture('audio/mp4');
  buffer.appendBuffer(Uint8Array.of(0, 0, 0, 9, 0x66, 0x74, 0x79, 0x70, 99));
  const data = Uint8Array.of(8, 0, 0, 0, 9, 0x6d, 0x6f, 0x6f, 0x66, 2, 9);
  buffer.timestampOffset = 3;
  buffer.appendBuffer(data.subarray(1, 10));
  data.fill(0);
  const url = api.open(video), mirror = blobs.get(url);
  mirror.dispatchEvent(new Event('sourceopen'));
  mirror.buffer.flush();
  buffer.timestampOffset = 7;
  buffer.appendBuffer(Uint8Array.of(4));
  assert.deepEqual(mirror.buffer.data, [[0, 99], [3, 2], [7, 4]]);
  api.close(url);
  buffer.appendBuffer(Uint8Array.of(5));
  assert.equal(mirror.buffer.data.length, 3);
  assert.equal(blobs.size, 1);
  assert.ok(blobs.has(video.currentSrc));
});

test('reopening after eviction starts with WebM initialization and a complete cluster', () => {
  const {api, video, buffer, blobs} = fixture();
  buffer.appendBuffer(webmHeader);
  buffer.appendBuffer(webmChunk(0));
  const old = api.open(video);
  for (let i = 1; i <= 5; ++i) {
    const block = new Uint8Array(1024 * 1024);
    block.set([0x1f, 0x43, 0xb6, 0x75]);
    block[block.length - 1] = i;
    buffer.appendBuffer(block);
  }
  const mirror = blobs.get(api.open(video));
  assert.ok(!blobs.has(old));
  mirror.dispatchEvent(new Event('sourceopen'));
  for (let i = 0; i < 10; ++i) mirror.buffer.flush();
  // Keep initialization and resume at a complete cluster after eviction.
  assert.deepEqual(mirror.buffer.data, [[0, 99], [0, 3], [0, 4], [0, 5]]);
});


test('disabled priming keeps only initialization and can be enabled again mid-playback', () => {
  const f = fixture('audio/webm', false);
  f.buffer.appendBuffer(webmHeader);
  f.buffer.appendBuffer(webmChunk(1));
  assert.equal(f.copied, webmHeader.length);
  assert.equal(f.api.open(f.video), '');
  f.prime();
  f.buffer.appendBuffer(Uint8Array.of(12, 13));
  assert.equal(f.api.open(f.video), '');
  assert.equal(f.copied, webmHeader.length);
  f.buffer.appendBuffer(webmChunk(2));
  const url = f.api.open(f.video), mirror = f.blobs.get(url);
  mirror.dispatchEvent(new Event('sourceopen'));
  mirror.buffer.flush();
  assert.deepEqual(mirror.buffer.data, [[0, 99], [0, 2]]);
  f.release();
  assert.equal(f.api.open(f.video), '');
  assert.ok(!f.blobs.has(url));
  f.buffer.appendBuffer(webmChunk(3));
  assert.equal(f.copied, webmHeader.length + webmChunk(2).length);
  f.prime();
  assert.equal(f.api.open(f.video), '');
  f.buffer.appendBuffer(webmChunk(4));
  assert.ok(f.api.open(f.video));
});
