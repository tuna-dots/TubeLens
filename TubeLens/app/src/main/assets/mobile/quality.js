'use strict';
// Network preferences are sent on their own port message. Changing a profile
// must not cancel model requests or rebuild the caption track.
const LensQuality=(()=>{
  const {get:tr}=TubeLensPlayerText;
  const labels={highres:'highres',hd4320:'4320p',hd2880:'2880p',hd2160:'2160p',
    hd1440:'1440p',hd1080:'1080p',hd720:'720p',large:'480p',medium:'360p',small:'240p',tiny:'144p'};
  const order=Object.keys(labels);
  const valid=code=>Object.hasOwn(labels,code);
  const name=code=>code==='best'?tr('best'):code==='highres'?tr('original'):labels[code]||tr('auto');
  const profiles={wifi:()=> 'Wi-Fi',mobile:()=>tr('mobile'),other:()=>tr('default')};
  function resolve(wanted,available){
    if(wanted==='auto')return 'auto';
    const sorted=order.filter(q=>available.includes(q));
    if(!sorted.length)return '';
    if(wanted==='best')return sorted[0];
    if(!valid(wanted))return 'auto';
    return sorted.find(q=>order.indexOf(q)>=order.indexOf(wanted))||sorted.at(-1);
  }
  let network='other',choice='auto',override='',id='',player=null,applied='',attempts=0,timer=0;
  let forceAuto=false,ad=false,lastRequest=0;
  let preferred=false,musicCap=false;
  function pageId(){
    const url=new URL(location.href);
    return TubeLens.watch?url.searchParams.get('v')||'':url.pathname.match(/^\/shorts\/([\w-]{11})/)?.[1]||'';
  }
  function find(key){
    const nodes=TubeLens.watch?[document.getElementById('movie_player')]:
      document.querySelectorAll('#shorts-player,.html5-video-player,#movie_player,#player');
    for(const el of nodes){
      if(!el)continue;
      try{
        const raw=el.wrappedJSObject||el;
        if(el.matches('.ad-showing,.ad-interrupting')){
          if(TubeLens.watch||el.querySelector('video:not([hidden])'))return {el,raw,ad:true};
          continue;
        }
        const active=raw.getVideoData?.()?.video_id||raw.getPlayerResponse?.()?.videoDetails?.videoId;
        if((active&&active!==key)||(!TubeLens.watch&&active!==key))continue;
        if(!TubeLens.watch&&typeof raw.setPlaybackQualityRange!=='function'&&typeof raw.setPlaybackQuality!=='function')continue;
        return {el,raw,ad:false};
      }catch{}
    }
  }
  function levels(p){
    const codes=[];
    try{
      for(const code of Array.from(p.getAvailableQualityLevels?.()||[])){
        if(typeof code==='string'&&valid(code))codes.push(code);
      }
    }catch{}
    if(!codes.length)try{
      for(const item of Array.from(p.getAvailableQualityData?.()||[])){
        const code=item?.quality||item?.qualityLevel;
        if(typeof code==='string'&&valid(code))codes.push(code);
      }
    }catch{}
    return order.filter(q=>codes.includes(q));
  }
  function playbackQuality(p){
    try{
      const actual=p.getPlaybackQuality?.();
      if(typeof actual==='string'&&valid(actual))return actual;
    }catch{}
    return '';
  }
  function current(actual){
    if(actual)return name(actual);
    const video=TubeLens.video(),pixels=Math.min(video?.videoHeight||0,video?.videoWidth||0);
    return pixels>0?pixels+'p':'';
  }
  function reset(){
    preferred=false;
    clearTimeout(timer);timer=0;applied='';attempts=0;lastRequest=0;
  }
  function inspect(){
    const key=pageId(),state=key&&find(key);
    if(id!==key){
      if(applied&&applied!=='auto'&&!preferred)forceAuto=true;
      id=key;override='';player=null;ad=false;reset();
    }
    if(state?.ad){ad=true;return null;}
    if(!state)return null;
    if(player!==state.el||ad){player=state.el;ad=false;reset();}
    const p=state.raw,available=levels(p);
    const canSet=typeof p.setPlaybackQualityRange==='function'||typeof p.setPlaybackQuality==='function';
    return {p,available,canSet,actual:playbackQuality(p),target:resolve(override||choice,available)};
  }
  function retry(){
    if(timer||attempts>=6)return;
    const wait=[280,660,1200,2100,3500,5400][attempts++];
    timer=setTimeout(()=>{timer=0;apply();},wait);
  }
  function apply(manual=false){
    const info=inspect();
    if(!id)return false;
    if(!info||!info.canSet||!info.target){
      if((choice!=='auto'||override||forceAuto)&&!ad)retry();
      return false;
    }
    const {target,p,actual}=info;
    const rank=order.indexOf(target);
    const overCap=actual&&rank>=0&&order.indexOf(actual)<rank;
    // An offscreen playlist has an upper bound only. Forcing the player
    // to switch upward can throw away an already decoded start. Never
    // relax explicit choices or the lower mobile data settings.
    if(musicCap&&target!=='auto'&&!override&&manual!==true&&!overCap){
      if(!actual){retry();return false;}
      preferred=true;
      return true;
    }
    if(target===applied&&!(preferred&&overCap))return true;
    // An untouched automatic profile should leave the player's initial ABR alone.
    if(target==='auto'&&!forceAuto&&!override){applied=target;preferred=false;return true;}
    // On Wi-Fi a forced HD upgrade can empty the decoded buffer and repeat
    // the initial seek. Request the target without locking the range. A
    // manual selection, a downgrade or a mobile data limit still takes priority.
    const prefer=TubeLens.watch&&network==='wifi'&&!override&&manual!==true&&
      rank>=0&&rank<=order.indexOf('hd720')&&!overCap&&!forceAuto;
    if(prefer){
      const video=player.querySelector?.('video.html5-main-video,video');
      if(!video||video.readyState<3||video.seeking||video.paused||video.ended)return false;
    }
    if(!overCap&&lastRequest&&Date.now()-lastRequest<600){retry();return false;}
    lastRequest=Date.now();
    try{
      if(prefer){
        // Range-only players stay adaptive until an explicit choice or cap.
        p.setPlaybackQuality?.(target);
      }else if(typeof p.setPlaybackQualityRange==='function')p.setPlaybackQualityRange(target,target);
      else p.setPlaybackQuality(target);
    }catch{
      if(prefer){retry();return false;}
      try{p.setPlaybackQuality(target);}catch{retry();return false;}
    }
    applied=target;preferred=prefer;forceAuto=!prefer&&target!=='auto';
    attempts=0;clearTimeout(timer);timer=0;
    TubeLens.log('quality '+network+' '+(override||choice)+' selected='+target);
    return true;
  }
  function status(){
    const info=inspect();
    return {actual:info?current(info.actual):'',available:info?.available||[],canSet:!!info?.canSet,
      network:profiles[network](),choice,override,target:info?.target||''};
  }
  function select(code){
    const info=inspect();
    if(!info?.canSet||code&&code!=='auto'&&!info.available.includes(code))return false;
    const previous=override;
    override=code;reset();
    if(!apply(true)){override=previous;reset();return false;}
    return true;
  }
  function configure(m){
    const next=Object.hasOwn(profiles,m.network)?m.network:'other';
    const value=m.choice==='best'||valid(m.choice)?m.choice:'auto';
    const cap=m.musicCap===true&&TubeLens.watch&&value==='medium';
    if(next===network&&choice===value&&musicCap===cap)return;
    musicCap=cap;
    network=next;choice=value;override='';reset();apply();
  }
  TubeLens.on(m=>{if(m.op==='quality')configure(m);});
  for(const event of ['loadedmetadata','loadeddata','playing','yt-navigate-finish','yt-page-data-updated']){
    document.addEventListener(event,apply,true);
  }
  document.addEventListener('resize',e=>{
    if((preferred||musicCap)&&e.target===TubeLens.video())apply();
  },true);
  window.addEventListener('pagehide',()=>{clearTimeout(timer);timer=0;});
  TubeLens.ready(apply);
  return {status,select,apply,resolve,name};
})();
