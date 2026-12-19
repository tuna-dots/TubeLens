'use strict';
(()=>{
  let main=false,slots=0,skips=0,observed,background=false;
  const send=(event,detail='')=>document.dispatchEvent(new CustomEvent('tubelens-'+event,{detail}));
  let adReel=false,lastReel='',lastReelAt=0;
  document.addEventListener('tubelens-reel-ad',()=>{adReel=true;});
  function applyPageSettings(){
    if(!TubeLens.options.epoch)return;
    send('shield',TubeLens.options.ads?'on':'off');
    send(TubeLens.options.captions?'caption-read':'caption-off',TubeLens.options.allowAutoCaptions===true?'asr':'');
  }
  document.addEventListener('tubelens-page-ready',()=>{main=true;applyPageSettings();});
  document.addEventListener('tubelens-slot-filtered',()=>{
    slots++;
    if(TubeLens.watch&&slots<=32)TubeLens.send('musicTrace',{event:'filtered'});
  });
  function configure(){
    const opts=TubeLens.options;
    if(!opts.epoch)return;
    document.documentElement?.toggleAttribute('data-tubelens-shield',opts.ads);
    if(main)applyPageSettings();else send('page-check');
    browser.runtime.sendMessage({type:'shield',value:opts.ads,epoch:opts.epoch}).catch(()=>{});
  }
  // Match the site's label, which can differ from the app language.
  const nextLabels=new Set(['다음 동영상','다음 영상','next video','次の動画','下一个视频','下一部影片','下一個影片',
    'siguiente vídeo','siguiente video','próximo vídeo','vidéo suivante','nächstes video','video successivo',
    'следующее видео','sonraki video','الفيديو التالي','अगला वीडियो','video berikutnya','video selanjutnya',
    'video tiếp theo','วิดีโอถัดไป']);
  function skipReel(){
    if(TubeLens.watch||document.hidden||!location.pathname.startsWith('/shorts/'))return false;
    const container=document.getElementById('player-shorts-container');
    if(!container||document.documentElement.hasAttribute('data-tl-shorts'))return false;
    const slot=container.querySelector('#carousel-player-slot')||container.querySelector('shorts-video');
    if(!slot?.getClientRects().length)return false;
    adReel=false;
    send('reel-check');
    if(!adReel&&!slot.querySelector('ytm-reel-ad-renderer,ytm-shorts-ad-renderer,yt-reel-ad-player-overlay-renderer')){
      lastReel='';return false;
    }
    const now=Date.now();
    if(lastReel===location.pathname&&now-lastReelAt<3000)return true;
    // This is the carousel's own next button. Never click an ad, a shop
    // link or a generic "next" control elsewhere on the page.
    const next=Array.from(container.querySelectorAll('button.ytShortsCarouselShortsA11yNavButton')).find(b=>
      !b.disabled&&!b.closest('a,[hidden],[aria-hidden=true],[aria-disabled=true],ytm-reel-ad-renderer,ytm-shorts-ad-renderer')&&
      nextLabels.has(b.getAttribute('aria-label')?.trim().toLowerCase()));
    if(!next)return false;
    lastReelAt=now;lastReel=location.pathname;skips++;next.click();return true;
  }
  const adClass='.ad-showing,.ad-interrupting';
  const buttons='button.ytp-skip-ad-button,button.ytp-ad-skip-button,button.ytp-ad-skip-button-modern,'+
    '.ytp-skip-ad-button button,.ytp-ad-skip-button-container button.ytp-ad-skip-button-slot';
  let active=null,lastButton=null,clickedAt=-Infinity,calledAt=-Infinity;
  const watcher=new MutationObserver(monitor);
  // Cast a wider net only while an ad is active. A countdown can enable the
  // button after playback starts, without any change to the player class.
  const countdown=new MutationObserver(skip);
  function trackAd(player){
    if(active===player)return;
    countdown.disconnect();
    if(player&&TubeLens.watch)TubeLens.send('musicTrace',{event:'adVisible'});
    active=player;lastButton=null;clickedAt=calledAt=-Infinity;
    if(player)countdown.observe(player,{subtree:true,childList:true,attributes:true,
      attributeFilter:['disabled','aria-disabled','hidden','aria-hidden','class']});
  }
  function actionable(button){
    if(button.disabled||button.closest('a,[disabled],[aria-disabled=true],[hidden],[aria-hidden=true]'))return false;
    // A background Gecko surface may have no layout boxes. Restrict this
    // exception to the player's own ad-skip controls, never regular navigation.
    if(TubeLens.watch&&(background||document.hidden))return true;
    const style=getComputedStyle(button);
    return button.getClientRects().length&&style.visibility==='visible'&&Number(style.opacity)!==0;
  }
  function finishAd(player){
    // The main video can keep playing while an ad overlay is mounted.
    const mainVideo=player.querySelector('video.html5-main-video');
    const ad=player.querySelector('.video-ads video:not(.html5-main-video),.ytp-ad-player-overlay video:not(.html5-main-video)');
    if(ad){
      if(ad!==mainVideo&&ad.currentSrc!==mainVideo?.currentSrc)finishTimeline(ad);
      return;
    }
    // Autoplay can reuse the same video element for a pre-roll. Require a
    // separate, identified ad clip and matching metadata for the intended
    // watch video. A CSS class, an overlay or a short duration is insufficient.
    if(!mainVideo||!player.matches('.ad-showing')||mainVideo.duration>180)return;
    try{
      const api=player.wrappedJSObject||player;
      const wanted=new URL(location.href).searchParams.get('v');
      const info=api.getPlayerResponse?.()?.videoDetails;
      const playing=api.getVideoData?.();
      const length=Number(info?.lengthSeconds);
      if(!wanted||info?.videoId!==wanted||info.isLive||playing?.isLive||!(length>0)||
         !Number.isFinite(length)||Math.abs(length-mainVideo.duration)<2)return;
      const clip=playing?.video_id||playing?.videoId;
      if(!/^[\w-]{11}$/.test(clip||'')||clip===wanted)return;
      if(playing.isAd!==true&&api.getAdVideoData?.()?.video_id!==clip)return;
      if(player.matches('.ad-showing')&&mainVideo.isConnected)finishTimeline(mainVideo);
    }catch{}
  }
  function finishTimeline(video){
    if(!video.currentSrc||!video.readyState||video.ended||video.seeking||
       !Number.isFinite(video.duration)||video.duration<=0||video.currentTime>=video.duration)return;
    try{video.currentTime=video.duration;skips++;}catch{}
  }
  function skip(){
    const player=active;
    if(!player||!player.isConnected||!player.matches(adClass)||!TubeLens.options.ads||!TubeLens.options.epoch)return;
    const now=performance.now();
    const target=Array.from(player.querySelectorAll(buttons)).find(actionable);
    if(target&&(target!==lastButton||now-clickedAt>=550)){
      clickedAt=now;lastButton=target;skips++;
      try{target.click();}catch{}
    }
    // A hidden skip control can accept the click but leave the ad running.
    if(!TubeLens.watch||!player.isConnected||!player.matches(adClass)||!TubeLens.options.ads)return;
    // An already buffered break may have a player action before the UI exists.
    if(now-calledAt>=550){
      calledAt=now;
      try{
        const api=player.wrappedJSObject||player;
        if(typeof api.skipAd==='function'){api.skipAd();skips++;}
      }catch{}
    }
    if(player.isConnected&&player.matches(adClass)&&TubeLens.options.ads)finishAd(player);
  }
  function monitor(){
    const enabled=TubeLens.options.ads&&TubeLens.options.epoch;
    const node=enabled?(document.getElementById('movie_player')||document.querySelector('.html5-video-player.ad-showing')):null;
    if(node!==observed){
      watcher.disconnect();observed=node;
      if(node)watcher.observe(node,{attributes:true,attributeFilter:['class']});
    }
    if(!enabled||skipReel()){trackAd(null);return;}
    trackAd(node?.matches(adClass)?node:null);
    skip();
  }
  async function stats(){
    if(!TubeLens.debug)return;
    let result;try{result=await browser.runtime.sendMessage({type:'stats'});}catch{}
    const top=document.querySelector('ytm-mobile-topbar-renderer');
    TubeLens.log('filter main='+main+' enabled='+result?.enabled+' blocked='+result?.stopped+' slots='+slots+' skips='+skips+
      ' top='+(top?[...top.children].map(n=>n.localName+'.'+n.className+'='+TubeLens.rect(n)).join(' '):'-'));
  }
  TubeLens.on(m=>{
    if(m.op==='config'){configure();monitor();}
    if(m.op==='background'){background=!!m.value;monitor();}
    if(m.op==='sample'&&TubeLens.watch)monitor();
    if(m.op==='init'&&TubeLens.debug)setInterval(stats,9000);
  });
  TubeLens.ready(()=>{configure();monitor();setTimeout(stats,3700);});
  for(const name of ['play','playing','loadstart','loadedmetadata','durationchange','yt-page-data-updated','yt-navigate-finish','visibilitychange','pageshow'])
    document.addEventListener(name,monitor,true);
  if(TubeLens.watch)document.addEventListener('timeupdate',e=>{
    if(!observed?.isConnected||!observed.contains(e.target))monitor();
    else if(active&&active.contains(e.target)&&performance.now()-Math.max(clickedAt,calledAt)>=550)skip();
  },true);
  setInterval(monitor,850);
})();
