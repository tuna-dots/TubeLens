// SPDX-License-Identifier: GPL-3.0-only
'use strict';

// Offline DOM integration using Edge with an in-page mock of the Chrome extension boundary.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

test('settings localize in 17 languages and switching providers forgets consent and the key',{timeout:30000},async()=>{
  const browser=await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true,args:['--host-resolver-rules=MAP * ~NOTFOUND']});
  try{
    const page=await browser.newPage({offline:true,viewport:{width:360,height:820}});
    const errors=[];
    page.on('pageerror',e=>errors.push(String(e)));
    await page.addInitScript(()=>{
      Object.defineProperty(navigator,'languages',{value:[location.hash.slice(1)]});
      const storage={};
      window.stored=storage;
      window.browser={storage:{local:{get:async()=>structuredClone(storage),set:async data=>Object.assign(storage,structuredClone(data))}},
        runtime:{getManifest:()=>({version:'0.1.3'}),sendMessage:async m=>{
          if(m.type==='updateInfo')return {ok:true,state:window.managed?'idle':'unconfigured',managed:!!window.managed};
          if(m.type==='updatePreference')return {ok:true,enabled:m.enabled};
          if(m.type==='updateCheck')return {ok:true,state:'available',latestVersion:'0.1.4',managed:true};
          if(m.type==='updateApply')return {ok:true,state:'applied',latestVersion:'0.1.4',managed:true};
          if(m.type==='localInfo')return {ok:true,hardware:{cores:8,ramGb:16,vramGb:8,freeDiskGb:75,
            recommended:'qwen3:8b',reason:'gpu'},catalog:[{slug:'qwen3:8b',name:'Qwen3 8B',sizeGb:5.2}],
            issue:window.offline?'local_offline':undefined,models:window.installed?[{slug:'qwen3:8b',name:'Qwen3 8B'}]:[]};
          if(m.type==='localInstall')return {ok:true,download:{state:'running',slug:m.slug,progress:30}};
          if(m.type==='localStatus'){
            window.installed=window.complete;
            return {ok:true,download:{state:window.installed?'done':'running',slug:'qwen3:8b',progress:70}};
          }
          if(m.type==='localCancel')return {ok:true,download:null};
          if(m.type==='saveSettings'){
            storage.settings={...storage.settings,...m.patch};
            if(m.patch.consent)storage.settings.consentProvider=m.provider;
            return {ok:true};
          }
          if(m.type==='switchProvider'){
            storage.settings={...storage.settings,provider:m.choice,binding:m.binding+1,
              consent:false,consentProvider:null,enabled:false,model:''};
            return {ok:true,settings:structuredClone(storage.settings)};
          }
          if(m.type==='apiConnect'&&m.key==='sk-'+'x'.repeat(20))return {ok:true,models:[{slug:'fixture',name:'fixture'}]};
          return {ok:true};
        }}};
    });
    const url=require('node:url').pathToFileURL(path.join(__dirname,'..','extension','settings.html')).href;
    for(const lang of ['ko','ja','zh-Hans','zh-Hant','fr','it','es','pt','hi','id','vi','th','tr','ru','de','ar','en']){
      await page.goto(url+'?locale='+lang+'#'+lang);
      assert.equal(await page.locator('html').getAttribute('lang'),lang);
      assert.equal(await page.locator('#target').inputValue(),lang);
      assert.equal(await page.evaluate(()=>[...document.querySelectorAll('[data-key]')].every(node=>node.textContent.trim())),true);
      assert.ok(await page.locator('#check').isDisabled());
      assert.ok(await page.locator('#autoInstall').isDisabled());
      assert.equal(await page.locator('header img').evaluate(el=>el.naturalWidth),96);
      assert.equal(await page.locator('#autoStatus').getAttribute('data-state'),'off');
      assert.equal(await page.locator('#enabled').isDisabled(),true);
      assert.equal(await page.locator('#autoHint').isVisible(),true);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),360);
      await page.selectOption('#provider','local');
      await page.waitForSelector('.local-row button');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),360);
      assert.ok(await page.locator('#login').isHidden());
      assert.ok(await page.locator('#api').isHidden());
      assert.ok(await page.locator('.local-row button').isDisabled());
      assert.match(await page.textContent('#recommendation'),/Qwen3 8B/);
    }
    await page.evaluate(()=>{window.offline=true;});
    await page.click('#reload');
    assert.equal(await page.getAttribute('#getOllama','href'),'https://ollama.com/download');
    assert.ok(await page.isVisible('#getOllama'));
    await page.evaluate(()=>{window.offline=false;});
    await page.check('#consent');
    await page.click('.local-row button');
    assert.ok(await page.isVisible('#download'));
    await page.click('#cancelDownload');
    await page.waitForSelector('#download',{state:'hidden'});
    await page.evaluate(()=>{window.complete=true;});
    await page.click('.local-row button');
    await page.waitForFunction(()=>window.stored.settings.model==='qwen3:8b');
    assert.equal(await page.inputValue('#model'),'qwen3:8b');
    assert.equal(await page.isChecked('#enabled'),false);
    assert.equal(await page.locator('#enabled').isDisabled(),false);
    assert.equal(await page.evaluate(()=>/hardware|vramGb|freeDiskGb/.test(JSON.stringify(window.stored))),false);
    await page.selectOption('#provider','chatgpt');
    assert.ok(await page.isHidden('#localPanel'));
    await page.addInitScript(()=>{window.managed=true});
    await page.reload();
    assert.equal(await page.locator('#autoInstall').isChecked(),false);
    await page.check('#autoInstall');
    assert.equal(await page.locator('#autoInstall').isChecked(),true);
    await page.click('#check');
    await page.click('#apply');
    assert.equal(await page.locator('#apply').isHidden(),true);
    assert.match(await page.locator('#updateStatus').textContent(),/0\.1\.4/);
    const keyPages = new Map([
      ['api','https://platform.openai.com/api-keys'],
      ['anthropic','https://platform.claude.com/keys/api-keys'],
      ['gemini','https://aistudio.google.com/api-keys'],
      ['xai','https://console.x.ai/team/default/api-keys'],
      ['openrouter','https://openrouter.ai/settings/keys'],
    ]);
    const keyVisits = [];
    await page.context().route(/^https:\/\//, async route => {
      if (route.request().isNavigationRequest()) keyVisits.push(route.request());
      await route.fulfill({contentType:'text/plain',body:'API key page fixture'});
    });
    for (const variant of ['extension','firefox']) {
      await page.goto(url.replace('/extension/',`/${variant}/`)+'#en');
      const link = page.locator('#getKey');
      assert.ok(await link.isHidden());
      const visitsBeforeSelection = keyVisits.length;
      for (const [provider,destination] of keyPages) {
        const visitsBeforeClick = keyVisits.length;
        await page.selectOption('#provider',provider);
        await page.waitForFunction(href=>document.querySelector('#getKey').getAttribute('href')===href,destination);
        assert.ok(await link.isVisible());
        assert.equal(await link.textContent(),'Get API key');
        assert.equal(await link.getAttribute('target'),'_blank');
        assert.equal(await link.getAttribute('rel'),'noopener noreferrer');
        assert.equal(keyVisits.length,visitsBeforeClick);
        await page.fill('#key','fixture-key-that-must-not-leave-the-page');
        const [tab] = await Promise.all([page.waitForEvent('popup'),link.click()]);
        await tab.waitForURL(destination);
        assert.equal(await tab.evaluate(()=>window.opener===null),true);
        assert.equal(keyVisits.at(-1).url(),destination);
        assert.equal((await keyVisits.at(-1).allHeaders()).referer,undefined);
        await tab.close();
      }
      assert.deepEqual(keyVisits.slice(visitsBeforeSelection).map(request=>request.url()),[...keyPages.values()]);
    }
    await page.goto(url+'#en');
    await page.selectOption('#provider','api');
    await page.fill('#key','sk-'+'x'.repeat(20));
    assert.ok(await page.locator('#useKey').isDisabled());
    await page.check('#consent');await page.click('#useKey');
    await page.waitForFunction(()=>window.stored.settings.model==='fixture');
    assert.ok(await page.locator('#getKey').isHidden());
    assert.equal(await page.locator('#key').inputValue(),'');
    assert.equal(await page.evaluate(()=>JSON.stringify(window.stored).includes('sk-')),false);
    assert.equal(await page.locator('#rpm').inputValue(),'12');
    await page.selectOption('#rpm','24');
    await page.waitForFunction(()=>window.stored.settings.rpm===24);
    assert.equal(await page.isChecked('#commentAhead'),false);
    await page.check('#comments');
    await page.check('#commentAhead');
    await page.waitForFunction(()=>window.stored.settings.commentAhead===true);
    assert.equal(await page.isChecked('#enabled'),false);
    await page.focus('#enabled');await page.keyboard.press('Space');
    await page.waitForSelector('#autoStatus[data-state="on"]');
    await page.keyboard.press('Space');
    await page.waitForSelector('#autoStatus[data-state="off"]');
    assert.equal(await page.isChecked('#comments'),true);
    assert.equal(await page.isChecked('#commentAhead'),true);
    await page.uncheck('#commentAhead');
    await page.waitForFunction(()=>window.stored.settings.commentAhead===false);
    await page.check('#enabled');await page.selectOption('#provider','chatgpt');
    await page.waitForFunction(()=>window.stored.settings.provider==='chatgpt');
    assert.deepEqual(await page.evaluate(()=>{const s=window.stored.settings;return [s.consent,s.enabled,s.model];}),[false,false,'']);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
});

