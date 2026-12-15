// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');

test('speech control survives hidden controls, respects uploaded captions and stops on late metadata',async t=>{
 const browser=await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true,
   args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
 t.after(()=>browser.close());
 for(const build of ['extension','firefox']){
  const p=await browser.newPage({locale:'ko-KR'});
  const dir=path.join(__dirname,'..',build),manifest=require(path.join(dir,'manifest.json'));
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',route=>route.fulfill({contentType:'text/html',body:
    '<!doctype html><div id="movie_player" class="html5-video-player" style="position:relative;width:740px;height:410px;background:#222"><video width="740" height="410"></video><div class="ytp-right-controls" hidden></div></div>'}));
  await p.goto('https://www.youtube.com/watch?v=fixture');
  await p.evaluate(()=>{
   const player=document.querySelector('#movie_player');
   window.tracks=[{languageCode:'en',kind:'asr'},{languageCode:'ja'}];
   player.getPlayerResponse=()=>({videoDetails:{videoId:'fixture'},captions:{playerCaptionsTracklistRenderer:{captionTracks:tracks}}});
   window.calls=[];window.confirm=()=>{calls.push('confirm');return true;};
   window.prefs={rolePlan:{roles:{speech:{provider:'local',model:'speech'},caption:{provider:'local',model:'text'}}},consent:true,provider:'chatgpt'};
   globalThis.browser={runtime:{id:'fixture',onMessage:{addListener(){}},sendMessage:async m=>{
    calls.push(m.type);return {ok:['speechStart','speechStop'].includes(m.type)};
   }},storage:{local:{get:async()=>({settings:prefs})},onChanged:{addListener(fn){window.change=fn;}}}};
   const ctx=new AudioContext(),dest=ctx.createMediaStreamDestination();
   document.querySelector('video').captureStream=()=>{calls.push('capture');return dest.stream.clone();};
  });
  for(const script of manifest.content_scripts){
   for(const file of script.css||[])await p.addStyleTag({path:path.join(dir,file)});
   for(const file of script.js)await p.addScriptTag({path:path.join(dir,file)});
  }
  const btn=p.locator('.tubelens-speech-toggle');
  await btn.waitFor({timeout:3000});
  assert.match(await btn.innerText(),/음성 번역/);
  await btn.click({timeout:2000});
  assert.equal(await p.evaluate(()=>calls.includes('confirm')||calls.includes('capture')),false);
  await p.evaluate(()=>tracks.pop());
  await btn.click({timeout:2000});
  await p.waitForFunction(()=>calls.includes('speechStart'),null,{timeout:3000});
  await p.evaluate(()=>tracks.push({languageCode:'fr'}));
  await p.waitForFunction(()=>calls.includes('speechStop'),null,{timeout:3000});
  assert.equal(await btn.getAttribute('aria-pressed'),'false');
  await p.evaluate(()=>{const oldValue=prefs;prefs={...prefs,preferCreatorCaptions:false};change({settings:{oldValue,newValue:prefs}},'local');});
  await p.waitForTimeout(600);
  await btn.click({timeout:2000});
  await p.waitForFunction(()=>calls.filter(c=>c==='speechStart').length===2,null,{timeout:3000});
  await btn.click({timeout:2000});
  // The first reel is preloaded but inactive. Permission must not carry
  // over when the URL or the active reel changes.
  await p.evaluate(()=>{
    history.pushState({},'', '/shorts/fixture');
    tracks=[];
    const movie=document.querySelector('#movie_player');
    const reel=document.createElement('ytd-reel-video-renderer');
    reel.setAttribute('is-active','');movie.before(reel);reel.append(movie);
    Object.defineProperty(movie.querySelector('video'),'duration',{value:45});
    const preload=reel.cloneNode(true);preload.removeAttribute('is-active');
    preload.style.cssText='position:absolute;inset:0;z-index:-1';
    Object.defineProperty(preload.querySelector('video'),'duration',{value:45});
    reel.before(preload);
    dispatchEvent(new Event('yt-navigate-finish'));
  });
  await p.waitForTimeout(750);
  await p.locator('[is-active] .tubelens-speech-toggle').click({timeout:2500});
  await p.waitForFunction(()=>calls.filter(c=>c==='speechStart').length===3,null,{timeout:2500});
  await p.evaluate(()=>history.pushState({},'', '/shorts/another'));
  await p.waitForFunction(()=>calls.filter(c=>c==='speechStop').length===3,null,{timeout:2500});
  assert.equal(await btn.getAttribute('aria-pressed'),'false');
  assert.equal(await p.evaluate(()=>calls.filter(c=>c==='capture').length),3);
  assert.deepEqual(errors,[]);
  await p.close();
 }
});
