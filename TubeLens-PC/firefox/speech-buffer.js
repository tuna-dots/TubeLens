// SPDX-License-Identifier: GPL-3.0-only
'use strict';

// A single capture feeds both speech recognition and this in-memory WebM player.
function tubeLensBuffer({video,player,stream,ready,fail}){
  const mime='video/webm;codecs=vp8,opus';
  if(!globalThis.MediaSource?.isTypeSupported(mime)||!globalThis.MediaRecorder?.isTypeSupported(mime)||
     !stream.getVideoTracks().some(track=>track.readyState==='live')||
     !stream.getAudioTracks().some(track=>track.readyState==='live')||
     player.querySelector('[data-tubelens-buffer]'))throw Error('buffer');

  const recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:1350000,audioBitsPerSecond:96000,
    videoKeyFrameIntervalDuration:800});
  const media=new MediaSource();
  const box=document.createElement('div');
  const output=document.createElement('video');
  const events=new AbortController();
  const options={signal:events.signal};
  const url=URL.createObjectURL(media);
  const queue=[];
  let sourceBuffer,poll,queuedBytes=0,reading=false,closed=false,started=false,ending=false,stopped=false;
  let inputElapsed=0,inputStarted=null,stalledAt=0,prerollProgressAt=0,prerollProgress=0;
  let resyncPosition=-1,resyncCount=0;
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
    output.volume=video.volume;
    output.muted=userMuted;
    video.muted=true;
  }

  function play(){
    const playback=output.play();
    playback.catch(error=>{
      // A pause may interrupt a play request before Chromium has rendered a frame.
      if(!closed&&!(error.name==='AbortError'&&!ending&&video.paused))stop('buffer');
    });
  }

  async function append(){
    if(closed||reading||!sourceBuffer||sourceBuffer.updating||media.readyState!=='open')return;
    try{
      const cutoff=output.currentTime-8;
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
    freezeClock();
    if(recorder.state!=='inactive'){
      try{recorder.stop();}catch{return stop('buffer');}
    }
    if(started&&output.paused)play();
  }

  function update(){
    if(closed)return;
    const now=performance.now();
    if(!sourceBuffer){
      if(now-prerollProgressAt>5000)stop('buffer');
      return;
    }
    try{
      const ranges=sourceBuffer.buffered;
      const lead=ranges.length?ranges.end(ranges.length-1)-output.currentTime:0;
      if(lead>30)return stop('buffer');
      if(!started){
        if(!ending&&video.paused){prerollProgressAt=now;return;}
        if(lead>prerollProgress){prerollProgress=lead;prerollProgressAt=now;}
        if(output.readyState>=2&&((ending&&stopped&&!reading&&!queue.length)||lead>=18||lead>=10&&ready())){
          started=true;
          play();
        }else if(now-prerollProgressAt>24000||lead<1&&inputTime()>24){
          return stop('buffer');
        }
      }else if(ending||!video.paused){
        if(output.readyState<3&&!output.ended){
          const position=output.currentTime;
          // A recorder resume can leave a small gap between WebM clusters.
          // Chrome's MSE player may otherwise wait at the edge of the first range forever.
          for(let index=0;index<ranges.length;index++){
            const next=ranges.start(index);
            const gap=next-position;
            if(gap>0&&gap<=1.5){
              output.currentTime=Math.min(next+0.025,ranges.end(index));
              stalledAt=0;
              return;
            }
            // Chromium can also lose decoder position while still reporting a buffered range.
            if(position>=next&&ranges.end(index)-position>0.25&&stalledAt&&now-stalledAt>600){
              if(position-resyncPosition>2)resyncCount=0;
              if(resyncCount<2){
                resyncCount++;
                resyncPosition=position+0.25;
                output.currentTime=resyncPosition;
                stalledAt=now;
                return;
              }
            }
          }
          if(ending&&media.readyState==='ended'&&lead<=0.125)return stop('ended');
          if(!stalledAt)stalledAt=now;
          if(now-stalledAt>12000)return stop('buffer');
        }else stalledAt=0;
      }
    }catch{stop('buffer');}
  }

  function onPause(){
    if(video.ended)return finish();
    if(ending)return;
    output.pause();
    stalledAt=0;
    freezeClock();
    if(recorder.state==='recording')try{recorder.pause();}catch{stop('buffer');}
  }

  function onPlay(){
    if(ending)return stop('buffer');
    if(recorder.state==='paused'){
      try{recorder.resume();}catch{return stop('buffer');}
      inputStarted=performance.now();
    }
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
  document.addEventListener('keydown',event=>{
    if(event.key.toLowerCase()==='m'&&!event.repeat&&!event.ctrlKey&&!event.altKey&&!event.metaKey&&
       (player.contains(event.target)||event.target===document.body)&&
       !event.target.closest?.('input,textarea,[contenteditable="true"]'))toggleMute(event);
  },{...options,capture:true});

  try{
    box.dataset.tubelensBuffer='';
    box.style.cssText='position:absolute;inset:0;z-index:1;display:block;pointer-events:none;background:black';
    output.style.cssText='display:block;width:100%;height:100%;object-fit:contain';
    output.playsInline=true;
    output.disablePictureInPicture=true;
    box.attachShadow({mode:'closed'}).append(output);
    player.append(box);
    video.style.setProperty('opacity','0','important');
    mirrorVolume();
    output.src=url;
    recorder.start(300);
    inputStarted=prerollProgressAt=performance.now();
    if(video.paused)onPause();
    poll=setInterval(update,80);
    return {inputTime,outputTime,close,finish};
  }catch(error){
    close();
    throw error;
  }
}
