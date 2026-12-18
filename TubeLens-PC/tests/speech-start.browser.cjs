// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {chromium}=require('playwright');

// Cold start with the real MV3 worker and content scripts. The temporary
// extension has no native messaging permission or access to user profiles.
test('Chrome starts delayed voice translation from a watch page and after same-tab navigation',{timeout:45000},async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'tl-start-'));
  const dir=path.join(root,'extension');
  let browser;
  try{
    await fs.cp(path.join(__dirname,'..','extension'),dir,{recursive:true});
    const manifest=JSON.parse(await fs.readFile(path.join(dir,'manifest.json'),'utf8'));
    delete manifest.key;
    manifest.permissions=['storage'];
    manifest.background.service_worker='fixture.js';
    await fs.writeFile(path.join(dir,'manifest.json'),JSON.stringify(manifest));
    await fs.writeFile(path.join(dir,'fixture.js'),`
      self.requests=[];
      chrome.runtime.connectNative=()=>{
        let post;
        return {onMessage:{addListener(fn){post=fn;}},onDisconnect:{addListener(){}},disconnect(){},
          postMessage(m){
            self.requests.push(m.type);
            queueMicrotask(()=>post({ok:true,id:m.id,models:[{slug:'gpt-6.3-astra'}],
              text:'hello',translations:['test']}));
          }};
      };
      importScripts('background.js');
    `);
    browser=await chromium.launchPersistentContext(path.join(root,'profile'),{
      executablePath:process.env.TL_BROWSER,headless:true,ignoreDefaultArgs:['--disable-extensions'],
      args:['--disable-background-networking','--mute-audio','--host-resolver-rules=MAP * ~NOTFOUND','--enable-unsafe-extension-debugging']
    });
    const session=await browser._browser.newBrowserCDPSession();
    await session.send('Extensions.loadUnpacked',{path:dir});
    const worker=browser.serviceWorkers()[0]||await browser.waitForEvent('serviceworker',{timeout:6000});
    await worker.evaluate(async()=>{
      await chrome.storage.local.set({
        settings:{rolePlan:{mode:'quality',roles:{speech:{provider:'api',model:'gpt-6.3-astra'},
          caption:{provider:'chatgpt',model:'gpt-6.3-astra'}}},roleRevision:1,consent:true,
          target:'ko',delayVideo:true,provider:'chatgpt',preferCreatorCaptions:false},
        sessionProfile:crypto.randomUUID(),connections:{api:{profile:crypto.randomUUID(),provider:'api',consent:true}}
      });
    });
    await browser.route('**/*',r=>r.fulfill({contentType:'text/html',body:
      '<!doctype html><button id="play">play</button><div id="movie_player" style="width:800px;height:480px;position:relative"><video muted></video></div>'}));
    const page=browser.pages()[0];
    await page.goto('https://www.youtube.com/watch?v=fixture&t=3982');
    await page.evaluate(()=>{
      document.querySelector('#play').onclick=async()=>{
        const video=document.querySelector('video');
        const ctx=new AudioContext(),sink=ctx.createMediaStreamDestination(),tone=ctx.createOscillator();
        tone.connect(sink);tone.start();
        const canvas=document.createElement('canvas'),g=canvas.getContext('2d');
        const stream=canvas.captureStream(25);
        setInterval(()=>g.fillRect(0,0,10,10),40);
        stream.addTrack(sink.stream.getAudioTracks()[0]);
        video.srcObject=stream;
        await Promise.all([ctx.resume(),video.play()]);
      };
    });
    await page.click('#play');
    await page.waitForFunction(()=>document.querySelector('video').readyState>=2);
    const button=page.locator('.tubelens-speech-toggle');
    const warnings=[];
    page.on('dialog',async dialog=>{warnings.push(dialog.message());await dialog.accept();});
    for(const name of ['fixture','next']){
      if(name==='next'){
        await page.evaluate(()=>{
          history.pushState({},'', '/watch?v=next&t=3982');
          document.dispatchEvent(new Event('yt-navigate-finish'));
        });
        await page.click('#play');
        await page.waitForFunction(()=>document.querySelector('video').readyState>=2);
        await page.waitForTimeout(600);
      }
      await button.click({timeout:3000});
      // A cold GPU capability query can outlast the normal 500 ms startup
      // check. Bound that phase separately; a missing button is a failure.
      await page.locator('.tubelens-speech-toggle:not([aria-busy="true"])').waitFor({timeout:4000});
      await page.waitForTimeout(500);
      const status=await page.evaluate(()=>({
        active:!!document.querySelector('.tubelens-speech-active'),
        message:document.querySelector('.tubelens-speech-caption')?.textContent
      }));
      const requests=await worker.evaluate(()=>self.requests);
      assert.ok(status.active,JSON.stringify({name,status,requests}));
      if(name==='next'){
        await page.locator('.tubelens-speech-caption').filter({hasText:'test'}).waitFor({timeout:32000});
        assert.ok(await worker.evaluate(()=>self.requests.includes('speech')&&self.requests.includes('translate')));
      }
      await button.click({timeout:3000});
    }
    assert.equal(warnings.length,2);
  }finally{
    try{await browser?.close();}finally{await fs.rm(root,{recursive:true,force:true});}
  }
});
