// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const test=require('node:test');
const {chromium}=require('playwright');

test('preroll survives a source pause and stale play rejection without skipping delayed video',{timeout:35000},async t=>{
  const browser=await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true,
    args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
  t.after(()=>browser.close());
  const page=await browser.newPage({offline:true});
  await page.setContent(`
    <div id="player" style="position:relative;width:320px;height:180px">
      <video id="source" playsinline width="320" height="180"></video>
    </div>
    <button id="start">Start test playback</button>
  `);
  await page.addScriptTag({path:path.join(__dirname,'..','extension','speech-buffer.js')});
  await page.evaluate(()=>{
    const video=document.querySelector('#source'),player=document.querySelector('#player');
    const state=window.fixture={video,failures:[],advance:0};
    const now=performance.now.bind(performance);
    performance.now=()=>now()+state.advance;
    const attach=Element.prototype.attachShadow;
    Element.prototype.attachShadow=function(options){
      const root=attach.call(this,options);
      if(this.hasAttribute('data-tubelens-buffer'))state.root=root;
      return root;
    };
    document.querySelector('#start').onclick=async()=>{
      const canvas=document.createElement('canvas');
      canvas.width=320;canvas.height=180;
      const draw=canvas.getContext('2d');
      const paint=()=>{
        draw.fillStyle='#182039';draw.fillRect(0,0,320,180);
        draw.fillStyle='#fee081';draw.fillRect(now()/15%300,80,20,20);
      };
      paint();setInterval(paint,40);
      const stream=canvas.captureStream(25);
      const context=new AudioContext();
      const tone=context.createOscillator();
      const sink=context.createMediaStreamDestination();
      tone.connect(sink);tone.start();
      stream.addTrack(sink.stream.getAudioTracks()[0]);
      video.srcObject=stream;
      await Promise.all([context.resume(),video.play()]);
      state.session=tubeLensBuffer({video,player,stream:video.captureStream(),ready:()=>true,
        fail:reason=>state.failures.push(reason)});
      const output=state.output=state.root.querySelector('video');
      const play=output.play.bind(output);
      output.play=()=>{
        const playback=play();
        if(state.rejectFirst)return playback;
        playback.catch(()=>{});
        return new Promise((_resolve,reject)=>{state.rejectFirst=reject;});
      };
    };
  });
  await page.click('#start');
  await page.waitForFunction(()=>fixture.session?.inputTime()>.4);
  await page.evaluate(async()=>{
    const {video}=fixture;
    const paused=new Promise(resolve=>video.addEventListener('pause',resolve,{once:true}));
    video.pause();await paused;
    fixture.frozen=fixture.session.inputTime();
    fixture.advance=25000;
  });
  // Cross the buffer's old preroll deadline without waiting on wall time.
  await page.waitForTimeout(260);
  assert.deepEqual(await page.evaluate(()=>[fixture.session.inputTime()===fixture.frozen,
    fixture.session.outputTime(),fixture.failures]),[true,-1,[]]);
  await page.evaluate(()=>fixture.video.play());
  await page.waitForFunction(()=>fixture.rejectFirst,null,{timeout:18000});
  await page.evaluate(async()=>{
    const {video,output}=fixture;
    const paused=new Promise(resolve=>video.addEventListener('pause',resolve,{once:true}));
    video.pause();await paused;
    fixture.pausedAt=output.currentTime;
    await video.play();
    fixture.rejectFirst(new DOMException('The previous play was interrupted by pause','AbortError'));
  });
  await page.waitForFunction(()=>fixture.session.outputTime()>fixture.pausedAt+.12,null,{timeout:3000});
  assert.deepEqual(await page.evaluate(()=>fixture.failures),[]);
  assert.ok(await page.evaluate(()=>fixture.session.outputTime()<fixture.pausedAt+1));

  const interruptedAt=await page.evaluate(()=>{
    fixture.output.pause();
    return fixture.output.currentTime;
  });
  await page.waitForFunction(time=>fixture.session.outputTime()>time+.12,interruptedAt,{timeout:3000});
  assert.ok(await page.evaluate(time=>fixture.session.outputTime()<time+1,interruptedAt));
  assert.deepEqual(await page.evaluate(()=>fixture.failures),[]);

  await page.evaluate(()=>{
    fixture.output.play=()=>Promise.reject(new DOMException('Playback denied','NotAllowedError'));
    fixture.output.pause();
  });
  await page.waitForFunction(()=>fixture.failures.length, null,{timeout:3000});
  assert.deepEqual(await page.evaluate(()=>[fixture.failures,fixture.video.muted,
    !!document.querySelector('[data-tubelens-buffer]')]),[['buffer'],false,false]);
});
