// SPDX-License-Identifier: GPL-3.0-only
'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');

test('in-memory speech playback delays, pauses, rewinds, drains and restores a non-DVR player',{timeout:60000},async()=>{
  const browser=await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true,
    args:['--host-resolver-rules=MAP * ~NOTFOUND']});
  try{
    const page=await mediaFixture(browser);
    await page.evaluate(()=>{
      const state=window.fixture;
      const recorder=new MediaRecorder(state.video.srcObject,{mimeType:'video/webm;codecs=vp8,opus'});
      recorder.ondataavailable=event=>{state.shortClip=URL.createObjectURL(event.data);};
      recorder.start();
      setTimeout(()=>recorder.stop(),6000);
    });
    await page.click('#start');
    assert.deepEqual(await page.evaluate(()=>{
      const {video,session,restart}=window.fixture;
      let duplicate=false;
      try{restart();}catch{duplicate=true;}
      return [video.muted,video.style.opacity,session.outputTime(),duplicate,!window.outputRoot.host.shadowRoot];
    }),[true,'0',-1,true,true]);
    await page.waitForFunction(()=>window.fixture.signal()>0.05,null,{timeout:4500});
    await page.waitForFunction(()=>window.fixture.session.inputTime()>=11);
    assert.equal(await page.evaluate(()=>window.fixture.session.outputTime()),-1);
    await page.evaluate(()=>{window.fixture.captionsReady=true;});
    await page.waitForFunction(()=>window.fixture.session.outputTime()>0.35);
    const running=await page.evaluate(()=>{
      const {video,session}=window.fixture;
      const output=window.outputRoot.querySelector('video');
      window.fixture.captionsReady=false;
      return [video.seekable.length,output.videoWidth,output.volume,output.muted,session.inputTime()-session.outputTime()];
    });
    assert.deepEqual(running.slice(0,4),[0,320,0.6,false]);
    assert.ok(running[4]>=10&&running[4]<13,`Unexpected delay ${running[4]}`);
    await page.click('#mute');
    assert.equal(await page.evaluate(()=>window.outputRoot.querySelector('video').muted),true);
    await page.click('#mute');
    assert.equal(await page.evaluate(()=>window.outputRoot.querySelector('video').muted),false);
    await page.evaluate(()=>{window.fixture.video.volume=0.3;});
    await page.waitForFunction(()=>window.outputRoot.querySelector('video').volume===0.3);
    const snapshot=()=>page.evaluate(()=>[window.fixture.session.inputTime(),window.fixture.session.outputTime()]);
    await page.evaluate(()=>window.fixture.video.pause());
    await page.waitForFunction(()=>window.outputRoot.querySelector('video').paused);
    const paused=await snapshot();
    await page.waitForTimeout(750);
    const still=await snapshot();
    assert.ok(Math.abs(still[0]-paused[0])<0.1);
    assert.ok(Math.abs(still[1]-paused[1])<0.1);
    await page.evaluate(()=>window.fixture.video.play());
    await page.waitForFunction(time=>window.fixture.session.outputTime()>time+1,paused[1]);
    await page.waitForFunction(()=>window.fixture.session.outputTime()>6);
    // Keep focus inside the player without invoking its mute button.
    await page.locator('#movie_player').evaluate(player=>{player.tabIndex=-1;player.focus();});
    // Repeated 5s reversals should move only the delayed player.
    const identity=await page.evaluate(()=>{
      window.originalDelayedOutput=window.outputRoot.querySelector('video');
      window.originalDelaySession=window.fixture.session;
      return window.fixture.session.inputTime();
    });
    for(let i=0;i<3;i++){
      const beforeBack=await snapshot();
      await page.keyboard.press('ArrowLeft');
      await page.waitForFunction(()=>!originalDelayedOutput.seeking,null,{timeout:3000});
      assert.ok((await snapshot())[1]<beforeBack[1]-4.5,JSON.stringify(await diagnostics(page)));
      const beforeForward=await snapshot();
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(()=>!originalDelayedOutput.seeking,null,{timeout:3000});
      assert.ok((await snapshot())[1]>beforeForward[1]+4.5,JSON.stringify(await diagnostics(page)));
    }
    assert.ok(await page.evaluate(initialInput=>
      window.originalDelayedOutput===window.outputRoot.querySelector('video')&&
      window.originalDelaySession===window.fixture.session&&
      window.fixture.session.inputTime()>=initialInput&&window.fixture.failures.length===0,identity));
    const beforeRewind=await snapshot();
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(time=>window.fixture.session.outputTime()<time-4.5,beforeRewind[1],{timeout:2500});
    const afterRewind=await snapshot();
    assert.ok(afterRewind[0]>=beforeRewind[0]);
    assert.ok(afterRewind[1]>=beforeRewind[1]-5.4);
    // Another key press toward the live head falls through if it would exceed
    // the point where the viewer started rewinding.
    await page.evaluate(()=>{
      window.fixture.forwarded=0;
      document.addEventListener('keydown',event=>{
        if(event.key==='l')window.fixture.forwarded++;
      });
    });
    await page.keyboard.press('l');
    assert.equal(await page.evaluate(()=>window.fixture.forwarded),1);
    await page.evaluate(()=>{
      const {session,video}=window.fixture;
      const output=window.outputRoot.querySelector('video');
      window.fixture.tail=[];
      for(const event of ['waiting','error','ended'])output.addEventListener(event,()=>{
        const ranges=Array.from({length:output.buffered.length},(_,i)=>[output.buffered.start(i),output.buffered.end(i)]);
        window.fixture.tail.push({event,time:output.currentTime,ranges,duration:output.duration});
      });
      session.finish();
      video.pause();
    });
    // The tail now includes the 5s rewind, on top of up to 13s of preroll.
    const tailStart=Date.now();
    await page.waitForFunction(()=>window.fixture.failures.length,{},{timeout:23000});
    console.log('Delayed tail after rewind (ms)',Date.now()-tailStart);
    const tail=await page.evaluate(()=>window.fixture.tail);
    assert.deepEqual(await page.evaluate(()=>{
      const {stream,video,failures}=window.fixture;
      return [failures,video.muted,video.volume,video.style.opacity,
        stream.getTracks().every(track=>track.readyState==='live'),!!document.querySelector('[data-tubelens-buffer]')];
    }),[['ended'],false,0.3,'0.85',true,false],JSON.stringify(tail));
    // Start on a paused frame in the middle of a seekable recording.
    await page.evaluate(async()=>{
      const state=window.fixture;
      state.video.srcObject=null;
      const waitFor=type=>new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(new Error('Timed out waiting for '+type)),6000);
        state.video.addEventListener(type,()=>{clearTimeout(timer);resolve();},{once:true});
      });
      const loaded=waitFor('loadeddata');
      state.video.src=state.shortClip;
      state.video.addEventListener('ended',()=>state.session.finish(),{once:true});
      await loaded;
      state.video.pause();
      const done=waitFor('seeked');
      state.video.currentTime=2.5;
      await done;
      state.startAt=state.video.currentTime;
    });
    await page.click('#start');
    assert.ok(await page.evaluate(()=>window.fixture.startAt>2&&!!window.outputRoot.querySelector('canvas')));
    await page.waitForFunction(()=>window.fixture.video.currentTime>window.fixture.startAt+0.4&&
      window.fixture.session.inputTime()>0.3,null,{timeout:3000});
    await page.waitForFunction(()=>window.fixture.signal()>0.05,null,{timeout:4500});
    await page.waitForFunction(()=>window.fixture.session.outputTime()>0.1&&window.fixture.video.ended,null,{timeout:9000});
    assert.equal(await page.evaluate(()=>!!window.outputRoot.querySelector('canvas')),false);
    await page.waitForFunction(()=>window.fixture.failures.length===2,{},{timeout:5000});
    assert.deepEqual(await page.evaluate(()=>window.fixture.failures),['ended','ended']);
  }finally{await browser.close();}
});