const extension = (name, variant = 'extension') => fs.readFileSync(path.join(__dirname, '..', variant, name), 'utf8');

test('settings show a valid Sponsors link without sending requests before a click', {timeout: 30000}, async () => {
  const browser = await chromium.launch({executablePath: process.env.TL_BROWSER, headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND']});
  try {
    const context = await browser.newContext({offline: true, locale: 'en-US'});
    const settingsOrigin = 'https://settings.test';
    const sponsorUrl = 'https://github.com/sponsors/tuna-dots';
    const external = [];
    let configuredUrl = '';
    await context.addInitScript(() => {
      window.browser = {
        storage: {local: {get: async () => ({})}},
        runtime: {getManifest: () => ({version:'0.1.3'}), sendMessage: async () => ({ok:true,state:'unconfigured'})},
      };
    });
    const resources = new Map([
      ['/settings.html', 'text/html'], ['/settings.css', 'text/css'],
      ['/settings.js', 'text/javascript'], ['/locales.js', 'text/javascript'],
    ]);
    await context.route('**/*', route => {
      const request = route.request();
      const {origin, pathname} = new URL(request.url());
      if (origin !== settingsOrigin) {
        external.push(request);
        return route.fulfill({contentType: 'text/plain', body: 'Sponsor page fixture'});
      }
      if (['/icons/32.png','/icons/96.png'].includes(pathname)) {
        return route.fulfill({contentType:'image/png',body:fs.readFileSync(path.join(__dirname,'..','extension',pathname.slice(1)))});
      }
      const contentType = resources.get(pathname);
      if (!contentType) return route.fulfill({status: 404});
      let body = extension(pathname.slice(1));
      if (pathname === '/locales.js') {
        body += `\nObject.assign(clientStrings.en, {sponsorUrl: ${JSON.stringify(configuredUrl)}, support: 'Sponsor TubeLens on GitHub'});`;
      }
      return route.fulfill({contentType, body});
    });
    const page = await context.newPage();
    const sponsor = page.locator('#sponsor');
    for (const value of ['', 'https://github.com.example/sponsors/tuna-dots', 'http://github.com/sponsors/tuna-dots', sponsorUrl + '?unexpected=1']) {
      configuredUrl = value;
      await page.goto(`${settingsOrigin}/settings.html`);
      assert.ok(await sponsor.isHidden());
      assert.equal(await sponsor.getAttribute('href'), null);
    }
    configuredUrl = sponsorUrl;
    await page.goto(`${settingsOrigin}/settings.html`);
    assert.ok(await sponsor.isVisible());
    assert.equal(await sponsor.textContent(), 'Sponsor TubeLens on GitHub');
    assert.equal(await sponsor.getAttribute('href'), sponsorUrl);
    assert.equal(await sponsor.getAttribute('target'), '_blank');
    assert.equal(await sponsor.getAttribute('rel'), 'noreferrer noopener');
    assert.deepEqual(external, []);
    const [popup] = await Promise.all([page.waitForEvent('popup'), sponsor.click()]);
    await popup.waitForURL(sponsorUrl);
    const navigation = external.filter(request => request.isNavigationRequest());
    assert.deepEqual(navigation.map(request => request.url()), [sponsorUrl]);
    assert.equal((await navigation[0].allHeaders()).referer, undefined);
    assert.equal(await popup.evaluate(() => window.opener === null), true);
  } finally {
    await browser.close();
  }
});

const origin = 'https://www.youtube.com';
const url = `${origin}/watch?v=fixture-video`;
const settings = {enabled: true, captions: true, comments: true, chat: true, dual: true, target: 'ko', model: 'fixture', consent: true};
const contentStyle = `<style>
html { font-size: 10px; color: #000; background: #fff; }
html[dark] { background: #212121; }
${extension('content.css')}
</style>`;

const watch = `<!doctype html><meta charset="UTF-8"><style>
html { overflow: visible; }
body { height: 0; margin: 0; overflow-y: scroll; color: var(--tubelens-pc-primary); }
ytd-app, ytd-watch-metadata, ytd-comment-view-model, ytd-expandable-video-description-body-renderer, ytd-expander { display: block; }
main { display: grid; grid-template-columns: 440px 1fr; }
#movie_player { position: relative; width: 420px; height: 150px; }
video { width: 100%; height: 100%; }
iframe { width: 420px; height: 155px; border: 0; }
#clipped-comments { height: 20px; overflow: hidden; }
#comment-spacer { height: 40px; }
</style>${contentStyle}<ytd-app><main>
<div id="primary">
<div id="movie_player"><video></video><button class="ytp-subtitles-button" aria-pressed="true">CC</button><div class="ytp-caption-window-container">Native caption</div></div>
<ytd-watch-metadata><div id="title"><h1><yt-formatted-string>Fixture video title</yt-formatted-string><button type="button">번역</button></h1></div></ytd-watch-metadata>
<ytd-comment-view-model><span class="kbt-output">Other translation</span><ytd-expander><span class="kbt-source" id="content-text">Visible <a href="/watch?v=fixture-video">fixture</a> comment</span><button>Read more</button></ytd-expander></ytd-comment-view-model>
<ytd-comment-view-model><span id="content-text">Contact user@example.com</span></ytd-comment-view-model>
<ytd-comment-view-model style="display:none"><span id="content-text">Hidden fixture comment</span></ytd-comment-view-model>
<div id="clipped-comments"><div id="comment-spacer"></div><ytd-comment-view-model><span id="content-text">Clipped fixture comment</span></ytd-comment-view-model></div>
</div>
<aside id="secondary">
<ytd-expandable-video-description-body-renderer><div id="inline-expander"><div id="snippet"><div id="snippet-text"><yt-attributed-string id="attributed-snippet-text">Fixture video description</yt-attributed-string></div></div></div></ytd-expandable-video-description-body-renderer>
<iframe src="/live_chat?v=fixture-video"></iframe>
</aside>
</main></ytd-app>`;
const chat = `<!doctype html><meta charset="UTF-8"><style>
body { color: var(--tubelens-pc-primary); }
#scroller { height: 72px; overflow-y: auto; }
yt-live-chat-text-message-renderer { display: block; min-height: 90px; }
#message { display: inline; }
</style>${contentStyle}<div id="scroller">
<yt-live-chat-text-message-renderer><span class="kbt-output">Other chat translation</span><span id="chat-author">Fixture user</span> <span id="message" class="kbt-source">Visible <a href="/watch?v=fixture-video">fixture</a> chat<img alt="Fixture emoji"></span></yt-live-chat-text-message-renderer>
<yt-live-chat-text-message-renderer><span id="message">Clipped fixture chat</span></yt-live-chat-text-message-renderer>
</div>`;

function mock(initial, {pauseFirstComment = false, failFirstCommentBatch = false, busyFirstComment = false} = {}) {
  window.requests = [];
  window.connected = true;
  let value = initial;
  let releaseAutomaticRequest;
  const listeners = new Set();
  window.reconnectFixture = () => {
    window.connected = true;
    for (const listener of listeners) listener({sessionProfile:{newValue:'fixture-profile'}},'local');
  };
  window.applyFixtureSettings = next => {
    const oldValue = value;
    value = {...oldValue, ...next};
    for (const listener of listeners) listener({settings: {oldValue, newValue: value}}, 'local');
  };
  Object.defineProperties(window.chrome, {
    storage: {value: {
      local: {get: async () => ({settings: value})},
      onChanged: {addListener: listener => listeners.add(listener)},
    }},
    runtime: {value: {
      id: 'fixture-id',
      onMessage: {addListener: handler => {
        window.pushRow = (stream,index,text) => handler({type:'translationRow',stream,index,text},{id:'fixture-id'},()=>{});
        window.diagnose = () => {
          let result;
          handler({type: 'commentStatus'}, {id: 'fixture-id'}, data => { result = data; });
          return result;
        };
      }},
      sendMessage: async message => {
        window.requests.push(message);
        if (message.kind === 'comments') {
          const attempt = window.requests.filter(request => request.kind === 'comments').length;
          if (attempt === 1) {
            if (busyFirstComment) {
              window.commentBusyAt = performance.now();
              return {ok: false, error: 'busy'};
            }
            if (failFirstCommentBatch) return {ok: false, error: 'response', invalidRows: true};
            if (pauseFirstComment) await new Promise(resolve => { window.finishFirst = releaseAutomaticRequest = resolve; });
          } else if (attempt === 2 && busyFirstComment) {
            window.retriedCommentAt = performance.now();
            await new Promise(resolve => { window.releaseRetriedComment = resolve; });
          }
        }
        if (message.kind === 'title' && releaseAutomaticRequest) {
          releaseAutomaticRequest();
          releaseAutomaticRequest = undefined;
          return {ok: false, error: 'busy'};
        }
        return window.connected ? {ok: true, translations: message.texts.map(text => `Translated ${text}`)} : {ok: false, error: 'signed_out'};
      },
    }},
  });
}

async function checkTranslationTypography(primary, secondary, {dark, minSize}) {
  const styles = await primary.evaluate((first, second) => {
    const main = getComputedStyle(first);
    const supporting = getComputedStyle(second);
    return {
      following: Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING),
      primaryColor: main.color,
      primarySize: parseFloat(main.fontSize),
      secondaryColor: supporting.color,
      secondarySize: parseFloat(supporting.fontSize),
      secondaryOpacity: supporting.opacity,
    };
  }, await secondary.elementHandle());
  assert.equal(styles.following, true);
  assert.equal(styles.primaryColor, dark ? 'rgb(241, 241, 241)' : 'rgb(15, 15, 15)');
  assert.equal(styles.secondaryColor, dark ? 'rgb(170, 170, 170)' : 'rgb(96, 96, 96)');
  assert.equal(styles.secondaryOpacity, '1');
  assert.ok(styles.primarySize >= minSize, `${primary} has a primary font of ${styles.primarySize}px, expected at least ${minSize}px`);
  assert.ok(styles.secondarySize >= 12 && styles.secondarySize < styles.primarySize,
    `${secondary} has a secondary font of ${styles.secondarySize}px beside a ${styles.primarySize}px primary font`);
}

test('TubeLens PC translates only eligible visible fixture content and cleans up on disable and navigation', {timeout: 45000}, async () => {
  const executablePath = process.env.TL_BROWSER;
  assert.ok(executablePath, 'Set TL_BROWSER to the installed Chromium browser executable.');
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--host-resolver-rules=MAP * ~NOTFOUND', '--proxy-server=http://127.0.0.1:9'],
  });
  const context = await browser.newContext({locale: 'en-US', viewport: {width: 900, height: 850}, serviceWorkers: 'block'});
  try {
    await context.route('**/*', async route => {
      const target = new URL(route.request().url());
      if (target.origin !== origin) return route.abort();
      if (target.pathname === '/watch') return route.fulfill({contentType: 'text/html', body: watch});
      if (target.pathname === '/live_chat') return route.fulfill({contentType: 'text/html', body: chat});
      if (target.pathname === '/api/timedtext') {
        const language = target.searchParams.get('lang');
        const body = {events: [{tStartMs: 0, dDurationMs: 5000, segs: [{utf8: `${language} fixture cue`}]}]};
        return route.fulfill({contentType: 'application/json', json: body});
      }
      return route.abort();
    });
    await context.addInitScript({content: `(${mock})(${JSON.stringify(settings)}, {pauseFirstComment: true});\n${extension('capture.js')}\n${extension('track.js')}\n${extension('content.js')}`});
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url);
    const frame = page.frameLocator('iframe');
    const translatedChat = frame.getByText('Translated Visible fixture chat', {exact: true});
    const originalChat = frame.locator('#message.kbt-source');
    const translatedComment = page.getByText('Translated Visible fixture comment', {exact: true});
    await translatedChat.waitFor();
    assert.equal(await frame.locator('#chat-author + .tubelens-pc-chat-result + #message').count(), 1);
    assert.equal(await translatedChat.evaluate(node => {
      const author = node.previousElementSibling.getBoundingClientRect();
      const translation = node.getBoundingClientRect();
      const original = node.nextElementSibling.getBoundingClientRect();
      return translation.top < author.bottom && original.top >= translation.bottom;
    }), true);
    assert.equal(await originalChat.locator('a').getAttribute('href'), '/watch?v=fixture-video');
    assert.equal(await originalChat.locator('img').getAttribute('alt'), 'Fixture emoji');
    assert.equal(await frame.locator('.tubelens-pc-original').count(), 0);
    await page.waitForFunction(() => window.requests.some(request => request.kind === 'comments'));
    const light = page.locator('body > .tubelens-pc-translating').first();
    await light.waitFor({state:'visible'});
    assert.equal(await light.evaluate(n=>getComputedStyle(n).pointerEvents),'none');
    await page.evaluate(()=>document.body.requestFullscreen());
    await light.waitFor({state:'hidden'});
    await page.evaluate(()=>document.exitFullscreen());
    await light.waitFor({state:'visible'});

    const title = page.getByRole('button', {name: 'Translate title', exact: true});
    const description = page.getByRole('button', {name: 'Translate description', exact: true});
    const translatedTitle = page.getByText('Translated Fixture video title', {exact: true});
    const translatedDescription = page.getByText('Translated Fixture video description', {exact: true});
    await title.waitFor();
    await description.waitFor();
    await title.evaluate(button => button.click());
    assert.equal(await page.evaluate(() => window.requests.some(request => request.kind === 'title')), false);
    await title.click();
    await translatedTitle.waitFor({timeout: 3000});
    await translatedComment.waitFor();
    assert.deepEqual(await page.evaluate(() => window.requests.filter(request => request.kind === 'comments').flatMap(request => request.texts)), ['Visible fixture comment']);
    assert.deepEqual(await frame.locator('body').evaluate(() => window.requests.flatMap(request => request.texts)), ['Visible fixture chat']);
    assert.equal(await page.getByText('Visible fixture comment', {exact: true}).count(), 1);
    await description.click();
    await translatedDescription.waitFor();
    await light.waitFor({state:'detached'});
    assert.deepEqual(await page.evaluate(() => window.requests.filter(request => request.kind === 'title' || request.kind === 'description')
      .map(({kind, texts}) => ({kind, texts}))), [
      {kind: 'title', texts: ['Fixture video title']},
      {kind: 'title', texts: ['Fixture video title']},
      {kind: 'description', texts: ['Fixture video description']},
    ]);
    const pairs = [
      [translatedTitle, page.locator('h1'), 18],
      [translatedDescription, page.locator('#attributed-snippet-text'), 14],
      [translatedComment, page.locator('#content-text.kbt-source'), 14],
      [translatedChat, originalChat, 14],
    ];
    for (const dark of [false, true]) {
      await page.locator('html').evaluate((root, state) => root.toggleAttribute('dark', state), dark);
      await frame.locator('html').evaluate((root, state) => root.toggleAttribute('dark', state), dark);
      for (const [translated, original, minSize] of pairs) {
        await checkTranslationTypography(translated, original, {dark, minSize});
      }
    }
    const watchRequests = await page.evaluate(() => window.requests.length);
    const chatRequests = await frame.locator('body').evaluate(() => window.requests.length);
    await page.evaluate(() => window.applyFixtureSettings({displayOrder: 'original-first'}));
    await frame.locator('body').evaluate(() => window.applyFixtureSettings({displayOrder: 'original-first'}));
    for (const [translated, original, minSize] of pairs) {
      await checkTranslationTypography(original, translated, {dark: true, minSize});
    }
    assert.equal(await page.getByText('Visible fixture comment', {exact: true}).count(), 1);
    assert.equal(await page.getByRole('button', {name: 'Read more'}).isVisible(), true);
    assert.equal(await page.locator('#content-text.kbt-source a').getAttribute('href'), '/watch?v=fixture-video');
    assert.equal(await frame.locator('#message.kbt-source a').getAttribute('href'), '/watch?v=fixture-video');
    assert.equal(await page.evaluate(() => window.requests.length), watchRequests);
    assert.equal(await frame.locator('body').evaluate(() => window.requests.length), chatRequests);
    // YouTube also serves an inline expander with a clipped preview and full text.
    await page.evaluate(() => {
      document.body.style.height = 'auto';
      document.querySelector('ytd-expandable-video-description-body-renderer').outerHTML =
        '<div id="description-inline-expander"><span id="attributed-snippet-text">Preview</span>' +
        '<div hidden id="expanded">Full inline description</div></div>';
    });
    await description.click();
    await page.getByText('Translated Full inline description', {exact: true}).waitFor();
    assert.equal(await page.locator('#description-inline-expander .tubelens-pc-button').count(), 0);

    await page.evaluate(async () => {
      document.dispatchEvent(new CustomEvent('tubelens-pc-caption-data', {detail: JSON.stringify({id: 'another-video', lang: 'en', body: '{}'})}));
      for (const query of ['lang=ja&kind=asr', 'lang=ko&tlang=ja', 'lang=en']) {
        await (await fetch(`/api/timedtext?v=fixture-video&${query}`)).text();
      }
    });
    await page.getByText('Translated en fixture cue', {exact: true}).waitFor();
    assert.equal(await page.locator('.tubelens-pc-caption').evaluate(caption => getComputedStyle(caption).color), 'rgb(255, 255, 255)');
    assert.equal(await page.locator('.ytp-caption-window-container').isVisible(), false);
    assert.equal(await page.locator('.tubelens-pc-caption .tubelens-pc-original').count(), 0);
    assert.equal(await page.evaluate(() => window.requests.filter(request => request.kind === 'captions').flatMap(request => request.texts).join('|')), 'en fixture cue');

    await page.evaluate(async () => {
      await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('GET', '/api/timedtext?v=fixture-video&lang=ko');
        xhr.onload = resolve;
        xhr.onerror = reject;
        xhr.send();
      });
    });
    await page.locator('.tubelens-pc-caption').waitFor({state:'detached'});
    assert.equal(await page.locator('.ytp-caption-window-container').isVisible(),true);
    assert.deepEqual(await page.evaluate(()=>window.requests.filter(r=>r.kind==='captions').flatMap(r=>r.texts)),['en fixture cue']);
    await page.evaluate(()=>window.applyFixtureSettings({target:'fr'}));
    await page.getByText('Translated ko fixture cue', {exact: true}).waitFor();
    await page.locator('.ytp-subtitles-button').evaluate(button => button.setAttribute('aria-pressed', 'false'));
    await page.locator('.tubelens-pc-caption').waitFor({state: 'detached'});
    await page.locator('.ytp-subtitles-button').evaluate(button => button.setAttribute('aria-pressed', 'true'));
    await page.getByText('Translated ko fixture cue', {exact: true}).waitFor();

    await frame.locator('body').evaluate(() => window.applyFixtureSettings({dual: false}));
    await translatedChat.waitFor();
    await originalChat.waitFor({state: 'hidden'});
    await originalChat.evaluate(node => { node.textContent = 'Recycled fixture chat'; });
    await frame.getByText('Translated Recycled fixture chat', {exact: true}).waitFor();
    await translatedChat.waitFor({state: 'detached'});
    await originalChat.waitFor({state: 'hidden'});
    await page.evaluate(() => window.applyFixtureSettings({enabled: false}));
    await frame.locator('body').evaluate(() => window.applyFixtureSettings({enabled: false}));
    await page.locator('.tubelens-pc-result').first().waitFor({state: 'detached'});
    await frame.locator('.tubelens-pc-result').first().waitFor({state: 'detached'});
    await originalChat.waitFor();
    assert.equal(await originalChat.evaluate(node => getComputedStyle(node).display), 'inline');
    assert.equal(await page.locator('.kbt-output').textContent(), 'Other translation');
    assert.equal(await frame.locator('.kbt-output').textContent(), 'Other chat translation');
    assert.equal(await page.locator('.ytp-caption-window-container').isVisible(), true);
    await page.evaluate(() => { window.connected = false; });
    await title.click();
    await page.locator('span.tubelens-pc-note').filter({hasText:'Check your sign-in or API key in extension settings.'}).waitFor();
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 3000)));
    assert.equal(await page.evaluate(() => window.requests.filter(request => request.kind === 'title').length), 3);
    await page.evaluate(() => window.reconnectFixture());
    await title.click();
    await translatedTitle.waitFor({timeout: 3000});
    assert.equal(await page.evaluate(() => window.requests.filter(request => request.kind === 'title').length), 4);
    await page.evaluate(() => window.applyFixtureSettings({consent: false}));
    await title.click();
    await page.getByText('Allow translation in the extension settings first.').waitFor();
    await page.evaluate(() => {
      history.pushState({}, '', '/feed/subscriptions');
      document.dispatchEvent(new Event('yt-navigate-finish'));
    });
    await title.waitFor({state: 'detached'});
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('watch and Shorts translate comments when the document scrolls or a fixed panel escapes body overflow', {timeout: 15000}, async () => {
  const browser = await chromium.launch({
    executablePath: process.env.TL_BROWSER,
    headless: true,
    args: ['--host-resolver-rules=MAP * ~NOTFOUND'],
  });
  try {
    const context = await browser.newContext({locale: 'en-US', offline: true, viewport: {width: 900, height: 650}});
    await context.addInitScript(() => {
      customElements.define('yt-attributed-string', class extends HTMLElement {
        hidden() { return false; }
      });
    });
    await context.addInitScript({content: `(${mock})(${JSON.stringify({...settings, captions: false, chat: false})});\n${extension('track.js')}\n${extension('content.js')}`});
    await context.route('**/*', route => {
      const target = new URL(route.request().url());
      if (target.origin !== origin) return route.abort();
      const shorts = target.pathname.startsWith('/shorts/');
      return route.fulfill({contentType: 'text/html', body: `<!doctype html><style>
        html { overflow-y: ${shorts ? 'hidden' : 'scroll'}; }
        body { margin: 0; ${shorts ? 'height: 0; overflow: hidden;' : ''} }
        ytd-comment-view-model { display: block; }
        #comments { ${shorts ? 'position: fixed; top: 100px; right: 100px; width: 260px;' : 'margin-top: 1100px; min-height: 1000px;'} }
        #clip { height: 20px; overflow: hidden; }
        #clip ytd-comment-view-model { margin-top: 30px; }
      </style><ytd-watch-metadata><h1>Fixture title</h1></ytd-watch-metadata>
      <section id="comments">
        <ytd-comment-view-model><yt-attributed-string id="content-text">Visible fixture comment</yt-attributed-string></ytd-comment-view-model>
        <ytd-comment-view-model><yt-attributed-string hidden style="display:inline" id="content-text">Hidden fixture comment</yt-attributed-string></ytd-comment-view-model>
        <div id="clip"><ytd-comment-view-model><span id="content-text">Clipped fixture comment</span></ytd-comment-view-model></div>
      </section>`});
    });
    const page = await context.newPage();
    for (const target of [url, `${origin}/shorts/fixture-video`]) {
      await page.goto(target);
      const comment = page.getByText('Visible fixture comment', {exact: true});
      if (target === url) {
        await page.getByRole('button', {name: 'Translate title', exact: true}).waitFor();
        assert.deepEqual(await page.evaluate(() => window.requests), []);
        await comment.evaluate(node => node.scrollIntoView({block: 'center'}));
        assert.equal(await page.evaluate(() => scrollY > innerHeight), true);
      } else {
        assert.equal(await page.evaluate(() => document.body.clientHeight), 0);
      }
      await page.getByText('Translated Visible fixture comment', {exact: true}).waitFor({timeout: 3000});
      assert.deepEqual(await page.evaluate(() => window.requests.flatMap(request => request.texts)), ['Visible fixture comment']);
      assert.deepEqual(await page.evaluate(() => window.diagnose()),
        {ok: true, found: 3, visible: 0, sent: 1, shown: 1, state: 'ok'});
    }
  } finally {
    await browser.close();
  }
});

