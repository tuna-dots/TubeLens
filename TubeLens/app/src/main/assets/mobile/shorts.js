'use strict';
// m.youtube keeps the live player in a moving carousel slot. Never reparent it
// or alter the carousel's transforms, which encode the current Shorts index.
(()=>{
  if(TubeLens.watch)return;
  const panels='ytm-engagement-panel,ytm-engagement-panel-section-list-renderer:not(ytm-engagement-panel *)';
  const discussion='ytm-comments-header-renderer,ytm-comment-thread-renderer,ytm-comment-renderer,'+
    'ytm-comment-view-model,ytm-comment-replies-renderer,ytm-comments-entry-point-header-renderer';
  const isShort=()=>/^\/shorts(?:\/|$)/.test(location.pathname);
  let panel,stage,content,frame=0,until=0,scheduled=0,watching=false,expectUntil=0;
  // A carousel switch removes the old sheet and builds the next action bar
  // asynchronously. Keep the user's intent only across that hand-off.
  const shortId=()=>/^\/shorts\/([\w-]{11})(?:\/|$)/.exec(location.pathname)?.[1]||'';
  let current='',pending=null,closed=false,missingAt=0,recheck=0;
  function stopCarry(){
    clearTimeout(recheck);recheck=0;pending=null;missingAt=0;
    document.documentElement.removeAttribute('data-tl-waiting');
    document.documentElement.style.removeProperty('--tl-wait-label');
  }
  function later(ms){
    clearTimeout(recheck);recheck=setTimeout(schedule,ms);
  }
  function attachReel(reel){
    if(!reel||reel===stage)return;
    stage?.removeAttribute('data-tl-reel');
    stage=reel;stage.setAttribute('data-tl-reel','');
  }
  function carry(reel,now){
    const job=pending;
    if(!job||now-job.start>=3200)return false;
    const label=typeof TubeLensPlayerText==='undefined'?'…':TubeLensPlayerText.get('comments')+'…';
    document.documentElement.style.setProperty('--tl-wait-label',JSON.stringify(label));
    document.documentElement.setAttribute('data-tl-waiting','');
    attachReel(reel);
    later(100);
    if(!reel||job.clicked||now-job.start<60)return true;
    const slot=reel.closest('#carousel-player-slot')||reel;
    const movie=slot.querySelector('#movie_player');
    if(movie?.matches('.ad-showing,.ad-interrupting')||slot.querySelector('ytm-reel-ad-renderer,ytm-shorts-ad-renderer,yt-reel-ad-player-overlay-renderer'))return false;
    try{
      const data=(movie?.wrappedJSObject||movie)?.getVideoData?.();
      if(data?.video_id&&data.video_id!==job.id)return true;
    }catch{}
    // Only use the current slot's own comment action, never a reply or neighboring reel.
    const button=[...slot.querySelectorAll('reel-action-bar-view-model button,.reel-player-overlay-actions button,ytm-reel-player-overlay-renderer button')]
      .find(b=>/댓글|comments?\b|コメント/i.test(b.getAttribute('aria-label')||'')&&
        !/답글|reply|replies|返信|사용 중지|disabled|オフ/i.test(b.getAttribute('aria-label'))&&
        !b.closest('[hidden],[aria-hidden=true],a,ytm-engagement-panel'));
    if(!button||button.disabled||button.getAttribute('aria-disabled')==='true')return true;
    if(job.id!==shortId())return true;
    job.clicked=true;
    expectUntil=now+1600;
    button.click();
    return true;
  }
  const attributes=new MutationObserver(schedule);
  const watchAttrs={attributes:true,attributeFilter:['hidden','aria-hidden','class','style']};
  const sizes=new ResizeObserver(()=>follow(0));
  const changes=new MutationObserver(records=>{
    // Ignore playback ticks, translated text and ordinary comment scrolling.
    if(!isShort()||panel&&!panel.isConnected||stage&&!stage.isConnected)return sync();
    for(const r of records){
      if(r.target.closest?.('panel-container,ytm-engagement-panel,ytm-engagement-panel-section-list-renderer')){
        if(!panel||content===panel||!content?.isConnected||!panel.contains(r.target)||
            r.target.closest?.('h2,.engagement-panel-section-list-header')||
            !r.target.closest?.('.engagement-panel-content-wrapper'))schedule();
        continue;
      }
      for(const n of r.addedNodes){
        if(n.nodeType===1&&(n.matches('panel-container,ytm-engagement-panel,ytm-engagement-panel-section-list-renderer,shorts-video,video')||
           n.querySelector('ytm-engagement-panel,ytm-engagement-panel-section-list-renderer,shorts-video,video'))){
          schedule();return;
        }
      }
    }
  });
  function comments(el){
    if(el.closest('[hidden],[aria-hidden=true]')||!el.getClientRects().length||
       getComputedStyle(el).visibility!=='visible'||el.querySelector('ytm-structured-description-content-renderer'))return false;
    if(el.querySelector(discussion))return true;
    const heading=el.querySelector('.engagement-panel-section-list-header-title,h2,[role=heading]')?.textContent?.trim();
    // Empty and disabled discussions may never insert a comment renderer.
    return /^(?:댓글|답글|comments?\b|replies\b|コメント|返信)/i.test(heading||'')||
      !heading&&performance.now()<expectUntil;
  }
  function findStage(){
    const video=document.querySelector('#carousel-player-slot video,#shorts-video video')||
      [...document.querySelectorAll('#player-shorts-container video,shorts-video video,ytm-reel-video-renderer video,#shorts-player video')].find(v=>{
        const r=v.getBoundingClientRect();return r.width&&r.bottom>0&&r.top<innerHeight;
      });
    return video?.closest('shorts-video,#shorts-video')||video?.closest('.video-wrapper,#shorts-player,.html5-video-player')||
      document.querySelector('#shorts-video,shorts-video,#shorts-player');
  }
  function setPixels(root,key,n){
    const value=Math.max(0,Math.floor(n))+'px';
    if(root.style.getPropertyValue(key)!==value)root.style.setProperty(key,value);
  }
  // Follow the visible edge of the actual sheet, including a native downward
  // drag or snap-back. Only run a frame loop while an animation is underway.
  function measure(now){
    frame=0;
    if(!panel?.isConnected||!stage?.isConnected||document.hidden)return;
    const root=document.documentElement,side=root.dataset.tlShorts==='side';
    const rect=(content||panel).getBoundingClientRect();
    const w=innerWidth,h=innerHeight;
    if(!w||!h)return;
    setPixels(root,'--tl-reel-w',side?Math.min(w,rect.left):w);
    setPixels(root,'--tl-reel-h',side?h:Math.min(h,rect.top));
    if(now<until)frame=requestAnimationFrame(measure);
  }
  function follow(ms){
    if(!panel||document.hidden)return;
    until=Math.max(until,performance.now()+ms);
    if(!frame)frame=requestAnimationFrame(measure);
  }
  function reset(){
    stopCarry();closed=false;current='';expectUntil=0;
    attributes.disconnect();sizes.disconnect();
    if(frame)cancelAnimationFrame(frame);
    frame=until=0;
    panel?.removeAttribute('data-tl-discussion');
    panel?.removeAttribute('data-tl-continued');
    stage?.removeAttribute('data-tl-reel');
    const root=document.documentElement;
    root.removeAttribute('data-tl-shorts');
    root.style.removeProperty('--tl-reel-w');root.style.removeProperty('--tl-reel-h');
    panel=content=stage=null;
    TubeLens.send('shortsComments',{open:false});
  }
  function sync(){
    if(scheduled)cancelAnimationFrame(scheduled);
    scheduled=0;
    if(!document.body)return;
    if(!isShort()){
      if(watching){changes.disconnect();attributes.disconnect();watching=false;expectUntil=0;}
      if(panel)reset();
      return;
    }
    if(!watching){
      changes.observe(document.body,{childList:true,subtree:true});
      watching=true;
    }
    if(document.hidden)return;
    const candidates=Array.from(document.querySelectorAll(panels)).reverse();
    const next=candidates.find(comments);
    const id=shortId(),now=performance.now();
    if(id!==current){
      if(panel&&!closed&&id&&current){
        pending={id,start:now,clicked:false,old:panel};
        missingAt=0;
      }
      current=id;
    }
    const reel=(next||pending)&&findStage();
    if(pending&&next===pending.old&&now-pending.start<650){
      later(70);return;
    }
    if(!next||!reel){
      if(panel&&!closed&&id&&!next&&!candidates.some(el=>el.querySelector('ytm-structured-description-content-renderer')&&el.getClientRects().length)){
        if(pending){
          if(carry(reel,now))return;
        }else{
          // The old sheet can disappear one or two frames before the URL.
          if(!missingAt)missingAt=now;
          if(now-missingAt<240){later(65);return;}
        }
      }
      if(panel)reset();
      // Some versions keep a dismissed sheet mounted, then change its
      // visibility without adding any DOM nodes when it opens again.
      attributes.disconnect();
      for(const el of candidates)attributes.observe(el,watchAttrs);
      return;
    }
    if(pending&&next!==pending.old)next.setAttribute('data-tl-continued','');
    if(pending||missingAt)stopCarry();
    if(!panel){current=id;closed=false;next.removeAttribute('data-tl-continued');}
    const inner=next.querySelector('.engagement-panel-container')||next;
    const root=document.documentElement;
    const mode=TubeLens.options.tablet&&innerWidth>=560?'side':'bottom';
    const newDiscussion=next!==panel||content!==inner;
    const changed=newDiscussion||stage!==reel||root.dataset.tlShorts!==mode;
    if(changed){
      const opening=!panel;
      if(panel&&panel!==next){panel.removeAttribute('data-tl-discussion');panel.removeAttribute('data-tl-continued');}
      if(stage&&stage!==reel)stage.removeAttribute('data-tl-reel');
      panel=next;stage=reel;content=inner;
      attributes.disconnect();sizes.disconnect();
      root.dataset.tlShorts=mode;
      if(newDiscussion)panel.setAttribute('data-tl-discussion',id);
      stage.setAttribute('data-tl-reel','');
      for(const el of new Set([panel,content,panel.querySelector('ytm-engagement-panel-section-list-renderer')].filter(Boolean))){
        attributes.observe(el,watchAttrs);
        sizes.observe(el);
      }
      if(frame)cancelAnimationFrame(frame);
      measure(performance.now());
      if(opening)TubeLens.send('shortsComments',{open:true});
    }
    follow(changed?260:0);
  }
  function schedule(){
    if(!scheduled&&!document.hidden)scheduled=requestAnimationFrame(sync);
  }
  document.addEventListener('click',e=>{
    if(!isShort())return;
    const b=e.target.closest?.('button,[role=button]');
    if(panel&&panel.contains(b)&&b.closest('.close-button,ytw-scrim,button[aria-label="닫기"],button[aria-label="Close"]')){
      closed=true;stopCarry();
    }
    if(!pending)expectUntil=!panel&&/댓글|comments?|コメント/i.test(b?.getAttribute('aria-label')||'')?performance.now()+1600:0;
    schedule();
  },true);
  for(const evt of ['transitionrun','animationstart','touchend','touchcancel'])
    document.addEventListener(evt,e=>{if(panel&&(e.target===panel||e.target===content||evt.startsWith('touch')&&panel.contains(e.target)))follow(340);},{capture:true,passive:true});
  for(const evt of ['yt-navigate-finish','yt-page-data-updated','visibilitychange','loadedmetadata','playing'])
    document.addEventListener(evt,schedule,true);
  for(const evt of ['resize','pageshow','popstate'])window.addEventListener(evt,schedule);
  window.visualViewport?.addEventListener('resize',schedule);
  TubeLens.on(m=>{
    if(m.op==='dismissShorts'&&isShort()&&panel){
      closed=true;
      stopCarry();
      if(!panel.isConnected||!comments(panel)){reset();return;}
      const close=panel.querySelector('.engagement-panel-section-list-header .close-button button,'+
        '.engagement-panel-section-list-header .close-button[role=button],button.close-button,'+
        '.engagement-panel-section-list-header button:is([aria-label="닫기"],[aria-label="Close"])')||
        panel.querySelector('ytw-scrim .ytWebScrimHiddenButton');
      close?.click();
      schedule();
    }
    if(['init','resize','show','shortChanged'].includes(m.op))schedule();
  });
  TubeLens.ready(sync);
})();
