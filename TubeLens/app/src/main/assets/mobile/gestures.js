'use strict';
// The first contact owns the gesture. Never turn a scroll that reaches the top
// midway, an active seek or a swipe between Shorts into a page reload.
const LensGestures=(()=>{
  const blocked='video,audio,iframe,#movie_player,#tubelens-controls,#tubelens-sheet,#tubelens-reader,#tubelens-rail,#comments,[data-tubelens-chat],html[data-tubelens-wide] [data-tubelens-side],'+
    'input,textarea,select,button,[data-tubelens-draft],[role=slider],[role=textbox],[role=dialog],[role=menu],[aria-modal=true],'+
    '[contenteditable]:not([contenteditable=false]),ytm-engagement-panel-section-list-renderer,ytm-bottom-sheet-renderer,ytm-reel-video-renderer';
  const html=()=>document.documentElement;
  const top=()=>scrollY<=1&&(document.scrollingElement?.scrollTop||0)<=1&&(window.visualViewport?.offsetTop||0)<=1;
  const busy=()=>document.hidden||!document.body||!TubeLens.initialized||(window.visualViewport?.scale||1)>1.03;
  const panelOpen=()=>html().hasAttribute('data-tubelens-reader')||document.getElementById('tubelens-sheet')?.hidden===false;
  let player=null,drag=null,hint=null,releaseTimer=0,refreshing=false,systemEdge=48;
  function canPull(e){
    if(refreshing||panelOpen()||!top()||document.fullscreenElement||html().hasAttribute('data-tubelens-full'))return false;
    if(TubeLens.watch){
      if(!player||!player.canRefresh()||e.touches[0].clientY<=player.layer.getBoundingClientRect().bottom)return false;
    }else if(/^\/(?:shorts|watch|signin|login|accounts|logout)(?:\/|$)/.test(location.pathname))return false;
    if(document.activeElement?.matches('input,textarea,[contenteditable=true],[role=textbox]')||window.getSelection()?.isCollapsed===false)return false;
    for(const el of e.composedPath()){
      if(el.nodeType!==1)continue;
      if(el.matches(blocked)||el.scrollTop>1)return false;
      // Nested panels keep their own vertical scrolling, even at their top edge.
      if(el===document.body||el===html()||el.matches('ytm-app,ytd-app,#page-manager'))continue;
      if(el.scrollHeight>el.clientHeight+2&&/^(auto|scroll)$/.test(getComputedStyle(el).overflowY))return false;
    }
    return true;
  }
  function progress(action,ratio){
    if(!hint){
      hint=document.createElement('div');hint.id='tl-gesture';hint.setAttribute('role','status');
      hint.setAttribute('aria-live','polite');document.body.append(hint);
    }
    const label={expand:'전체화면',shrink:'전체화면 종료',mini:'미니플레이어',pull:'당겨서 새로고침',ready:'놓으면 새로고침',refresh:'새로고침 중'}[action];
    if(hint.textContent!==label)hint.textContent=label;
    hint.dataset.action=action;hint.toggleAttribute('data-ready',ratio>=1);
    hint.style.setProperty('--tl-drag',String(Math.min(1,ratio)));
    hint.hidden=false;
  }
  function cancel(){
    const slide=drag?.slide;
    drag=null;
    window.removeEventListener('touchmove',move,true);
    if(!refreshing&&hint)hint.hidden=true;
    slide?.finish(false);
  }
  function start(e){
    if(!e.isTrusted)return;
    cancel();
    if(e.touches.length!==1||busy()||e.defaultPrevented)return;
    const t=e.touches[0],video=!!player&&e.composedPath().includes(player.layer);
    const closing=player?.full()&&e.composedPath().includes(player.sheet)&&player.sheet.hasAttribute('data-related');
    if(player?.full()&&t.clientY<systemEdge)return;
    if(video){
      if(!player.canSwipe()||e.target.closest('input,[role=slider]'))return;
    }else if(!closing&&!canPull(e))return;
    drag={video,closing,x:t.clientX,y:t.clientY,id:t.identifier,direction:0,
      lastAt:e.timeStamp,lastY:t.clientY,speed:0,
      threshold:video?0:78};
    window.addEventListener('touchmove',move,{capture:true,passive:false});
  }
  function track(t,at){
    if(!t||t.identifier!==drag.id||busy())return cancel();
    const dx=Math.abs(t.clientX-drag.x),dy=t.clientY-drag.y,distance=Math.abs(dy);
    if(!drag.direction){
      if(Math.max(dx,distance)<(drag.closing||drag.video&&player.full()?8:5))return;
      if(distance<dx*1.35||dy<0&&!drag.video)return cancel();
      drag.direction=Math.sign(dy);
      if(drag.closing||drag.video&&dy<0&&player.full()){
        drag.slide=player.slideRelated(!drag.closing);
        if(!drag.slide)return cancel();
      }
    }
    if(dx>Math.max(24,distance*.8)||dy*drag.direction<0)return cancel();
    if(drag.slide){
      const dt=at-drag.lastAt;
      if(dt>0&&(t.clientY!==drag.lastY||dt>90)){
        drag.speed=(t.clientY-drag.lastY)*drag.direction/dt;
        drag.lastAt=at;drag.lastY=t.clientY;
      }
      drag.slide.move(distance);
      return distance>=drag.slide.threshold&&drag.speed>-.45||distance>=40&&drag.speed>.65;
    }
    if(drag.video?!player.canSwipe():!top()||panelOpen())return cancel();
    // A stationary tap never needs a layout read for swipe distance.
    if(!drag.threshold)drag.threshold=Math.max(44,Math.min(68,player.layer.clientHeight*.23));
    const fraction=distance/drag.threshold;
    const action=drag.video?(dy<0?'expand':player.full()?'shrink':'mini'):fraction>=1?'ready':'pull';
    if(distance>12)progress(action,fraction);else if(hint)hint.hidden=true;
    return fraction>=1?action:'';
  }
  function move(e){
    if(!e.isTrusted||!drag)return;
    if(e.touches.length!==1)return cancel();
    track(e.touches[0],e.timeStamp);
    if(drag?.direction&&e.cancelable)e.preventDefault();
  }
  function end(e){
    if(!e.isTrusted||!drag)return;
    if(e.touches.length||e.changedTouches.length!==1)return cancel();
    const action=track(e.changedTouches[0],e.timeStamp);
    if(drag?.direction&&e.cancelable)e.preventDefault();
    if(drag?.slide){
      const slide=drag.slide;drag.slide=null;
      cancel();e.stopImmediatePropagation();slide.finish(action);return;
    }
    cancel();
    if(!action)return;
    e.stopImmediatePropagation();
    TubeLens.log('gesture '+action);
    if(action!=='ready')return player.swipe(action);
    refreshing=true;progress('refresh',1);
    clearTimeout(releaseTimer);
    releaseTimer=setTimeout(reset,3500);
    TubeLens.send('refresh',TubeLens.watch?player.snapshot():{});
  }
  function reset(){clearTimeout(releaseTimer);refreshing=false;cancel();}
  window.addEventListener('touchstart',start,{capture:true,passive:true});
  window.addEventListener('touchend',end,{capture:true,passive:false});
  window.addEventListener('touchcancel',cancel,true);
  window.addEventListener('pagehide',reset);
  window.addEventListener('resize',cancel);
  document.addEventListener('visibilitychange',reset);
  document.addEventListener('yt-navigate-start',reset);
  TubeLens.on(m=>{
    if(Number.isFinite(m.systemEdge))systemEdge=Math.max(48,m.systemEdge);
    if(['full','reading','show','dismiss'].includes(m.op))reset();
  });
  return {bind(controller){player=controller;cancel();}};
})();
