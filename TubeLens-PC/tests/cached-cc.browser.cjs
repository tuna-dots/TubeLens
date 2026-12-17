// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

for (const folder of ['extension', 'firefox']) {
  test(folder + ' recovers confirmed cached CC and regional timed text without sending blocked tracks', async t => {
    const browser = await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true});
    t.after(() => browser.close());
    const page = await browser.newPage({offline:true});
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const file = name => path.join(__dirname,'..',folder,name);
    await page.route('**/*', r => r.fulfill({contentType:'text/html',body:
      '<div id="movie_player"><video></video><button class="ytp-subtitles-button" aria-pressed="true">CC</button>'+
      '<div class="ytp-caption-window-container" aria-hidden="true"><span class="ytp-caption-segment">First line</span></div></div>'}));
    await page.goto('https://www.youtube.com/watch?v=test-cc');
    await page.evaluate(() => {
      const settings={consent:true,enabled:true,captions:true,provider:'chatgpt',consentProvider:'chatgpt',target:'ko'};
      window.calls=[];
      window.browser={storage:{local:{get:async()=>({settings})},onChanged:{addListener(){}}},
        runtime:{id:'fixture',onMessage:{addListener:fn=>window.receive=fn},sendMessage:async req=>{
          calls.push(...req.texts);
          return {ok:true,translations:req.texts.map(text=>'translated '+text)};
        }}};
      window.emit=(kind,data)=>document.dispatchEvent(new CustomEvent('tubelens-pc-caption-'+kind,{
        detail:JSON.stringify({id:'test-cc',...data})}));
      window.pick=(lang,confirmed=true,auto=false)=>emit('selected',{lang,confirmed,auto});
      window.cue=(lang,text)=>emit('data',{lang,body:JSON.stringify({events:[
        {tStartMs:0,dDurationMs:5000,segs:[{utf8:text}]}
      ]})});
    });
    await page.addStyleTag({path:file('content.css')});
    for (const js of ['track.js','content.js']) await page.addScriptTag({path:file(js)});
    const output=page.locator('.tubelens-pc-caption');
    for (const args of [['ko-KR'],['en',false],['en',true,true],['']]) {
      await page.evaluate(args=>pick(...args),args);
      await page.waitForTimeout(490);
    }
    assert.deepEqual(await page.evaluate(()=>calls),[]);
    await page.evaluate(()=>pick('en-US'));
    await output.getByText('translated First line').waitFor();
    await page.evaluate(()=>document.querySelector('.ytp-caption-segment').textContent='Next line');
    await output.getByText('translated Next line').waitFor();
    await page.evaluate(()=>{
      document.querySelector('.ytp-caption-window-container').innerHTML=
        '<div class="caption-visual-line"><span class="ytp-caption-segment">Good</span> <span class="ytp-caption-segment">morning</span></div>'+
        '<div class="caption-visual-line"><span class="ytp-caption-segment">Hi there</span></div>';
    });
    await page.waitForFunction(()=>document.querySelector('.tubelens-pc-caption')?.dataset.translation==='translated Good morning\ntranslated Hi there');
    await page.evaluate(()=>{cue('en-GB','Wrong variant');cue('en','Full timed line');});
    await output.getByText('translated Full timed line').waitFor();
    await page.evaluate(()=>pick(''));
    await output.waitFor({state:'detached'});
    await page.evaluate(()=>{
      const track=document.querySelector('video').addTextTrack('captions','Japanese','ja');
      track.mode='showing';
      track.addCue(new VTTCue(0,3,'Native cue'));
      track.addCue(new VTTCue(4,5,'Ahead cue'));
      pick('ja');
    });
    await output.getByText('translated Native cue').waitFor();
    const report=await page.evaluate(()=>new Promise(resolve=>receive({type:'captionStatus'},{id:'fixture'},resolve)));
    assert.equal(report.sent,7);
    assert.equal(report.source,'player-cc');
    assert.ok(!JSON.stringify(report).includes('Native cue'));
    assert.deepEqual(await page.evaluate(()=>calls),['First line','Next line','Good morning','Hi there','Full timed line','Native cue','Ahead cue']);
    assert.deepEqual(errors,[]);
  });
}
