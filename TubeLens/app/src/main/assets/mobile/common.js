'use strict';
const TubeLens=(()=>{
  const port=browser.runtime.connectNative('mobile');
  const listeners=new Set();
  let screenFrame;
  const watch=location.hostname==='www.youtube.com';
  let debug=false, initialized=false;
  const options={ads:true,on:false,manual:false,dual:true,originalFirst:false,epoch:0,target:'en',dark:matchMedia('(prefers-color-scheme: dark)').matches,scale:1};
  const send=(kind,body={})=>{try{port.postMessage({kind,...body})}catch{}};
  const on=fn=>listeners.add(fn);
  const log=text=>{if(debug)send('debug',{text:String(text)})};
  const ready=fn=>document.readyState==='loading'?document.addEventListener('DOMContentLoaded',fn,{once:true}):fn();
  let liveAt=0,liveValue=false;
  function live(){
    if(!watch)return false;
    if(performance.now()<liveAt)return liveValue;
    const p=document.querySelector('#movie_player')?.wrappedJSObject;
    try{
      const resp=p?.getPlayerResponse?.();
      liveValue=!!(resp?.videoDetails?.isLive||resp?.microformat?.playerMicroformatRenderer?.liveBroadcastDetails?.isLiveNow||p?.getVideoData?.()?.isLive);
      liveAt=performance.now()+(liveValue?3000:1300);
    }catch{}
    return liveValue;
  }
  const video=()=>document.querySelector('#movie_player video.html5-main-video,video.html5-main-video')||document.querySelector('video');
  const rect=el=>{
    if(!el)return '-';
    const b=el.getBoundingClientRect();
    return [b.x,b.y,b.width,b.height].map(Math.round).join(',');
  };
  function apply(){
    const de=document.documentElement;if(!de)return;
    de.dataset.tubelensMode=watch?'watch':'feed';
    if(watch&&options.full!==undefined)de.toggleAttribute('data-tubelens-full',options.full);
    de.dataset.tubelensTheme=options.dark?'dark':'light';
    de.toggleAttribute('data-tubelens-tablet',!!options.tablet);
    const font=Math.max(.85,Math.min(2,options.scale||1));
    de.style.setProperty('--tubelens-scale',String(font));
    de.style.setProperty('--tubelens-ui',String(font>1?1+(font-1)*.55:font));
    de.toggleAttribute('data-tubelens-large',font>=1.3);
  }
  port.onMessage.addListener(msg=>{
    if(!msg?.op)return;
    if(msg.op==='screenFrame'){screenFrame?.(msg);return;}
    if(watch&&(msg.op==='full'||msg.op==='init'&&'full' in msg)){
      options.full=!!(msg.op==='full'?msg.value:msg.full);
      document.documentElement?.toggleAttribute('data-tubelens-full',options.full);
    }
    if(msg.op==='init'){debug=msg.value===1;initialized=true;options.seekSeconds=msg.seekSeconds;}
    if(msg.op==='init'||msg.op==='playerTools'){
      options.sleepUntil=Date.now()+Math.max(0,Number(msg.sleepLeft)||0);
      options.pipSupported=!!msg.pipSupported;options.pipHome=!!msg.pipHome;
    }
    if(msg.op==='init'||msg.op==='resize'){
      options.dark=!!msg.dark;options.scale=msg.textScale||1;options.tablet=!!msg.tablet;apply();
    }
    if(msg.op==='config')for(const k of ['on','manual','dual','originalFirst','ads','epoch','captions','comments','commentAhead','chat','target','uiLanguage','captionPriority','allowAutoCaptions','localModel']){
      if(k in msg)options[k]=msg[k];
    }
    if(msg.op==='uiLanguage')options.uiLanguage=msg.uiLanguage;
    if(msg.op==='displayOrder')options.originalFirst=msg.originalFirst===true;
    if(msg.op==='silence'){
      for(const v of document.querySelectorAll('video,audio'))v.pause();
    }
    for(const fn of listeners){try{fn(msg)}catch(e){log('handler '+e.name+' '+e.lineNumber)}}
  });
  if(document.documentElement)apply();
  else {
    const observer=new MutationObserver(()=>{if(document.documentElement){observer.disconnect();apply()}});
    observer.observe(document,{childList:true});
  }
  ready(apply);
  function destination(a){
    if(!a)return;
    try{
      const u=new URL(a.getAttribute('href'),location.href);
      if(u.protocol!=='https:'||u.port||u.username||u.password||!['www.youtube.com','m.youtube.com','youtube.com','youtu.be'].includes(u.hostname))return;
      return u;
    }catch{}
  }
  function mediaUrl(u){
    return u && (u.hostname==='youtu.be' || (u.pathname==='/watch' && /^[\w-]{11}$/.test(u.searchParams.get('v'))) || /^\/live\/[\w-]{11}/.test(u.pathname));
  }
  window.addEventListener('click',e=>{
    if(!e.isTrusted||e.button!==0||e.defaultPrevented||e.ctrlKey||e.altKey||e.shiftKey||e.metaKey)return;
    if(e.composedPath().some(n=>n?.classList?.contains('tl-action')))return;
    const a=e.composedPath().find(n=>n?.localName==='a'&&n.hasAttribute('href'));
    const url=destination(a);
    if(!url||a.closest('.ytp-ad-module,.ytp-ad-overlay-container'))return;
    if(mediaUrl(url)||watch&&/^\/(?:$|shorts\/|@|channel\/|results|playlist|feed\/)/.test(url.pathname)){
      e.preventDefault();e.stopImmediatePropagation();
      const keepFull=watch&&mediaUrl(url)&&document.documentElement.hasAttribute('data-tubelens-full');
      if(watch)document.dispatchEvent(new Event('tubelens-watch-leave'));
      send('route',keepFull?{url:url.href,keepFull:true}:{url:url.href});
    }
  },true);
  return {watch,send,on,onScreenFrame:fn=>{screenFrame=fn},log,live,video,rect,ready,options,mediaUrl,destination,get debug(){return debug},get initialized(){return initialized}};
})();
