// SPDX-License-Identifier: GPL-3.0-only
'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

const cueCount = 8500;
const interval = 4000;
const caption = index => `Caption ${index} ${'with timed words '.repeat(4).trimEnd()}.`;
function archive(first, count) {
  return JSON.stringify({events: Array.from({length:count}, (_, i) => {
    const index = first + i;
    return {tStartMs:index * interval, dDurationMs:3000,
      segs:caption(index).split(/(?<= )/).map((utf8, word) => ({utf8, tOffsetMs:word * 180}))};
  })});
}

let browser;
test.before(async () => {
  browser = await chromium.launch({headless:true, executablePath:process.env.TL_BROWSER,
    args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
});
test.after(async () => { await browser?.close(); });

for (const folder of ['extension', 'firefox']) {
  test(folder + ' translates archived ASR after a deep start and keeps earlier ranges after a later response',
    {timeout:20000}, async t => {
      const page = await browser.newPage({offline:true});
      page.setDefaultTimeout(5000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      t.after(() => page.close());
      const body = archive(0, cueCount);
      assert.ok(Buffer.byteLength(body) > 2 * 1024 * 1024);
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.pathname === '/api/timedtext') {
          return route.fulfill({contentType:'application/json',
            body:url.searchParams.has('range') ? archive(cueCount, 300) : body});
        }
        if (url.pathname !== '/watch') return route.abort();
        return route.fulfill({contentType:'text/html', body:`
          <div id="movie_player" style="position:relative;width:480px;height:270px">
            <video style="width:100%;height:100%"></video>
            <button class="ytp-subtitles-button" aria-pressed="true">CC</button>
          </div>`});
      });
      await page.goto('https://www.youtube.com/watch?v=long-asr');
      await page.evaluate(initial => {
        const settings = {enabled:true, consent:true, target:'ko', allowAutoCaptions:true};
        const player = document.querySelector('#movie_player');
        const video = player.querySelector('video');
        const asr = {languageCode:'en', kind:'asr', vssId:'a.en'};
        player.getPlayerResponse = () => ({videoDetails:{videoId:'long-asr'},
          captions:{playerCaptionsTracklistRenderer:{captionTracks:[asr]}}});
        player.getOption = (_, option) => option === 'track' ? asr : [asr];
        let now = initial;
        Object.defineProperty(video, 'currentTime', {get:() => now});
        window.seek = value => {
          now = value;
          video.dispatchEvent(new Event('seeked'));
        };
        window.requests = [];
        window.selected = null;
        window.readTrack = (range = '') => fetch('/api/timedtext?v=long-asr&lang=en&kind=asr&vssid=a.en'+range)
          .then(response => response.arrayBuffer());
        document.addEventListener('tubelens-pc-caption-selected', event => {
          window.selected = JSON.parse(event.detail);
        });
        window.browser = {storage:{local:{get:async () => ({settings})},onChanged:{addListener(){}}},
          runtime:{id:'fixture',onMessage:{addListener(){}},sendMessage:async request => {
            if (request.kind !== 'captions') return {ok:false};
            requests.push({second:now,texts:request.texts});
            return {ok:true,translations:request.texts.map(text => '번역 '+text)};
          }}};
      }, 8150 * interval / 1000);

      const asset = name => path.join(__dirname, '..', folder, name);
      await page.addStyleTag({path:asset('content.css')});
      for (const script of ['capture.js','track.js','content.js']) await page.addScriptTag({path:asset(script)});
      await page.waitForFunction(() => selected?.confirmed && selected.auto);
      await page.evaluate(async () => { await readTrack(); });
      const expectCaption = async index => {
        await page.waitForFunction(original => {
          const output = document.querySelector('.tubelens-pc-caption');
          return output?.dataset.original === original && output.dataset.translation === '번역 '+original;
        }, caption(index));
      };
      const seek = async index => {
        await page.evaluate(second => window.seek(second), index * interval / 1000);
        await expectCaption(index);
      };
      await expectCaption(8150);
      await seek(cueCount - 1);
      await page.evaluate(async () => { await readTrack('&range=late'); });
      await seek(cueCount + 280);
      await seek(5000);
      for (const {second, texts} of await page.evaluate(() => requests)) {
        assert.ok(texts.every(text => {
          const start = Number(/^Caption (\d+)/.exec(text)?.[1]) * interval / 1000;
          return start <= second + 60 && start + 3 > second;
        }));
      }
      assert.deepEqual(errors, []);
    });
}