async function commentFixture(browser, body, overrides, options = {}, variant = 'extension') {
  const context = await browser.newContext({locale: 'en-US', offline: true, viewport: {width: 900, height: 650}});
  const initial = {...settings, captions: false, chat: false, ...overrides};
  await context.addInitScript({content: `(${mock})(${JSON.stringify(initial)}, ${JSON.stringify(options)});\n${extension('track.js', variant)}\n${extension('content.js', variant)}`});
  await context.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.fulfill({contentType: 'text/html', body}) : route.abort());
  return context;
}

test('a blocked content tab stops automatic requests and resumes when the model recovers', {timeout:15000}, async t=>{
  const browser=await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true,args:['--host-resolver-rules=MAP * ~NOTFOUND']});
  t.after(()=>browser.close());
  for(const variant of ['extension','firefox']){
    const context=await commentFixture(browser,watch,{blockedModels:['fixture']},{},variant);
    try {
      const page=await context.newPage();
      await page.goto(url);
      await page.waitForFunction(()=>diagnose().visible>0);
      await page.getByRole('button',{name:'Translate title',exact:true}).click();
      await page.getByText('Translated Fixture video title',{exact:true}).waitFor();
      assert.deepEqual(await commentBatches(page),[]);
      await page.evaluate(()=>applyFixtureSettings({blockedModels:[]}));
      await page.waitForFunction(()=>diagnose().shown>0,null,{timeout:2000});
      assert.ok((await commentBatches(page)).length>0);
    } finally {
      await context.close();
    }
  }
});

