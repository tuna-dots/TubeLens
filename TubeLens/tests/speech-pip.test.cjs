// SPDX-License-Identifier: GPL-3.0-only
const assert = require('node:assert/strict');
const path = require('node:path');
const {test} = require('node:test');
const {chromium} = require('playwright');

test('PiP keeps TL speech and speaker labels visible in the player viewport', async t => {
  const browser = await chromium.launch({executablePath: process.env.TL_BROWSER || undefined,
    args: ['--no-first-run', '--disable-background-networking']});
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true, viewport: {width: 240, height: 135}});
  await page.setContent(`<!doctype html><html data-tubelens-mode="watch" data-tubelens-ready data-tubelens-wide data-tubelens-controls
    style="--tubelens-h:120px;--tubelens-player-w:160px;--tubelens-ox:2px;--tubelens-oy:3px;--tl-cue:27px">
    <body><div id="tubelens-controls">Controls</div><div id="tubelens-subtitle"><div>Ordinary subtitle</div></div>
    <div id="tubelens-voice-rows"><div dir="auto"><b>A</b>이 자막은 작은 화면에서도 보여야 해.</div>
    <div dir="auto"><b>B</b>두 번째 화자의 자막도 계속 표시돼.</div></div></body></html>`);
  for (const file of ['mobile.css', 'tablet.css', 'speech-mobile.css']) {
    await page.addStyleTag({path: path.join(__dirname, '../app/src/main/assets/mobile', file)});
  }

  const toggle = (name, present) => page.evaluate(([key, value]) =>
    document.documentElement.toggleAttribute(key, value), [name, present]);
  const speech = page.locator('#tubelens-voice-rows');
  const subtitle = page.locator('#tubelens-subtitle');
  const controls = page.locator('#tubelens-controls');
  await toggle('data-tl-speaking', true);
  const normal = await speech.boundingBox();
  assert.ok(normal);
  assert.equal(await subtitle.isVisible(), false);

  for (const viewport of [{width: 240, height: 135}, {width: 135, height: 240}]) {
    await page.setViewportSize(viewport);
    await toggle('data-tl-pip', true);
    const pip = await speech.boundingBox();
    assert.ok(pip, 'speech rows must be rendered in PiP');
    assert.ok(pip.x >= 0 && pip.x + pip.width <= viewport.width);
    assert.ok(pip.y >= 0 && pip.y + pip.height <= viewport.height, JSON.stringify({pip, viewport}));
    assert.ok(Math.abs(pip.x + pip.width / 2 - viewport.width / 2) < 1);
    assert.ok(pip.y + pip.height > viewport.height * .9);
    assert.ok(await speech.locator('b').last().isVisible());
    assert.equal(await speech.evaluate(el => getComputedStyle(el).pointerEvents), 'none');
    assert.ok(await speech.evaluate(el => parseFloat(getComputedStyle(el).fontSize) <= 16));
    assert.equal(await controls.isVisible(), false);
    assert.equal(await subtitle.isVisible(), false);
  }

  await toggle('data-tl-pip', false);
  await page.setViewportSize({width: 240, height: 135});
  assert.deepEqual(await speech.boundingBox(), normal);
  await toggle('data-tubelens-mini', true);
  assert.equal(await speech.isVisible(), false);
  await toggle('data-tubelens-mini', false);
  await toggle('data-tl-pip', true);
  await toggle('data-tl-speaking', false);
  await speech.evaluate(el => el.remove());
  assert.ok(await subtitle.isVisible());
});
