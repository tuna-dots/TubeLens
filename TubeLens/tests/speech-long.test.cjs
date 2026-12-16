// SPDX-License-Identifier: GPL-3.0-only
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {test} = require('node:test');
const vm = require('node:vm');
const timings = require('./speech-long-timing.cjs');

const scripts = ['speech-ahead.js', 'speech-delay.js', 'speech-mobile.js'].map(name =>
  new vm.Script(readFileSync(require.resolve('../app/src/main/assets/mobile/' + name), 'utf8'), {filename: name}));
const origin = 'https://www.youtube.com';
const initialMediaTime = 100;
const stepMs = 100;
const chunkSeconds = 6;
const samplesPerStep = 1_600;
const baselineSignal = 4_096;
const replayClips = 150;

function media(settings) {
  return Object.assign(new EventTarget(), {
    currentTime: 0,
    seeking: false,
    paused: false,
    readyState: 4,
    pause() { this.paused = true; },
    async play() {
      this.paused = false;
      this.dispatchEvent(new Event('play'));
    },
    removeAttribute(name) { delete this[name]; },
    load() {},
  }, settings);
}

function cueRows(mode, clip) {
  return (mode === 'quality' ? [[0, 3], [3, 6]] : [[0, 6]]).map(([start, end], index) => ({
    text: `cue-${clip}-${index}`, start, end, speaker: mode === 'quality' ? 'A' : '',
  }));
}

function fixture({mode, delayed, latency, silent = new Set(), empty = new Set()}) {
  const timers = new Map();
  const requests = [];
  const responses = [];
  const readyAt = new Map();
  const shown = new Map();
  const jobs = [];
  const logs = [];
  let now = 0;
  let timerId = 0;
  let sourceSteps = 0;
  let presentationSteps = 0;
  let maxInFlight = 0;
  let clipStartCount = 0;
  let processor;
  let click;
  let receive;
  let layer;
  const video = media({
    currentTime: initialMediaTime,
    currentSrc: 'blob:original',
    playbackRate: 1,
    duration: 10_000,
    isConnected: true,
    closest() {},
    captureStream: () => ({getAudioTracks: () => [{}], getTracks: () => []}),
  });
  const decoder = media({
    paused: true,
    buffered: {length: 1, start: () => initialMediaTime - 1, end: () => video.duration},
  });
  const mockWindow = Object.assign(new EventTarget(), {
    wrappedJSObject: {
      __tlDelayedAudio: {open: () => 'blob:' + origin + '/mock-audio', close() {}},
    },
  });
  const node = () => ({connect() {}, disconnect() {}, gain: {}});
  mockWindow.AudioContext = class {
    sampleRate = 16_000;
    state = 'suspended';
    async resume() { this.state = 'running'; }
    async close() { this.state = 'closed'; }
    createGain() { return node(); }
    createScriptProcessor() { return processor = node(); }
    createMediaElementSource() { return node(); }
    createMediaStreamSource() { return node(); }
  };

  function element() {
    return {
      isConnected: true,
      children: [],
      append(child) {
        this.children.push(child);
        if (this !== layer) return;
        const line = child.children.at(-1);
        if (/^cue-\d+-\d+$/.test(line) && !shown.has(line)) shown.set(line, video.currentTime);
      },
      replaceChildren() { this.children.length = 0; },
      remove() { this.isConnected = false; },
    };
  }

  // A normal global keeps the per-sample Math calls fast on recent Node releases.
  const scope = vm.createContext(vm.constants?.DONT_CONTEXTIFY);
  Object.assign(scope, {
    window: mockWindow,
    URL,
    AbortController,
    location: {origin, href: origin + '/watch?v=abcdefghijk'},
    performance: {now: () => now},
    document: {
      createElement: tag => tag === 'audio' ? decoder : element(),
      createTextNode: text => text,
      querySelector() {},
      documentElement: {setAttribute() {}, removeAttribute() {}},
      body: {append: child => { layer = child; }},
    },
    addEventListener() {},
    setInterval(fn, ms) {
      const id = ++timerId;
      timers.set(id, {fn, ms, next: now + ms});
      return id;
    },
    clearInterval: id => timers.delete(id),
    setTimeout() {},
    btoa(bytes) {
      // The bridge only needs the source chunk ID and size for this test.
      // Read the first signed PCM sample without allocating a base64 copy.
      const sample = bytes.charCodeAt(0) | (bytes.charCodeAt(1) << 8);
      return {clip: sample - baselineSignal, bytes: bytes.length};
    },
    TubeLens: {
      watch: true,
      live: () => false,
      video: () => video,
      log: message => logs.push(message),
      on: fn => { receive = fn; },
      send(kind, {ticket, seq, pcm}) {
        if (kind !== 'speechClip') return;
        assert.equal(pcm.bytes, 192_000);
        assert.ok(pcm.clip > 0);
        const request = {clip: pcm.clip, seq, at: now};
        requests.push(request);
        jobs.push({
          request, ticket, due: now + latency(pcm.clip),
          rows: empty.has(pcm.clip) ? [] : cueRows(mode, pcm.clip),
        });
        maxInFlight = Math.max(maxInFlight, jobs.length);
      },
    },
  });
  for (const script of scripts) script.runInContext(scope);
  scope.TLSpeech.attach({setAttribute() {}, addEventListener(_kind, fn) { click = fn; }}, null);
  const tap = () => click({isTrusted: true, preventDefault() {}, stopPropagation() {}});
  tap();
  receive({op: 'speechBegin', ticket: 1, config: {mode, delayVideo: delayed}});
  assert.ok(scope.TLSpeech.active(), logs.join('\n'));

  const signal = new Float32Array(samplesPerStep);
  function step() {
    now += stepMs;
    if (presentationSteps) assert.equal(video.paused, false, 'playback stalled');
    if (!video.paused) video.currentTime = initialMediaTime + ++presentationSteps * stepMs / 1_000;
    const source = delayed ? decoder : video;
    if (!source.paused && !source.ended) {
      const clip = Math.floor(sourceSteps / (chunkSeconds * 1_000 / stepMs)) + 1;
      if (clip !== clipStartCount) {
        clipStartCount = clip;
        signal.fill(silent.has(clip) ? 0 : (baselineSignal + clip) / 32_767);
      }
      if (delayed) decoder.currentTime = initialMediaTime + (sourceSteps + 1) * stepMs / 1_000;
      ++sourceSteps;
      processor.onaudioprocess({inputBuffer: {getChannelData: () => signal}});
    }
    for (const job of jobs.filter(job => now >= job.due)) {
      jobs.splice(jobs.indexOf(job), 1);
      responses.push(job.request.clip);
      readyAt.set(job.request.clip, video.currentTime);
      receive({op: 'speechResult', ticket: job.ticket, seq: job.request.seq, rows: job.rows});
    }
    for (const [id, timer] of [...timers]) {
      if (!timers.has(id) || now < timer.next) continue;
      timer.next += timer.ms;
      timer.fn();
    }
  }

  return {
    requests, responses, shown, readyAt,
    get maxInFlight() { return maxInFlight; },
    get capturedClips() { return Math.floor(sourceSteps / (chunkSeconds * 1_000 / stepMs)); },
    run(seconds) {
      const end = initialMediaTime + seconds;
      const deadline = now + (seconds + 25) * 1_000;
      while (video.currentTime < end && now < deadline) step();
      assert.equal(video.currentTime, end, logs.slice(-8).join('\n'));
      assert.equal(scope.TLSpeech.active(), true, logs.slice(-8).join('\n'));
      assert.equal(scope.TLMobileDelay.current(video)?.active ?? false, delayed);
      tap();
    },
  };
}

