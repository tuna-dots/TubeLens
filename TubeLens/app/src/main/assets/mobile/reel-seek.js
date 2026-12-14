'use strict';
// A single scrubber follows the currently mounted reel. Keep it outside
// the carousel so the feed cannot claim a horizontal scrub as a swipe.
(()=>{
  const {get:tr}=TubeLensPlayerText;
  if(TubeLens.watch)return;
  const id=()=>/^\/shorts\/([\w-]{11})(?:\/|$)/.exec(location.pathname)?.[1]||'';
  const root=()=>document.documentElement;
  let bar,range,tip,video,key='',drag,frame=0,tick=0,last=-1;
  function active(){
    const slot=document.querySelector('#carousel-player-slot')||document.querySelector('#shorts-video,shorts-video,#shorts-player');
    if(!slot||slot.querySelector('.ad-showing,.ad-interrupting,ytm-reel-ad-renderer,ytm-shorts-ad-renderer,yt-reel-ad-player-overlay-renderer'))return;
    return slot.querySelector('#movie_player video.html5-main-video,#movie_player video')||slot.querySelector('video');
  }
  function playable(v){
    return v?.isConnected&&Number.isFinite(v.duration)&&v.duration>0&&v.readyState>=1;
  }
  const time=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
  function draw(f){
    f=Math.max(0,Math.min(1,f));
    if(!Number.isFinite(f))return;
    const n=Math.round(f*10000);
    if(last===n)return;
    last=n;
    range.value=String(n);
    bar.style.setProperty('--tl-position',n/100+'%');
    const label=time(f*video.duration)+' / '+time(video.duration);
    if(tip.textContent!==label){
      tip.textContent=label;range.setAttribute('aria-valuetext',label);
    }
  }
  function valid(){
    return drag&&video===drag.v&&drag.id===id()&&video===active()&&playable(video)&&
      video.currentSrc===drag.src&&video.duration===drag.duration;
  }
  function stop(){
    const old=drag;drag=null;
    if(old&&bar.hasPointerCapture(old.pointer))bar.releasePointerCapture(old.pointer);
    bar?.removeAttribute('data-scrub');
    if(playable(video))draw(video.currentTime/video.duration);
  }
  function seek(f){
    if(!playable(video)||id()!==key||video!==active())return;
    try{
      document.dispatchEvent(new Event('tubelens-shorts-seek'));
      const end=Math.max(0,video.duration-.04);
      video.currentTime=Math.max(0,Math.min(end,f*video.duration));
    }catch{}
    last=-1;draw(video.currentTime/video.duration);
  }
  function position(e){
    const r=bar.getBoundingClientRect();
    return Math.max(0,Math.min(1,(e.clientX-r.left)/Math.max(1,r.width)));
  }
  function create(){
    bar=document.createElement('div');bar.id='tl-reel-seek';
    range=document.createElement('input');range.type='range';range.min='0';range.max='10000';range.step='1';
    range.setAttribute('aria-label',tr('shortsPosition'));
    tip=document.createElement('span');tip.setAttribute('aria-hidden','true');
    bar.append(document.createElement('i'),range,tip);
    for(const name of ['click','dblclick','touchstart','touchmove','touchend','touchcancel','contextmenu'])
      bar.addEventListener(name,e=>{e.stopPropagation();if(name==='contextmenu')e.preventDefault();});
    bar.addEventListener('pointerdown',e=>{
      e.stopPropagation();
      if(!e.isPrimary||e.button!==0||drag||!playable(video)||key!==id()||video!==active())return;
      e.preventDefault();
      bar.setPointerCapture(e.pointerId);
      drag={v:video,id:key,src:video.currentSrc,duration:video.duration,pointer:e.pointerId};
      bar.setAttribute('data-scrub','');draw(position(e));
    });
    for(const name of ['pointermove','pointerup','pointercancel','lostpointercapture']){
      bar.addEventListener(name,e=>{
        e.stopPropagation();
        if(!drag||e.pointerId!==drag.pointer)return;
        if(name==='pointercancel'||name==='lostpointercapture'||!valid()){stop();return;}
        const f=position(e);
        if(name==='pointerup'){seek(f);stop();}else draw(f);
      });
    }
    range.addEventListener('keydown',e=>{
      e.stopPropagation();
      if(!playable(video))return;
      const t={ArrowRight:video.currentTime+5,ArrowUp:video.currentTime+5,ArrowLeft:video.currentTime-5,
        ArrowDown:video.currentTime-5,Home:0,End:video.duration}[e.key];
      if(typeof t==='number'){e.preventDefault();seek(t/video.duration);}
    });
    range.addEventListener('input',()=>{if(!drag)seek(Number(range.value)/10000);});
  }
  function hide(){
    if(drag)stop();
    bar?.remove();root()?.removeAttribute('data-tl-seek');
    video=null;key='';last=-1;
  }
  function sync(){
    frame=0;clearTimeout(tick);tick=0;
    const next=id();
    if(!next||document.hidden||!document.body){hide();return;}
    // A reused carousel slot can swap its contents without a navigation event.
    tick=setTimeout(schedule,650);
    const v=active();
    if(!playable(v)){hide();return;}
    const movie=v.closest('#movie_player');
    try{
      const live=(movie?.wrappedJSObject||movie)?.getVideoData?.();
      if(live?.isLive||live?.video_id&&live.video_id!==next){hide();return;}
    }catch{}
    if(!bar)create();
    if(video!==v||key!==next){stop();video=v;key=next;last=-1;}
    if(!bar.isConnected)document.body.append(bar);
    if(!root().hasAttribute('data-tl-seek'))root().setAttribute('data-tl-seek','');
    let floor=0;
    for(const nav of document.querySelectorAll('ytm-pivot-bar-renderer,ytm-pivot-bar,ytm-bottom-navigation-renderer,.pivot-bar-renderer')){
      const r=nav.getBoundingClientRect();
      if(r.width>innerWidth*.6&&r.bottom>=innerHeight-4&&r.height<130&&getComputedStyle(nav).visibility==='visible')
        floor=Math.max(floor,innerHeight-r.top);
    }
    bar.style.setProperty('--tl-floor',Math.max(0,floor)+'px');
    if(drag&&!valid())stop();
    if(!drag)draw(v.currentTime/v.duration);
  }
  function schedule(){if(!frame&&!document.hidden)frame=requestAnimationFrame(sync);}
  function suspend(){
    clearTimeout(tick);cancelAnimationFrame(frame);frame=0;hide();
  }
  document.addEventListener('timeupdate',e=>{
    if(e.target===video&&!drag&&key===id()&&playable(video))draw(video.currentTime/video.duration);
    else if(!video&&id())schedule();
  },true);
  for(const evt of ['loadedmetadata','durationchange','canplay','playing','emptied','seeked','yt-navigate-finish','yt-page-data-updated'])
    document.addEventListener(evt,()=>{if(video||id())schedule();},true);
  document.addEventListener('visibilitychange',()=>document.hidden?suspend():schedule());
  window.addEventListener('pagehide',suspend);
  for(const evt of ['resize','popstate','pageshow'])window.addEventListener(evt,schedule);
  TubeLens.on(m=>{
    if(m.op==='config')range?.setAttribute('aria-label',tr('shortsPosition'));
    if(['shortChanged','show','resize'].includes(m.op))schedule();
  });
  TubeLens.ready(schedule);
})();
