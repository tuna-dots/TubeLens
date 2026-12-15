// SPDX-License-Identifier: GPL-3.0-only
'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {chromium}=require('playwright');

test('MV3 speech capture emits 16 kHz mono PCM and releases its track on disposal',{timeout:30000},async()=>{
  const temporary=await fs.mkdtemp(path.join(os.tmpdir(),'tubelens-audio-'));
  let browser;
  try{
    const extension=path.join(temporary,'extension');
    await fs.mkdir(extension);
    await fs.copyFile(path.join(__dirname,'..','extension','speech-capture.js'),path.join(extension,'speech-capture.js'));
    await fs.writeFile(path.join(extension,'test-worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
    await fs.writeFile(path.join(extension,'manifest.json'),JSON.stringify({
      background:{service_worker:'test-worker.js'},
      manifest_version:3,name:'TubeLens audio test',version:'1.0.0',
      content_scripts:[{matches:['https://www.youtube.com/*'],js:['speech-capture.js','fixture.js']}]
    }));
    await fs.writeFile(path.join(extension,'fixture.js'),`
      const player=document.querySelector('#movie_player');
      const video=player.querySelector('video');
      const signals=document.body.dataset;
      let alive=true,track;
      signals.captures='0';
      document.querySelector('#play').onclick=async()=>{
        const context=new AudioContext({sampleRate:48000});
        const tone=context.createOscillator();
        tone.frequency.value=500;
        const gain=context.createGain();
        gain.gain.value=0.5;
        const stereo=context.createChannelMerger(2);
        const silence=context.createConstantSource();
        silence.offset.value=0;
        tone.connect(gain).connect(stereo,0,0);
        silence.connect(stereo,0,1);
        const output=context.createMediaStreamDestination();
        stereo.connect(output);
        tone.start();
        silence.start();
        video.muted=true;
        video.srcObject=output.stream;
        await Promise.all([context.resume(),video.play()]);
        signals.playing='true';
      };
      const capture=video.captureStream.bind(video);
      video.captureStream=()=>{
        signals.captures=Number(signals.captures)+1;
        const stream=capture();
        track=stream.getAudioTracks()[0];
        return stream;
      };
      const speech=tubeLensSpeech({
        clientLanguage:()=> 'en',page:()=>({id:'fixture'}),
        contextAlive:()=>alive,
        sendToHost:async message=>{
          signals[message.type]='true';
          return {ok:true};
        },
        requestTranslation:async message=>{
          signals.pcm=message.audio;
          signals.chunks=Number(signals.chunks||0)+1;
          return {ok:true,translations:['Hello','Yes'],segments:[
            {speaker:'A',start:0,end:1.5},{speaker:'B',start:0.25,end:4}]};
        }
      });
      const settings={
        speech:{provider:'local',model:'speech'},textRoute:{provider:'local',model:'text'},target:'en',consent:true
      };
      speech.sync(settings,'fixture');
      document.addEventListener('visibilitychange',()=>speech.sync(settings,'fixture'));
      // Playwright can force visibility even for a genuinely inactive tab.
      document.addEventListener('fixture-visibility',()=>{
        Object.defineProperty(document,'hidden',{get:()=>signals.covered==='true',configurable:true});
        document.dispatchEvent(new Event('visibilitychange'));
      });
      document.querySelector('#dispose').onclick=()=>{
        alive=false;
        speech.dispose();
        signals.track=track.readyState;
        speech.sync({},'fixture');
      };
    `);
    browser=await chromium.launchPersistentContext(path.join(temporary,'profile'),{
      executablePath:process.env.TL_BROWSER,headless:true,
      ignoreDefaultArgs:['--disable-extensions'],
      args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND','--enable-unsafe-extension-debugging']
    });
    // Chrome stable accepts loadUnpacked over the browser-level debugging pipe.
    const session=await browser._browser.newBrowserCDPSession();
    await session.send('Extensions.loadUnpacked',{path:extension});
    await browser.route('**/*',route=>route.fulfill({
      contentType:'text/html',
      headers:{'content-security-policy':"default-src 'none'; require-trusted-types-for 'script'"},
      body:'<!doctype html><button id="play">Play</button><button id="dispose">Dispose</button><div id="movie_player"><video></video></div>'
    }));
    const page=browser.pages()[0];
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{if(/ScriptProcessorNode/.test(message.text()))errors.push(message.text());});
    await page.goto('https://www.youtube.com/watch?v=fixture');
    const button=page.locator('.tubelens-speech-toggle');
    await button.evaluate(element=>element.click());
    assert.equal(await page.locator('body').getAttribute('data-captures'),'0');
    await page.click('#play');
    await page.waitForFunction(()=>document.body.dataset.playing==='true');
    page.once('dialog',dialog=>dialog.accept());
    await button.click();
    await page.waitForFunction(()=>document.body.dataset.speechStart==='true');
    const visibility=hidden=>page.evaluate(value=>{
      document.body.dataset.covered=String(value);
      document.dispatchEvent(new Event('fixture-visibility'));
    },hidden);
    const worker=browser.serviceWorkers()[0]||await browser.waitForEvent('serviceworker',{timeout:4000});
    const main=await worker.evaluate(async()=>{
      const [current]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
      await chrome.tabs.create({windowId:current.windowId,url:'about:blank',active:true});
      return current.id;
    });
    assert.equal(await worker.evaluate(async id=>(await chrome.tabs.get(id)).active,main),false);
    const emulate=await page.evaluate(()=>!document.hidden);
    if(emulate)await visibility(true);
    // Wait past the previous six-second cutoff and see a second audio chunk.
    await page.waitForFunction(()=>Number(document.body.dataset.chunks)>=2,null,{timeout:18000,polling:100});
    assert.equal(await button.getAttribute('aria-pressed'),'true');
    assert.equal(await worker.evaluate(async id=>(await chrome.tabs.get(id)).active,main),false);
    await worker.evaluate(id=>chrome.tabs.update(id,{active:true}),main);
    if(emulate)await visibility(false);
    await page.waitForFunction(()=>!document.hidden,null,{timeout:2500,polling:100});
    const pcm=Buffer.from(await page.locator('body').getAttribute('data-pcm'),'base64');
    assert.equal(pcm.length,2*86016);
    let peak=0,cycles=0,last=0;
    for(let sample=pcm.length-16000*2;sample<pcm.length;sample+=2){
      const next=pcm.readInt16LE(sample);
      peak=Math.max(peak,Math.abs(next));
      if(last<=0&&next>0)cycles++;
      last=next;
    }
    // The live capture clock drifts slightly relative to the source oscillator.
    assert.ok(Math.abs(cycles-500)<=5,`Expected 500 Hz at 16 kHz, got ${cycles} cycles`);
    assert.ok(Math.abs(peak-8192)<512,`Expected half-amplitude stereo downmix, got peak ${peak}`);
    const rows=page.locator('.tubelens-speech-row');
    await rows.nth(1).waitFor({timeout:2000});
    assert.deepEqual(await rows.allTextContents(),['AHello','BYes']);
    await rows.nth(1).waitFor({state:'detached',timeout:2500});
    assert.deepEqual(await rows.allTextContents(),['BYes']);
    assert.equal(await page.locator('body').getAttribute('data-captures'),'1');
    await page.click('#dispose');
    assert.equal(await button.count(),0);
    assert.equal(await page.locator('.tubelens-speech-caption,.tubelens-speech-active').count(),0);
    assert.equal(await page.locator('body').getAttribute('data-track'),'ended');
    assert.equal(await page.locator('body').getAttribute('data-speech-stop'),null);
    assert.deepEqual(errors,[]);
  }finally{
    try{await browser?.close();}
    finally{await fs.rm(temporary,{recursive:true,force:true});}
  }
});
