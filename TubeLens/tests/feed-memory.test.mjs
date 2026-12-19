import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const common = fileURLToPath(new URL('../app/src/main/assets/mobile/common.js', import.meta.url));
const requestId = 47;
const reply = [{ kind: 'feedParkReady', value: requestId }];
let browser;

test.before(async () => {
  browser = await chromium.launch({
    executablePath: process.env.TL_BROWSER || undefined,
    args: ['--no-first-run', '--disable-background-networking'],
  });
});
test.after(async () => browser?.close());

async function check(t, { url = 'https://m.youtube.com/', body = '', edit = '' } = {}) {
  const page = await browser.newPage({ offline: true, isMobile: true, hasTouch: true });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(pageErrors, []);
  });
  await page.route('**/*', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><meta name="viewport" content="width=device-width">'
      + '<ytm-app>' + body + '</ytm-app>',
  }));
  await page.goto(url);
  await page.evaluate(edit => {
    const receive = [];
    const commands = [];
    const native = message => receive.forEach(handler => handler(message));
    Object.defineProperties(document, {
      hidden: { value: true },
      visibilityState: { value: 'hidden' },
    });
    window.browser = {
      runtime: {
        connectNative: () => ({
          onMessage: { addListener: handler => receive.push(handler) },
          postMessage: message => commands.push(message),
        }),
      },
    };
    window.checkFeedPark = value => {
      native({ op: 'background', value: 1 });
      commands.length = 0;
      native({ op: 'checkFeedPark', value });
      return commands;
    };
    const editor = document.getElementById('editor');
    if (edit === 'focus') editor.focus();
    if (edit === 'draft') editor.value = 'Unsent fixture text';
  }, edit);
  await page.addScriptTag({ path: common });
  return page.evaluate(requestId => window.checkFeedPark(requestId), requestId);
}

test('a hidden mobile home answers with only the matching request ID', async t => {
  assert.deepEqual(await check(t, {
    body: '<main><h1>Home</h1><input aria-label="Search"></main>',
  }), reply);
});

const mustStayOpen = [
  ['desktop watch', { url: 'https://www.youtube.com/watch?v=abcdefghijk' }],
  ['mobile Shorts', { url: 'https://m.youtube.com/shorts/abcdefghijk' }],
  ['mobile sign-in', { url: 'https://m.youtube.com/signin' }],
  ['visible native dialog', { body: '<dialog open>Confirm</dialog>' }],
  ['visible ARIA dialog', { body: '<section role="dialog">Confirm</section>' }],
  ['focused empty input', { body: '<input id="editor" aria-label="Search">', edit: 'focus' }],
  ['unfocused draft input', { body: '<input id="editor" aria-label="Search">', edit: 'draft' }],
  ['unfocused draft textarea', { body: '<textarea id="editor"></textarea>', edit: 'draft' }],
  ['contenteditable draft', { body: '<div contenteditable="true">Unsent fixture text</div>' }],
];

for (const [name, fixture] of mustStayOpen) {
  test(`a hidden page with ${name} never opts into closing`, async t => {
    assert.deepEqual(await check(t, fixture), []);
  });
}