const collapsedComment = 'The preview already contains the full fixture comment. '.repeat(40).trim();

function collapsedCommentFixture(shorts, variant) {
  return `<!doctype html><style>
    body { margin: 0; ${shorts ? 'height: 0; overflow: hidden;' : ''} }
    ytd-engagement-panel-section-list-renderer, ytd-comments, ytd-comment-view-model { display: block; }
    [hidden], [visibility="ENGAGEMENT_PANEL_VISIBILITY_HIDDEN"] { display: none !important; }
    #comment-panel { ${shorts ? 'position: fixed; top: 65px; right: 75px;' : 'margin: 20px;'} width: 320px; }
    #collapsed-expander { display: block; position: relative; overflow: hidden; max-height: 42px; }
    #collapsed-expander #content-text { display: block; }
    #expand-comment { position: absolute; right: 0; bottom: 0; }
    #clipped-replies { height: 0; overflow: hidden; }
    ${extension('content.css', variant)}
  </style><body>
    <button id="close-comments">Close comments</button>
    <ytd-engagement-panel-section-list-renderer id="comment-panel" target-id="engagement-panel-comments-section" visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED">
      <ytd-comments id="comments">
        <ytd-comment-view-model id="long-comment">
          <ytd-expander id="collapsed-expander" collapsed>
            <span id="content-text">${collapsedComment}</span>
            <button id="expand-comment">Read more</button>
          </ytd-expander>
          <div hidden><ytd-comment-view-model><span id="content-text">Hidden fixture reply</span></ytd-comment-view-model></div>
          <div id="clipped-replies"><ytd-comment-view-model><span id="content-text">Clipped fixture reply</span></ytd-comment-view-model></div>
        </ytd-comment-view-model>
      </ytd-comments>
    </ytd-engagement-panel-section-list-renderer>
    <script>
      window.expandClicks = 0;
      document.querySelector('#expand-comment').addEventListener('click', () => { window.expandClicks++; });
      document.querySelector('#close-comments').addEventListener('click', () => {
        document.querySelector('#comment-panel').setAttribute('visibility', 'ENGAGEMENT_PANEL_VISIBILITY_HIDDEN');
      });
      window.translationChanges = [];
      new MutationObserver(records => {
        for (const record of records) {
          for (const node of record.addedNodes) {
            if (node.matches?.('.tubelens-pc-translating')) window.translationChanges.push('ring added');
            if (node.matches?.('.tubelens-pc-result')) window.translationChanges.push('result added');
          }
          for (const node of record.removedNodes) {
            if (node.matches?.('.tubelens-pc-translating')) window.translationChanges.push('ring removed');
          }
        }
      }).observe(document.body, {childList: true, subtree: true});
    </script>
  </body>`;
}

