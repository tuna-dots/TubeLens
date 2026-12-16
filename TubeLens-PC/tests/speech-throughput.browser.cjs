// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');

// Drive the actual capture scheduler with a deterministic 128ms audio clock.
// Each synthetic packet carries continuous speech. No live API or native host.
for(const jitter of ['slow','uneven','surge','heavy','stall'])test('delayed Astra keeps continuous speech covered with '+jitter+' recognition',async t=>{
  const browser=await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true,
    args:['--mute-audio','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
  t.after(()=>browser.close());
  const p=await browser.newPage({offline:true});
  await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:
    '<div id="movie_player" style="position:relative;width:800px;height:450px"><video></video></div>'}));
  await p.goto('https://www.youtube.com/watch?v=fixture');
  await p.addScriptTag({path:path.join(__dirname,'..','extension','speech-capture.js')});
  await p.evaluate(jitter=>{
    const video=document.querySelector('video');
    const dest=new AudioContext().createMediaStreamDestination();
    video.captureStream=()=>dest.stream.clone();
    window.confirm=()=>true;
    const step=.128;
    let lost=0,clock=0,output=-1,pulse,processor,ready,launch,maxPending=0,maxRecognizing=0,missing=0,wrong=0,seconds=0;
    const jobs=[],packets=[];
    Object.defineProperties(video,{paused:{value:false},currentTime:{get:()=>clock},duration:{value:600}});
    performance.now=()=>clock*1000;
    window.setInterval=fn=>{pulse=fn;return 1;};
    window.tubeLensBuffer=opts=>{
      ready=opts.ready;
      return {outputTime:()=>output,inputTime:()=>clock+lost,close(){}};
    };
    window.MediaStreamTrackProcessor=undefined;
    window.AudioContext=class {
      createMediaStreamSource(){return {connect(){},disconnect(){}};}
      createScriptProcessor(){return processor={connect(){},disconnect(){}};}
      async resume(){}
      async close(){}
    };
    const speech=tubeLensSpeech({contextAlive:()=>true,clientLanguage:()=> 'en',page:()=>({id:'fixture'}),
      sendToHost:async()=>({ok:true}),requestTranslation:m=>new Promise(resolve=>{
        const duration=atob(m.audio).length/32000;
        const n=packets.length;
        const start=seconds;
        seconds+=duration;
        packets.push({duration,start});
        // A quick warm-up must not set the entire replay's delay budget.
        const recognition=jitter==='surge'?(n<3?1:10):jitter==='heavy'?12:jitter==='uneven'?(n%2?2:12):10;
        jobs.push({m,n,resolve,recognized:false,asr:clock+recognition,done:clock+recognition+3});
        maxPending=Math.max(maxPending,jobs.length);
        maxRecognizing=Math.max(maxRecognizing,jobs.filter(j=>!j.recognized).length);
      })});
    speech.sync({speech:{provider:'api',model:'gpt-6.3-astra'},textRoute:{provider:'chatgpt',model:'test'},
      voiceMode:'quality',target:'ko',delayVideo:true,consent:true},'fixture');
    window.simulate=async()=>{
      const samples=new Float32Array(2048).fill(.25);
      for(let i=1;i<=1407;i++){
        if(jitter==='stall'&&i===109){
          video.dispatchEvent(new Event('waiting'));
          lost=4;
          video.dispatchEvent(new Event('playing'));
        }
        clock=i*step;
        processor.onaudioprocess({playbackTime:clock+lost,inputBuffer:{getChannelData:()=>samples}});
        for(const job of [...jobs]){
          if(!job.recognized&&clock>=job.asr){job.recognized=true;speech.recognized(job.m);}
          if(clock<job.done)continue;
          jobs.splice(jobs.indexOf(job),1);
          const duration=packets[job.n].duration;
          job.resolve({ok:true,translations:['part'+job.n],segments:[{speaker:'A',start:0,end:duration}]});
          await Promise.resolve();
        }
        if(!launch&&(ready()||clock>=26))launch=clock;
        if(!launch)continue;
        output=clock-launch+.001;
        if(jitter==='stall'&&clock>=120&&clock<135)output-=10;
        pulse();
        const expected=packets.findIndex(x=>x.start<=output&&output<x.start+x.duration);
        const row=document.querySelector('.tubelens-speech-row span');
        if(!row)missing++;
        else if(row.textContent!=='part'+expected)wrong++;
      }
      const title=document.querySelector('.tubelens-speech-toggle').title;
      speech.dispose();
      return {maxPending,maxRecognizing,seconds,launch,missingSeconds:missing*step,wrong,requests:packets.length,title};
    };
  },jitter);
  await p.click('.tubelens-speech-toggle');
  await p.waitForSelector('.tubelens-speech-active');
  const report=await p.evaluate(()=>simulate());
  console.log(JSON.stringify(report));
  assert.equal(report.missingSeconds,0);
  assert.equal(report.wrong,0);
  assert.equal(report.maxPending,2);
  assert.equal(report.maxRecognizing,2);
  assert.match(report.title,/Late lines 0\nSkipped clips 0/);
  assert.ok(report.seconds<=181&&report.seconds>=170);
  assert.ok(report.requests<=27);
});
