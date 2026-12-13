// SPDX-License-Identifier: GPL-3.0-only
'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

for (const folder of ['extension', 'firefox', '../TubeLens-Apple/Web']) {
  test(folder + ' selects sources with CC on, keeps originals and gates ASR', {timeout:20000}, async t => {
    const browser = await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true});
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => {
      const u = new URL(route.request().url());
      if (u.pathname === '/watch') return route.fulfill({contentType:'text/html',body:
        '<div id="movie_player"><video></video><button class="ytp-subtitles-button" aria-pressed="true">CC</button><div class="ytp-caption-window-container">Native</div></div>'});
      if (u.pathname !== '/api/timedtext') return route.abort();
      return route.fulfill({json:{events:[{tStartMs:0,dDurationMs:5000,segs:[
        {utf8: (u.searchParams.get('kind')||'cc')+' '+u.searchParams.get('lang')}
      ]}]}});
    });
    await page.goto('https://www.youtube.com/watch?v=fixture');
    await page.evaluate(() => {
      const settings = {enabled:true,consent:true,provider:'chatgpt',consentProvider:'chatgpt',consentID:'example',
        target:'ko',captions:true,captionPriority:['fr','ko','ja'],allowAutoCaptions:true};
      let change;
      window.update = patch => {
        Object.assign(settings,patch);
        change({settings:{newValue:settings}},'local');
      };
      window.calls = [];
      window.browser = {
        storage:{local:{get:async()=>({settings})},onChanged:{addListener:f=>change=f}},
        runtime:{sendMessage:async m=>{
          window.calls.push(...m.texts);
          return {ok:true,translations:m.texts.map(text=>'result '+text)};
        }}
      };
      const player = document.querySelector('#movie_player');
      const auto = {languageCode:'fr',kind:'asr',vssId:'a.fr'};
      window.choices = [auto,{languageCode:'ja',vssId:'.ja'},{languageCode:'ko-KR',vssId:'.ko-KR'}];
      window.currentTrack = auto;
      window.ccOn = true;
      player.isSubtitlesOn=()=>window.ccOn;
      player.getPlayerResponse=()=>({videoDetails:{videoId:'fixture'},captions:{playerCaptionsTracklistRenderer:{captionTracks:window.choices}}});
      player.getOption=(_,k)=>k==='track' ? window.currentTrack : window.choices;
      window.cue = () => {
        const current=window.currentTrack;
        return fetch('/api/timedtext?v=fixture&lang='+current.languageCode+(current.kind?'&kind=asr':''));
      };
      player.setOption=(_,k,t)=>{
        if(k==='track') window.currentTrack=t;
        return window.cue();
      };
    });
    const file = name => path.resolve(__dirname,'..',folder,name);
    await page.addStyleTag({path:file('content.css')});
    for(const js of ['capture.js','track.js','content.js']) await page.addScriptTag({path:file(js)});
    const overlay = page.locator('.tubelens-pc-caption');
    const native = page.locator('.ytp-caption-window-container');
    await page.waitForFunction(()=>currentTrack.languageCode==='ko-KR');
    await page.waitForTimeout(500);
    assert.deepEqual(await page.evaluate(()=>calls),[]);
    assert.ok(await native.isVisible());
    await page.evaluate(()=>update({captionPriority:['ja']}));
    await overlay.waitFor();
    assert.equal(await overlay.textContent(),'result cc ja');
    await page.evaluate(()=>{window.choices=choices.slice(0,1);update({allowAutoCaptions:false});});
    await overlay.waitFor({state:'detached'});
    await page.evaluate(()=>{window.currentTrack=choices[0];return cue();});
    await native.waitFor({state:'hidden'});
    assert.deepEqual(await page.evaluate(()=>calls),['cc ja']);
    await page.evaluate(()=>{update({allowAutoCaptions:true,target:'fr'});return cue();});
    await native.waitFor();
    await page.waitForTimeout(450);
    assert.deepEqual(await page.evaluate(()=>calls),['cc ja']);
    await page.evaluate(()=>{update({target:'ko'});return cue();});
    await overlay.waitFor();
    assert.equal(await overlay.textContent(),'result asr fr');
    await page.evaluate(()=>update({allowAutoCaptions:false}));
    await overlay.waitFor({state:'detached'});
    assert.equal(await native.isVisible(),false);
    await page.evaluate(()=>update({enabled:false}));
    assert.ok(await native.isVisible());
    assert.deepEqual(errors,[]);
  });
}
