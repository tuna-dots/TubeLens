(()=>{
  if(!TubeLens.watch)return;
  const cc=Captions.create();
  TubeLensTranslate.bind(cc);
  let ui,player,hooked,prevMeta='',prevAt=0,fullscreen=!!TubeLens.options.full;
  const delayFor=video=>globalThis.TLMobileDelay?.current(video);
  let reported='',pendingPaint=false,paintAttempts=0;
  // A desktop YouTube miniplayer may keep the same video and document
  // alive on the home route. Only the watch page owns these controls.
  function onWatchPage(){
    return /^\/(?:watch\/?$|live\/|embed\/)/.test(location.pathname);
  }
  function syncRoute(){
    const away=!onWatchPage();
    html()?.toggleAttribute('data-tl-off-watch',away);
    if(away){cancelAutoplay();nextEnd=null;}
    return !away;
  }
  // A decoded frame can precede the watch controls, sidebar and even DOMContentLoaded.
  // Release the native cover only for a presented frame of the selected video.
  let frameTicket;
  function firstFrame(v){
    const id=new URL(location.href).searchParams.get('v');
    if(!id||!v||document.hidden||!onWatchPage()||reported===id||
       (frameTicket?.video===v&&frameTicket.id===id))return;
    const ticket=frameTicket={id,video:v};
    const presented=()=>{
      if(frameTicket!==ticket)return;
      frameTicket=null;
      if(reported===id||document.hidden||!onWatchPage()||v!==TubeLens.video()||
         id!==new URL(location.href).searchParams.get('v')||!v.isConnected||v.readyState<2||
         !v.videoWidth||!v.videoHeight||v.seeking||v.ended)return;
      const el=document.querySelector('#movie_player');
      if(!el?.contains(v)||el.matches('.ad-showing,.ad-interrupting,.ytp-player-minimized'))return;
      try{
        const raw=el.wrappedJSObject||el;
        const playing=raw.getVideoData?.()?.video_id;
        const expected=raw.getPlayerResponse?.()?.videoDetails?.videoId;
        if((playing||expected)!==id||expected&&expected!==id)return;
      }catch{return;}
      const box=v.getBoundingClientRect();
      if(box.width<=0||box.height<=0||box.bottom<=0||box.top>=innerHeight)return;
      reported=id;
      TubeLens.send('watchReady',{id,frame:true});
      requestAnimationFrame(revealRelated);
    };
    if(typeof v.requestVideoFrameCallback==='function')v.requestVideoFrameCallback(presented);
    else requestAnimationFrame(presented);
  }
  function reportPaint(){
    if(pendingPaint||document.hidden||!ui||!onWatchPage())return;
    const id=new URL(location.href).searchParams.get('v');
    if(!id||reported===id)return;
    if(hooked?.videoWidth&&hooked.readyState>=2)firstFrame(hooked);
    pendingPaint=true;
    // Allow the new player geometry and controls to reach the compositor
    // before releasing the native preview. Network completion is unrelated.
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      pendingPaint=false;
      if(reported===id||document.hidden||!player?.isConnected||!hooked?.isConnected||
         id!==new URL(location.href).searchParams.get('v'))return;
      // The initial skeleton can have a sized but empty player. A decoded
      // frame, the real title or an error UI distinguishes the watch page.
      // A painted video should not wait for unrelated sidebar HTML to finish.
      const decoded=hooked.readyState>=2;
      if(player.contains(hooked)&&(decoded||document.readyState!=='loading'&&(
          document.querySelector('#above-the-fold #title h1,ytd-watch-metadata h1')?.textContent?.trim()||
          player.querySelector('.ytp-error-content-wrap,.ytp-error-message-renderer')))){
        const controls=document.getElementById('tubelens-controls');
        const bounds=player.getBoundingClientRect();
        if(controls?.clientWidth&&controls.clientHeight&&bounds.height>0&&bounds.top>=-2&&bounds.top<innerHeight){
          reported=id;
          TubeLens.send('watchReady',{id});
          requestAnimationFrame(revealRelated);
          return;
        }
      }
      if(++paintAttempts<45){
        pendingPaint=true;
        setTimeout(()=>{pendingPaint=false;reportPaint()},85);
      }
    }));
  }
  let resumeOnce=null;
  function restore(){
    if(!resumeOnce||!ui||!hooked)return;
    if(Date.now()>resumeOnce.until||resumeOnce.id!==new URL(location.href).searchParams.get('v')){
      resumeOnce=null;return;
    }
    if((resumeOnce.muted||resumeOnce.paused)&&!hooked.muted)hooked.muted=true;
    if(player.matches('.ad-showing,.ad-interrupting')||hooked.readyState<1)return;
    const saved=resumeOnce;resumeOnce=null;
    delayFor(hooked)?.stop(false);
    ui.resume(saved);
    TubeLens.log('restored paused='+saved.paused+' time='+saved.time);
  }
  const html=()=>document.documentElement;
  html()?.toggleAttribute('data-tubelens-full',fullscreen);
  // Keep the recommendation list out of the initial layout. Never block
  // the player, captions, chat, title, or an interaction during a slow load.
  let openingTimer;
  function revealRelated(){
    clearTimeout(openingTimer);
    document.removeEventListener('pointerdown',revealRelated,true);
    document.removeEventListener('keydown',revealRelated,true);
    html()?.removeAttribute('data-tl-opening');
  }
  if(onWatchPage()&&html()){
    html().setAttribute('data-tl-opening','');
    openingTimer=setTimeout(revealRelated,5500);
    document.addEventListener('pointerdown',revealRelated,true);
    document.addEventListener('keydown',revealRelated,true);
  }
  const autoplaySeconds=8;
  const nativeCancelSelector='.ytp-autonav-endscreen-cancel-button,.ytp-autonav-endscreen-upnext-cancel-button';
  let nextEnd,autoplayTimer;
  let background=false,playlistPlan,playlistTimer,playlistEnding=false,playlistStopped=false;
  const prepareLead=22;
  let warm=null;
  function sameRoute(href){
    if(href===location.href)return true;
    try{
      const a=new URL(href),b=new URL(location.href);
      // The player removes its start timestamp during some handoffs.
      // Changes to the watch destination, row or playlist are significant.
      if(a.origin!==b.origin||a.pathname!==b.pathname||a.pathname!=='/watch')return false;
      for(const u of [a,b]){u.searchParams.delete('t');u.searchParams.delete('start');u.searchParams.sort();}
      return a.href===b.href;
    }catch{return false;}
  }
  function keepForSeek(video,target){
    return video&&warm&&background&&!playlistStopped&&TubeLens.options.ads&&warm.video===video&&
      sameRoute(warm.href)&&warm.src===video.currentSrc&&target<video.duration&&
      (video.duration-target)/(video.playbackRate||1)<=prepareLead;
  }
  function discardWarm(){
    if(warm)TubeLens.send('discardTrack');
    warm=null;
  }
  function cancelPlaylist(keep=false){
    if(!keep)discardWarm();
    clearTimeout(playlistTimer);
    if(playlistPlan)TubeLens.send('playlistTransition',{id:playlistPlan.next.id,next:''});
    playlistPlan=null;
    playlistEnding=false;
  }
  function canHandoff(video){
    const sleepUntil=TubeLens.options.sleepUntil;
    return background&&!playlistStopped&&!!video&&!video.loop&&!video.seeking&&
      !(sleepUntil>Date.now()&&sleepUntil-Date.now()<2500)&&
      !delayFor(video)&&!TubeLens.live()&&onWatchPage()&&
      !!window.TubeLensAdjacent?.autoplayEnabled()&&/[?&]list=/.test(location.search);
  }
  function preparePlaylist(video,ahead=false){
    if(playlistEnding||video.ended&&playlistPlan?.video===video)return;
    const remaining=(video.duration-video.currentTime)/(video.playbackRate||1);
    if(video.seeking&&keepForSeek(video,video.currentTime))return;
    const eligible=canHandoff(video)&&Number.isFinite(remaining);
    // After a forward skip into the tail of a track, unmetered Wi-Fi may
    // prepare the next verified row sooner. Do not hold it for a whole song.
    if(warm?.early&&remaining<=prepareLead)warm.early=false;
    if(warm&&(!eligible||(warm.early?Date.now()-warm.at>18000:remaining>prepareLead+1)||
        !sameRoute(warm.href)||warm.src!==video.currentSrc||
        warm.video!==video||!TubeLens.options.ads))discardWarm();
    if(!warm&&eligible&&(remaining<=prepareLead||ahead)&&remaining>2&&!video.paused&&!video.ended&&
       TubeLens.options.ads&&TubeLens.options.epoch&&video.duration>30&&
       !(TubeLens.options.sleepUntil>Date.now()&&TubeLens.options.sleepUntil-Date.now()<(remaining+3)*1000)){
      const candidate=window.TubeLensAdjacent.playlistHandoff?.();
      if(candidate&&candidate.next!==candidate.id&&Number.isInteger(candidate.index)){
        const early=ahead&&remaining>prepareLead;
        warm={video,href:location.href,src:video.currentSrc,key:candidate.key,ready:false,early,at:Date.now()};
        TubeLens.send('prepareTrack',{id:candidate.id,next:candidate.next,index:candidate.index,ahead:early});
      }
    }
    if(!eligible||remaining>1.5){
      if(playlistPlan?.video===video)cancelPlaylist(!!warm&&eligible);
      return;
    }
    // Gecko can dispatch the last timeupdate with paused or ended set before
    // dispatching ended. Keep an existing reservation through that boundary.
    if(video.paused||video.ended||remaining<0)return;
    if(playlistPlan?.video===video&&sameRoute(playlistPlan.href)&&
       playlistPlan.src===video.currentSrc)return;
    const next=window.TubeLensAdjacent.playlistHandoff?.();
    if(!next)return;
    if(playlistPlan)cancelPlaylist();
    if(warm&&warm.key!==next.key)discardWarm();
    playlistPlan={video,href:location.href,src:video.currentSrc,next,at:Date.now(),
      duration:video.duration,matched:contentId(video,false)===next.id};
    TubeLens.send('playlistTransition',{id:next.id,next:next.next});
    TubeLens.send('musicTrace',{event:'prepared'});
  }
  // Only a fresh watch document gets the early response filter before the
  // player can consume a previously prepared ad. Never derive this URL from
  // a recommendation, a DOM link or an ad clip.
  // Only detach a finished source after validating the exact playlist
  // successor. load() aborts pending decoder and MediaSource operations.
  function releaseEndedSource(video){
    if(!video?.ended||video.seeking||video.loop||video!==TubeLens.video())return;
    try{
      if(video.srcObject)video.srcObject=null;
      video.removeAttribute('src');
      for(const source of video.querySelectorAll('source'))source.removeAttribute('src');
      video.load();
      TubeLens.send('musicTrace',{event:'sourceReleased'});
    }catch{}
  }
  function filteredHandoff(next,video){
    if(!TubeLens.options.ads||!TubeLens.options.epoch||!Number.isInteger(next.index)||
       next.index<2||next.index>99999||!/^[-\w]{11}$/.test(next.next))return false;
    try{
      const source=new URL(location.href),list=source.searchParams.get('list');
      if(source.origin!=='https://www.youtube.com'||source.pathname!=='/watch'||
         !list||!/^[-\w]{2,100}$/.test(list)||source.searchParams.get('v')!==next.id)return false;
      const dest=new URL('/watch',source.origin);
      dest.searchParams.set('v',next.next);
      dest.searchParams.set('list',list);
      dest.searchParams.set('index',String(next.index));
      for(const key of ['hl','gl']){
        const value=source.searchParams.get(key);
        if(value&&/^[-\w]{2,16}$/.test(value))dest.searchParams.set(key,value);
      }
      if((warm?.ready||warm?.renew)&&warm.key===next.key&&sameRoute(warm.href)&&
         warm.video===video&&warm.src===video.currentSrc){
        const renew=!!warm.renew;
        releaseEndedSource(video);
        TubeLens.send('activateTrack',{id:next.id,next:next.next,index:next.index,order:next.order,renew});
        return true;
      }
      discardWarm();
      dest.hash='tl-shield';
      location.replace(dest.href);
      releaseEndedSource(video);
      return true;
    }catch{return false;}
  }
  function endPlaylist(video,movie,event,early=false){
    if(playlistEnding||!canHandoff(video)){
      TubeLens.send('musicTrace',{event:playlistStopped?'listStopped':'listOff'});
      return;
    }
    const planned=playlistPlan;
    const href=location.href,src=video.currentSrc;
    const verified=event?.isTrusted&&planned?.video===video&&sameRoute(planned.href)&&planned.src===src;
    // A synthetic end or a pre-end observation must not consume the later
    // browser event. Do not advance based on a timer or a partial last frame.
    if(early&&!verified)return false;
    let next=window.TubeLensAdjacent.playlistHandoff?.();
    if(!next&&verified&&TubeLens.options.ads&&TubeLens.options.epoch&&
       Date.now()-planned.at<=2500&&Date.now()>=planned.at){
      const recent=planned.matched&&video.duration===planned.duration&&
        Math.abs(video.duration-video.currentTime)<.2&&warm?.ready&&warm.key===planned.next.key;
      if(window.TubeLensAdjacent.stillNext?.(planned.next,recent))next=planned.next;
    }
    if(!next||planned&&planned.next.key!==next.key){
      if(early)return false;
      const reason=!event?.isTrusted?'syntheticEnd':!planned?'noPlan':planned.video!==video?'differentVideo':
        !sameRoute(planned.href)?'routeChanged':planned.src!==src?'sourceChanged':next?'rowChange':'rowGone';
      TubeLens.send('musicTrace',{event:reason});
      TubeLens.send('musicTrace',{event:'listMissing'});
      return;
    }
    if(early&&(!warm?.ready&&!warm?.renew||next.key!==warm.key))return false;
    playlistEnding=true;
    if(!planned){
      playlistPlan={video,href,src,next};
      TubeLens.send('playlistTransition',{id:next.id,next:next.next});
    }
    TubeLens.send('musicTrace',{event:'boundary'});
    TubeLens.send('musicTrace',{event:'ended'});
    if(verified&&filteredHandoff(next,video)){
      // Do not let a competing SPA transition start a queued clip on the old player.
      event.stopImmediatePropagation();
      TubeLens.send('musicTrace',{event:'filteredRoute'});
      return true;
    }
    if(early){playlistEnding=false;return false;}
    // Give YouTube its own first chance to advance. The action checks the
    // current playlist index again even when the URL hasn't changed yet.
    playlistTimer=setTimeout(()=>{
      if(!canHandoff(video)||location.href!==href||video!==TubeLens.video()||
         src!==video.currentSrc||!video.ended||!movie.isConnected||!movie.contains(video)||
         nativeCountdown(movie)||visibleNativeCancel(movie))return;
      if(next.play())TubeLens.send('musicTrace',{event:'advance'});
    },550);
  }
  function cancelAutoplay(){
    clearTimeout(autoplayTimer);
    if(!nextEnd||nextEnd.done)return;
    nextEnd.done=true;
    if(nextEnd.seconds!=null){ui?.setCountdown?.(null);nextEnd.seconds=null;}
  }
  function visibleNativeCancel(movie){
    const card=movie.querySelector('.ytp-autonav-endscreen:not([hidden],[aria-hidden=true])');
    const button=card?.querySelector(nativeCancelSelector);
    if(button?.getClientRects().length&&!button.matches('[disabled],[aria-disabled=true]')&&
       getComputedStyle(button).visibility==='visible')return button;
  }
  function nativeCountdown(movie){
    try{
      const api=movie.wrappedJSObject||movie;
      return api.getAutonavState?.()===3;
    }catch{}
    return false;
  }
  function updateAutoplay(playNow=false){
    clearTimeout(autoplayTimer);
    const end=nextEnd;
    if(!end||end.done)return;
    const {video,movie}=end;
    const adjacent=window.TubeLensAdjacent;
    if(location.href!==end.href||TubeLens.video()!==video||video.currentSrc!==end.src||!video.ended||video.seeking||
       video.loop||!movie.isConnected||!movie.contains(video)||movie.matches('.ad-showing,.ad-interrupting,.ytp-player-minimized')||
       background||document.hidden||html().matches('[data-tubelens-mini],[data-tl-pip]')||TubeLens.live()||!adjacent){
      cancelAutoplay();return;
    }
    const nativeCancel=visibleNativeCancel(movie);
    if(!adjacent.autoplayEnabled()){
      if(end.seconds!=null){ui?.setCountdown?.(null);end.seconds=null;}
      if(nativeCancel){cancelAutoplay();nativeCancel.click();return;}
      // The original player often builds its end screen just after HTML media ends.
      end.disabledAt??=Date.now();
      if(Date.now()-end.disabledAt>=3000){cancelAutoplay();return;}
      autoplayTimer=setTimeout(updateAutoplay,250);
      return;
    }
    if(end.disabledAt!=null||nativeCancel||nativeCountdown(movie)){
      cancelAutoplay();return;
    }
    if(!delayFor(video)){
      const now=Date.now();
      end.readyAt??=now;
      // Pin the original destination. The recommendation rail can reorder while
      // the counter is running, and metadata often arrives after the first frame.
      if(!end.target&&ui?.setCountdown)end.target=adjacent.autoplayTarget();
      if(!end.target){
        if(now-end.readyAt>=3000){cancelAutoplay();return;}
      }else{
        end.until??=now+autoplaySeconds*1000;
        const seconds=Math.ceil((end.until-now)/1000);
        if(playNow===true||seconds<=0){
          cancelAutoplay();
          end.target.play();
          return;
        }
        if(end.seconds!==seconds){
          if(end.seconds!=null&&(!end.target.title||!end.target.channel)){
            const meta=adjacent.autoplayTarget();
            if(meta?.id===end.target.id){
              end.target.title||=meta.title;
              end.target.channel||=meta.channel;
            }
          }
          end.seconds=seconds;
          ui.setCountdown(seconds,cancelAutoplay,end.target,()=>{
            if(nextEnd===end&&!end.done)updateAutoplay(true);
          });
        }
      }
    }
    autoplayTimer=setTimeout(updateAutoplay,250);
  }
  function startAutoplay(video,event){
    const movie=document.getElementById('movie_player');
    if(playlistEnding||!video.ended||!movie?.contains(video))return;
    if(nextEnd?.video===video&&nextEnd.href===location.href&&nextEnd.src===video.currentSrc)return;
    cancelAutoplay();
    nextEnd={video,movie,href:location.href,src:video.currentSrc};
    if(background){
      endPlaylist(video,movie,event);
      if(!playlistEnding)nextEnd=null;
    }else updateAutoplay();
  }
  // Gecko can mark the *song* ended on its last timeupdate or pause,
  // before the player replaces the active video for a post-roll. Take
  // that first trusted terminal event, while the exact source still exists.
  function terminal(event){
    const video=event.target;
    if(!playlistPlan||playlistEnding||!background||!event.isTrusted||!video.ended||
       !TubeLens.options.ads||!TubeLens.options.epoch||playlistPlan.video!==video||
       !onWatchPage()||video!==TubeLens.video()||!canHandoff(video))return;
    const movie=document.getElementById('movie_player');
    if(!movie?.contains(video))return;
    if(event.type==='ended')startAutoplay(video,event);
    else if(endPlaylist(video,movie,event,true))
      TubeLens.send('musicTrace',{event:'terminalClaim'});
  }
  for(const name of ['timeupdate','pause','ended'])window.addEventListener(name,terminal,true);
  document.addEventListener('tubelens-autoplay-change',()=>{
    if(!window.TubeLensAdjacent?.autoplayEnabled())cancelPlaylist();
    if(nextEnd?.done&&!window.TubeLensAdjacent?.autoplayEnabled()){
      nextEnd.done=false;
      nextEnd.disabledAt=Date.now();
    }
    updateAutoplay();
  });
  document.addEventListener('tubelens-watch-leave',()=>{cancelPlaylist();cancelAutoplay();});
  document.addEventListener('yt-navigate-start',()=>clearTimeout(playlistTimer));
  document.addEventListener('click',e=>{
    if(e.target.closest?.(nativeCancelSelector+',.ytp-autonav-endscreen-upnext-play-button,.ytp-next-button,.ytp-prev-button')){
      cancelPlaylist();
      cancelAutoplay();
    }
  },true);
  let delayedEndCheck;
  function syncEnded(video){
    // Mark only this media element so a reused player cannot hide its next video.
    clearTimeout(delayedEndCheck);
    const tail=video.ended&&!!delayFor(video);
    video.toggleAttribute('data-tubelens-ended',video.ended&&!tail);
    if(tail&&!document.hidden)delayedEndCheck=setTimeout(()=>{
      if(video!==hooked)return;
      syncEnded(video);
      const now=Date.now();
      if(!delayFor(video)||now-prevAt>2200){prevAt=now;sample();}
    },250);
  }
  // The compositor follows MotionEvents in Android's stationary parent.
  // Report only region changes, never per-move coordinates or DOM contents.
  function observeDragRegion(){
    const layer=document.getElementById('tubelens-controls'),seek=layer.querySelector('input[type=range]');
    const sheet=document.getElementById('tubelens-sheet');
    let previous='',queued=false,metrics=null;
    function syncRail(){
      const root=html();
      const open=fullscreen&&layer.hasAttribute('data-open')&&root.hasAttribute('data-tubelens-tapped')&&
        (!seek.hidden||layer.hasAttribute('data-live'))&&sheet.hidden&&!document.hidden&&
        !layer.hasAttribute('data-ad')&&!root.matches('[data-tubelens-mini],[data-tubelens-dragging],[data-tubelens-reader]');
      root.toggleAttribute('data-tl-native-actions',open);
    }
    function measure(){
      queued=false;
      // Opening the controls only changes visibility. Reuse the two drag
      // limits rather than flushing layout after every tap.
      if(!metrics)metrics={width:innerWidth,height:innerHeight};
      const {width,height}=metrics;
      let bottom=0;
      if(!layer.hasAttribute('data-ad')&&sheet.hidden&&!document.hidden&&
          (window.visualViewport?.scale||1)<=1.03){
        bottom=metrics.bottom??=layer.getBoundingClientRect().bottom;
        if(layer.hasAttribute('data-open')&&!seek.hidden){
          const top=metrics.seekTop??=seek.getBoundingClientRect().top;
          bottom=Math.min(bottom,top);
        }
      }
      bottom=Math.max(0,Math.floor(bottom));
      const key=[fullscreen,width,height,bottom].join('/');
      if(key!==previous){previous=key;TubeLens.send('dragRegion',{bottom,full:fullscreen,width,height});}
    }
    function schedule(){if(!queued){queued=true;requestAnimationFrame(measure);}}
    function invalidate(){metrics=null;schedule();}
    const observer=new MutationObserver(records=>{
      syncRail();
      if(records.some(r=>r.attributeName!=='data-open'&&r.attributeName!=='data-tubelens-tapped'))invalidate();
      else schedule();
    });
    observer.observe(layer,{attributes:true,attributeFilter:['data-open','data-ad','data-live','data-ended']});
    observer.observe(seek,{attributes:true,attributeFilter:['hidden']});
    observer.observe(sheet,{attributes:true,attributeFilter:['hidden']});
    observer.observe(html(),{attributes:true,attributeFilter:[
      'data-tubelens-full','data-tubelens-tapped','data-tubelens-mini','data-tubelens-dragging','data-tubelens-reader'
    ]});
    const sizes=new ResizeObserver(invalidate);
    sizes.observe(layer);sizes.observe(seek);
    window.addEventListener('resize',invalidate);
    window.visualViewport?.addEventListener('resize',invalidate);
    document.addEventListener('visibilitychange',()=>{syncRail();invalidate()});
    TubeLens.on(m=>{if(['init','show','full','resize'].includes(m.op))invalidate();});
    syncRail();
    schedule();
  }
  function viewport(){
    if(!document.head)return;
    let meta=document.head.querySelector('meta[name="viewport"]');
    if(!meta){meta=document.createElement('meta');meta.name='viewport';document.head.append(meta);}
    const value='width=device-width, initial-scale=1, viewport-fit=cover';
    if(meta.content!==value)meta.content=value;
    document.head.querySelectorAll('meta[name=viewport]').forEach(n=>{if(n!==meta)n.remove()});
  }
  const obs=new MutationObserver(()=>{if(document.head){viewport();obs.disconnect();}});
  obs.observe(document,{childList:true,subtree:true});
  let lastOffsetX,lastOffsetY;
  function align(){
    const vp=window.visualViewport;
    if(!vp||!html())return;
    const x=vp.scale<=1.01?Math.round(vp.offsetLeft):0;
    const y=vp.scale<=1.01?Math.round(vp.offsetTop):0;
    if(x!==lastOffsetX){lastOffsetX=x;html().style.setProperty('--tubelens-ox',x+'px');}
    if(y!==lastOffsetY){lastOffsetY=y;html().style.setProperty('--tubelens-oy',y+'px');}
  }
  let lastBounds='',lastLayout='',geometry,dragging=false;
  // A single live layer follows the gesture. Commit layout and remove the
  // transform together so no paint can show the old size or a frozen cover.
  const clearZoom=()=>{
    dragging=false;
    html()?.removeAttribute('data-tubelens-dragging');
    html()?.removeAttribute('data-tl-zoom');
    player?.style.removeProperty('--tl-transform');
    const sub=document.getElementById('tubelens-subtitle');
    sub?.style.removeProperty('--tl-center');
    sub?.style.removeProperty('--tl-bottom');
  };
  TubeLens.onScreenFrame(m=>{
    if(!dragging||!geometry||!player||!!m.fromFull!==fullscreen||!TubeLens.options.tablet)return;
    const {normalW,normalH,width,h}=geometry;
    const aspect=hooked?.videoWidth&&hooked.videoHeight?hooked.videoWidth/hooked.videoHeight:16/9;
    const fit=html().hasAttribute('data-tubelens-crop')?Math.max:Math.min;
    const ratio=fit(width,aspect*h)/Math.min(normalW,aspect*normalH);
    const t=Math.max(0,Math.min(1,m.value/10000)),f=fullscreen?1-t:t;
    const scale=(1+(ratio-1)*f)/(fullscreen?ratio:1);
    const cx=(normalW+(width-normalW)*f)/2,cy=(normalH+(h-normalH)*f)/2;
    const x=cx-scale*(fullscreen?width:normalW)/2,y=cy-scale*(fullscreen?h:normalH)/2;
    if(!html().hasAttribute('data-tl-zoom'))html().setAttribute('data-tl-zoom','');
    player.style.setProperty('--tl-transform','translate3d('+x+'px,'+y+'px,0) scale('+scale+')');
    const sub=document.getElementById('tubelens-subtitle');
    if(sub){
      sub.style.setProperty('--tl-center',cx+'px');
      sub.style.setProperty('--tl-bottom',2*cy+'px');
    }
  });
  function dimensions(){
    const w=document.documentElement.clientWidth||innerWidth;
    const vp=window.visualViewport;
    const h=vp?.scale<=1.01?Math.round(vp.height):document.documentElement.clientHeight||innerHeight;
    const width=vp?.scale<=1.01?Math.min(w,Math.round(vp.width)):w;
    if(!width||!h)return;
    align();
    const layoutKey=[width,h,fullscreen,!!TubeLens.options.tablet].join('/');
    if(layoutKey===lastLayout)return;
    lastLayout=layoutKey;
    html().style.setProperty('--tubelens-vw',width+'px');
    html().style.setProperty('--tubelens-vh',h+'px');
    // Use the available app window, not the physical display (split screen, keyboard).
    const split=!!TubeLens.options.tablet&&width>=900&&width>h&&h>=300;
    const normalW=width-(split?Math.min(510,Math.max(360,Math.round(width*.34))):0);
    const normalH=Math.round(Math.max(Math.min(182,h*.75),Math.min(Math.round(normalW*9/16),Math.round(h*(split ? .70 : .54)))));
    geometry={normalW,normalH,width,h};
    const wide=split&&!fullscreen,videoWidth=fullscreen?width:normalW,side=width-videoWidth;
    html().toggleAttribute('data-tubelens-wide',wide);
    html().style.setProperty('--tubelens-player-w',videoWidth+'px');
    html().style.setProperty('--tubelens-side-w',side+'px');
    const height=fullscreen?h:normalH;
    html().style.setProperty('--tubelens-h',Math.round(height)+'px');
    const key=[width,h,videoWidth,Math.round(height)].join('/');
    if(!fullscreen&&key!==lastBounds){
      lastBounds=key;
      TubeLens.send('bounds',{width,height:h,videoWidth,videoHeight:Math.round(height)});
    }
  }
  function metadata(){
    const h=document.querySelector('ytd-watch-metadata h1 yt-formatted-string,#above-the-fold #title h1');
    const channel=document.querySelector('#owner ytd-channel-name a,#owner #channel-name');
    const title=(h?.textContent||document.querySelector('meta[property="og:title"]')?.content||'').trim().slice(0,220);
    const artist=(channel?.textContent||'').trim().slice(0,100);
    if(title&&prevMeta!==title+'|'+artist){
      prevMeta=title+'|'+artist;TubeLens.send('meta',{title,artist});
    }
  }
  // MediaSession PLAYING also covers pre-rolls. Check the actual clip
  // against the watch response before reporting progress to the native side.
  function contentId(video,ad){
    if(!background||ad||video.paused||video.ended||video.seeking||video.readyState<2||
       !Number.isFinite(video.duration)||!/[?&]list=/.test(location.search))return '';
    try{
      const node=document.getElementById('movie_player'),api=node.wrappedJSObject||node;
      const data=api.getVideoData(),info=api.getPlayerResponse().videoDetails;
      const id=new URL(location.href).searchParams.get('v');
      if(!data.isAd&&id&&info.videoId===id&&data.video_id===id&&
         Math.abs(Number(info.lengthSeconds)-video.duration)<2)return id;
    }catch{}
    return '';
  }
  function sample(){
    if(!onWatchPage())return;
    const v=TubeLens.video();
    if(!v||v.closest('.ytp-player-minimized,ytd-miniplayer'))return;
    const ad=!!document.querySelector('#movie_player.ad-showing,#movie_player.ad-interrupting');
    const delay=ad?null:delayFor(v);
    TubeLens.send('media',{ad,contentId:contentId(v,ad),id:new URL(location.href).searchParams.get('v'),
      muted:delay?.muted??v.muted,repeat:v.loop,t:Math.round((delay?.time()??v.currentTime)*1000),
      d:!TubeLens.live()&&Number.isFinite(v.duration)?Math.round(v.duration*1000):0,
      playing:delay?!delay.paused:!v.paused&&!v.ended,ready:v.readyState,
      buffering:!delay&&(v.seeking||v.readyState<3),
      hidden:document.hidden,w:v.videoWidth,h:v.videoHeight,rate:v.playbackRate});
  }
  function diagnose(){
    if(!TubeLens.debug||document.hidden)return;
    const sels=['#movie_player','video.html5-main-video','#tubelens-controls','#tubelens-row','#tubelens-sheet','#tubelens-reader','#columns','#above-the-fold','#primary','#related','#comments','ytd-comment-thread-renderer','ytd-live-chat-frame','.caption-window'];
    const names=sels.map(s=>[s,document.querySelectorAll(s)]).filter(([,a])=>a.length).map(([s,a])=>s+'('+a.length+')='+TubeLens.rect(a[0])).join(' ');
    const cap=cc.state(),p=player?.wrappedJSObject;
    if(TubeLens.live()){
      const frame=document.querySelector('ytd-live-chat-frame#chat');
      const info=n=>n?n.localName+'#'+n.id+'='+TubeLens.rect(n):'-';
      const tags=[...document.querySelectorAll('#above-the-fold *')].filter(n=>n.children.length===0&&n.textContent?.trim()==='실시간 채팅');
      for(let n of tags.slice(0,1)){
        const chain=[];for(let i=0;n&&i<8;n=n.parentElement,i++)chain.push(info(n));TubeLens.log('teaser '+chain.join(' '));
      }
      TubeLens.log('live '+[frame,frame?.parentElement,frame?.querySelector('iframe'),frame?.querySelector('#show-hide-button')].map(info).join(' ')+' closed='+frame?.hasAttribute('collapsed')+' meta='+[...document.querySelectorAll('ytd-watch-metadata *')].filter(n=>/chat/i.test(n.localName+' '+n.id+' '+(n.className||''))).slice(0,9).map(info).join(' '));
    }
    let q='';try{q=String(p?.getPlaybackQuality?.());}catch{}
    TubeLens.log('watch '+innerWidth+'x'+innerHeight+' vp='+Math.round(visualViewport.width)+' offset='+[visualViewport.offsetLeft,visualViewport.offsetTop].map(Math.round).join(',')+' html='+html().scrollWidth+
      ' cc='+cap.tracks.length+'/'+cap.enabled+'/'+cap.selected+' quality='+q+' body='+TubeLens.rect(document.body)+' '+names);
  }
  function enable(){
    if(!onWatchPage())return;
    const movie=document.querySelector('#movie_player');
    const v=TubeLens.video();
    if(!movie||!v||!document.body||!movie.contains(v))return;
    syncEnded(v);
    const mounted=player!==movie||hooked!==v||!ui;
    if(mounted){
      if(hooked!==v)hooked?.removeAttribute('data-tubelens-ended');
      hooked=v;player=movie;
      for(let parent=movie.parentElement;parent&&parent.tagName!=='YTD-WATCH-FLEXY';parent=parent.parentElement){
        if(parent===document.body||parent===html())break;
        parent.classList.add('tubelens-player-parent');
      }
      if(!ui){ui=TouchPlayer.make(cc);observeDragRegion();}
      html().setAttribute('data-tubelens-ready','');
      dimensions();metadata();ui.layout();ui.onFull(fullscreen,false);
      if(TubeLens.debug)TubeLens.log('ready parents '+[...document.querySelectorAll('.tubelens-player-parent')].map(e=>e.tagName+'#'+e.id).join('/'));
    }
    reportPaint();
    restore();
    return mounted;
  }
  function refresh(){
    if(!syncRoute()||document.hidden)return;
    let mounted;
    try{mounted=enable();}catch(e){TubeLens.log('mount '+e.name+' '+e.lineNumber);return;}
    if(!ui)return;
    if(!mounted){metadata();ui.layout();}
    cc.update();LensQuality.apply();ui.render(false,hooked.readyState<2);
  }
  // Media events and page-data changes mount the UI immediately. Timers
  // only recover missed mounts; don't force layout at every startup tick.
  function recoverMount(){
    if(!ui||!player?.isConnected||!hooked?.isConnected||hooked!==TubeLens.video())refresh();
  }
  let resizeTask,settledRefresh,routeRefresh,resizeQueued=false;
  function resize(){
    if(TubeLens.options.tablet&&ui)dimensions();
    else if(ui&&!resizeQueued&&!document.hidden){
      // Window and visualViewport often report the same rotation. Fit the
      // video on the next frame and let the rest of the page settle separately.
      resizeQueued=true;
      requestAnimationFrame(()=>{resizeQueued=false;if(!document.hidden)dimensions();});
    }
    clearTimeout(resizeTask);
    resizeTask=setTimeout(()=>{dimensions();refresh();if(TubeLens.debug)diagnose();},130);
  }
  function setFull(value){
    html()?.toggleAttribute('data-tubelens-full',value);
    if(fullscreen===value)return;
    fullscreen=value;
    clearZoom();ui?.onFull(fullscreen);dimensions();resize();
  }
  window.addEventListener('resize',resize);
  window.visualViewport?.addEventListener('resize',resize);
  window.visualViewport?.addEventListener('scroll',align,{passive:true});
  TubeLens.on(m=>{
    const v=TubeLens.video();
    const delay=delayFor(v);
    switch(m.op){
      case 'prepareAhead':
        if(background&&v&&v.currentTime<8&&contentId(v,false))preparePlaylist(v,true);
        break;
      case 'reserveTrack':{
        let held=false;
        document.addEventListener('tubelens-held',()=>{held=true;},{once:true});
        document.dispatchEvent(new CustomEvent('tubelens-reserve-check'));
        if(held)TubeLens.send('trackHeld');
        break;
      }
      case 'resumeTrack':{
        if(playlistStopped||!background||!v||!v.paused||v.ended||v.seeking)break;
        const node=document.getElementById('movie_player');
        if(!node||node.matches('.ad-showing,.ad-interrupting'))break;
        try{
          const api=node.wrappedJSObject||node,data=api.getVideoData();
          if(!data.isAd&&data.video_id===new URL(location.href).searchParams.get('v')){
            TubeLens.send('musicTrace',{event:'resumeReady'});
            api.playVideo();
          }
        }catch{}
        break;
      }
      case 'trackReady':if(!m.value)warm=null;else if(warm)warm.ready=true;break;
      case 'renewTrack':if(warm)warm.renew=true;break;
      case 'playlistOrder':window.TubeLensAdjacent?.acceptOrder?.(m.order);break;
      case 'activateTrack':
        window.TubeLensAdjacent?.acceptOrder?.(m.order);
        document.addEventListener('tubelens-activated',()=>TubeLens.send('musicTrace',{event:'activated'}),{once:true});
        document.dispatchEvent(new CustomEvent('tubelens-activate'));
        prevMeta='';
        metadata();
        sample();
        break;
      case 'init':
        if('full' in m)setFull(!!m.full);
        dimensions();
        if(TubeLens.debug)setInterval(diagnose,9000);
        break;
      case 'background':
        background=!!m.value;
        if(background){
          cancelAutoplay();
          if(v)preparePlaylist(v);
        }else cancelPlaylist();
        break;
      case 'sample':
        if(background&&v)preparePlaylist(v);
        sample();
        break;
      case 'restore':
        resumeOnce={...m,until:Date.now()+90000};restore();
        break;
      case 'resize':resize();break;
      case 'uiLanguage':
      case 'config':ui?.render();break;
      case 'drag':
        if(!m.value)clearZoom();
        else {dragging=true;html()?.setAttribute('data-tubelens-dragging','');}
        break;
      case 'show':
        clearZoom();
        html()?.toggleAttribute('data-tubelens-mini',!m.value);
        if(m.value){resize();ui?.show();}
        else {
          cancelAutoplay();
          if(ui?.panel)ui.dismiss();
          ui?.show(false);
        }
        break;
      case 'pip':
        html()?.toggleAttribute('data-tl-pip',!!m.value);
        if(m.value){cancelAutoplay();if(ui?.panel)ui.dismiss();}
        break;
      case 'full':
        setFull(!!m.value);
        break;
      case 'cancelHandoff':
      case 'timerDone':
        playlistStopped=true;
        cancelPlaylist();
        cancelAutoplay();
        break;
      case 'play':
        playlistStopped=false;
        (delay||v)?.play().catch(()=>{});
        if(delay&&v.ended)sample();
        break;
      case 'pause':
        playlistStopped=true;
        cancelPlaylist();
        cancelAutoplay();
        (delay||v)?.pause();
        if(delay&&v.ended)sample();
        break;
      case 'silence':cancelPlaylist();cancelAutoplay();delay?.pause();break;
      case 'seek':cancelPlaylist(keepForSeek(v,m.value/1000));if(v)v.currentTime=m.value/1000;break;
      case 'jump':
        if(v&&Number.isFinite(v.duration)&&!TubeLens.live()&&Math.abs(m.value)===10&&
           !document.querySelector('#movie_player.ad-showing,#movie_player.ad-interrupting')){
          const position=delay?.time()??v.currentTime;
          v.currentTime=Math.max(0,Math.min(v.duration,position+m.value));
        }
        break;
      case 'dismiss':ui?.dismiss();break;
    }
  });
  document.addEventListener('loadeddata',e=>{
    if(background&&e.target===TubeLens.video()&&/[?&]list=/.test(location.search))
      TubeLens.send('musicTrace',{event:'loadedData'});
    if(!document.hidden&&onWatchPage()&&e.target===TubeLens.video()){
      firstFrame(e.target);
      // A paused start may have no playing event.
      if(e.target.paused)refresh();
    }
  },true);
  document.addEventListener('timeupdate',e=>{
    if(background&&e.target.tagName==='VIDEO'&&e.target===TubeLens.video())preparePlaylist(e.target);
    if(e.target!==hooked||!onWatchPage())return;
    syncEnded(hooked);
    if(document.hidden)return;
    const now=Date.now();
    if(now-prevAt>2200){prevAt=now;sample();}
    ui?.render(true);
  },true);
  for(const evt of ['playing','pause','play','seeked','loadedmetadata','ended','ratechange','volumechange']){
    document.addEventListener(evt,e=>{
      if(e.target!==TubeLens.video()||!onWatchPage())return;
      if(nextEnd&&!e.target.ended){cancelAutoplay();nextEnd=null;}
      if(evt==='loadedmetadata'&&background&&/[?&]list=/.test(location.search))
        TubeLens.send('musicTrace',{event:'metadata'});
      if(evt==='playing')playlistStopped=false;
      if(evt==='playing'&&background){
        if(playlistEnding||/[?&]list=/.test(location.search)){
          const isAd=!!document.querySelector('#movie_player.ad-showing,#movie_player.ad-interrupting');
          TubeLens.send('musicTrace',{event:isAd?'adPlaying':'playing'});
        }
        if(playlistEnding||playlistPlan?.href&&playlistPlan.href!==location.href){
          clearTimeout(playlistTimer);
          playlistEnding=false;
          playlistPlan=null;
        }
      }
      // The normal end boundary can emit pause before ended. Preserve the
      // verified transition unless the media stopped short of its ending.
      if(evt==='pause'&&!e.target.ended&&e.target.duration-e.target.currentTime>.18)cancelPlaylist();
      syncEnded(e.target);
      if(!document.hidden){
        if(evt==='loadedmetadata'||evt==='playing'){
          refresh();clearTimeout(settledRefresh);settledRefresh=setTimeout(refresh,640);
        }else{enable();ui?.render(false,evt!=='pause'&&evt!=='ended'&&e.target.readyState<2);}
        if(evt==='playing'||evt==='pause'||evt==='ended')ui?.show();
      }
      if(evt==='ended')startAutoplay(e.target,e);
      sample();
    },true);
  }
  document.addEventListener('waiting',e=>{
    if(e.target===TubeLens.video())sample();
  },true);
  for(const evt of ['emptied','loadstart','seeking'])document.addEventListener(evt,e=>{
    if(e.target!==TubeLens.video())return;
    cancelAutoplay();
    if(evt==='seeking')cancelPlaylist(keepForSeek(e.target,e.target.currentTime));
    else clearTimeout(playlistTimer);
    if(evt!=='seeking'){frameTicket=null;nextEnd=null;syncEnded(e.target);}
    if(!e.target.paused)sample();
  },true);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)cancelAutoplay();
    else {resize();refresh();}
    sample();
  });
  window.addEventListener('popstate',syncRoute);
  for(const evt of ['yt-page-data-updated','yt-navigate-finish','ytd-watch-player-data-changed'])document.addEventListener(evt,()=>{
    syncRoute();
    if(!routeRefresh)routeRefresh=setTimeout(()=>{routeRefresh=0;refresh();},120);
  });
  // Android owns gestures while the card moves. A late touch must not
  // reach the website's drag-to-minimize or long-press menu underneath.
  window.addEventListener('touchstart',e=>{
    if(!html()?.matches('[data-tubelens-mini],[data-tubelens-dragging]'))return;
    e.stopImmediatePropagation();
  },{capture:true,passive:true});
  window.addEventListener('contextmenu',e=>{
    if(!e.target.closest?.('#tubelens-controls,#movie_player video'))return;
    e.preventDefault();e.stopImmediatePropagation();
  },true);
  TubeLens.ready(()=>{
    viewport();dimensions();refresh();sample();
    for(const t of [350,1200,2600])setTimeout(recoverMount,t);
    setInterval(refresh,4100);
    setTimeout(diagnose,3200);setTimeout(diagnose,6700);
  });
})();
