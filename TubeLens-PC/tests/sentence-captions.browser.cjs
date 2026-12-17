// SPDX-License-Identifier: GPL-3.0-only
'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

const firstCues = [
  [0, 3000, 'I took an umbrella'],
  [3000, 3000, 'with me this morning'],
  [6000, 3000, 'because the sky looked dark.'],
];
const secondCue = [12000, 3000, 'The museum opens at noon.'];
const lateCue = [81000, 3000, 'Late sentence.'];
const lateTranslation = '뒤쪽에 나오는 문장이다.';
const firstSentence = firstCues.map(([, , text]) => text).join(' ');
const firstTranslation = '하늘이 어두워 보여서 오늘 아침에 우산을 챙겼다.';
const secondTranslation = '박물관은 정오에 문을 연다.';
const translations = {
  [firstSentence]: firstTranslation,
  [secondCue[2]]: secondTranslation,
  [lateCue[2]]: lateTranslation,
};

for (const folder of ['extension', 'firefox']) {
  test(folder + ' translates timed captions across start and seeks without controlling playback', {timeout: 15000}, async t => {
    const browser = await chromium.launch({executablePath: process.env.TL_BROWSER, headless: true});
    t.after(() => browser.close());
    const page = await browser.newPage({offline: true});
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => route.request().isNavigationRequest() ?
      route.fulfill({contentType: 'text/html', body: `
        <div id="movie_player" style="position:relative;width:480px;height:270px">
          <video style="width:100%;height:100%"></video>
          <button class="ytp-subtitles-button" aria-pressed="true">CC</button>
        </div>`}) : route.abort());
    await page.goto('https://www.youtube.com/watch?v=sentence-fixture');
    await page.evaluate(translations => {
      const settings = {consent: true, enabled: true, captions: true, provider: 'chatgpt', consentProvider: 'chatgpt', target: 'ko',delayVideo:true};
      const video = document.querySelector('video');
      let paused = false;
      let seeking = false;
      window.playbackCalls = [];
      Object.defineProperties(video, {
        paused: {get: () => paused},
        seeking: {get: () => seeking},
        duration: {get: () => 200},
      });
      video.pause = () => { window.playbackCalls.push('pause'); paused = true; };
      video.play = async () => { window.playbackCalls.push('play'); paused = false; };
      window.pauseAsViewer = () => {
        paused = true;
        video.dispatchEvent(new Event('pause'));
      };
      let time = 0;
      Object.defineProperty(video, 'currentTime', {get: () => time});
      window.advance = (second, event) => {
        time = second;
        if (event === 'seeking') seeking = true;
        if (event === 'seeked') seeking = false;
        video.dispatchEvent(new Event(event));
      };
      window.captureReady = false;
      document.addEventListener('tubelens-pc-caption-config', event => {
        window.captureReady = event.detail !== 'off';
      });
      window.emit = (kind, data) => document.dispatchEvent(new CustomEvent('tubelens-pc-caption-' + kind, {
        detail: JSON.stringify({id: 'sentence-fixture', lang: 'en', ...data}),
      }));
      window.captionRequests = [];
      window.browser = {
        storage: {local: {get: async () => ({settings})}, onChanged: {addListener() {}}},
        runtime: {id: 'fixture', onMessage: {addListener() {}}, sendMessage: async request => {
          if (request.kind !== 'captions') return {ok: false};
          window.captionRequests.push({texts: request.texts, target: request.target});
          await new Promise(resolve => {
            window.resumeTranslation = () => {
              window.resumeTranslation = null;
              resolve();
            };
          });
          // A fragment-only request gets a recognizable result so the assertions can report it.
          return {ok: true, translations: request.texts.map(text => translations[text] ?? 'Unexpected caption: ' + text)};
        }},
      };
    }, translations);
    const file = name => path.join(__dirname, '..', folder, name);
    await page.addStyleTag({path: file('content.css')});
    for (const script of ['track.js', 'content.js']) await page.addScriptTag({path: file(script)});
    await page.waitForFunction(() => window.captureReady);
    await page.evaluate(cues => {
      window.emit('selected', {confirmed: true});
      window.emit('data', {body: JSON.stringify({
        events: cues.map(([tStartMs, dDurationMs, utf8]) => ({tStartMs, dDurationMs, segs: [{utf8}]})),
      })});
      window.advance(0, 'timeupdate');
    }, [...firstCues, secondCue, lateCue]);
    const assertPlayback = async paused => {
      const playback = await page.evaluate(() => ({
        calls: window.playbackCalls,
        paused: document.querySelector('video').paused,
      }));
      assert.deepEqual(playback, {calls: [], paused});
    };
    await page.waitForFunction(() => Boolean(window.resumeTranslation));
    await assertPlayback(false);
    await page.evaluate(() => window.resumeTranslation());

    const output = page.locator('.tubelens-pc-caption');
    const captionAt = async (time, original, event = 'timeupdate') => {
      await page.evaluate(([second, event]) => window.advance(second, event), [time, event]);
      await page.waitForFunction(original => {
        const caption = document.querySelector('.tubelens-pc-caption');
        return caption?.dataset.original === original && Boolean(caption.dataset.translation);
      }, original);
      assert.equal(await output.count(), 1);
      assert.ok(await output.isVisible());
      const translation = await output.getAttribute('data-translation');
      assert.equal((await output.innerText()).trim(), translation);
      return translation;
    };
    const parts = [];
    for (const [start, , original] of firstCues) parts.push(await captionAt(start / 1000, original));
    assert.equal(new Set(parts).size, 3);
    assert.equal(parts.join(' '), firstTranslation);
    const assertGap = async time => {
      await page.evaluate(second => window.advance(second, 'timeupdate'), time);
      await output.waitFor({state: 'detached'});
    };
    await assertGap(9);
    assert.equal(await captionAt(12, secondCue[2]), secondTranslation);
    await assertGap(15);

    assert.equal(await captionAt(4, firstCues[1][2], 'seeked'), parts[1]);
    assert.equal(await captionAt(1, firstCues[0][2], 'seeked'), parts[0]);
    const requests = await page.evaluate(() => window.captionRequests);
    assert.deepEqual(requests.flatMap(request => request.texts), [firstSentence, secondCue[2]]);
    assert.deepEqual(requests.map(request => request.target), requests.map(() => 'ko'));
    await page.evaluate(() => {
      window.advance(82, 'seeking');
      window.advance(82, 'seeked');
      window.advance(82, 'timeupdate');
    });
    await page.waitForFunction(text => window.resumeTranslation &&
      window.captionRequests.some(request => request.texts.includes(text)), lateCue[2]);
    await assertPlayback(false);
    await page.evaluate(() => {
      window.pauseAsViewer();
      window.resumeTranslation();
    });
    assert.equal(await captionAt(82, lateCue[2]), lateTranslation);
    await assertPlayback(true);
    assert.equal(await captionAt(4, firstCues[1][2], 'seeked'), parts[1]);
    await assertPlayback(true);
    const allTexts = await page.evaluate(() => window.captionRequests.flatMap(request => request.texts));
    assert.deepEqual(allTexts, [firstSentence, secondCue[2], lateCue[2]]);
    assert.deepEqual(errors, []);
  });
}
