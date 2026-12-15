// SPDX-License-Identifier: GPL-3.0-only
'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

const extension = path.join(__dirname, '..', 'extension');
const youtube = 'https://www.youtube.com';

for (const chatPath of ['/live_chat', '/live_chat_replay']) {
  test(`${chatPath} reveals new messages when delayed playback reaches their arrival`, {timeout: 15000}, async t => {
    const browser = await chromium.launch({executablePath: process.env.TL_BROWSER, headless: true});
    t.after(() => browser.close());
    const page = await browser.newPage({offline: true});
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== youtube || !route.request().isNavigationRequest()) return route.abort();
      if (url.pathname === '/watch') return route.fulfill({contentType: 'text/html', body: `<iframe src="${chatPath}"></iframe>`});
      return route.fulfill({contentType: 'text/html', body: '<div id="items"></div>'});
    });
    await page.goto(`${youtube}/watch?v=offline-chat`);
    const frame = page.frame({url: youtube + chatPath});
    assert.ok(frame);
    for (const target of [page, frame]) {
      await target.addScriptTag({path: path.join(extension, 'chat-delay.js')});
      await target.evaluate(() => { window.delay = tubeLensChatDelay(); });
    }
    await frame.addStyleTag({path: path.join(extension, 'content.css')});
    await frame.evaluate(() => {
      window.addRow = (id, message) => {
        const row = document.createElement('yt-live-chat-text-message-renderer');
        const source = document.createElement('span');
        row.id = id;
        source.id = 'message';
        source.textContent = message;
        row.append(source);
        document.querySelector('#items').append(row);
      };
      window.addRow('existing', 'Visible before playback delay');
    });
    const row = id => frame.locator(`#${id}`);
    const add = (id, message) => frame.evaluate(([id, message]) => window.addRow(id, message), [id, message]);
    const clock = (input, output) => page.evaluate(([input, output]) => window.delay.clock(input, output), [input, output]);
    assert.ok(await row('existing').isVisible());

    await clock(20, -1);
    await add('first', 'Arrived during buffering');
    await row('first').waitFor({state: 'hidden'});
    assert.equal(await row('first').evaluate(row => getComputedStyle(row).display), 'none');
    assert.ok(await row('existing').isVisible());
    await clock(22, 19.9);
    await add('second', 'Arrived later');
    await row('second').waitFor({state: 'hidden'});
    assert.ok(await row('first').isHidden());
    await clock(23, 20);
    await row('first').waitFor({state: 'visible'});
    assert.ok(await row('second').isHidden());

    await row('first').evaluate(row => {
      const translation = document.createElement('span');
      translation.className = 'tubelens-pc-result tubelens-pc-chat-result';
      translation.textContent = 'A translated message';
      row.append(translation);
    });
    assert.ok(await row('first').locator('.tubelens-pc-result').isVisible());
    await row('first').evaluate(row => {
      row.id = 'reused';
      row.querySelector('#message').textContent = 'A new message reused this row';
    });
    await row('reused').waitFor({state: 'hidden'});
    await row('second').evaluate(row => {
      row.setAttribute('is-deleted', '');
      row.querySelector('#message').textContent = 'Message deleted';
    });
    await clock(24, 22);
    await row('second').waitFor({state: 'visible'});
    assert.ok(await row('reused').isHidden());
    await row('reused').evaluate(row => { window.removedRow = row; row.remove(); });
    await page.evaluate(() => window.delay.reset());
    assert.equal(await frame.evaluate(() => window.removedRow.hasAttribute('data-tubelens-pc-chat-held')), false);

    await clock(30, 25);
    await add('reset', 'Explicit reset should reveal this');
    await row('reset').waitFor({state: 'hidden'});
    await page.evaluate(() => window.delay.reset());
    await row('reset').waitFor({state: 'visible'});
    await clock(31, 26);
    await add('expired', 'Clock expiry should reveal this');
    await row('expired').waitFor({state: 'hidden'});
    await row('expired').waitFor({state: 'visible'});
    assert.deepEqual(errors, []);
  });
}
