(()=>{
  if(!TubeLens.watch)return;
  const cc=Captions.create();
  TubeLensTranslate.bind(cc);
  let ui,player,hooked,prevMeta='',prevAt=0,fullscreen=false;
  let reported='',pendingPaint=false,paintAttempts=0;
  function reportPaint(){
    if(reported||pendingPaint||document.hidden||!ui)return;
    const id=new URL(location.href).searchParams.get('v');
    if(!id)return;
    pendingPaint=true;
    // Allow the new player geometry and controls to reach the compositor
    // before releasing the native preview. Network completion is unrelated.
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      pendingPaint=false;
      if(document.hidden||!player?.isConnected||!hooked?.isConnected||
         id!==new URL(location.href).searchParams.get('v'))return;
      const controls=document.getElementById('tubelens-controls');
      const title=document.querySelector('#above-the-fold #title h1,ytd-watch-metadata h1');
      const visiblePlayer=player.getBoundingClientRect();
      const layout=controls?.clientWidth&&controls.clientHeight&&visiblePlayer.height>0&&
        visiblePlayer.top>=-2&&visiblePlayer.top<innerHeight&&player.contains(hooked);
      // The initial skeleton can have a sized but empty player. A decoded
      // frame, the real title or an error UI distinguishes the watch page.
      if(!layout||document.readyState==='loading'||!(hooked.readyState>=2||title?.textContent?.trim()||
          player.querySelector('.ytp-error-content-wrap,.ytp-error-message-renderer'))){
        if(++paintAttempts<45){
          pendingPaint=true;
          setTimeout(()=>{pendingPaint=false;reportPaint()},85);
        }
        return;
      }
      reported=id;
      TubeLens.send('watchReady',{id});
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
    ui.resume(saved);
    TubeLens.log('restored paused='+saved.paused+' time='+saved.time);
  }
  const html=()=>document.documentElement;
  function syncEnded(video){
    // Mark only this media element so a reused player cannot hide its next video.
    video.toggleAttribute('data-tubelens-ended',video.ended);
  }
  // The compositor follows MotionEvents in Android's stationary parent.
  // Report only region changes, never per-move coordinates or DOM contents.
  function observeDragRegion(){
    const layer=document.getElementById('tubelens-controls'),seek=layer.querySelector('input[type=range]');
    const sheet=document.getElementById('tubelens-sheet'),rail=document.getElementById('tubelens-rail');
    let previous='',queued=false;
    function syncRail(){
      const root=html();
      const open=fullscreen&&layer.hasAttribute('data-open')&&root.hasAttribute('data-tubelens-tapped')&&
        (!seek.hidden||layer.hasAttribute('data-live'))&&sheet.hidden&&!document.hidden&&
        !layer.hasAttribute('data-ad')&&!root.matches('[data-tubelens-mini],[data-tubelens-dragging],[data-tubelens-reader]');
      rail.toggleAttribute('data-sliding',fullscreen&&(open||rail.hasAttribute('data-sliding')));
      rail.toggleAttribute('data-visible',open);
      rail.inert=fullscreen&&!open;
    }
    function measure(){
      queued=false;
      let bottom=0;
      if(!layer.hasAttribute('data-ad')&&sheet.hidden&&!document.hidden&&
          (window.visualViewport?.scale||1)<=1.03){
        bottom=layer.getBoundingClientRect().bottom;
        if(layer.hasAttribute('data-open')&&!seek.hidden)
          bottom=Math.min(bottom,seek.getBoundingClientRect().top);
      }
      bottom=Math.max(0,Math.floor(bottom));
      const width=innerWidth,height=innerHeight;
      const key=[fullscreen,width,height,bottom].join('/');
      if(key!==previous){previous=key;TubeLens.send('dragRegion',{bottom,full:fullscreen,width,height});}
    }
    function schedule(){if(!queued){queued=true;requestAnimationFrame(measure);}}
    const observer=new MutationObserver(()=>{syncRail();schedule()});
    observer.observe(layer,{attributes:true,attributeFilter:['data-open','data-ad','data-live']});
    observer.observe(seek,{attributes:true,attributeFilter:['hidden']});
    observer.observe(sheet,{attributes:true,attributeFilter:['hidden']});
    observer.observe(html(),{attributes:true,attributeFilter:[
      'data-tubelens-full','data-tubelens-tapped','data-tubelens-mini','data-tubelens-dragging','data-tubelens-reader'
    ]});
    new ResizeObserver(schedule).observe(layer);
    window.visualViewport?.addEventListener('resize',schedule);
    document.addEventListener('visibilitychange',()=>{syncRail();schedule()});
    TubeLens.on(m=>{if(['init','show','full','resize'].includes(m.op))schedule();});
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
  function align(){
    const vp=window.visualViewport;
    if(!vp||!html())return;
    const x=vp.scale<=1.01?Math.round(vp.offsetLeft):0;
    const y=vp.scale<=1.01?Math.round(vp.offsetTop):0;
    html().style.setProperty('--tubelens-ox',x+'px');
    html().style.setProperty('--tubelens-oy',y+'px');
  }
  let lastBounds='',geometry,dragging=false;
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
    html().style.setProperty('--tubelens-vw',width+'px');
    html().style.setProperty('--tubelens-vh',h+'px');
    // Use the available app window, not the physical display (split screen, keyboard).
    const split=TubeLens.options.tablet&&width>=900&&width>h&&h>=300;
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
  function sample(){
    const v=TubeLens.video();
    if(!v)return;
    const ad=!!document.querySelector('#movie_player.ad-showing,#movie_player.ad-interrupting');
    TubeLens.send('media',{ad,t:Math.round(v.currentTime*1000),d:!TubeLens.live()&&Number.isFinite(v.duration)?Math.round(v.duration*1000):0,
      playing:!v.paused&&!v.ended,ready:v.readyState,hidden:document.hidden,w:v.videoWidth,h:v.videoHeight,rate:v.playbackRate});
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
    const movie=document.querySelector('#movie_player');
    const v=TubeLens.video();
    if(!movie||!v||!document.body||!movie.contains(v))return;
    syncEnded(v);
    if(player!==movie||hooked!==v||!ui){
      if(hooked!==v)hooked?.removeAttribute('data-tubelens-ended');
      hooked=v;player=movie;
      for(let parent=movie.parentElement;parent&&parent.tagName!=='YTD-WATCH-FLEXY';parent=parent.parentElement){
        if(parent===document.body||parent===html())break;
        parent.classList.add('tubelens-player-parent');
      }
      if(!ui){ui=TouchPlayer.make(cc);observeDragRegion();}
      html().setAttribute('data-tubelens-ready','');
      dimensions();metadata();ui.layout();ui.onFull(fullscreen);ui.render();
      TubeLens.log('ready parents '+[...document.querySelectorAll('.tubelens-player-parent')].map(e=>e.tagName+'#'+e.id).join('/'));
    }
    reportPaint();
    restore();
  }
  function refresh(){
    if(document.hidden)return;
    try{enable();}catch(e){TubeLens.log('mount '+e.name+' '+e.lineNumber);return;}
    if(!ui)return;
    metadata();ui.layout();cc.update();LensQuality.apply();ui.render();
  }
  let resizeTask;
  function resize(){
    if(TubeLens.options.tablet&&ui)dimensions();
    clearTimeout(resizeTask);
    resizeTask=setTimeout(()=>{dimensions();refresh();if(TubeLens.debug)diagnose();},130);
  }
  window.addEventListener('resize',resize);
  window.visualViewport?.addEventListener('resize',resize);
  window.visualViewport?.addEventListener('scroll',align,{passive:true});
  TubeLens.on(m=>{
    const v=TubeLens.video();
    switch(m.op){
      case 'init':
        dimensions();
        if(TubeLens.debug)setInterval(diagnose,9000);
        break;
      case 'sample':sample();break;
      case 'restore':
        resumeOnce={...m,until:Date.now()+90000};restore();
        break;
      case 'resize':resize();break;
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
          if(ui?.panel)ui.dismiss();
          ui?.show(false);
        }
        break;
      case 'full':
        fullscreen=!!m.value;
        if(!fullscreen){
          const rail=document.getElementById('tubelens-rail');
          if(rail)rail.inert=false;
        }
        clearZoom();ui?.onFull(fullscreen);dimensions();resize();
        break;
      case 'play':v?.play().catch(()=>{});break;
      case 'pause':v?.pause();break;
      case 'seek':if(v)v.currentTime=m.value/1000;break;
      case 'jump':
        if(v&&Number.isFinite(v.duration)&&!TubeLens.live()&&Math.abs(m.value)===10&&
           !document.querySelector('#movie_player.ad-showing,#movie_player.ad-interrupting')){
          v.currentTime=Math.max(0,Math.min(v.duration,v.currentTime+m.value));
        }
        break;
      case 'dismiss':ui?.dismiss();break;
    }
  });
  document.addEventListener('timeupdate',e=>{
    if(e.target!==hooked)return;
    syncEnded(hooked);
    if(document.hidden)return;
    const now=Date.now();
    if(now-prevAt>2200){prevAt=now;sample();}
    ui?.render();
  },true);
  for(const evt of ['playing','pause','play','seeked','loadedmetadata','ended','ratechange','volumechange']){
    document.addEventListener(evt,e=>{
      if(e.target!==TubeLens.video())return;
      syncEnded(e.target);
      if(!document.hidden){
        enable();ui?.render();
        if(evt==='playing'||evt==='pause'||evt==='ended')ui?.show();
        if(evt==='loadedmetadata'||evt==='playing'){refresh();setTimeout(refresh,640);}
      }
      sample();
    },true);
  }
  for(const evt of ['emptied','loadstart'])document.addEventListener(evt,e=>{
    if(e.target===TubeLens.video())syncEnded(e.target);
  },true);
  document.addEventListener('visibilitychange',()=>{sample();if(!document.hidden){resize();refresh();}});
  for(const evt of ['yt-page-data-updated','yt-navigate-finish','ytd-watch-player-data-changed'])document.addEventListener(evt,()=>setTimeout(refresh,120));
  TubeLens.ready(()=>{
    viewport();dimensions();refresh();sample();
    for(const t of [300,900,1800,3000,5600,9100])setTimeout(refresh,t);
    setInterval(refresh,4100);
    setTimeout(diagnose,3200);setTimeout(diagnose,6700);
  });
})();
