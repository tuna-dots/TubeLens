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

for (const folder of ['extension', 'firefox']) {
  test(folder + ' chat recovers from contention without bypassing retry instructions or resending admitted work',
    {timeout: 15000}, async t => {
      const browser = await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true,
        args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
      t.after(() => browser.close());
      const page = await browser.newPage({offline:true});
      await page.route('**/*', route => route.request().isNavigationRequest() ?
        route.fulfill({contentType:'text/html',body:'<div id="items"></div>'}) : route.abort());
      await page.goto(youtube + '/live_chat');
      await page.clock.install();
      await page.evaluate(() => {
        window.requests = [];
        window.answer = {ok:false,error:'busy'};
        window.appendMessage = value => {
          const row = document.createElement('yt-live-chat-text-message-renderer');
          row.style.display = 'block';
          const source = document.createElement('span');
          source.id = 'message';
          source.textContent = value;
          row.append(source);
          document.querySelector('#items').append(row);
        };
        window.browser = {
          storage:{local:{get:async () => ({settings:{enabled:true,consent:true,chat:true}})},onChanged:{addListener(){}}},
          runtime:{id:'fixture',onMessage:{addListener(){}},sendMessage:async request => {
            if (request.kind !== 'chat') return {ok:true};
            requests.push({at:Date.now(), texts:request.texts});
            return answer ?? {ok:true,translations:request.texts.map(text => 'Translated '+text)};
          }},
        };
        appendMessage('Visible during contention');
      });
      for (const name of ['track.js','content.js']) {
        await page.addScriptTag({path:path.join(__dirname, '..', folder, name)});
      }

      await page.clock.runFor(5000);
      await page.evaluate(() => {
        window.answer = {ok:false,error:'busy',admissionBusy:true,retryAfterMs:1000};
      });
      await page.clock.runFor(15000);
      const busy = await page.evaluate(() => requests);
      assert.ok(busy.length > 7);
      assert.ok(busy.slice(1).every((request, i) => request.at - busy[i].at >= 2000));
      assert.equal(await page.locator('.tubelens-pc-chat-result').count(), 0);
      await page.evaluate(() => { window.answer = {ok:false,error:'busy',retryAfterMs:8000}; });
      await page.clock.runFor(2600);
      const waiting = await page.evaluate(() => requests.length);
      assert.equal(waiting, busy.length + 1);
      await page.evaluate(() => { window.answer = null; });
      await page.clock.runFor(5500);
      assert.equal(await page.evaluate(() => requests.length), waiting);
      await page.clock.runFor(3000);
      const shown = page.locator('.tubelens-pc-chat-result');
      assert.equal(await shown.textContent(), 'Translated Visible during contention');

      await page.evaluate(() => {
        window.answer = {ok:false,error:'busy',requestCount:1};
        appendMessage('Already admitted');
      });
      await page.clock.runFor(600);
      await page.evaluate(() => {
        window.answer = null;
        appendMessage('New message');
      });
      await page.clock.runFor(3200);
      const requests = await page.evaluate(() => window.requests.flatMap(request => request.texts));
      assert.equal(requests.filter(text => text === 'Already admitted').length, 1);
      assert.deepEqual(await shown.allTextContents(), ['Translated Visible during contention','Translated New message']);
    });

  test(folder + ' prioritizes recent visible chat and reserves room for older and delayed rows',
    {timeout: 15000}, async t => {
      const browser = await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true,
        args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
      t.after(() => browser.close());
      const page = await browser.newPage({offline:true});
      page.setDefaultTimeout(3000);
      await page.route('**/*', route => {
        const pathname = new URL(route.request().url()).pathname;
        if (pathname === '/watch') return route.fulfill({contentType:'text/html',
          body:'<iframe src="/live_chat_replay" style="width:640px;height:450px"></iframe>'});
        if (pathname === '/live_chat_replay') return route.fulfill({contentType:'text/html',
          body:'<div id="items" style="height:160px;overflow:auto"></div>'});
        return route.abort();
      });
      await page.goto(youtube + '/watch?v=dense-chat');
      const frame = page.frame({url:youtube + '/live_chat_replay'});
      const asset = name => path.join(__dirname, '..', folder, name);
      await page.addScriptTag({path:asset('chat-delay.js')});
      await page.evaluate(() => { window.delay = tubeLensChatDelay(); });
      await frame.addStyleTag({path:asset('content.css')});
      for (const name of ['chat-delay.js','track.js']) await frame.addScriptTag({path:asset(name)});
      await frame.evaluate(() => {
        const items = document.querySelector('#items');
        window.appendMessage = (value, type = 'visible') => {
          const row = document.createElement('yt-live-chat-text-message-renderer');
          row.style.cssText = 'display:block;height:20px';
          if (type === 'hidden') row.style.visibility = 'hidden';
          row.dataset.fixture = type;
          const source = document.createElement('span');
          source.id = 'message';
          source.textContent = value;
          row.append(source);
          items.append(row);
        };
        for (let i = 0; i < 30; i++) appendMessage('Visible '+i);
        appendMessage('Email donna@example.invalid', 'sensitive');
        appendMessage('Hidden row', 'hidden');
        items.scrollTop = items.scrollHeight;
        window.viewportRows = () => {
          const {top, bottom} = items.getBoundingClientRect();
          return [...items.querySelectorAll('[data-fixture="visible"]')].filter(row => {
            const rect = row.getBoundingClientRect();
            return rect.bottom > top && rect.top < bottom;
          }).map(row => row.textContent);
        };
        window.requests = [];
        window.answer = index => {
          const {texts, resolve} = requests[index];
          resolve({ok:true,translations:texts.map(text => 'Translated '+text)});
        };
        window.browser = {
          storage:{local:{get:() => new Promise(resolve => {
            window.enableChat = () => resolve({settings:{enabled:true,consent:true,chat:true,delayChat:true,delayVideo:true}});
          })},onChanged:{addListener(){}}},
          runtime:{id:'fixture',onMessage:{addListener(){}},sendMessage:request => {
            if (request.kind !== 'chat') return Promise.resolve({ok:true});
            return new Promise(resolve => requests.push({texts:request.texts,resolve}));
          }},
        };
      });
      await frame.addScriptTag({path:asset('content.js')});
      await page.evaluate(() => window.delay.clock(20, 0));
      await frame.evaluate(() => {
        for (let i = 0; i < 4; i++) appendMessage('Held '+i, 'delayed');
      });
      const held = frame.locator('[data-fixture="delayed"]');
      await held.first().waitFor({state:'hidden'});
      const before = await frame.evaluate(() => viewportRows());
      assert.ok(before.length > 3);
      await frame.evaluate(() => window.enableChat());
      await frame.waitForFunction(() => requests.length === 1);
      assert.deepEqual(await frame.evaluate(() => requests[0].texts), [before.at(-1),before[0],'Held 0']);

      const earlier = await frame.evaluate(() => {
        document.querySelector('#items').scrollTop = 0;
        const result = viewportRows();
        window.answer(0);
        return result;
      });
      await frame.waitForFunction(() => requests.length === 2);
      const second = await frame.evaluate(() => requests[1].texts);
      assert.ok(second.includes(earlier.at(-1)) && second.includes(earlier[0]));
      assert.ok(second.every(text => earlier.includes(text) || /^Held [123]$/.test(text)));
      assert.equal(await held.first().locator('.tubelens-pc-chat-result').count(), 0);
      await page.evaluate(() => window.delay.clock(21, 20));
      await held.first().waitFor({state:'visible'});
      await frame.evaluate(() => {
        const items = document.querySelector('#items');
        items.scrollTop = items.scrollHeight;
        window.answer(1);
      });
      assert.equal(await held.first().locator('.tubelens-pc-chat-result').textContent(), 'Translated Held 0');
    });

  test(folder + ' keeps older chat text through replay seeks and clears it on account and video changes',
    {timeout: 25000}, async t => {
      const browser = await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true,
        args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
      t.after(() => browser.close());
      const page = await browser.newPage({offline:true});
      await page.route('**/*', route => {
        const pathname = new URL(route.request().url()).pathname;
        if (pathname === '/watch') return route.fulfill({contentType:'text/html',
          body:'<iframe src="/live_chat_replay" style="width:640px;height:450px"></iframe>'});
        if (pathname === '/live_chat_replay') return route.fulfill({contentType:'text/html',
          body:'<div id="items"></div>'});
        return route.abort();
      });
      await page.goto(youtube + '/watch?v=first-video');
      const frame = page.frame({url:youtube + '/live_chat_replay'});
      const asset = name => path.join(__dirname, '..', folder, name);
      await page.clock.install();
      await frame.evaluate(() => {
        const cfg = {enabled:true,consent:true,chat:true};
        window.seen = [];
        window.showRows = texts => {
          const items = document.querySelector('#items');
          items.replaceChildren();
          for (const text of texts) {
            const row = document.createElement('yt-live-chat-text-message-renderer');
            row.style.cssText = 'display:block;height:22px';
            const source = document.createElement('span');
            source.id = 'message';
            source.textContent = text;
            row.append(source);
            items.append(row);
          }
        };
        window.browser = {
          storage:{local:{get:async () => ({settings:cfg})},onChanged:{addListener:handler => {
            window.changeStorage = handler;
          }}},
          runtime:{id:'fixture',onMessage:{addListener(){}},sendMessage:async request => {
            if (request.kind !== 'chat') return {ok:true};
            seen.push(...request.texts);
            return {ok:true,translations:request.texts.map(text => 'Translated '+text)};
          }},
        };
        showRows(['The first chat message']);
      });
      for (const name of ['track.js','content.js']) await frame.addScriptTag({path:asset(name)});
      await page.clock.runFor(650);
      const original = 'The first chat message';
      const result = frame.locator('.tubelens-pc-chat-result');
      assert.equal(await result.textContent(), 'Translated '+original);

      // Exceed the shared translation cache's old count limit without
      // leaving thousands of rendered nodes behind in this test.
      for (let first = 0; first < 1620; first += 12) {
        await frame.evaluate(first => {
          showRows(Array.from({length:12},(_,i) => 'Chat line '+(i+first)));
        },first);
        await page.clock.runFor(80);
      }
      assert.equal(await frame.evaluate(() => seen.length),1621);

      await frame.evaluate(original => {
        history.pushState({},'', '/live_chat_replay?continuation=replay-seek');
        showRows([original]);
      },original);
      await page.clock.runFor(650);
      assert.equal(await result.textContent(), 'Translated '+original);
      assert.equal(await frame.evaluate(original => seen.filter(text => text === original).length,original),1);

      await frame.evaluate(() => document.querySelector('yt-live-chat-text-message-renderer').setAttribute('is-deleted',''));
      await page.clock.runFor(450);
      assert.equal(await result.count(),0);
      await frame.evaluate(original => showRows([original]),original);
      await page.clock.runFor(650);
      assert.equal(await frame.evaluate(original => seen.filter(text => text === original).length,original),2);

      await frame.evaluate(() => changeStorage({sessionProfile:{oldValue:'a',newValue:'b'}},'local'));
      await page.clock.runFor(650);
      assert.equal(await frame.evaluate(original => seen.filter(text => text === original).length,original),3);

      await page.evaluate(() => history.pushState({},'', '/watch?v=second-video'));
      await page.clock.runFor(650);
      assert.equal(await frame.evaluate(original => seen.filter(text => text === original).length,original),4);
    });
}
