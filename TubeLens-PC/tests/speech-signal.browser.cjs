// SPDX-License-Identifier: GPL-3.0-only
'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');

test('delayed playback keeps a continuous tone across recording pause and resume',{timeout:62000},async()=>{
  const browser=await chromium.launch({executablePath:process.env.TL_BROWSER,headless:true,
    args:['--mute-audio','--host-resolver-rules=MAP * ~NOTFOUND']});
  try{
    const page=await browser.newPage();
    await page.route('http://localhost/tubelens-signal',route=>route.fulfill({contentType:'text/html',body:`
      <div id="movie_player"><video id="source" playsinline></video></div>
      <button id="fixture">Play test signal</button><button id="start">Start delay</button>
    `}));
    await page.goto('http://localhost/tubelens-signal');
    await page.context().setOffline(true);
    await page.addScriptTag({path:process.env.TL_BUFFER_SCRIPT||path.join(__dirname,'..','extension','speech-buffer.js')});

    await page.evaluate(async()=>{
      const video=document.querySelector('#source');
      const player=document.querySelector('#movie_player');
      const inputContext=new AudioContext({sampleRate:48000});
      const monitorContext=new AudioContext({sampleRate:48000});
      const frequency=997;
      const moduleUrl=URL.createObjectURL(new Blob([`
        class ToneMonitor extends AudioWorkletProcessor {
          constructor() {
            super();
            this.coefficient=2*Math.cos(2*Math.PI*${frequency}/sampleRate);
            this.previous=0;
            this.older=0;
            this.nearZero=0;
            this.longestQuiet=0;
            this.largestResidual=0;
            this.peak=0;
            this.sampleCount=0;
          }
          process(inputs) {
            const channel=inputs[0][0];
            for(let i=0;i<128;i++){
              const sample=channel?.[i]??0;
              // A sine wave obeys x[n] = 2 cos(w) x[n-1] - x[n-2].
              const residual=Math.abs(sample-this.coefficient*this.previous+this.older);
              this.largestResidual=Math.max(this.largestResidual,residual);
              this.older=this.previous;
              this.previous=sample;
              this.peak=Math.max(this.peak,Math.abs(sample));
              this.nearZero=Math.abs(sample)<0.012?this.nearZero+1:0;
              this.longestQuiet=Math.max(this.longestQuiet,this.nearZero);
              if(++this.sampleCount===4800){
                this.port.postMessage({quietMs:1000*this.longestQuiet/sampleRate,
                  residual:this.largestResidual,peak:this.peak});
                this.sampleCount=this.longestQuiet=this.largestResidual=this.peak=0;
              }
            }
            return true;
          }
        }
        registerProcessor('tone-monitor',ToneMonitor);
      `],{type:'text/javascript'}));
      await monitorContext.audioWorklet.addModule(moduleUrl);
      URL.revokeObjectURL(moduleUrl);
      const state=window.fixture={video,inputContext,windows:[],failures:[],seeks:[]};
      const attach=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(options){
        const root=attach.call(this,options);
        if(this.hasAttribute('data-tubelens-buffer'))state.outputRoot=root;
        return root;
      };
      document.querySelector('#fixture').onclick=async()=>{
        const canvas=document.createElement('canvas');
        canvas.width=320;
        canvas.height=180;
        const draw=canvas.getContext('2d');
        const stream=canvas.captureStream(25);
        setInterval(()=>{
          // Encode the capture clock in a corner, away from the moving bar.
          const level=Math.round(8*Math.min(30,state.session?.inputTime()||0));
          draw.fillStyle='rgb('+level+','+level+','+level+')';
          draw.fillRect(0,0,320,180);
          draw.fillStyle='#fee081';
          draw.fillRect(performance.now()/15%300,80,20,20);
        },40);
        const oscillator=inputContext.createOscillator();
        oscillator.frequency.value=frequency;
        const level=inputContext.createGain();
        level.gain.value=0.25;
        const destination=inputContext.createMediaStreamDestination();
        oscillator.connect(level).connect(destination);
        oscillator.start();
        stream.addTrack(destination.stream.getAudioTracks()[0]);
        video.srcObject=stream;
        await Promise.all([inputContext.resume(),monitorContext.resume(),video.play()]);
        state.ready=true;
      };
      document.querySelector('#start').onclick=()=>{
        state.session=tubeLensBuffer({video,player,stream:video.captureStream(),
          ready:()=>true,fail:reason=>state.failures.push(reason)});
        const output=state.outputRoot.querySelector('video');
        const view=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
        state.drifts=[];
        const check=(now,meta)=>{
          if(meta.mediaTime>0.5){
            view.drawImage(output,0,0,20,20,0,0,1,1);
            const stamp=view.getImageData(0,0,1,1).data[0]/8;
            state.drifts.push(stamp-meta.mediaTime);
          }
          output.requestVideoFrameCallback(check);
        };
        output.requestVideoFrameCallback(check);
        output.addEventListener('seeking',()=>state.seeks.push(output.currentTime));
        const monitor=new AudioWorkletNode(monitorContext,'tone-monitor');
        // Probe the delayed element's decoded PCM. The worklet's output is silent.
        monitorContext.createMediaElementSource(output).connect(monitor).connect(monitorContext.destination);
        monitor.port.onmessage=({data})=>state.windows.push({time:output.currentTime,...data});
      };
    });

    // Finish the same capability probe as hovering TL before generating
    // the timed signal. No fixed sleeps or software-only GPU flags.
    await page.evaluate(()=>globalThis.prepareTubeLensEncoder?.());
    await page.click('#fixture');
    await page.waitForFunction(()=>window.fixture.ready);
    await page.click('#start');
    await page.waitForFunction(()=>window.fixture.session.inputTime()>3);
    const splice=await page.evaluate(async()=>{
      const {video,inputContext,session}=window.fixture;
      video.pause();
      await inputContext.suspend();
      return session.inputTime();
    });
    await page.waitForTimeout(800);
    await page.evaluate(async()=>{
      const {video,inputContext}=window.fixture;
      await Promise.all([inputContext.resume(),video.play()]);
    });
    await page.waitForFunction(()=>window.fixture.session.outputTime()>20||window.fixture.failures.length,
      null,{timeout:51000});
    const report=await page.evaluate(boundary=>{
      const {windows,failures,seeks,session}=window.fixture;
      const signal=windows.filter(window=>window.time>=0.5&&window.time<=20);
      const spliceWindows=signal.filter(window=>Math.abs(window.time-boundary)<=0.5);
      const ranges=window.fixture.outputRoot.querySelector('video').buffered;
      const drift=window.fixture.drifts;
      const median=data=>data.sort((a,b)=>a-b)[Math.floor(data.length/2)];
      return {first:median(drift.slice(0,50)),last:median(drift.slice(-50)),ranges:Array.from({length:ranges.length},(_,i)=>[ranges.start(i),ranges.end(i)]),
        outputTime:session.outputTime(),failures,seeks,windows:signal.length,spliceWindows:spliceWindows.length,
        quiet:signal.filter(window=>window.quietMs>15),
        pops:signal.filter(window=>window.residual>0.12),
        weakest:Math.min(...signal.map(window=>window.peak))};
    },splice);
    console.log(JSON.stringify(report));
    assert.deepEqual(report.failures,[]);
    assert.ok(report.outputTime>=20);
    assert.ok(report.windows>=187&&report.spliceWindows>=8,'Expected PCM measurements through the pause boundary');
    assert.deepEqual(report.seeks,[]);
    assert.ok(Math.abs(report.first)<0.25 && Math.abs(report.last)<0.25,
      'Video frames must stay on the capture clock through pause and buffer eviction');
    assert.deepEqual(report.quiet,[],'Delayed audio contains a silence longer than 15 ms');
    assert.deepEqual(report.pops,[],'Delayed audio contains a waveform discontinuity');
    assert.ok(report.weakest>0.08,'The tone must remain audible through the measurement');
  }finally{await browser.close();}
});
