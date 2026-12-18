// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');

async function fixture(t,loop){
  const browser=await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true,
    args:['--mute-audio','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
  t.after(()=>browser.close());
  const page=await browser.newPage({offline:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:
    '<button id="play">start</button><div id="movie_player" style="position:relative;width:600px;height:360px"><video muted width="600"></video></div>'}));
  await page.goto('https://www.youtube.com/'+(loop?'shorts/example':'watch?v=example'));
  for(const file of ['speech-buffer','speech-capture'])await page.addScriptTag({path:path.join(__dirname,'..','extension',file+'.js')});
  await page.evaluate(loop=>{
    window.stats={calls:[],events:[],stops:0,start:0,wraps:0,clock:[]};
    const video=window.movie=document.querySelector('video');
    const buffer=tubeLensBuffer;
    window.tubeLensBuffer=opts=>{
      const fail=opts.fail;
      return window.delay=buffer({...opts,fail(reason){stats.events.push(reason);fail(reason);}});
    };
    window.confirm=()=>true;
    document.querySelector('#play').onclick=async()=>{
      const ctx=new AudioContext(),dest=ctx.createMediaStreamDestination(),osc=ctx.createOscillator();
      osc.connect(dest);osc.start();await ctx.resume();
      const c=document.createElement('canvas'),g=c.getContext('2d');
      const stream=c.captureStream(25);
      const timer=setInterval(()=>g.fillRect(0,0,10,10),40);
      stream.addTrack(dest.stream.getAudioTracks()[0]);
      if(loop){
        const r=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8,opus'});
        const blobs=[];
        r.ondataavailable=e=>blobs.push(e.data);
        r.start();
        await new Promise(resolve=>{r.onstop=resolve;setTimeout(()=>r.stop(),4300);});
        clearInterval(timer);osc.stop();await ctx.close();
        video.loop=true;
        video.src=URL.createObjectURL(new Blob(blobs,{type:'video/webm'}));
        await new Promise(resolve=>video.onloadedmetadata=resolve);
        if(!Number.isFinite(video.duration)){
          await new Promise(resolve=>{video.onseeked=resolve;video.currentTime=1e6;});
          await new Promise(resolve=>{video.onseeked=resolve;video.currentTime=0;});
        }
        video.onseeking=()=>stats.wraps++;
      }else video.srcObject=stream;
      await video.play();
      const speech=tubeLensSpeech({contextAlive:()=>true,clientLanguage:()=> 'en',page:()=>({id:'example'}),shortVideo:()=>video,
        sendToHost:async m=>{
          if(m.type==='speechStop')stats.stops++;
          if(m.type==='speechStart')stats.start++;
          return {ok:true};
        },
        requestTranslation:async()=>{
          stats.calls.push(performance.now());
          // Inject the cooldown during playback, after delayed startup has completed.
          if(!loop&&!stats.limitedAt&&delay.outputTime()>0){
            stats.limitedAt=stats.calls.length;
            stats.clock.push(delay.outputTime());
            window.check=setInterval(()=>stats.clock.push(delay.outputTime()),250);
            return {ok:false,error:'rate',retryAfterMs:13000};
          }
          if(stats.limitedAt&&stats.calls.length>stats.limitedAt)clearInterval(window.check);
          return {ok:true,translations:['hello']};
        }});
      speech.sync({consent:true,delayVideo:true,speech:{provider:'api',model:'test'},
        textRoute:{provider:'chatgpt',model:'test'}},'example');
    };
  },loop);
  // Finish the same capability probe as hovering TL before generating
  // the timed signal. No fixed sleeps or software-only GPU flags.
  await page.evaluate(()=>globalThis.prepareTubeLensEncoder?.());
  await page.click('#play');
  await page.click('.tubelens-speech-toggle',{timeout:10000});
  t.after(()=>assert.deepEqual(errors,[]));
  return page;
}

test('real media loop drains delayed audio and replays cached rows on native time',{timeout:27000},async t=>{
  const page=await fixture(t,true);
  await page.waitForFunction(()=>stats.wraps>=2||!document.querySelector('.tubelens-speech-active'),null,{timeout:16000});
  await page.waitForTimeout(600);
  const result=await page.evaluate(()=>({...stats,paused:movie.paused,time:movie.currentTime,duration:movie.duration,
    active:!!document.querySelector('.tubelens-speech-active'),caption:document.querySelector('.tubelens-speech-row')?.textContent}));
  assert.ok(result.active&&!result.paused&&result.wraps>=2&&result.caption==='hello',JSON.stringify(result));
  assert.deepEqual(result.events,['ended']);
  assert.equal(result.calls.length,1);
  assert.equal(result.stops,1);
});

test('a 13s cooldown keeps the same delayed player and resumes on fresh audio',{timeout:65000},async t=>{
  const page=await fixture(t,false);
  await page.waitForFunction(()=>(stats.limitedAt&&stats.calls.length>stats.limitedAt)||!document.querySelector('.tubelens-speech-active'),null,{timeout:55000});
  const result=await page.evaluate(()=>({...stats,active:!!document.querySelector('.tubelens-speech-active'),
    buffer:!!document.querySelector('[data-tubelens-buffer]'),input:delay.inputTime()}));
  assert.ok(result.active&&result.buffer&&result.limitedAt>=3&&result.calls[result.limitedAt]-result.calls[result.limitedAt-1]>=12990,JSON.stringify(result));
  assert.ok(result.clock[0]>0&&result.clock.at(-1)>result.clock[0]+10);
  for(let i=1;i<result.clock.length;i++)assert.ok(result.clock[i]-result.clock[i-1]<1.6);
  assert.equal(result.stops,0);
  assert.equal(result.start,1);
  await page.waitForFunction(()=>delay.outputTime()>1,null,{timeout:13000});
  const before=await page.evaluate(()=>delay.outputTime());
  await page.waitForTimeout(1200);
  const after=await page.evaluate(()=>delay.outputTime());
  assert.ok(after-before>.5&&after-before<2);
});
