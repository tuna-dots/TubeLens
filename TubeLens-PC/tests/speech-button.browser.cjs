// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');

test('speech control survives hidden controls, offers a choice and continues on late metadata',async t=>{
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
   window.calls=[];window.confirm=message=>{window.dialog=message;calls.push('confirm');return calls.filter(c=>c==='confirm').length>1;};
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
  assert.match(await p.evaluate(()=>window.dialog),/제작자 자막/);
  assert.equal(await p.evaluate(()=>calls.includes('speechStart')||calls.includes('capture')),false);
  await p.evaluate(()=>tracks.pop());
  await btn.click({timeout:2000});
  await p.waitForFunction(()=>calls.includes('speechStart'),null,{timeout:3000});
  await p.evaluate(()=>tracks.push({languageCode:'fr'}));
  await p.waitForTimeout(850);
  assert.equal(await btn.getAttribute('aria-pressed'),'true');
  assert.equal(await p.evaluate(()=>calls.includes('speechStop')),false);
  await btn.click({timeout:2000});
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

test('speech continues through tab changes, pipelines recognition, and remembers consent only for the current route',async t=>{
 const browser=await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true,
   args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
 t.after(()=>browser.close());
 const p=await browser.newPage({offline:true});
 await p.route('**/*',route=>route.fulfill({contentType:'text/html',body:
   '<div id="movie_player" style="width:780px;position:relative;height:450px"><video></video></div>'}));
 await p.goto('https://www.youtube.com/watch?v=test');
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 const dir=path.join(__dirname,'..','extension');
 await p.addScriptTag({path:path.join(dir,'speech-buffer.js')});
 await p.addScriptTag({path:path.join(dir,'speech-capture.js')});
 await p.addStyleTag({path:path.join(dir,'content.css')});
 await p.evaluate(()=>{
  const video=document.querySelector('video');
  const dest=new AudioContext().createMediaStreamDestination();
  video.captureStream=()=>dest.stream.clone();
  Object.defineProperty(video,'paused',{value:false});
  window.probes=0;
  window.VideoEncoder={isConfigSupported:async config=>{
    if(config.codec==='vp8')window.probes++;
    await new Promise(resolve=>{window.finishProbe=resolve;});
    throw Error('optional hardware probe failed');
  }};
  window.hidden=false;window.requests=0;window.warnings=0;
  window.now=-1;window.stops=0;window.confirm=()=>{window.warnings++;return true;};
  Object.defineProperty(document,'hidden',{get:()=>window.hidden});
  window.input=5.376;
  window.tubeLensBuffer=()=>({outputTime:()=>window.now,inputTime:()=>window.input,close(){}});
  window.MediaStreamTrackProcessor=undefined;
  window.AudioContext=class {
    createMediaStreamSource(){return {connect(){},disconnect(){}};}
    createScriptProcessor(){return window.node={connect(){},disconnect(){}};}
    async resume(){}
    async close(){}
  };
  window.feed=()=>{
    const data=new Float32Array(2048).fill(.25);
    for(let i=0;i<42;i++){
      node.onaudioprocess({playbackTime:window.stamp,inputBuffer:{getChannelData:()=>data}});
      if(window.stamp!=null)window.stamp+=.128;
    }
  };
  const speech=tubeLensSpeech({contextAlive:()=>true,clientLanguage:()=> 'en',page:()=>({id:'test'}),
    sendToHost:async m=>{
      if(m.type==='speechStop')window.stops++;
      if(m.type==='speechStart'&&m.background!==true)throw Error('background not disclosed');
      return {ok:true};
    },
    requestTranslation:async m=>{
      window.requests++;
      if(window.handoff){
        return {ok:true,translations:['Wait','Go','Again'],segments:[
          {speaker:'A',start:0,end:.6},{speaker:'B',start:.7,end:1.3},{speaker:'A',start:1.45,end:2}]};
      }
      if(window.lag){
        // A late first line must not shift later lines in the same audio packet.
        window.now=7.1;
        return {ok:true,translations:['Expired','In progress','On time'],segments:[
          {speaker:'A',start:.2,end:.9},{speaker:'B',start:1,end:2},{speaker:'A',start:3,end:4}]};
      }
      if(window.testing){
        if(window.requests===1){
          speech.recognized(m);
          return new Promise(resolve=>{window.done=resolve;});
        }
        if(window.requests===2)return {ok:true,translations:['Brief'],segments:[{speaker:'A',start:4.8,end:5.3}]};
        return {ok:true,translations:[]};
      }
      return {ok:true,translations:['First','Second','Third'],segments:[
        {speaker:'A',start:0,end:3},{speaker:'B',start:1,end:2},{speaker:'A',start:1,end:4}]};
    }});
  const prefs=window.prefs={speech:{provider:'api',model:'gpt-6.3-astra'},textRoute:{provider:'chatgpt',model:'test'},
    target:'en',delayVideo:true,consent:true};
  window.cover=value=>{
    window.hidden=value;document.dispatchEvent(new Event('visibilitychange'));speech.sync(prefs,'test');
  };
  speech.sync(prefs,'test');
 });
 const btn=p.locator('.tubelens-speech-toggle');
 assert.equal(await p.evaluate(()=>window.probes),0);
 await btn.hover();
 await btn.focus();
 assert.deepEqual(await p.evaluate(()=>[probes,warnings,requests]),[1,0,0]);
 await btn.click({timeout:2500});
 assert.equal(await btn.getAttribute('aria-busy'),'true');
 assert.deepEqual(await p.evaluate(()=>[probes,warnings,requests]),[1,0,0]);
 await btn.click();
 await p.evaluate(()=>finishProbe());
 await p.waitForFunction(()=>!document.querySelector('[aria-busy="true"]'));
 assert.deepEqual(await p.evaluate(()=>[probes,warnings,requests]),[1,0,0]);
 await btn.click();
 assert.equal(await p.evaluate(()=>window.probes),1);
 assert.deepEqual(errors,[]);
 await p.waitForSelector('.tubelens-speech-active',{timeout:2500});
 await p.evaluate(()=>{cover(true);feed();});
 assert.equal(await p.evaluate(()=>window.requests),1);
 await p.evaluate(()=>cover(false));
 assert.equal(await p.evaluate(()=>window.requests),1);
 for(const [time,expected] of [[.4,['AFirst']],[1.5,['AFirst Third','BSecond']],[2.5,['AFirst Third']],[3.5,['AThird']],[4.2,[]]]){
   await p.evaluate(time=>window.now=time,time);
   await p.waitForFunction(expected=>JSON.stringify([...document.querySelectorAll('.tubelens-speech-row')].map(n=>n.textContent))===JSON.stringify(expected),expected,{timeout:2000});
   if(time===1.5){
     const positions=await p.locator('.tubelens-speech-row').evaluateAll(rows=>rows.map(n=>n.getBoundingClientRect()));
     assert.ok(positions[0].bottom<positions[1].top);
   }
 }
 await p.evaluate(()=>{window.input=5.504;window.stamp=100;window.lag=true;feed();});
 const current=()=>p.locator('.tubelens-speech-row').allTextContents();
 assert.deepEqual(await current(),['BIn progress']);
 await p.evaluate(()=>window.now=7.6);
 await p.waitForTimeout(200);
 assert.deepEqual(await current(),[]);
 await p.evaluate(()=>window.now=8.45);
 await p.waitForTimeout(200);
 assert.deepEqual(await current(),['AOn time']);
 // Delivery of the third packet is two seconds late. Its frame timestamps
 // continue normally, so the next line must still start at 10.752 + 3.
 await p.evaluate(()=>{window.input=18.128;feed();window.now=13.85;});
 await p.waitForTimeout(200);
 assert.deepEqual(await current(),['AOn time']);
 await p.evaluate(()=>{window.handoff=true;window.lag=false;feed();});
 // New chunk starts at 16.128. The voices do not physically overlap.
 for(const [offset,rows] of [[.35,['AWait']],[.92,['AWait','BGo']],[1.55,['BGo','AAgain']],[2.6,[]]]){
   await p.evaluate(t=>window.now=16.128+t,offset);
   await p.waitForTimeout(180);
   assert.deepEqual(await current(),rows);
 }
 await p.evaluate(()=>{window.handoff=false;cover(true);cover(false);});
 assert.equal(await btn.getAttribute('aria-pressed'),'true');
 assert.equal(await p.evaluate(()=>window.stops),0);
 await btn.click();
 await p.evaluate(()=>{prefs.delayVideo=false;cover(false);window.testing=true;window.requests=0;});
 await btn.click();
 await p.waitForSelector('.tubelens-speech-active',{timeout:2500});
 assert.equal(await p.evaluate(()=>window.warnings),1);
 await p.evaluate(()=>{feed();feed();});
 assert.equal(await p.evaluate(()=>window.requests),2);
 await p.evaluate(()=>{window.done({ok:true,translations:['Stale']});});
 await p.evaluate(()=>feed());
 await p.waitForTimeout(750);
 assert.equal(await p.locator('.tubelens-speech-caption').textContent({timeout:1000}),'ABrief');
 await btn.click();
 await p.evaluate(()=>{prefs.target='ko';cover(false);});
 await btn.click();
 assert.equal(await p.evaluate(()=>window.warnings),2);
 await btn.click();
 assert.deepEqual(errors,[]);
});
