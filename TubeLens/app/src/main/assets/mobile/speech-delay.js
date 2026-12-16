// SPDX-License-Identifier: GPL-3.0-only
'use strict';

globalThis.TLMobileDelay=(()=>{
  const players=new WeakMap();
  const frameInterval=84,maxFrames=240,maxFrameBytes=12*1024*1024;
  const rows='yt-live-chat-text-message-renderer,yt-live-chat-paid-message-renderer,'+
    'yt-live-chat-paid-sticker-renderer,yt-live-chat-membership-item-renderer,'+
    'yt-live-chat-sponsorships-gift-purchase-announcement-renderer,'+
    'yt-live-chat-sponsorships-gift-redemption-announcement-renderer';
  const chatFrame='ytd-live-chat-frame iframe,#chat-container iframe,iframe#chatframe';

  function chatDelay(inputTime,outputTime,acceptReplay=false){
    const held=new Map();
    let seen=new WeakMap(),root=null,observer,nextScan=0;
    const wakeTranslation=()=>{if(typeof TubeLensTranslate!=='undefined')TubeLensTranslate.chatRowsChanged();};
    const identity=row=>[row.id,row.getAttribute('data-message-id'),
      row.querySelector('#author-name')?.textContent,row.querySelector('#message')?.textContent].join('\0');

    function release(row,entry){
      held.delete(row);
      try{
        if(row.style.getPropertyValue('display')==='none'&&row.style.getPropertyPriority('display')==='important')
          row.style.setProperty('display',entry.display,entry.priority);
      }catch{}
    }

    function stop(){
      observer?.disconnect();
      observer=root=null;
      const hadRows=held.size>0;
      for(const [row,entry] of held)release(row,entry);
      seen=new WeakMap();
      if(hadRows)wakeTranslation();
    }

    function updateRows(records){
      const changed=new Set();
      for(const record of records){
        const target=record.target.nodeType===1?record.target:record.target.parentElement;
        if(target?.closest('.tubelens-result'))continue;
        const ancestor=target?.closest(rows);
        if(ancestor)changed.add(ancestor);
        for(const node of record.addedNodes){
          if(node.nodeType!==1)continue;
          if(node.matches(rows))changed.add(node);
          for(const row of node.querySelectorAll(rows))changed.add(row);
        }
      }
      const input=inputTime(),output=outputTime();
      let heldChanged=false;
      for(const row of changed){
        if(!row.isConnected||row.ownerDocument!==root)continue;
        const key=identity(row);
        if(seen.get(row)===key||(seen.has(row)&&(row.hasAttribute('is-deleted')||row.hasAttribute('deleted'))))continue;
        seen.set(row,key);
        if(input<=output)continue;
        const entry=held.get(row)||{display:row.style.getPropertyValue('display'),priority:row.style.getPropertyPriority('display')};
        entry.due=input;
        held.delete(row);
        held.set(row,entry);
        row.style.setProperty('display','none','important');
        heldChanged=true;
      }
      if(heldChanged)wakeTranslation();
    }

    function update(now){
      if(now>=nextScan){
        nextScan=now+750;
        let doc=null;
        try{
          const frame=document.querySelector(chatFrame)?.contentDocument;
          const path=frame?.location.pathname;
          if(frame?.location.origin===location.origin&&
             (/^\/live_chat\/?$/.test(path)||acceptReplay&&/^\/live_chat_replay\/?$/.test(path)))doc=frame;
        }catch{}
        if(doc!==root){
          stop();
          if(doc){
            root=doc;
            // Keep existing rows visible when opening or replacing a chat frame.
            for(const row of doc.querySelectorAll(rows))seen.set(row,identity(row));
            observer=new MutationObserver(updateRows);
            observer.observe(doc,{subtree:true,childList:true,characterData:true,attributes:true,
              attributeFilter:['id','data-message-id','is-deleted','deleted']});
          }
        }
      }
      const output=outputTime();
      let released=false;
      for(const [row,entry] of held){
        if(entry.due>output&&row.isConnected&&row.ownerDocument===root)continue;
        release(row,entry);
        released=true;
      }
      if(released)wakeTranslation();
    }
    function pending(doc){
      if(doc!==root)return [];
      const result=[];
      const output=outputTime();
      let inspected=0;
      for(const [row,entry] of held){
        if(++inspected>32)break;
        if(entry.due>output&&entry.display!=='none'&&row.isConnected&&row.ownerDocument===doc)result.push(row);
      }
      return result;
    }
    return {update,stop,pending,isHeld:row=>held.has(row)};
  }

  // Gecko's 2D drawImage can return an empty surface for hardware-decoded frames.
  // Render the video texture at the bounded output size before reading it back.
  function videoTexture(canvas,video){
    const gl=canvas.getContext('webgl',{alpha:false,antialias:false,depth:false,preserveDrawingBuffer:true});
    if(!gl)throw Error('WebGL unavailable');
    const release=()=>gl.getExtension('WEBGL_lose_context')?.loseContext();
    try{
      const program=gl.createProgram();
      for(const [type,source] of [
        [gl.VERTEX_SHADER,'attribute vec2 p; varying vec2 uv; void main(){gl_Position=vec4(p,0.,1.);uv=vec2(.5+.5*p.x,.5-.5*p.y);}'],
        [gl.FRAGMENT_SHADER,'precision mediump float; varying vec2 uv; uniform sampler2D frame; void main(){gl_FragColor=texture2D(frame,uv);}']
      ]){
        const shader=gl.createShader(type);
        gl.shaderSource(shader,source);gl.compileShader(shader);gl.attachShader(program,shader);gl.deleteShader(shader);
      }
      gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('program');
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
      const p=gl.getAttribLocation(program,'p');
      gl.enableVertexAttribArray(p);gl.vertexAttribPointer(p,2,gl.FLOAT,false,0,0);
      gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
      for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      return {release,draw(){
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,video);
        gl.drawArrays(gl.TRIANGLES,0,3);
        if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('frame unavailable');
      },pixels(){
        const data=new Uint8Array(canvas.width*canvas.height*4);
        gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,data);
        return data;
      }};
    }catch(e){release();throw e;}
  }

  // Gecko on Android can advertise WebM recording yet yield no data or stop
  // after the first resolution change. Keep a bounded, in-memory timeline instead.
  function start({video,stream,context,delayChat,valid,notify,ready,onRestore}){
    const direct={time:()=>video.currentTime,stop(){},active:false,waiting:false};
    // Android can still display this surface in PiP when the browser reports it hidden.
    const hiddenOutsidePip=()=>document.hidden&&!document.documentElement.hasAttribute('data-tl-pip');
    if(!valid()||video.ended)return direct;
    if(hiddenOutsidePip()||video.mediaKeys||video.playbackRate!==1||!video.parentElement||!video.videoWidth||!video.videoHeight||
       !context?.createScriptProcessor||!globalThis.createImageBitmap||!stream?.getAudioTracks().length){
      notify('fallback');return direct;
    }
    players.get(video)?.stop(false);
    const events=new AbortController(),opts={signal:events.signal},frames=[],blocks=[];
    const initial=video.currentTime,src=video.currentSrc;
    const canvas=document.createElement('canvas'),display=document.createElement('canvas');
    const cap=navigator.hardwareConcurrency<=6?288:384;
    const scale=Math.min(1,cap/Math.max(video.videoWidth,video.videoHeight));
    canvas.width=display.width=Math.max(2,Math.round(video.videoWidth*scale));
    canvas.height=display.height=Math.max(2,Math.round(video.videoHeight*scale));
    const output=display.getContext('2d',{alpha:false});
    let capture;
    const box=document.createElement('div');
    const step=4096/context.sampleRate;
    let input,node,timer,closed=false,waiting=true,ending=false,tailPaused=false,muted=video.muted;
    let position=initial,playingAt=0,bufferStart=initial,lastFrame=-1,shown=-1;
    let bytes=0,encoding=false,drawing=false,shownAt=performance.now(),started=performance.now(),lastNotice=-1;
    const time=()=>closed?video.currentTime:Math.min(video.currentTime,position+(waiting||paused()?0:Math.min(step,Math.max(0,context.currentTime-playingAt))));
    const paused=()=>ending?tailPaused:video.paused||video.readyState<2;
    // This path advances YouTube's own player to capture frames. Replay chat
    // follows that input clock and also needs to wait for presentation.
    const chat=delayChat?chatDelay(()=>video.currentTime,()=>waiting?-Infinity:time(),true):null;
    function close(restore=true,onSeek){
      if(closed)return;
      const t=time(),resume=ending?!tailPaused:!video.paused;
      closed=true;events.abort();clearInterval(timer);players.delete(video);chat?.stop();
      if(node){node.onaudioprocess=null;node.disconnect();}
      input?.disconnect();capture?.release();
      frames.length=blocks.length=0;box.remove();
      if(video.muted)video.muted=muted;
      if(restore&&video.isConnected&&src===video.currentSrc&&!video.seeking&&t+.15<video.currentTime){
        for(let i=0;i<video.seekable.length;i++){
          if(video.seekable.start(i)>t||video.seekable.end(i)<t)continue;
          try{
            video.currentTime=t;
            onSeek?.(t);
            if(video.paused&&resume)video.play().catch(()=>{});
          }catch{}
          break;
        }
      }
    }
    function fallback(){
      if(closed)return;
      const same=valid()&&src===video.currentSrc&&!video.seeking;
      close(same,onRestore);
      if(same)notify('fallback');
    }
    const handle={
      time,stop:close,heldChat:doc=>chat?.pending(doc),isChatHeld:row=>chat?.isHeld(row),
      get active(){return !closed;},get waiting(){return !closed&&waiting;},
      get muted(){return muted;},get paused(){return ending?tailPaused:video.paused;},
      setMuted(x){muted=!!x;},
      play(){if(ending){tailPaused=false;return Promise.resolve();}return video.play();},
      pause(){if(ending)tailPaused=true;else video.pause();}
    };
    function audio(event){
      if(closed||paused()||video.seeking)return;
      if(!ending){
        const b=event.inputBuffer;
        const stamp=Math.max(bufferStart,video.currentTime-step);
        const left=b.getChannelData(0).slice();
        blocks.push({t:stamp,left,right:b.numberOfChannels>1?b.getChannelData(1).slice():left});
        bufferStart=stamp;
      }
      if(waiting){
        if(!ending&&blocks.length*step<18&&(blocks.length*step<10||!ready()))return;
        if(!frames.length&&!ending)return;
        waiting=false;shownAt=performance.now();
      }
      const a=blocks.shift();
      if(!a){if(ending)close(false);return;}
      position=a.t;playingAt=event.playbackTime||context.currentTime;
      if(muted)return;
      const out=event.outputBuffer,vol=video.volume;
      for(let i=0;i<2;i++){
        const sample=i?a.right:a.left,channel=out.getChannelData(i);
        for(let n=0;n<sample.length;n++)channel[n]=sample[n]*vol;
      }
    }
    function encode(t){
      if(encoding||ending||t-lastFrame<.075||video.readyState<2)return;
      encoding=true;lastFrame=t;
      capture.draw();
      canvas.toBlob(blob=>{
        encoding=false;
        if(closed)return;
        if(!blob||bytes+blob.size>maxFrameBytes||frames.length>=maxFrames)return fallback();
        frames.push({t,blob});bytes+=blob.size;
      },'image/jpeg',.65);
    }
    async function render(){
      if(drawing||waiting||!frames.length)return;
      const target=time();
      let frame;
      while(frames.length&&frames[0].t<=target+.012){frame=frames.shift();bytes-=frame.blob.size;}
      if(!frame||frame.t<=shown)return;
      drawing=true;
      try{
        const bitmap=await createImageBitmap(frame.blob);
        try{
          if(!closed){output.drawImage(bitmap,0,0);shown=frame.t;shownAt=performance.now();}
        }finally{bitmap.close();}
      }catch{fallback();}finally{drawing=false;}
    }
    function update(){
      if(closed)return;
      if(!valid()||src!==video.currentSrc||video.seeking)return close(false);
      if(hiddenOutsidePip()||video.mediaKeys)return fallback();
      const now=performance.now();
      try{
        chat?.update(now);
        if(paused()){started=shownAt=now;return;}
        if(waiting){
          const elapsed=Math.floor(blocks.length*step);
          if(elapsed!==lastNotice){notify(elapsed);lastNotice=elapsed;}
          if(now-started>24000)return fallback();
        }else if(now-shownAt>4500&&!ending)return fallback();
        encode(video.currentTime);void render();
      }catch{fallback();}
    }
    try{
      box.setAttribute('aria-hidden','true');
      box.style.cssText='position:absolute;inset:0;z-index:1;pointer-events:none;background:black;overflow:hidden';
      display.style.cssText='display:block;width:100%;height:100%;object-fit:contain;pointer-events:none';
      box.attachShadow({mode:'closed'}).append(display);
      // Some hardware decoders supply an opaque solid colour instead of a
      // frame. Check for spatial detail before covering or muting the player.
      capture=videoTexture(canvas,video);
      capture.draw();
      const pixels=capture.pixels();
      let usable=false;
      for(let i=0;i<pixels.length;i+=64){
        if(Math.abs(pixels[i]-pixels[0])+Math.abs(pixels[i+1]-pixels[1])+Math.abs(pixels[i+2]-pixels[2])>32){
          usable=true;break;
        }
      }
      if(!usable){fallback();return direct;}
      output.drawImage(canvas,0,0);
      video.after(box);
      input=context.createMediaStreamSource(stream);
      node=context.createScriptProcessor(4096,2,2);
      node.onaudioprocess=audio;input.connect(node);node.connect(context.destination);
      video.muted=true;
      video.addEventListener('volumechange',()=>{if(!video.muted){muted=false;video.muted=true;}},opts);
      video.addEventListener('seeking',()=>close(false),opts);
      video.addEventListener('ended',()=>{ending=true;},opts);
      video.addEventListener('emptied',()=>close(false),opts);
      video.addEventListener('ratechange',()=>{if(video.playbackRate!==1)fallback();},opts);
      window.addEventListener('pagehide',()=>close(false),opts);
      players.set(video,handle);
      timer=setInterval(update,frameInterval);update();
      return handle;
    }catch{fallback();return direct;}
  }

  const ahead=options=>globalThis.TLAudioAhead?.open({...options,players,chatDelay});
  return {start,ahead,current:video=>players.get(video)};
})();
