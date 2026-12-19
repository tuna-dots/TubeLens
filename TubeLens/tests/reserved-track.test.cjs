'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../app/src/main/assets/mobile/page.js'), 'utf8');

function fixture(fragment) {
  const location = new URL('https://www.youtube.com/watch?v=abcdefghijk&list=RDabcdefghijk' + fragment);
  class DocumentEvents extends EventTarget {
    removeEventListener(type, listener, options) {
      // Node treats a boolean capture flag differently on removal.
      super.removeEventListener(type, listener,
        typeof options === 'boolean' ? { capture: options } : options);
    }
  }

  const document = new DocumentEvents();
  const emit = type => document.dispatchEvent(new CustomEvent(type));

  class Media {
    paused = true;
    autoplay = true;
    currentSrc = 'blob:https://www.youtube.com/video';
    plays = 0;
    pauses = 0;

    play() {
      this.paused = false;
      this.plays++;
      return Promise.resolve();
    }

    pause() {
      this.paused = true;
      this.pauses++;
    }
  }

  const main = new Media();
  const other = new Media();
  const movie = {
    ad: false,
    matches(selector) {
      return this.ad && selector === '.ad-showing,.ad-interrupting';
    },
    querySelector(selector) {
      return selector === 'video.html5-main-video' ? main : null;
    }
  };
  document.getElementById = id => id === 'movie_player' ? movie : null;
  function mediaEvent(type, video) {
    const event = new Event(type);
    Object.defineProperty(event, 'target', { get: () => video });
    document.dispatchEvent(event);
  }

  let signals = 0;
  document.addEventListener('tubelens-held', () => signals++);
  const window = { fetch: async () => new Response(JSON.stringify({ adSlots: [1] })) };
  class XMLHttpRequest { open() {} }
  const history = {
    state: null,
    replaceState(_state, _title, url) {
      assert.equal(url, location.pathname + location.search);
      location.hash = '';
    }
  };
  vm.runInNewContext(source, {
    document, window, location, history, CustomEvent, URL, TextDecoder, TextEncoder,
    XMLHttpRequest, HTMLMediaElement: Media, DOMException
  });
  return {
    main, other, movie, emit, mediaEvent, location, signals: () => signals,
    async ads() {
      const response = await window.fetch('/youtubei/v1/player');
      return (await response.json()).adSlots;
    }
  };
}

test('reservation gates media until activation, then replays only the main clip request', async () => {
  const f = fixture('#tl-reserve');
  assert.equal(f.location.hash, '');
  f.emit('tubelens-reserve-check');
  assert.equal(f.signals(), 1);
  assert.equal((await f.ads()).length, 0);

  f.main.paused = false;
  f.mediaEvent('playing', f.main);
  assert.equal(f.main.autoplay, false);
  assert.equal(f.main.paused, true);
  assert.equal(f.main.pauses, 1);

  const cached = f.main.play.bind(f.main);
  const held = f.main.play();
  assert.equal(f.main.play(), held);
  const inactive = assert.rejects(f.other.play(), { name: 'AbortError' });
  let settled = false;
  void held.then(() => { settled = true; });
  await Promise.resolve();
  assert.equal(settled, false);
  assert.equal(f.main.plays, 0);
  assert.equal(f.other.plays, 0);

  f.emit('tubelens-activate');
  await Promise.all([held, inactive]);
  assert.equal(f.main.plays, 1);
  assert.equal(f.main.paused, false);
  assert.equal(f.other.plays, 0);
  assert.equal((await f.ads()).length, 0);
  f.emit('tubelens-reserve-check');
  assert.equal(f.signals(), 1);
  f.mediaEvent('playing', f.main);
  assert.equal(f.main.pauses, 1);
  f.emit('tubelens-activate');
  assert.equal(f.main.plays, 1);
  await cached();
  assert.equal(f.main.plays, 2);
});

test('activation rejects held playback while the player shows an ad', async () => {
  const f = fixture('#tl-reserve');
  const held = assert.rejects(f.main.play(), { name: 'AbortError' });
  f.movie.ad = true;
  f.emit('tubelens-activate');
  await held;
  assert.equal(f.main.plays, 0);
});

test('activation starts the safe main clip even if no script called play in advance', () => {
  const f = fixture('#tl-reserve');
  f.emit('tubelens-activate');
  assert.equal(f.main.plays, 1);
  assert.equal(f.other.plays, 0);
});

test('ordinary shield navigation filters ads without acquiring the reservation gate', async () => {
  const f = fixture('#tl-shield');
  assert.equal(f.location.hash, '');
  f.emit('tubelens-reserve-check');
  assert.equal(f.signals(), 0);
  assert.equal((await f.ads()).length, 0);
  await f.main.play();
  f.mediaEvent('playing', f.main);
  assert.equal(f.main.plays, 1);
  assert.equal(f.main.pauses, 0);
  assert.equal(f.main.autoplay, true);
});