async function mediaFixture(browser){
    const page=await browser.newPage({offline:true});
    // WebCodecs is only exposed in secure contexts. Serve the fixture
    // locally through Playwright, with all network access still disabled.
    await page.route('http://localhost/delay',route=>route.fulfill({contentType:'text/html',body:'<html></html>'}));
    await page.goto('http://localhost/delay');
    await page.setContent(`
      <div id="movie_player" style="position:relative;width:320px;height:180px">
        <div class="html5-video-container" style="position:absolute;inset:0">
          <video id="source" playsinline style="opacity:0.85" width="320" height="180"></video>
        </div>
        <button id="mute" class="ytp-mute-button" style="position:absolute;bottom:0;z-index:3">Mute</button>
      </div>
      <button id="fixture">Play test signal</button><button id="start">Start delay</button>
    `);
    await page.addScriptTag({path:path.join(__dirname,'..','extension','speech-buffer.js')});
    await page.evaluate(()=>{
      const video=document.querySelector('#source');
      const player=document.querySelector('#movie_player');
      const attach=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(options){
        const root=attach.call(this,options);
        if(this.hasAttribute('data-tubelens-buffer'))window.outputRoot=root;
        return root;
      };
      const state=window.fixture={video,player,captionsReady:false,failures:[]};
      document.querySelector('#fixture').onclick=async()=>{
        const canvas=document.createElement('canvas');
        canvas.width=320;canvas.height=180;
        const draw=canvas.getContext('2d');
        const source=canvas.captureStream(25);
        setInterval(()=>{
          draw.fillStyle='#182039';draw.fillRect(0,0,320,180);
          draw.fillStyle='#fee081';draw.fillRect(performance.now()/15%300,80,20,20);
        },40);
        const context=new AudioContext();
        const tone=context.createOscillator();
        const volume=context.createGain();
        volume.gain.value=0.25;
        const sink=context.createMediaStreamDestination();
        tone.connect(volume).connect(sink);
        tone.start();
        source.addTrack(sink.stream.getAudioTracks()[0]);
        video.srcObject=source;
        video.volume=0.6;
        await Promise.all([context.resume(),video.play()]);
        state.context=context;
      };
      document.querySelector('#start').onclick=()=>{
        state.stream=video.captureStream();
        const fail=reason=>state.failures.push(reason);
        state.session=tubeLensBuffer({video,player,stream:state.stream,ready:()=>state.captionsReady,fail});
        state.restart=()=>tubeLensBuffer({video,player,stream:state.stream,ready:()=>false,fail});
        const analyser=state.context.createAnalyser();
        state.context.createMediaStreamSource(state.stream).connect(analyser);
        state.signal=()=>{
          const samples=new Float32Array(analyser.fftSize);
          analyser.getFloatTimeDomainData(samples);
          return Math.max(...samples.map(Math.abs));
        };
      };
    });
    // Finish the same capability probe as hovering TL before generating
    // the timed signal. No fixed sleeps or software-only GPU flags.
    await page.evaluate(()=>globalThis.prepareTubeLensEncoder?.());
    await page.click('#fixture');
    await page.waitForFunction(()=>window.fixture.context);
    return page;
}