for (const variant of ['extension', 'firefox']) {
  test(`${variant} translates collapsed long comments and keeps the ring through a busy retry`, {timeout: 30000}, async t => {
    const browser = await chromium.launch({executablePath: process.env.TL_BROWSER, headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND']});
    t.after(() => browser.close());
    for (const shorts of [false, true]) {
      const target = shorts ? `${origin}/shorts/fixture-video` : url;
      const context = await commentFixture(browser, collapsedCommentFixture(shorts, variant),
        {dual: false}, {busyFirstComment: true}, variant);
      try {
        const page = await context.newPage();
        page.setDefaultTimeout(5000);
        const errors = [];
        page.on('pageerror', error => errors.push(String(error)));
        const light = page.locator('body > .tubelens-pc-translating');
        const result = page.locator('#long-comment .tubelens-pc-result');
        const expander = page.locator('#collapsed-expander');
        for (const closeDuringCooldown of [false, true]) {
          await page.goto(target);
          await page.waitForFunction(() => Number.isFinite(window.commentBusyAt));
          await light.waitFor();
          assert.ok(await expander.evaluate(node => node.scrollHeight > node.clientHeight));
          assert.deepEqual(await commentBatches(page), [[collapsedComment]]);
          await page.waitForFunction(() => performance.now() >= window.commentBusyAt + 750);
          assert.ok(await light.isVisible());
          assert.deepEqual(await page.evaluate(() => window.translationChanges), ['ring added']);
          assert.deepEqual(await commentBatches(page), [[collapsedComment]]);

          if (closeDuringCooldown) {
            await page.getByRole('button', {name: 'Close comments'}).click();
            await light.waitFor({state: 'detached', timeout: 1000});
            await page.waitForFunction(() => performance.now() >= window.commentBusyAt + 2600);
            assert.deepEqual(await commentBatches(page), [[collapsedComment]]);
            assert.equal(await result.count(), 0);
            assert.deepEqual(await page.evaluate(() => window.translationChanges), ['ring added', 'ring removed']);
          } else {
            await page.waitForFunction(() => typeof window.releaseRetriedComment === 'function');
            assert.ok(await page.evaluate(() => window.retriedCommentAt - window.commentBusyAt >= 1950));
            assert.ok(await light.isVisible());
            assert.equal(await result.count(), 0);
            assert.deepEqual(await commentBatches(page), [[collapsedComment], [collapsedComment]]);
            await page.evaluate(() => window.releaseRetriedComment());
            await result.waitFor();
            await light.waitFor({state: 'detached'});
            assert.equal(await result.textContent(), `Translated ${collapsedComment}`);
            assert.equal(await result.evaluate(node => node.closest('ytd-expander') === null), true);
            assert.notEqual(await expander.getAttribute('collapsed'), null);
            assert.deepEqual(await page.evaluate(() => window.translationChanges), ['ring added', 'result added', 'ring removed']);
          }
          assert.equal(await page.evaluate(() => window.expandClicks), 0);
        }
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    }
  });
}

const reel = id => `<ytd-reel-video-renderer id="${id}" ${id === 'first' ? 'is-active' : ''}>
  <div id="shorts-player" class="html5-video-player"><video class="html5-main-video"></video></div>
</ytd-reel-video-renderer>`;

const shortsPlayerFixture = `<!doctype html><style>
  body { margin: 0; overflow: hidden; }
  ytd-reel-video-renderer, #movie_player { position: fixed; width: 280px; height: 480px; }
  ytd-reel-video-renderer { top: 700px; left: 290px; }
  ytd-reel-video-renderer[is-active] { top: 35px; }
  #movie_player { top: 35px; left: 0; width: 250px; }
  #shorts-player { position: relative; width: 100%; height: 100%; }
  video { display: block; width: 100%; height: 100%; }
</style>
<div id="movie_player" class="html5-video-player"><video class="html5-main-video"></video></div>
<ytd-shorts id="shorts"><div id="shorts-container">${reel('second')}${reel('first')}</div></ytd-shorts>`;

test('Shorts seekbar follows the active reel without translation or playback toggles', {timeout: 30000}, async () => {
  const browser = await chromium.launch({executablePath: process.env.TL_BROWSER, headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND']});
  try {
    for (const variant of ['extension', 'firefox']) {
      const context = await browser.newContext({locale: 'en-US', offline: true, viewport: {width: 900, height: 650}});
      try {
        await context.route('**/*', route => new URL(route.request().url()).origin === origin
          ? route.fulfill({contentType: 'text/html', body: shortsPlayerFixture}) : route.abort());
        await context.addInitScript({content: `(${mock})({enabled: false, consent: false}); window.connected = false;`});
        const page = await context.newPage();
        page.setDefaultTimeout(4000);
        const errors = [];
        page.on('pageerror', error => errors.push(String(error)));
        await page.goto(`${origin}/shorts/first`);
        await page.evaluate(() => {
          window.media = {};
          for (const [id, duration, time, paused] of [
            ['first', 120, 12, false], ['second', 80, 20, true], ['movie_player', 900, 30, false],
          ]) {
            const video = document.querySelector(`#${id} video`);
            const state = window.media[id] = {duration, time, paused, toggles: 0};
            Object.defineProperties(video, {
              duration: {get: () => state.duration},
              currentTime: {get: () => state.time, set: value => { state.time = value; }},
              paused: {get: () => state.paused},
              play: {value: () => { state.toggles++; state.paused = false; return Promise.resolve(); }},
              pause: {value: () => { state.toggles++; state.paused = true; }},
            });
            video.parentElement.addEventListener('click', () => video.paused ? video.play() : video.pause());
          }
        });
        const variantFile = name => path.join(__dirname, '..', variant, name);
        await page.addStyleTag({path: variantFile('content.css')});
        for (const script of ['track.js', 'content.js']) await page.addScriptTag({path: variantFile(script)});

        const seek = page.locator('input[type=range].tubelens-pc-shorts-seek');
        await seek.waitFor();
        assert.equal(await seek.count(), 1, variant);
        assert.equal(await seek.getAttribute('min'), '0');
        assert.equal(await seek.getAttribute('max'), '120');
        assert.equal(Number(await seek.inputValue()), 12);
        await page.locator('#first video').evaluate(video => {
          window.media.first.time = 14;
          video.dispatchEvent(new Event('timeupdate'));
        });
        await page.waitForFunction(() => Number(document.querySelector('input.tubelens-pc-shorts-seek')?.value) === 14);
        const rect = await seek.boundingBox();
        const playerRect = await page.locator('#first #shorts-player').boundingBox();
        const y = rect.y + rect.height / 2;
        assert.ok(rect.x >= playerRect.x && rect.x + rect.width <= playerRect.x + playerRect.width);
        assert.ok(y > playerRect.y + playerRect.height * 0.75 && y < playerRect.y + playerRect.height);

        const x = fraction => rect.x + rect.width * fraction;
        const firstTime = () => page.evaluate(() => window.media.first.time);
        await page.mouse.click(x(0.3), y);
        const clicked = await firstTime();
        assert.ok(clicked > 24 && clicked < 48, `${variant} click sought to ${clicked}s`);
        await page.mouse.move(x(0.3), y);
        await page.mouse.down();
        await page.mouse.move(x(0.78), y, {steps: 8});
        await page.mouse.up();
        const forward = await firstTime();
        assert.ok(forward > 84 && forward < 108, `${variant} forward drag sought to ${forward}s`);
        await page.mouse.move(x(0.78), y);
        await page.mouse.down();
        await page.mouse.move(x(0.18), y, {steps: 8});
        await page.mouse.up();
        const backward = await firstTime();
        assert.ok(backward > 12 && backward < 36, `${variant} backward drag sought to ${backward}s`);
        await seek.press('ArrowRight');
        assert.ok(Math.abs(await firstTime() - backward - 5) < 0.1);

        await page.evaluate(() => {
          document.querySelector('#first').removeAttribute('is-active');
          document.querySelector('#second').setAttribute('is-active', '');
          history.pushState({}, '', '/shorts/second');
          document.dispatchEvent(new Event('yt-navigate-finish'));
        });
        await page.waitForFunction(() => document.querySelector('input.tubelens-pc-shorts-seek')?.max === '80');
        assert.equal(await seek.count(), 1);
        assert.equal(Number(await seek.inputValue()), 20);
        await seek.press('ArrowRight');
        assert.equal(await page.evaluate(() => window.media.second.time), 25);
        assert.ok(Math.abs(await firstTime() - backward - 5) < 0.1);

        const secondVideo = page.locator('#second video');
        await secondVideo.evaluate(video => {
          window.media.second.duration = Infinity;
          video.dispatchEvent(new Event('durationchange'));
        });
        await seek.waitFor({state: 'hidden'});
        await secondVideo.evaluate(video => {
          window.media.second.duration = 80;
          video.dispatchEvent(new Event('durationchange'));
        });
        await seek.waitFor();
        await secondVideo.evaluate(video => { window.reelVideo = video; video.remove(); });
        await seek.waitFor({state: 'hidden'});
        await page.locator('#second #shorts-player').evaluate(player => player.append(window.reelVideo));
        await seek.waitFor();
        await page.evaluate(() => {
          history.pushState({}, '', '/watch?v=fixture-video');
          document.dispatchEvent(new Event('yt-navigate-finish'));
        });
        await seek.waitFor({state: 'hidden'});

        const {media, requests} = await page.evaluate(() => ({media: window.media, requests: window.requests}));
        assert.deepEqual(media.movie_player, {duration: 900, time: 30, paused: false, toggles: 0});
        assert.equal(media.first.paused, false);
        assert.equal(media.first.toggles, 0);
        assert.deepEqual(media.second, {duration: 80, time: 25, paused: true, toggles: 0});
        assert.deepEqual(requests, []);
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
});

const commentBatches = page => page.evaluate(() => window.requests
  .filter(request => request.kind === 'comments').map(request => request.texts));

const commentRow = (value, top, attributes = '') => `<ytd-comment-view-model style="top:${top}px" ${attributes}>
  <span id="content-text">${value}</span></ytd-comment-view-model>`;
const aheadValues = Array.from({length: 8}, (_, index) => `Upcoming fixture comment ${index + 1}`);

function aheadFixture(shorts) {
  const first = shorts ? 415 : 0;
  // The final rows occur first in the DOM but are physically below the first six.
  const rows = [7, 8, 1, 2, 3, 4, 5, 6].map(index =>
    commentRow(aheadValues[index - 1], first + index * 36, index > 4 ? 'class="remove-for-range-check"' : '')).join('');
  const contents = `${commentRow('Visible fixture comment', first)}${rows}
    ${commentRow('Hidden fixture comment', first + 70, 'hidden')}
    <div id="clip" style="top:${first + 75}px">${commentRow('Clipped fixture comment', 35)}</div>
    ${commentRow('Beyond one viewport', first + (shorts ? 480 : 750))}`;
  const comments = `<ytd-comments id="comments"><div id="comment-scroller">
    <div class="comment-list">${contents}</div></div></ytd-comments>`;
  return `<!doctype html><style>
    html { overflow-y: ${shorts ? 'hidden' : 'scroll'}; }
    body { margin: 0; position: relative; ${shorts ? 'height:0; overflow: hidden;' : 'padding-top: 1200px;'} }
    ytd-comments, ytd-comment-view-model, ytd-engagement-panel-section-list-renderer { display: block; }
    [hidden] { display: none !important; }
    ytd-comment-view-model { position: absolute; left: 0; width: 240px; }
    #comments { width: 260px; }
    #comment-scroller { ${shorts ? 'height: 400px; overflow-y: auto;' : ''} }
    .comment-list { position: relative; height: ${first + 1000}px; }
    #clip { position: absolute; width: 240px; height: 10px; overflow: hidden; }
    #open-panel { position: fixed; top: 100px; right: 100px; }
    #closed-panel { position: fixed; top: 100px; left: 25px; visibility: hidden; }
    #outside { position: ${shorts ? 'fixed' : 'absolute'}; top: ${shorts ? 680 : 1380}px; width: 240px; }
  </style>${shorts ? `
    <ytd-engagement-panel-section-list-renderer id="open-panel" target-id="engagement-panel-comments-section" visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED">
      ${comments}
    </ytd-engagement-panel-section-list-renderer>
    <ytd-engagement-panel-section-list-renderer id="closed-panel" target-id="engagement-panel-comments-section" visibility="ENGAGEMENT_PANEL_VISIBILITY_HIDDEN">
      <ytd-comments>${commentRow('Closed panel comment', 60)}</ytd-comments>
    </ytd-engagement-panel-section-list-renderer>` : comments}
    <div id="outside">${commentRow('Outside comments root', 0)}</div>`;
}

test('comment read-ahead sends six nearby rows only with opt-in and mounts them from cache after scrolling', {timeout: 25000}, async () => {
  const browser = await chromium.launch({executablePath: process.env.TL_BROWSER, headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND']});
  try {
    for (const {shorts, optedIn} of [
      {shorts: false, optedIn: false},
      {shorts: false, optedIn: true},
      {shorts: true, optedIn: false},
      {shorts: true, optedIn: true},
    ]) {
      const context = await commentFixture(browser, aheadFixture(shorts), optedIn ? {commentAhead: true} : {});
      try {
        const page = await context.newPage();
        await page.goto(shorts ? `${origin}/shorts/fixture-video` : url);
        await page.waitForFunction(() => window.diagnose?.().found > 0, null, {timeout: 3000});
        assert.deepEqual(await commentBatches(page), []);

        if (shorts) {
          await page.locator('#comment-scroller').evaluate(node => { node.scrollTop = 40; });
        } else {
          await page.locator('ytd-comments#comments').evaluate(node => {
            scrollTo(0, node.getBoundingClientRect().top + scrollY - innerHeight + 32);
          });
        }
        await page.getByText('Translated Visible fixture comment', {exact: true}).waitFor({timeout: 3000});
        const expected = ['Visible fixture comment', ...(optedIn ? aheadValues.slice(0, 6) : [])];
        if (optedIn) {
          await page.waitForFunction(count => window.requests.flatMap(request => request.texts).length >= count,
            expected.length, {timeout: 3000});
        }
        const requested = (await commentBatches(page)).flat();
        assert.equal(requested[0], 'Visible fixture comment');
        assert.deepEqual(requested.sort(), expected.slice().sort());
        assert.deepEqual(await page.locator('.tubelens-pc-result').allTextContents(), ['Translated Visible fixture comment']);

        if (optedIn) {
          // Leave fewer than six eligible rows to check the distance limit separately from the cap.
          const remaining = await page.evaluate(() => {
            const removed = document.querySelectorAll('.remove-for-range-check');
            removed.forEach(node => node.remove());
            return window.diagnose().found - removed.length;
          });
          await page.waitForFunction(count => window.diagnose().found === count, remaining, {timeout: 3000});
          assert.deepEqual((await commentBatches(page)).flat().sort(), expected.slice().sort());
          assert.deepEqual(await page.locator('.tubelens-pc-result').allTextContents(), ['Translated Visible fixture comment']);
          await page.getByText(aheadValues[0], {exact: true}).evaluate((source, isShorts) => {
            if (isShorts) source.closest('#comment-scroller').scrollTop += 36;
            else scrollBy(0, 36);
          }, shorts);
          await page.getByText(`Translated ${aheadValues[0]}`, {exact: true}).waitFor({timeout: 3000});
          assert.deepEqual((await commentBatches(page)).flat().sort(), expected.slice().sort());
        }
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
});

test('a malformed local comment response recovers in smaller batches and translates later visible comments', {timeout: 15000}, async () => {
  const browser = await chromium.launch({executablePath: process.env.TL_BROWSER, headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND']});
  try {
    const values = Array.from({length: 15}, (_, index) => `Recovery fixture comment ${index + 1}`);
    const body = `<!doctype html><style>
      ytd-comments, ytd-comment-view-model { display: block; }
      ytd-comment-view-model { height: 36px; }
    </style><ytd-comments id="comments">${values.map((value, index) => commentRow(value, index * 36)).join('')}</ytd-comments>`;
    const context = await commentFixture(browser, body, {provider:'local',consentProvider:'local'}, {failFirstCommentBatch: true});
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForFunction(count => document.querySelectorAll('.tubelens-pc-result').length === count, values.length, {timeout: 6000});
    const [failed, firstRetry, ...later] = await commentBatches(page);
    assert.ok(failed.length < values.length && failed.length > 1);
    assert.ok(firstRetry.length < failed.length);
    assert.ok(!failed.includes(values.at(-1)));
    assert.deepEqual(new Set([...firstRetry, ...later.flat()]), new Set(values));
    assert.deepEqual(await page.locator('.tubelens-pc-result').allTextContents(), values.map(value => `Translated ${value}`));
  } finally {
    await browser.close();
  }
});

test('multi-part collapsed comments respect request limits and render all parts before going idle', {timeout: 15000}, async t => {
  const browser = await chromium.launch({executablePath: process.env.TL_BROWSER, headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND']});
  t.after(() => browser.close());
  const value = collapsedComment + ' ' + 'More of the same visible comment. '.repeat(150).trim();
  const body = collapsedCommentFixture(true, 'extension').replace(collapsedComment, value);
  const context = await commentFixture(browser, body, {}, {});
  const page = await context.newPage();
  await page.goto(origin + '/shorts/fixture-video');
  const result = page.locator('#long-comment .tubelens-pc-result');
  await result.waitFor({timeout: 6000});
  const batches = await commentBatches(page);
  assert.equal(batches.length, 2);
  assert.ok(batches.every(batch => batch.join('').length <= 6000));
  assert.equal(batches.flat().join(' '), value);
  assert.equal(await result.textContent(), batches.flat().map(text => 'Translated ' + text).join(' '));
  assert.equal(await page.evaluate(() => window.expandClicks), 0);
  assert.equal(await page.locator('.tubelens-pc-translating').count(), 0);
});

test('comments start small, paint completed rows early, and reuse only same-video results', {timeout:15000}, async t=>{
  const browser=await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true,args:['--host-resolver-rules=MAP * ~NOTFOUND']});
  t.after(()=>browser.close());
  const context=await commentFixture(browser,'<!doctype html><style>ytd-comments,ytd-comment-view-model{display:block;height:40px}</style><ytd-comments id="comments"></ytd-comments>',{},{pauseFirstComment:true});
  const page=await context.newPage();
  page.setDefaultTimeout(3500);
  await page.goto(url);
  const rows=Array.from({length:5},(_,i)=>commentRow('Original line '+i,i*40)).join('');
  await page.locator('ytd-comments').evaluate((root,html)=>{root.innerHTML=html;},rows);
  await page.waitForFunction(()=>!!window.finishFirst);
  assert.deepEqual((await commentBatches(page)).map(a=>a.length),[3]);
  await page.evaluate(()=>{
    // Simulate a second group that is still waiting on its own final response.
    const send = chrome.runtime.sendMessage;
    window.allowSecond = undefined;
    chrome.runtime.sendMessage = async message => {
      const reply = await send(message);
      await new Promise(resolve=>{window.allowSecond=resolve;});
      return reply;
    };
    pushRow('wrong',1,'Ignore me');
    pushRow(requests[0].stream,0,'Translated Original line 0');
  });
  await page.getByText('Translated Original line 0',{exact:true}).waitFor();
  assert.equal(await page.locator('.tubelens-pc-result').count(),1);
  assert.equal(await page.locator('.tubelens-pc-translating').count(),1);
  await page.waitForFunction(()=>!!window.allowSecond);
  await page.evaluate(()=>{finishFirst(); allowSecond();});
  await page.waitForFunction(()=>document.querySelectorAll('.tubelens-pc-result').length===5);
  assert.deepEqual((await commentBatches(page)).map(a=>a.length),[3,2]);
  await page.evaluate(()=>{
    document.querySelector('ytd-comments').replaceChildren();
    history.pushState({},'','/shorts/new-video');
    document.dispatchEvent(new Event('yt-navigate-finish'));
  });
  await page.waitForFunction(()=>diagnose().sent===0);
  await page.evaluate(({url,rows})=>{
    history.pushState({},'',url);
    document.dispatchEvent(new Event('yt-navigate-finish'));
    document.querySelector('ytd-comments').innerHTML=rows;
    pushRow(requests[0].stream,1,'Ignore me');
  },{url,rows});
  await page.waitForFunction(()=>document.querySelectorAll('.tubelens-pc-result').length===5);
  assert.equal((await commentBatches(page)).length,2);
  assert.equal(await page.getByText('Ignore me').count(),0);
});

test('a prompt save discards the active translation and the cache from a recent video', {timeout:15000}, async t=>{
  const browser=await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true,args:['--host-resolver-rules=MAP * ~NOTFOUND']});
  t.after(()=>browser.close());
  const context=await commentFixture(browser,'<!doctype html><style>ytd-comments,ytd-comment-view-model{display:block;height:40px}</style><ytd-comments id="comments"></ytd-comments>',{});
  const page=await context.newPage();
  page.setDefaultTimeout(3500);
  await page.goto(url);
  const show=(path,text)=>page.evaluate(({path,html})=>{
    if(path)history.pushState({},'',path);
    document.querySelector('ytd-comments').innerHTML=html;
    document.dispatchEvent(new Event('yt-navigate-finish'));
  },{path,html:commentRow(text,0)});
  await show(null,'First video comment');
  await page.getByText('Translated First video comment',{exact:true}).waitFor();
  await show('/shorts/new-video','Current comment');
  await page.getByText('Translated Current comment',{exact:true}).waitFor();
  const translationPrompt='Saved style preference used only by the worker.';
  await page.evaluate(prompt=>{
    const send=chrome.runtime.sendMessage;
    chrome.runtime.sendMessage=async request=>{
      const result=await send(request);
      if(request.kind==='comments')result.translations=request.texts.map(text=>'Refreshed '+text);
      return result;
    };
    applyFixtureSettings({translationPrompt:prompt});
  },translationPrompt);
  await page.getByText('Refreshed Current comment',{exact:true}).waitFor();
  assert.equal(await page.getByText('Translated Current comment',{exact:true}).count(),0);
  await show(url,'First video comment');
  await page.getByText('Refreshed First video comment',{exact:true}).waitFor();
  assert.equal(await page.getByText('Translated First video comment',{exact:true}).count(),0);
  assert.deepEqual(await commentBatches(page),[
    ['First video comment'],['Current comment'],['Current comment'],['First video comment']
  ]);
  assert.equal(await page.evaluate(prompt=>JSON.stringify(window.requests).includes(prompt)||
    document.body.textContent.includes(prompt),translationPrompt),false);
});
