'use strict';

const TubeLensPlayerGestures=(()=>{
  const HOLD_MS=420,WATCH_SLOP=5,FULLSCREEN_SLOP=8,MAX_ZOOM=4;
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  const distance=(a,b)=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  const midpoint=(a,b)=>({x:(a.clientX+b.clientX)/2,y:(a.clientY+b.clientY)/2});

  function bind({layer,strike,video,isFullscreen,tr,canGesture=()=>true,onGestureStart,onLockChange}){
    const hint=document.createElement('div');
    hint.className='tubelens-hold-speed';
    hint.setAttribute('role','status');
    hint.hidden=true;
    layer.append(hint);

    let full=!!isFullscreen(),media=video(),locked=false,intercept=false;
    let input=null,hold=null,holdTimer=0,ignoreClickUntil=0;
    let scale=1,x=0,y=0,frame=0,painted=null;
    layer.toggleAttribute('data-player-fullscreen',full);

    const belongs=t=>t.target===strike||strike.contains(t.target);
    const claimed=()=>input?.mode==='pan'||input?.mode==='pinch'||input?.mode==='multi';
    const ownsGesture=()=>locked||!!hold||claimed()||scale>1;
    function report(){
      const active=!!hold||claimed()||scale>1;
      layer.toggleAttribute('data-player-zoom',claimed()||scale>1);
      if(active===intercept)return;
      intercept=active;
      TubeLens.send('touchZoom',{on:active});
    }

    function paint(){
      frame=0;
      const v=video();
      if(painted&&(painted!==v||scale===1)){
        painted.removeAttribute('data-tubelens-video-zoom');
        for(const name of ['scale','x','y'])painted.style.removeProperty('--tl-video-'+name);
        painted=null;
      }
      if(!v||scale===1)return;
      v.style.setProperty('--tl-video-scale',scale);
      v.style.setProperty('--tl-video-x',x+'px');
      v.style.setProperty('--tl-video-y',y+'px');
      v.setAttribute('data-tubelens-video-zoom','');
      painted=v;
    }

    function setZoom(nextScale,nextX,nextY){
      const bounds=strike.getBoundingClientRect(),v=media;
      scale=clamp(nextScale,1,MAX_ZOOM);
      let width=bounds.width,height=bounds.height;
      if(v?.videoWidth&&v.videoHeight&&getComputedStyle(v).objectFit==='contain'){
        const fit=Math.min(width/v.videoWidth,height/v.videoHeight);
        width=v.videoWidth*fit;
        height=v.videoHeight*fit;
      }
      // Keep the scaled image centered on an axis until it fills that axis.
      const maxX=Math.max(0,(width*scale-bounds.width)/2);
      const maxY=Math.max(0,(height*scale-bounds.height)/2);
      x=clamp(nextX,-maxX,maxX);
      y=clamp(nextY,-maxY,maxY);
      if(!frame)frame=requestAnimationFrame(paint);
      report();
    }

    function clearZoom(){
      if(frame)cancelAnimationFrame(frame);
      scale=1;x=y=0;
      paint();
      report();
    }

    function releaseHold(){
      clearTimeout(holdTimer);
      holdTimer=0;
      if(!hold)return;
      const {element,rate}=hold;
      hold=null;
      if(element.playbackRate===2)element.playbackRate=rate;
      hint.hidden=true;
      hint.textContent='';
    }

    function suppressClick(){
      ignoreClickUntil=performance.now()+450;
    }
    function finishInput(e){
      if(hold||claimed()||input?.mode==='swipe'){
        suppressClick();
        if((hold||claimed())&&e?.cancelable)e.preventDefault();
      }
      releaseHold();
      input=null;
      window.removeEventListener('touchmove',move,true);
      report();
    }

    function sync(){
      const next=video(),nextFull=!!isFullscreen(),replaced=next!==media;
      if(replaced||nextFull!==full){
        finishInput();
        clearZoom();
      }else if(!canGesture())finishInput();
      if(replaced&&media)setLock(false);
      full=nextFull;
      media=next;
      layer.toggleAttribute('data-player-fullscreen',full);
    }

    function setLock(value){
      if(locked===value)return locked;
      finishInput();
      locked=value;
      suppressClick();
      layer.toggleAttribute('data-touch-locked',locked);
      onLockChange?.(locked);
      return locked;
    }

    function reset(){
      finishInput();
      clearZoom();
      setLock(false);
    }

    function startHold(){
      holdTimer=0;
      const v=video();
      if(locked||input?.mode!=='ready'||!canGesture()||document.hidden||
          !v||v!==media||v.paused||v.ended)return;
      hold={element:v,rate:v.playbackRate};
      v.playbackRate=2;
      hint.hidden=false;
      hint.textContent=tr('holdSpeed');
      onGestureStart?.();
      report();
    }

    function beginPinch(a,b){
      releaseHold();
      input={mode:'pinch',ids:[a.identifier,b.identifier],point:midpoint(a,b),
        length:Math.max(1,distance(a,b)),scale,x,y};
      onGestureStart?.();
      report();
    }
    function beginPan(t){
      input={mode:'pan',ids:[t.identifier],point:{x:t.clientX,y:t.clientY},x,y};
      onGestureStart?.();
      report();
    }

    function start(e){
      if(!e.isTrusted||locked||document.hidden||!canGesture())return;
      const touches=Array.from(e.touches);
      if(touches.length===1){
        if(!belongs(touches[0]))return;
        finishInput();
        sync();
        if(!media||media.ended)return;
        ignoreClickUntil=0;
        const t=touches[0];
        input={mode:'ready',ids:[t.identifier],first:t};
        holdTimer=setTimeout(startHold,HOLD_MS);
        window.addEventListener('touchmove',move,{capture:true,passive:false});
      }else if(touches.length>1){
        if(!full||!touches.every(belongs)){
          finishInput();
        }else{
          if(!input){
            sync();
            if(!media||media.ended)return;
            window.addEventListener('touchmove',move,{capture:true,passive:false});
          }
          if(touches.length===2){
            beginPinch(...touches);
          }else{
            releaseHold();
            input={mode:'multi'};
            report();
          }
        }
      }
    }

    function move(e){
      if(!e.isTrusted||!input)return;
      if(!canGesture()||video()!==media||!!isFullscreen()!==full)return sync();
      const touches=Array.from(e.touches);
      const a=touches.find(t=>t.identifier===input.ids?.[0]);
      if(input.mode==='ready'&&a&&!hold&&distance(a,input.first)>=(full?FULLSCREEN_SLOP:WATCH_SLOP)){
        releaseHold();
        if(full&&scale>1){
          beginPan(input.first);
        }else{
          input.mode='swipe';
          return;
        }
      }
      if(input.mode==='pinch'&&a&&touches.length===2){
        const b=touches.find(t=>t.identifier===input.ids[1]);
        if(b){
          const point=midpoint(a,b),bounds=strike.getBoundingClientRect();
          const centerX=bounds.left+bounds.width/2,centerY=bounds.top+bounds.height/2;
          const next=clamp(input.scale*distance(a,b)/input.length,1,MAX_ZOOM);
          const ratio=next/input.scale;
          setZoom(next,point.x-centerX+ratio*(input.x-input.point.x+centerX),
            point.y-centerY+ratio*(input.y-input.point.y+centerY));
        }
      }else if(input.mode==='pan'&&a){
        setZoom(scale,input.x+a.clientX-input.point.x,input.y+a.clientY-input.point.y);
      }
      if((hold||claimed())&&e.cancelable)e.preventDefault();
    }

    function end(e){
      if(!e.isTrusted||!input)return;
      if(claimed()&&e.touches.length&&e.cancelable)e.preventDefault();
      if(claimed()&&e.touches.length){
        const touches=Array.from(e.touches);
        if(touches.length===1&&belongs(touches[0]))return beginPan(touches[0]);
        if(touches.length===2&&touches.every(belongs))return beginPinch(...touches);
      }
      if(!e.touches.length||!claimed())finishInput(e);
    }

    function cancel(e){
      if(e.isTrusted&&input)finishInput(e);
    }
    function contextMenu(e){
      if((input||locked||performance.now()<ignoreClickUntil)&&e.cancelable)e.preventDefault();
    }
    function resize(){
      finishInput();
      if(scale>1)setZoom(scale,x,y);
    }
    function visibility(){
      if(document.hidden)finishInput();
    }
    function blur(){finishInput();}
    function mediaStopped(e){
      if(e.target===hold?.element)finishInput();
      if(e.target===media&&(e.type==='emptied'||e.type==='ended')){
        finishInput();
        clearZoom();
      }
    }

    const listeners=[
      [window,'touchstart',start,{capture:true,passive:true}],
      [window,'touchend',end,{capture:true,passive:false}],
      [window,'touchcancel',cancel,true],
      [window,'pagehide',reset], [window,'resize',resize], [window,'blur',blur],
      [document,'visibilitychange',visibility], [document,'yt-navigate-start',reset],
      [document,'pause',mediaStopped,true], [document,'ended',mediaStopped,true],
      [document,'emptied',mediaStopped,true], [strike,'contextmenu',contextMenu]
    ];
    for(const [target,type,fn,options] of listeners)target.addEventListener(type,fn,options);

    return {
      toggleLock:()=>setLock(!locked),
      locked:()=>locked,ownsGesture,sync,reset,
      consumeClick:()=>locked||performance.now()<ignoreClickUntil,
      destroy(){
        reset();
        for(const [target,type,fn,options] of listeners)target.removeEventListener(type,fn,options);
        layer.removeAttribute('data-player-fullscreen');
        hint.remove();
      }
    };
  }
  return {bind};
})();
