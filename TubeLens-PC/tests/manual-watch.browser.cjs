// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

test('watch metadata buttons survive clamping, duplicate hidden layouts and late full descriptions', {timeout: 25000}, async t => {
  const browser = await chromium.launch({
    executablePath: process.env.TL_BROWSER,
    headless: true,
    args: ['--host-resolver-rules=MAP * ~NOTFOUND', '--disable-background-networking'],
  });
  t.after(() => browser.close());
  for (const build of ['extension', 'firefox']) {
    await t.test(build, async t => {
      const page = await browser.newPage({offline: true, locale: 'en-US', viewport: {width: 900, height: 700}});
      t.after(() => page.close());
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/*', route => route.fulfill({contentType: 'text/html', body:
        '<!doctype html><style>section, yt-watch-metadata-view-model, yt-video-title-view-model, yt-attributed-string {display:block}' +
        '#title,#description{height:22px;overflow:hidden} h1{font-size:16px;margin:0}' +
        '#spacer{height:900px}</style>' +
        '<div id="spacer"></div><section id="old">' +
        '<yt-watch-metadata-view-model><div id="title"><yt-video-title-view-model><div role="heading" aria-level="1">Watch title</div></yt-video-title-view-model></div>' +
        '<div id="description"><yt-attributed-string id="attributed-description">Description preview</yt-attributed-string></div></yt-watch-metadata-view-model></section>'}));
      await page.goto('https://www.youtube.com/watch?v=fixture-video');
      await page.evaluate(() => {
        window.requests = [];
        window.browser = {
          storage: {
            local: {get: async () => ({settings: {enabled: false, consent: true, target: 'ko', model: 'fixture'}})},
            onChanged: {addListener(){}},
          },
          runtime: {id: 'fixture-id', onMessage: {addListener(){}}, sendMessage: async message => {
            if (message.type !== 'translate') return {ok: false};
            window.requests.push([message.kind, ...message.texts]);
            return {ok: true, translations: message.texts.map(text => 'Translated ' + text)};
          }},
        };
      });
      const folder = path.join(__dirname, '..', build);
      await page.addStyleTag({path: path.join(folder, 'content.css')});
      for (const name of ['track.js', 'content.js']) await page.addScriptTag({path: path.join(folder, name)});
      const title = page.getByRole('button', {name: 'Translate title', exact: true});
      const description = page.getByRole('button', {name: 'Translate description', exact: true});
      await title.waitFor();
      await description.waitFor();
      assert.equal(await page.locator('#title .tubelens-pc-button, #description .tubelens-pc-button').count(), 0);
      assert.deepEqual(await page.evaluate(() => requests), []);
      await title.click();
      await page.getByText('Translated Watch title', {exact: true}).waitFor();
      await page.evaluate(() => {
        const old = document.getElementById('old');
        const section = old.cloneNode(false);
        section.id = 'replacement';
        const layout = document.createElement('yt-watch-metadata-view-model');
        layout.innerHTML = '<div id="title"><div role="heading" aria-level="1">Replacement title</div></div>' +
          '<div id="description"><yt-attributed-string id="attributed-description">Replacement preview</yt-attributed-string></div>';
        section.append(layout);
        old.after(section);
        old.setAttribute('aria-hidden', 'true');
        old.style.display = 'none';
      });
      await page.locator('#replacement .tubelens-pc-button').nth(1).waitFor();
      await page.evaluate(() => {
        const full = document.createElement('yt-attributed-string');
        full.hidden = true;
        full.textContent = 'Full description that arrived after the Translate button';
        document.querySelector('#replacement #description').append(full);
      });
      await description.click();
      await page.getByText('Translated Full description that arrived after the Translate button', {exact: true}).waitFor();
      await title.click();
      await page.getByText('Translated Replacement title', {exact: true}).waitFor();
      assert.deepEqual(await page.evaluate(() => requests), [
        ['title', 'Watch title'],
        ['description', 'Full description that arrived after the Translate button'],
        ['title', 'Replacement title'],
      ]);
      assert.deepEqual(errors, []);
    });
  }
});


test('watch startup defers automatic track changes and comment scans until the first frame',async t=>{
  const b=await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true,
    args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
  t.after(()=>b.close());
  const p=await b.newPage({offline:true});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',route=>route.fulfill({contentType:'text/html',body:
    '<div id="movie_player"><video></video><button class="ytp-subtitles-button" aria-pressed="false">CC</button></div>'+
    '<ytd-watch-metadata><h1>Early title</h1></ytd-watch-metadata><main></main>'}));
  await p.goto('https://www.youtube.com/watch?v=fixture');
  await p.evaluate(()=>{
    window.ready=1;
    window.scans=0;window.cc=0;
    const v=document.querySelector('video'),player=v.parentElement;
    Object.defineProperties(v,{currentSrc:{value:'blob:fixture'},readyState:{get:()=>window.ready}});
    player.isSubtitlesOn=()=>!!window.cc;
    player.toggleSubtitles=()=>{window.cc++};
    const tracks=[{languageCode:'ja',vssId:'.ja'}];
    player.getPlayerResponse=()=>({videoDetails:{videoId:'fixture'},captions:{playerCaptionsTracklistRenderer:{captionTracks:tracks}}});
    player.getOption=(_,k)=>k==='track'?tracks[0]:tracks;
    player.setOption=()=>{};
    const settings={enabled:true,consent:true,provider:'chatgpt',consentProvider:'chatgpt',consentID:'example',
      target:'ko',model:'mock',comments:true,captions:true,captionPriority:['ja']};
    window.browser={storage:{local:{get:async()=>({settings})},onChanged:{addListener(){}}},
      runtime:{id:'fixture',onMessage:{addListener(){}},sendMessage:async()=>({ok:false})}};
    const all=document.querySelectorAll.bind(document);
    document.querySelectorAll=(selector,...rest)=>{
      if(selector.includes('ytd-comment-view-model #content-text'))window.scans++;
      return all(selector,...rest);
    };
  });
  for(const f of ['capture.js','track.js','content.js'])await p.addScriptTag({path:path.join(__dirname,'../extension',f)});
  await p.waitForSelector('.tubelens-pc-button',{timeout:3000});
  await p.evaluate(async()=>{
    for(let i=0;i<20;i++){
      document.querySelector('main').innerHTML='<ytd-comment-view-model><span id="content-text"></span></ytd-comment-view-model>';
      await new Promise(r=>requestAnimationFrame(r));
    }
  });
  assert.deepEqual(await p.evaluate(()=>[cc,scans]),[0,0]);
  await p.evaluate(()=>{window.ready=2;document.querySelector('video').dispatchEvent(new Event('loadeddata'))});
  await p.waitForFunction(()=>cc===1&&scans>0,null,{timeout:3500});
  assert.deepEqual(errors,[]);
});
