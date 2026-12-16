// SPDX-License-Identifier: GPL-3.0-only
'use strict';

// Keep the original YouTube player as the presentation clock. A silent decoder
// reads ahead using only audio data already buffered by this page.
globalThis.TLAudioAhead=(()=>{
  function open({video,context,ready,valid,notify,live,delayChat,chatDelay,players,onFallback,onTail}){
    if(video.mediaKeys||video.playbackRate!==1||!video.currentSrc.startsWith('blob:'))return null;
    let api,url,decoder,input,timer,chat,closed=false,waiting=true,held=false,started=false;
    let initial=video.currentTime,position=initial,progress=performance.now(),elapsed=0,checkAt=progress,finished=false;
    const events=new AbortController(),opts={signal:events.signal};
    const savedSrc=video.currentSrc;
    function stop(restore=true){
      if(closed)return;
      closed=true;clearInterval(timer);events.abort();chat?.stop();players.delete(video);
      try{input?.disconnect();}catch{}
      if(decoder){decoder.pause();decoder.removeAttribute('src');decoder.load();}
      try{if(url)api.close(url);}catch{}
      if(restore&&waiting&&!held&&video.paused&&video.currentSrc===savedSrc&&!video.ended&&!video.seeking)
        video.play().catch(()=>{});
    }
    function fallback(){
      if(closed)return;
      const same=valid()&&video.currentSrc===savedSrc&&!video.seeking;
      stop(same);
      if(same)onFallback();
    }
    function run(){
      if(held||closed||finished||!started||!decoder.paused||decoder.ended)return;
      decoder.play().catch(e=>{if(e.name!=='AbortError'&&!closed&&!held)fallback();});
    }
    function release(){
      if(!waiting||held||closed)return;
      waiting=false;
      if(video.paused)video.play().catch(e=>{if(!closed&&e.name!=='AbortError')held=true;});
    }
    function update(){
      if(closed)return;
      if(!valid()||video.currentSrc!==savedSrc||video.seeking||video.mediaKeys){stop(false);return;}
      if(video.ended){stop(false);return;}
      const now=performance.now(),dt=Math.min(1000,now-checkAt);checkAt=now;
      if(held||!waiting&&(video.paused||video.readyState<2)){
        if(!decoder.paused)decoder.pause();
        progress=now;return;
      }
      elapsed+=dt;
      if(!started){
        const ranges=decoder.buffered;
        for(let i=0;i<ranges.length;i++){
          if(ranges.start(i)>initial+.15||ranges.end(i)<=initial+.1)continue;
          decoder.currentTime=Math.max(initial,ranges.start(i)+.001);
          started=true;progress=now;run();break;
        }
        if(!started&&elapsed>4500)fallback();
        return;
      }
      const t=decoder.currentTime,lead=t-video.currentTime;
      if(t>position+.01){position=t;progress=now;}
      const tail=!live&&Number.isFinite(video.duration)&&t>=video.duration-.3;
      if(tail&&!finished){
        finished=true;decoder.pause();
        // Submit a partial last clip before the original player reaches the end.
        onTail?.();
      }
      if(waiting){
        notify(Math.max(0,Math.floor(lead)));
        if(tail||lead>=17||lead>=10&&ready()||elapsed>=18500||lead>1&&now-progress>1600)release();
      }
      if(finished)return;
      if(now-progress>5000||lead<-.6||video.playbackRate!==1)return fallback();
      if(lead>18){decoder.pause();progress=now;}
      else run();
      chat?.update(now);
    }
    try{
      api=window.wrappedJSObject?.__tlDelayedAudio;
      if(!api)return null;
      url=api.open(video);
      if(typeof url!=='string'||!url.startsWith('blob:'+location.origin+'/'))return null;
      decoder=document.createElement('audio');
      decoder.preload='auto';
      // This source only feeds the analysis node. There is no audible connection.
      input=context.createMediaElementSource(decoder);
      decoder.src=url;
      decoder.addEventListener('error',fallback,opts);
      video.pause();
      video.addEventListener('play',()=>{if(!video.paused){held=false;waiting=false;}},opts);
      video.addEventListener('seeking',()=>stop(false),opts);
      video.addEventListener('emptied',()=>stop(false),opts);
      window.addEventListener('pagehide',()=>stop(false),opts);
      // A replay already follows the original player's clock.
      if(live&&delayChat)chat=chatDelay(()=>decoder.currentTime,()=>waiting?-Infinity:video.currentTime);
      const handle={
        decoder,input,time:()=>video.currentTime,stop,
        heldChat:doc=>chat?.pending(doc),isChatHeld:row=>chat?.isHeld(row),
        get active(){return !closed;},get waiting(){return waiting&&!closed;},
        get muted(){return video.muted;},setMuted(x){video.muted=!!x;},
        get paused(){return waiting?held:video.paused;},
        pause(){held=true;decoder.pause();video.pause();},
        play(){held=false;progress=performance.now();run();return waiting?Promise.resolve():video.play();}
      };
      players.set(video,handle);timer=setInterval(update,100);
      return handle;
    }catch{stop(false);return null;}
  }
  return {open};
})();
