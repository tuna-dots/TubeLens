// SPDX-License-Identifier: GPL-3.0-only
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

const origin = 'https://www.youtube.com';
const clamped = 'A long comment stored in one node before and after expansion. '.repeat(20).trim();
const short = 'A short comment with punctuation.';
const opening = 'This reply starts with a short introduction.';
const continuation = ' Here is the additional explanation that should become visible only when expanded.'.repeat(14);
const full = opening + continuation;
const translated = 'Translated ' + clamped;

function mock() {
  let settings = {comments: true, enabled: true, consent: true, dual: true, displayOrder: 'translation-first',
    target: 'en', model: 'fixture'};
  const listeners = [];
  window.requests = [];
  window.originalFirst = () => {
    settings = {...settings, displayOrder: 'original-first'};
    for (const listener of listeners) listener({settings: {newValue: settings}}, 'local');
  };
  Object.defineProperties(window.chrome, {
    storage: {value: {local: {get: async () => ({settings})},
      onChanged: {addListener: listener => listeners.push(listener)}}},
    runtime: {value: {onMessage: {addListener() {}}, sendMessage: async request => {
      window.requests.push(request);
      return {ok: true, translations: request.texts.map(value => 'Translated ' + value)};
    }}},
  });
}

function fixture(style) {
  return `<!doctype html><style>
    ${style}
    ytd-comments, ytd-comment-view-model, ytd-expander, ytd-text-inline-expander { display: block; }
    ytd-comments { width: 390px; }
    ytd-comment-view-model { margin: 12px; font: 14px/20px sans-serif; }
    #geometry:not([expanded]) #content-text { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
    #geometry[data-lines="1"]:not([expanded]) #content-text { -webkit-line-clamp: 1; }
  </style><ytd-comments>
    <ytd-comment-view-model id="clamped">
      <ytd-expander id="geometry">
        <span id="content-text">${clamped}</span>
        <button aria-expanded="false">Read more</button>
      </ytd-expander>
    </ytd-comment-view-model>
    <ytd-comment-view-model id="segmented">
      <ytd-text-inline-expander>
        <span id="content-text">${opening}<span id="continuation" hidden>${continuation}</span></span>
        <button aria-expanded="false">Read more</button>
      </ytd-text-inline-expander>
    </ytd-comment-view-model>
    <ytd-comment-view-model id="short"><span id="content-text">${short}</span></ytd-comment-view-model>
  </ytd-comments><script>
    for (const button of document.querySelectorAll('button')) button.addEventListener('click', () => {
      const expanded = button.getAttribute('aria-expanded') === 'false';
      button.setAttribute('aria-expanded', expanded);
      button.textContent = expanded ? 'Read less' : 'Read more';
      button.parentElement.toggleAttribute('expanded', expanded);
      const continuation = button.parentElement.querySelector('#continuation');
      if (continuation) continuation.hidden = !expanded;
    });
  </script>`;
}

for (const variant of ['extension', 'firefox']) {
  test(`${variant} retains folded comment previews across watch, Shorts and display order changes`, {timeout: 30000}, async () => {
    const browser = await chromium.launch({executablePath: process.env.TL_BROWSER, headless: true,
      args: ['--host-resolver-rules=MAP * ~NOTFOUND']});
    try {
      const context = await browser.newContext({offline: true, viewport: {width: 900, height: 720}});
      const asset = name => fs.readFileSync(path.join(__dirname, '..', variant, name), 'utf8');
      const html = fixture(asset('content.css'));
      await context.route('**/*', route => new URL(route.request().url()).origin === origin
        ? route.fulfill({contentType: 'text/html', body: html}) : route.abort());
      await context.addInitScript({content: `(${mock})();\n${asset('track.js')}\n${asset('content.js')}`});
      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      const errors = [];
      page.on('pageerror', error => errors.push(String(error)));

      for (const route of ['/watch?v=fold-fixture', '/shorts/fold-fixture']) {
        await page.goto(origin + route);
        const clipped = page.locator('#clamped .tubelens-pc-result');
        const segmented = page.locator('#segmented .tubelens-pc-result');
        const clippedText = clipped.locator('.tubelens-pc-text');
        const nativeClip = page.locator('#clamped button');
        const nativeSeg = page.locator('#segmented button');
        await clipped.waitFor();
        await segmented.waitFor();
        const shortResult = page.locator('#short .tubelens-pc-result');
        await shortResult.waitFor();
        assert.equal(await shortResult.textContent(), 'Translated ' + short);
        assert.equal(await shortResult.evaluate(el => el.classList.contains('tubelens-pc-comment-preview')), false);
        assert.equal(await clipped.textContent(), translated);
        assert.match(await segmented.textContent(), /^Translated .+…$/);
        assert.ok((await segmented.textContent()).length < full.length / 4);
        assert.equal(await clippedText.evaluate(el => getComputedStyle(el).webkitLineClamp), '2');
        assert.ok(await clippedText.evaluate(el => el.scrollHeight > el.clientHeight));
        await page.locator('#geometry').evaluate(el => el.dataset.lines = '1');
        await page.waitForFunction(() => getComputedStyle(document.querySelector('#clamped .tubelens-pc-text')).webkitLineClamp === '1');

        await clipped.evaluate(el => { window.firstClip = el; });
        await segmented.evaluate(el => { window.firstSegment = el; });
        await nativeClip.click();
        await nativeSeg.click();
        await page.waitForFunction(full => document.querySelector('#segmented .tubelens-pc-result').textContent === full, 'Translated ' + full);
        assert.equal(await clippedText.evaluate(el => getComputedStyle(el).webkitLineClamp), 'none');
        assert.ok(await clippedText.evaluate(el => el.scrollHeight === el.clientHeight));
        await nativeClip.click();
        await nativeSeg.click();
        await page.waitForFunction(() => document.querySelectorAll('.tubelens-pc-comment-preview').length === 2);
        assert.ok(await clipped.evaluate(el => el === window.firstClip));
        assert.ok(await segmented.evaluate(el => el === window.firstSegment));

        assert.ok(await clipped.evaluate(el => el.nextElementSibling.matches('ytd-expander')));
        await page.evaluate(() => window.originalFirst());
        assert.ok(await clipped.evaluate(el => el.previousElementSibling.matches('ytd-expander')));
        assert.ok(await segmented.evaluate(el => el.previousElementSibling.matches('ytd-text-inline-expander')));
        await nativeSeg.click();
        await page.waitForFunction(full => document.querySelector('#segmented .tubelens-pc-result').textContent === full, 'Translated ' + full);
        assert.deepEqual(await page.evaluate(() => window.requests.filter(r => r.kind === 'comments').map(r => r.texts)),
          [[clamped, full, short]]);
      }
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
}