test('buffered VOD keeps the same output when moving forward first and alternating L/J and arrows',{timeout:45000},async t=>{
  const browser=await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true,
    args:['--mute-audio','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
  t.after(()=>browser.close());
  const page=await mediaFixture(browser);
  await page.evaluate(()=>{
    // A real MediaRecorder and MSE player with a simulated seekable source range.
    const {video,player}=window.fixture;
    Object.defineProperties(video,{duration:{value:600},seekable:{value:{length:1,start:()=>0,end:()=>600}}});
    const bar=document.createElement('div');
    bar.className='ytp-progress-bar';
    bar.tabIndex=0;bar.setAttribute('role','slider');
    player.append(bar);
  });
  await page.click('#start');
  await page.waitForFunction(()=>fixture.session.inputTime()>=23);
  await page.evaluate(()=>{fixture.captionsReady=true;});
  await page.waitForFunction(()=>fixture.session.outputTime()>.4);
  await page.locator('.ytp-progress-bar').focus();
  await page.evaluate(()=>{
    window.recorded=window.outputRoot.querySelector('video');
    window.unhandled=[];
    document.addEventListener('keydown',e=>unhandled.push(e.key));
  });
  const position=()=>page.evaluate(()=>fixture.session.outputTime());
  for(const [key,step] of [['l',10],['j',-10],['ArrowRight',5],['ArrowLeft',-5],['l',10],['j',-10]]){
    const before=await position();
    await page.keyboard.press(key);
    await page.waitForFunction(()=>!recorded.seeking,null,{timeout:2400});
    const after=await position();
    assert.ok(Math.abs(after-before-step)<.9,JSON.stringify({before,after,key,step,...await diagnostics(page)}));
  }
  assert.deepEqual(await page.evaluate(()=>[unhandled,fixture.failures,recorded===outputRoot.querySelector('video')]),[[],[],true]);
  await page.evaluate(()=>fixture.session.close());
});

async function diagnostics(page){
  return page.evaluate(()=>{
    const output=window.outputRoot.querySelector('video');
    const buf=output?.buffered;
    return {time:output?.currentTime,unhandled:window.unhandled,failures:fixture.failures,
      ranges:Array.from({length:buf?.length??0},(_,i)=>[buf.start(i),buf.end(i)])};
  });
}
