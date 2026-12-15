// SPDX-License-Identifier: GPL-3.0-only
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

const shortsUi = '.tubelens-pc-shorts-seek, .tubelens-pc-shorts-time, .tubelens-speech-toggle';

test('extension invalidation cleans up a visible Shorts tab', {timeout: 20000}, async t => {
  const browser = await chromium.launch({
    executablePath: process.env.TL_BROWSER,
    headless: true,
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'],
  });
  t.after(() => browser.close());

  for (const build of ['extension', 'firefox']) {
    for (const invalidation of ['runtime.id throws', 'runtime.id is missing', 'sendMessage throws']) {
      await t.test(`${build}: ${invalidation} after reload`, async () => {
        const page = await browser.newPage({offline: true});
        try {
          const dir = path.join(__dirname, '..', build);
          const manifest = require(path.join(dir, 'manifest.json'));
          const errors = [];
          page.on('pageerror', error => errors.push(error.message));
          await page.route('https://www.youtube.com/shorts/fixture', route => route.fulfill({
            contentType: 'text/html',
            body: `<!doctype html><ytd-reel-video-renderer is-active>
              <div id="movie_player" class="html5-video-player" style="position:relative;width:360px;height:500px">
                <video width="360" height="500"></video>
              </div>
            </ytd-reel-video-renderer>`,
          }));
          await page.goto('https://www.youtube.com/shorts/fixture');
          await page.evaluate(mode => {
            const video = document.querySelector('video');
            Object.defineProperty(video, 'duration', {value: 45});
            window.invalidated = false;
            window.messages = [];
            window.rejections = [];
            window.storageListeners = new Set();
            window.addEventListener('unhandledrejection', event => window.rejections.push(String(event.reason)));
            const invalid = () => new Error('Extension context invalidated.');
            globalThis.browser = {
              runtime: {
                get id() {
                  if (!window.invalidated || mode === 'sendMessage throws') return 'fixture';
                  if (mode === 'runtime.id throws') throw invalid();
                },
                onMessage: {addListener() {}, removeListener() {}},
                sendMessage(message) {
                  window.messages.push(message.type);
                  if (window.invalidated) throw invalid();
                  return Promise.resolve({ok: false});
                },
              },
              storage: {
                local: {get: async () => ({})},
                onChanged: {
                  addListener(listener) { window.storageListeners.add(listener); },
                  removeListener(listener) { window.storageListeners.delete(listener); },
                },
              },
            };
          }, invalidation);
          for (const script of manifest.content_scripts) {
            for (const file of script.css || []) await page.addStyleTag({path: path.join(dir, file)});
            for (const file of script.js) await page.addScriptTag({path: path.join(dir, file)});
          }
          await page.locator('.tubelens-pc-shorts-seek').waitFor({state: 'visible', timeout: 2500});
          await page.locator('.tubelens-speech-toggle').waitFor({state: 'visible', timeout: 2500});

          await page.evaluate(() => {
            window.invalidated = true;
            document.dispatchEvent(new Event('visibilitychange'));
          });
          await page.waitForTimeout(950);
          assert.deepEqual(errors, []);
          assert.deepEqual(await page.evaluate(() => window.rejections), []);
          assert.equal(await page.locator(shortsUi).count(), 0);

          const messagesAtCleanup = await page.evaluate(selector => {
            window.remounts = [];
            new MutationObserver(records => {
              for (const record of records) {
                for (const node of record.addedNodes) {
                  if (node instanceof Element && (node.matches(selector) || node.querySelector(selector))) {
                    window.remounts.push(node.className);
                  }
                }
              }
            }).observe(document.body, {subtree: true, childList: true});
            history.pushState({}, '', '/shorts/another');
            document.dispatchEvent(new Event('yt-navigate-finish', {bubbles: true}));
            document.dispatchEvent(new Event('visibilitychange'));
            document.dispatchEvent(new Event('fullscreenchange'));
            document.querySelector('video').dispatchEvent(new Event('durationchange'));
            window.dispatchEvent(new Event('pageshow'));
            for (const listener of window.storageListeners) {
              listener({settings: {oldValue: {}, newValue: {target: 'ja'}}}, 'local');
            }
            return window.messages.length;
          }, shortsUi);
          await page.waitForTimeout(950);
          assert.deepEqual(errors, []);
          assert.deepEqual(await page.evaluate(() => window.rejections), []);
          assert.deepEqual(await page.evaluate(() => window.remounts), []);
          assert.equal(await page.evaluate(() => window.messages.length), messagesAtCleanup);
          assert.equal(await page.locator(shortsUi).count(), 0);
        } finally {
          await page.close();
        }
      });
    }
  }
});
