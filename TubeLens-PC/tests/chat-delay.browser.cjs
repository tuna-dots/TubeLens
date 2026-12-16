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

test('replay pretranslates only held messages and drops a stale result after seeking', {timeout: 15000}, async t => {
  const browser = await chromium.launch({executablePath: process.env.TL_BROWSER, headless: true});
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true});
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== youtube || !route.request().isNavigationRequest()) return route.abort();
    if (url.pathname === '/watch') return route.fulfill({contentType: 'text/html',
      body: '<iframe src="/live_chat_replay" style="width:640px;height:450px"></iframe>'});
    return route.fulfill({contentType: 'text/html', body: '<div id="items"></div>'});
  });
  await page.goto(`${youtube}/watch?v=offline-chat`);
  const frame = page.frame({url: `${youtube}/live_chat_replay`});
  for (const target of [page, frame]) await target.addScriptTag({path: path.join(extension, 'chat-delay.js')});
  await frame.addScriptTag({path: path.join(extension, 'track.js')});
  await frame.addStyleTag({path: path.join(extension, 'content.css')});
  await page.evaluate(() => { window.delay = tubeLensChatDelay(); });
  await frame.evaluate(() => {
    window.requests = [];
    window.addRow = (id, value, attribute) => {
      const row = document.createElement('yt-live-chat-text-message-renderer');
      row.id = id;
      if (attribute) row.setAttribute(attribute, '');
      const source = document.createElement('span');
      source.id = 'message';
      source.textContent = value;
      row.append(source);
      document.querySelector('#items').append(row);
    };
    window.browser = {
      storage: {
        local: {get: () => new Promise(resolve => {
          window.enableChat = () => resolve({settings: {enabled: true, consent: true, chat: true, delayChat: true, delayVideo: true}});
        })},
        onChanged: {addListener() {}},
      },
      runtime: {
        id: 'test-extension',
        onMessage: {addListener(listener) { window.receiveRow = listener; }},
        sendMessage: request => {
          if (request.type !== 'translate') return Promise.resolve({ok: true});
          return new Promise(resolve => window.requests.push({request, resolve}));
        },
      },
    };
    window.answer = (index, prefix, stream = false) => {
      const {request, resolve} = window.requests[index];
      for (const [index, value] of request.texts.entries()) {
        if (stream) window.receiveRow({type: 'translationRow', stream: request.stream, index, text: prefix + value},
          {id: 'test-extension'}, () => {});
      }
      resolve({ok: true, translations: request.texts.map(value => prefix + value)});
    };
    window.addRow('visible', 'Visible first');
    // The public attribute alone cannot make an ordinary hidden row eligible.
    window.addRow('unmanaged', 'Unmanaged hidden message', 'data-tubelens-pc-chat-held');
  });
  await frame.addScriptTag({path: path.join(extension, 'content.js')});
  const clock = (input, output) => page.evaluate(([input, output]) => window.delay.clock(input, output), [input, output]);
  const request = async index => {
    await frame.waitForFunction(index => window.requests.length > index, index);
    return frame.evaluate(index => window.requests[index].request.texts, index);
  };
  const translated = id => frame.locator(`#${id} .tubelens-pc-chat-result`);
  await clock(20, 0);
  await frame.evaluate(() => {
    window.addRow('first', 'Held in replay');
    window.addRow('duplicate', 'Held in replay');
    window.addRow('deleted', 'Deleted while waiting', 'is-deleted');
    window.addRow('sensitive', 'Email reader@example.invalid');
    window.addRow('gone', 'Removed before translation');
    document.querySelector('#gone').remove();
    window.enableChat();
  });
  assert.deepEqual(await request(0), ['Visible first', 'Held in replay']);
  await frame.evaluate(() => window.answer(0, 'translated: ', true));
  await translated('visible').waitFor();
  assert.equal(await translated('first').count(), 0);
  assert.ok(await frame.locator('#first').isHidden());
  await clock(21, 20);
  await translated('first').waitFor();
  await translated('duplicate').waitFor();
  assert.equal(await translated('first').textContent(), 'translated: Held in replay');
  assert.equal(await frame.evaluate(() => window.requests.length), 1);

  await page.locator('iframe').evaluate(node => { node.style.display = 'none'; });
  await clock(30, 20);
  await frame.evaluate(() => window.addRow('closed', 'Closed panel'));
  await page.waitForTimeout(1100);
  assert.equal(await frame.evaluate(() => window.requests.length), 1);
  await frame.locator('#closed').evaluate(node => node.remove());
  await page.locator('iframe').evaluate(node => { node.style.display = ''; });
  await clock(30, 20);
  await frame.evaluate(() => window.addRow('before-seek', 'Repeated after seek'));
  assert.deepEqual(await request(1), ['Repeated after seek']);
  await page.evaluate(() => window.delay.reset());
  await clock(2, 0);
  await frame.evaluate(() => {
    document.querySelector('#before-seek').remove();
    window.addRow('after-seek', 'Repeated after seek');
    window.answer(1, 'stale: ', true);
  });
  assert.deepEqual(await request(2), ['Repeated after seek']);
  await frame.evaluate(() => window.answer(2, 'fresh: '));
  assert.equal(await translated('after-seek').count(), 0);
  await clock(3, 2);
  await translated('after-seek').waitFor();
  assert.equal(await translated('after-seek').textContent(), 'fresh: Repeated after seek');
  assert.deepEqual(errors, []);
});