function clipIds(count) {
  return Array.from({length: count}, (_, i) => i + 1);
}

function cueNames(mode, clips) {
  return clips.flatMap(clip => cueRows(mode, clip).map(row => row.text));
}

for (const mode of ['quality', 'balanced']) {
  for (const delayed of [false, true]) {
    test(`${mode} ${delayed ? 'delayed' : 'direct'} playback covers a 15-minute timing replay`, () => {
      const trace = timings[mode];
      const clips = clipIds(replayClips);
      assert.equal(trace.length, replayClips);
      const f = fixture({mode, delayed, latency: clip => trace[(clip - 1) % trace.length]});
      // Drain the last replayed interval and its cues before checking the full 900 seconds.
      f.run(replayClips * chunkSeconds + 24);
      assert.deepEqual(f.requests.filter(job => job.clip <= replayClips).map(job => job.clip), clips);
      assert.deepEqual(f.responses.filter(clip => clip <= replayClips), clips);
      assert.deepEqual([...f.shown.keys()].filter(text => Number(text.split('-')[1]) <= replayClips),
        cueNames(mode, clips));
      assert.equal(f.maxInFlight, mode === 'quality' ? 2 : 1);
      if (delayed) {
        for (const clip of clips) {
          for (const row of cueRows(mode, clip)) {
            const start = initialMediaTime + (clip - 1) * chunkSeconds + row.start;
            const drawable = Math.max(start, f.readyAt.get(clip));
            const lag = f.shown.get(row.text) - drawable;
            assert.ok(lag >= -1e-8 && lag <= .2,
              `${row.text} presented ${lag}s from its first available presentation time`);
          }
        }
      }
    });
  }
}

test('a fast second result waits for the first in direct playback, then continues across silent and empty chunks', () => {
  const f = fixture({
    mode: 'balanced',
    delayed: false,
    latency: clip => clip === 1 ? 11_500 : 500,
    silent: new Set([3]),
    empty: new Set([5]),
  });
  f.run(55);
  assert.deepEqual(f.responses.slice(0, 3), [2, 1, 4]);
  assert.deepEqual(f.requests.map(job => job.clip), [1, 2, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual([...f.shown.keys()], cueNames('balanced', [1, 2, 4, 6, 7, 8, 9]));
  assert.equal(f.maxInFlight, 2);
});

test('a sustained provider stall bounds the direct queue and resumes on the newest captured intervals', () => {
  const f = fixture({
    mode: 'balanced',
    delayed: false,
    latency: clip => clip <= 2 ? 48_000 : 500,
  });
  f.run(89);
  assert.equal(f.maxInFlight, 2);
  assert.equal(f.capturedClips, 14);
  assert.deepEqual(f.requests.map(job => job.clip), [1, 2, 8, 9, 10, 11, 12, 13, 14]);
  assert.deepEqual([...f.shown.keys()].slice(-3), cueNames('balanced', [12, 13, 14]));
});
