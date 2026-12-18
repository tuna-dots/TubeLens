// SPDX-License-Identifier: GPL-3.0-only
'use strict';

// Chromium can block delivery of the first recorded frames while it discovers
// hardware encoders, even if VP8 ultimately uses software. Query once on user
// intent, without starting a capture, changing codecs or requiring hardware VP8.
let tubeLensEncoderProbe;
function prepareTubeLensEncoder(){
  if(!tubeLensEncoderProbe){
    tubeLensEncoderProbe=(async()=>{
      try{
        await globalThis.VideoEncoder?.isConfigSupported({
          codec:'vp8',width:1280,height:720,bitrate:2000000,framerate:30,
          hardwareAcceleration:'prefer-hardware'
        });
      }catch{} // Optional on browsers without WebCodecs or this configuration.
    })();
  }
  return tubeLensEncoderProbe;
}

// A single capture feeds both speech recognition and this in-memory WebM player.
function tubeLensBuffer({video,player,stream,ready,fail,seekPast}){
  const mime='video/webm;codecs=vp8,opus';
  if(!globalThis.MediaSource?.isTypeSupported(mime)||!globalThis.MediaRecorder?.isTypeSupported(mime)||
     !stream.getVideoTracks().some(track=>track.readyState==='live')||
     !stream.getAudioTracks().some(track=>track.readyState==='live')||
     player.querySelector('[data-tubelens-buffer]'))throw Error('buffer');

  // Keep the encoder and timeline stable across adaptive resolution changes.
  // Only scale up for larger inputs. Bound the delayed copy's memory use.
  const captureSize=stream.getVideoTracks()[0].getSettings?.()||{};
  const pixels=(captureSize.width||video.videoWidth)*(captureSize.height||video.videoHeight);
  const videoBitsPerSecond=Math.round(Math.max(1350000,Math.min(4800000,(pixels||0)*2.4)));
  const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond,audioBitsPerSecond:192000,
    videoKeyFrameIntervalDuration:240});
  const media=new MediaSource();
  const box=document.createElement('div');
  const output=document.createElement('video');
  const preview=document.createElement('canvas');
  const events=new AbortController();
  const options={signal:events.signal};
  const url=URL.createObjectURL(media);
  const queue=[];
  const rewindLimit=20;
  const route=()=>location.pathname+'?v='+(new URLSearchParams(location.search).get('v')||'');
  const initialRoute=route();
  const initialSource=video.currentSrc;
  let sourceBuffer,poll,queuedBytes=0,reading=false,closed=false,started=false,ending=false,stopped=false;
  let inputElapsed=0,inputStarted=null,stalledAt=0,prerollProgressAt=0,prerollProgress=0;
  let stalledPosition=-1,recoveredAt=-1,pauseRecoveredAt=-1;
  let sourcePauses=0,outputPauses=0;
  let rewind=0;
  let restoringSource=false;
  let userMuted=video.muted;
  const opacity=video.style.getPropertyValue('opacity');
  const opacityPriority=video.style.getPropertyPriority('opacity');
  const inputTime=()=>inputElapsed+(inputStarted===null?0:(performance.now()-inputStarted)/1000);
  const outputTime=()=>started&&!closed?output.currentTime:-1;

  function close(){
    if(closed)return;
    closed=true;
    events.abort();
    clearInterval(poll);
    if(recorder.state!=='inactive')try{recorder.stop();}catch{}
    queue.length=0;
    queuedBytes=0;
    output.pause();
    output.removeAttribute('src');
    output.load();
    URL.revokeObjectURL(url);
    box.remove();
    video.style.setProperty('opacity',opacity,opacityPriority);
    video.muted=userMuted;
  }

  function stop(reason){
    if(closed)return;
    close();
    fail(reason);
  }

  function freezeClock(){
    inputElapsed=inputTime();
    inputStarted=null;
  }

  function mirrorVolume(){
    if(output.volume!==video.volume)output.volume=video.volume;
    if(output.muted!==userMuted)output.muted=userMuted;
    if(!video.muted)video.muted=true;
  }

  function play(){
    if(!output.paused)return;
    const pauses=outputPauses;
    output.play().catch(error=>{
      // The source may have resumed by the time a pause rejects this play.
      if(!closed&&(error.name!=='AbortError'||pauses===outputPauses))stop('buffer');
    });
  }

  async function append(){
    if(closed||reading||!sourceBuffer||sourceBuffer.updating||media.readyState!=='open')return;
    try{
      const cutoff=output.currentTime-rewindLimit;
      if(cutoff>0&&sourceBuffer.buffered.length&&sourceBuffer.buffered.start(0)<cutoff-4){
        sourceBuffer.remove(0,cutoff);
      }else if(queue.length){
        reading=true;
        const blob=queue.shift();
        const bytes=await blob.arrayBuffer();
        reading=false;
        if(closed)return;
        queuedBytes-=blob.size;
        sourceBuffer.appendBuffer(bytes);
      }else if(stopped){
        if(!sourceBuffer.buffered.length)return stop('ended');
        media.endOfStream();
      }
    }catch{stop('buffer');}
  }

  function finish(){
    if(closed||ending)return;
    ending=true;
    prerollProgressAt=performance.now();
    freezeClock();
    if(recorder.state!=='inactive'){
      try{recorder.stop();}catch{return stop('buffer');}
    }
    if(started&&output.paused)play();
  }

  function update(){
    if(closed)return;
    const now=performance.now();
    const paused=!ending&&video.paused;
    if(!sourceBuffer){
      if(!paused&&now-prerollProgressAt>5000)stop('buffer');
      return;
    }
    try{
      const ranges=sourceBuffer.buffered;
      const lead=ranges.length?ranges.end(ranges.length-1)-output.currentTime:0;
      // Both clocks advance after a rewind. Its extra lead persists until a forward seek.
      if(lead>30+Math.max(0,rewind))return stop('buffer');
      if(!started){
        if(paused)return;
        if(lead>prerollProgress){prerollProgress=lead;prerollProgressAt=now;}
        // Wait only at startup. A slow second recognition may need more than
        // 18 s, but keep headroom under the memory/lag ceiling.
        // WebM can expose a separate range for each recording cluster. Count
        // the actual buffered duration without counting timestamp holes.
        let bufferedSeconds=0;
        for(let i=0;i<ranges.length;i++){
          bufferedSeconds+=Math.max(0,ranges.end(i)-Math.max(output.currentTime,ranges.start(i)));
        }
        if(output.readyState>=2&&((ending&&stopped&&!reading&&!queue.length)||lead>=26||bufferedSeconds>=10&&ready())){
          started=true;
          play();
        }else if(now-prerollProgressAt>24000||lead<1&&inputTime()>24){
          return stop('buffer');
        }
      }else if(!paused){
        if(!output.ended&&(output.readyState<3||output.paused)){
          const position=output.currentTime;
          if(ending&&media.readyState==='ended'&&lead<=0.125)return stop('ended');
          if(!stalledAt||Math.abs(position-stalledPosition)>.002){
            stalledAt=now;stalledPosition=position;
          }
          if(now-stalledAt>12000)return stop('buffer');
          if(output.paused){
            if(Math.abs(position-pauseRecoveredAt)>.002){
              pauseRecoveredAt=position;
              play();
            }
            return;
          }
          // Low readyState on its own is not a stall. Never jump over audio
          // that is still playing or seek while the decoder is already seeking.
          if(output.seeking||now-stalledAt<700||Math.abs(position-recoveredAt)<.015)return;
          for(let i=0;i<ranges.length;i++){
            const next=ranges.start(i);
            if(position>=next&&ranges.end(i)-position>.03){
              // Re-prime a stalled decoder at its current frame, without
              // skipping forward through an intact buffered range.
              if(now-stalledAt>=1600){
                recoveredAt=position;
                output.currentTime=position;
              }
              return;
            }
            if(next>position&&next-position<=1.5&&ranges.end(i)-next>.05){
              recoveredAt=next+.002;
              output.currentTime=recoveredAt;
              return;
            }
          }
        }else stalledAt=0;
      }
    }catch{stop('buffer');}
  }

  function onPause(){
    sourcePauses++;
    if(video.ended)return finish();
    if(ending||!video.paused)return;
    outputPauses++;
    output.pause();
    prerollProgressAt=performance.now();
    stalledAt=0;
    freezeClock();
    if(recorder.state==='recording')try{recorder.pause();}catch{stop('buffer');}
  }

  function onPlay(){
    // The owner distinguishes a native loop from a new video. Keep playing
    // the captured tail while it parks the source at the start of a loop.
    if(ending||video.paused||restoringSource)return;
    if(recorder.state==='paused'){
      try{recorder.resume();}catch{return stop('buffer');}
      inputStarted=performance.now();
    }
    prerollProgressAt=performance.now();
    pauseRecoveredAt=-1;
    if(started)play();
  }

  recorder.addEventListener('dataavailable',event=>{
    if(closed||!event.data.size)return;
    queuedBytes+=event.data.size;
    if(queuedBytes>16*1024*1024||queue.length>=96)return stop('buffer');
    queue.push(event.data);
    void append();
  },options);
  recorder.addEventListener('stop',()=>{
    if(!ending&&!video.ended)return stop('buffer');
    stopped=true;
    if(!ending)finish();
    void append();
  },options);
  recorder.addEventListener('error',()=>stop('buffer'),options);
  media.addEventListener('sourceopen',()=>{
    try{
      sourceBuffer=media.addSourceBuffer(mime);
      // MediaRecorder can leave timestamp holes across pause/resume. Keep
      // its single WebM stream contiguous on the pause-free subtitle clock.
      try{sourceBuffer.mode='sequence';}catch{/* Retain native timestamps if unsupported. */}
      sourceBuffer.addEventListener('updateend',()=>{void append();},options);
      sourceBuffer.addEventListener('error',()=>stop('buffer'),options);
      void append();
    }catch{stop('buffer');}
  },{...options,once:true});
  media.addEventListener('sourceclose',()=>stop('buffer'),options);
  output.addEventListener('error',()=>stop('buffer'),options);
  output.addEventListener('ended',()=>stop('ended'),options);
  video.addEventListener('pause',onPause,options);
  video.addEventListener('play',onPlay,options);
  video.addEventListener('volumechange',()=>{
    if(!video.muted)userMuted=false;
    mirrorVolume();
  },options);
  // The source must stay muted while recording. Route the player mute controls to the copy.
  function toggleMute(event){
    if(!event.isTrusted)return;
    event.preventDefault();
    event.stopImmediatePropagation();
    userMuted=!userMuted;
    mirrorVolume();
  }
  player.addEventListener('click',event=>{
    if(event.target.closest?.('.ytp-mute-button'))toggleMute(event);
  },{...options,capture:true});
  function canSeek(){
    return started&&!closed&&!ending&&!video.ended&&route()===initialRoute&&
      video.currentSrc===initialSource&&!player.closest('.ad-showing,.ad-interrupting');
  }

  function seekTo(position,{partial=false}={}){
    if(!canSeek()||!Number.isFinite(position))return false;
    const current=output.currentTime;
    const ranges=output.buffered;
    let destination=Math.max(0,position);
    if(destination>current){
      // Preserve existing delay for a stream with no DVR. A recording can
      // spend at most ten seconds of surplus, leaving twelve seconds ahead.
      // WebM can expose a separate TimeRange for each cluster. Deduct
      // gaps from the available lead instead of assuming one continuous range.
      let available=0;
      for(let i=0;i<ranges.length;i++){
        available+=Math.max(0,ranges.end(i)-Math.max(current,ranges.start(i)));
      }
      const reserve=Number.isFinite(video.duration)&&video.seekable?.length?12:Infinity;
      const undo=Math.max(0,rewind);
      const headroom=Math.max(0,available-undo-reserve);
      const forward=undo+Math.min(headroom,Math.max(0,10+Math.min(0,rewind)));
      if(destination>current+forward+.001){
        // A rewind landing just after a WebM hole can be slightly
        // shorter than the matching forward key. Return to the same head.
        if(!partial&&(!undo||destination-current-forward>.4))return false;
        destination=current+forward;
      }
    }
    // At cluster boundaries prefer the adjacent decodable frame to a
    // native seek on the (ahead-of-playback) source video.
    let closest, distance=Infinity;
    for(let i=0;i<ranges.length;i++){
      const start=ranges.start(i),end=ranges.end(i);
      if(end-start<.02)continue;
      const frame=Math.max(start+.002,Math.min(destination,end-.015));
      const gap=Math.abs(frame-destination);
      if(gap<distance){closest=frame;distance=gap;}
      if(!gap)break;
    }
    if(distance>.38||Math.abs(destination-current)<.1)return false;
    const extra=rewind+current-closest;
    if(extra>rewindLimit+.02)return false;
    output.currentTime=closest;
    rewind=extra;
    stalledAt=0;
    recoveredAt=pauseRecoveredAt=-1;
    return true;
  }

  function pauseSourceCapture(){
    restoringSource=true;
    freezeClock();
    if(recorder.state==='recording')try{recorder.pause();}catch{stop('buffer');}
  }

  function resumeSourceCapture(){
    restoringSource=false;
    onPlay();
  }

  function seekBuffered(delta){
    if(!canSeek()||video.seeking)return false;
    const position=output.currentTime+delta;
    const dvr=Number.isFinite(video.duration)&&video.seekable?.length;
    if(seekTo(position,{partial:!!dvr}))return true;
    if(delta<0&&seekPast?.(position))return true;
    // A forward key that exceeds the reserve must never fall through to a
    // seek relative to the hidden capture head on an ordinary recording.
    return delta>0&&!!dvr;
  }
  window.addEventListener('keydown',event=>{
    if(!event.isTrusted||event.defaultPrevented||event.isComposing||
       (event.keyCode===229&&!['KeyJ','KeyL'].includes(event.code))||
       event.ctrlKey||event.altKey||event.metaKey||!player.isConnected||!player.contains(video)||
       (!player.contains(event.target)&&event.target!==document.body&&event.target!==document.documentElement)||
       event.target.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="menu"],[role="menuitem"],[role="dialog"],[role="slider"]:not(.ytp-progress-bar)'))return;
    const key=event.key.toLowerCase();
    if(key==='m'&&!event.repeat)toggleMute(event);
    if(event.shiftKey)return;
    const seconds={arrowleft:-5,arrowright:5,j:-10,l:10}[key] ??
      (event.code==='KeyJ'?-10:event.code==='KeyL'?10:undefined);
    if(!seconds||!seekBuffered(seconds))return;
    event.preventDefault();
    event.stopImmediatePropagation();
  },{...options,capture:true});

  try{
    box.dataset.tubelensBuffer='';
    box.style.cssText='position:absolute;inset:0;z-index:1;display:block;pointer-events:none;background:black';
    output.style.cssText='display:block;width:100%;height:100%;object-fit:contain';
    output.playsInline=true;
    output.disablePictureInPicture=true;
    const root=box.attachShadow({mode:'closed'});
    root.append(output);
    // Preserve the selected frame locally until the delayed copy actually plays.
    // Never read the canvas back or submit a frame with a speech request.
    box.style.visibility='hidden';
    function cover(){
      if(closed||started||preview.isConnected||video.readyState<2||!video.videoWidth||!video.videoHeight)return;
      try{
        const scale=Math.min(1,1280/Math.max(video.videoWidth,video.videoHeight));
        preview.width=Math.max(1,Math.round(video.videoWidth*scale));
        preview.height=Math.max(1,Math.round(video.videoHeight*scale));
        preview.getContext('2d').drawImage(video,0,0,preview.width,preview.height);
        preview.style.cssText='position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:black';
        root.append(preview);
        box.style.visibility='visible';
        video.style.setProperty('opacity','0','important');
      }catch{}
    }
    output.addEventListener('playing',()=>{
      preview.remove();
      box.style.visibility='visible';
      video.style.setProperty('opacity','0','important');
    },{...options,once:true});
    player.append(box);
    cover();
    video.addEventListener('playing',cover,{...options,once:true});
    mirrorVolume();
    output.src=url;
    // Frequent keyframes keep the two tracks decodable after a gap.
    // Append in larger chunks to avoid a burst of partial WebM clusters.
    recorder.start(1000);
    inputStarted=prerollProgressAt=performance.now();
    // Capture needs a running source. Resume only on this explicit start,
    // never on a subsequent pause or at the end of a video.
    if(video.ended)throw Error('buffer');
    if(video.paused){
      const pauses=sourcePauses;
      video.play().catch(error=>{
        if(!closed&&!ending&&video.paused&&(error.name!=='AbortError'||pauses===sourcePauses))stop('buffer');
      });
    }
    poll=setInterval(update,80);
    return {inputTime,outputTime,close,finish,seekTo,pauseSourceCapture,resumeSourceCapture};
  }catch(error){
    close();
    throw error;
  }
}
