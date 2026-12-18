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
  // YouTube reuses the slot, its video and sometimes the blob URL during a
  // swipe. Keep the route in the playback identity and verify native player
  // metadata when available. The original carousel owns the actual move.
  const nextLabels=new Set(['다음 동영상','다음 영상','next video','次の動画','下一个视频','下一部影片','下一個影片',
    'siguiente vídeo','siguiente video','próximo vídeo','vidéo suivante','nächstes video','video successivo',
    'следующее видео','sonraki video','الفيديو التالي','अगला वीडियो','video berikutnya','video selanjutnya',
    'video tiếp theo','วิดีโอถัดไป']);
  const nextSelector='button.ytShortsCarouselShortsA11yNavButton';
  const inactive='[hidden],[aria-hidden=true],[inert]';
  const ads='.ad-showing,.ad-interrupting,ytm-reel-ad-renderer,ytm-shorts-ad-renderer,yt-reel-ad-player-overlay-renderer';
  const modals=panels+',ytm-bottom-sheet-container-renderer,ytm-menu-popup-renderer,ytm-popup-container [role=menu],'+
    'dialog[open],[role=dialog],[aria-modal=true],#tubelens-sheet,#ink-sheet';
  const autoAttrs=new MutationObserver(schedule);
  let autoButton,autoEnabled=false,autoSample,autoTimer=0,autoEnd,autoMoved,autoBlockedUntil=0;
  const pointers=new Set();
  const shown=el=>el?.getClientRects().length&&!el.closest(inactive)&&getComputedStyle(el).visibility==='visible';
  const nextButton=container=>[...container.querySelectorAll(nextSelector)].find(b=>
    !b.disabled&&!b.closest(inactive+',a,[disabled],[aria-disabled=true],'+ads)&&
    nextLabels.has(b.getAttribute('aria-label')?.trim().toLowerCase()));
  function autoReel(){
    const id=shortId();
    if(!id)return null;
    const container=document.getElementById('player-shorts-container');
    const slot=container&&(container.querySelector('#carousel-player-slot')||container.querySelector('shorts-video,#shorts-video'));
    if(!shown(slot)||slot.matches(ads)||slot.querySelector(ads))return null;
    const video=slot.querySelector('#movie_player video.html5-main-video,#movie_player video')||slot.querySelector('video');
    // Shorts moves its only active slot via compositor transforms. During
    // playback the media element can still report a top of -100vh. Use
    // the same slot and media readiness as the seek bar, not video bounds.
    if(!shown(video)||video.readyState<1||!(video.duration>0)||!Number.isFinite(video.duration))return null;
    const player=video.closest('#movie_player');
    try{
      const data=(player?.wrappedJSObject||player)?.getVideoData?.();
      const playing=data?.video_id||data?.videoId;
      if(data?.isAd||data?.isLive||playing&&playing!==id)return null;
    }catch{ /* Gecko may expose the DOM without the page's optional player API. */ }
    return {container,video,id,src:video.currentSrc,duration:video.duration};
  }
  function sameReel(a,b){
    return a&&b&&a.id===b.id&&a.video===b.video&&a.src===b.src&&a.duration===b.duration;
  }
  // The mobile site can pause the reel either before or after the sheet
  // mounts. Match both signals to one opening gesture, never to later pauses.
  const actionRail='reel-action-bar-view-model,.ytReelActionBarViewModelHost,.reel-player-overlay-actions,.ytReelPlayerOverlayViewModelActionsContainer';
  let openingReel=null,openingTimer=0;
  function forgetOpening(){
    if(!openingReel)return;
    clearTimeout(openingTimer);openingReel=null;
  }
  function rememberOpening(button){
    forgetOpening();
    if(document.hidden||!shortId()||!button||button.disabled||button.closest(inactive+',a,[aria-disabled=true],'+panels))return;
    if(!button.closest(actionRail)&&!/댓글|comments?\b|コメント/i.test(button.getAttribute('aria-label')||''))return;
    const reel=autoReel();
    if(!reel||!reel.container.contains(button)||reel.video.paused||reel.video.ended||reel.video.seeking)return;
    const slot=button.closest('#carousel-player-slot,shorts-video,#shorts-video');
    if(slot&&!slot.contains(reel.video))return;
    if(!pending&&panel&&comments(panel))return;
    openingReel={...reel,button,paused:false,sheet:null};
    openingTimer=setTimeout(forgetOpening,1500);
  }
  function checkOpening(sheet){
    const job=openingReel;
    if(!job)return;
    if(document.hidden||closed||job.id!==shortId()||!sameReel(job,autoReel()))return forgetOpening();
    if(!sheet||!sheet.isConnected||!comments(sheet))return;
    if(!job.sheet){
      job.sheet=sheet;
      clearTimeout(openingTimer);
      openingTimer=setTimeout(forgetOpening,350);
    }
    if(!job.paused||job.sheet!==sheet||!job.video.paused)return;
    forgetOpening();
    if(!job.video.ended&&!job.video.seeking&&!job.video.error)
      job.video.play().catch(()=>{ /* Respect playback restrictions. */ });
  }
  document.addEventListener('pointerdown',e=>{
    if(e.isTrusted)rememberOpening(e.target.closest?.('button,[role=button]'));
  },{capture:true,passive:true});
  document.addEventListener('pause',e=>{
    if(openingReel?.video!==e.target)return;
    openingReel.paused=true;schedule();
  },true);
  for(const evt of ['playing','seeking','ended','emptied'])
    document.addEventListener(evt,e=>{if(openingReel?.video===e.target)forgetOpening();},true);
  for(const evt of ['visibilitychange','yt-navigate-start','pointercancel','keydown','tubelens-shorts-seek'])
    document.addEventListener(evt,forgetOpening,true);
  for(const evt of ['pagehide','blur'])window.addEventListener(evt,forgetOpening);
  function autoModal(){
    return !!pending||[...document.querySelectorAll(modals)].some(el=>
      shown(el)&&el.getBoundingClientRect().height>0);
  }
  function autoCancel(){
    clearTimeout(autoTimer);autoTimer=0;autoEnd=null;autoSample=null;
  }
  function blockAuto(ms){
    autoBlockedUntil=Math.max(autoBlockedUntil,performance.now()+ms);
    autoCancel();
  }
  function autoReady(){
    return !document.hidden&&!pointers.size&&performance.now()>=autoBlockedUntil&&
      !document.querySelector('#tl-reel-seek[data-scrub]')&&!autoModal();
  }
  function paintAutoButton(){
    const label=typeof TubeLensPlayerText!=='undefined'?TubeLensPlayerText.get(autoEnabled?'shortsAutoOn':'shortsAutoOff'):
      autoEnabled?'Shorts auto-advance on':'Shorts auto-advance off';
    autoButton.setAttribute('aria-pressed',String(autoEnabled));
    autoButton.setAttribute('aria-label',label);
    autoButton.title=label;
  }
  function syncAuto(){
    const reel=!document.hidden&&autoReel();
    if(autoMoved&&autoMoved.id!==shortId())autoMoved=null;
    autoAttrs.disconnect();
    if(shortId()){
      const observed=[...document.querySelectorAll(modals+','+nextSelector)];
      for(const el of observed)autoAttrs.observe(el,{attributes:true,
        attributeFilter:['class','style','hidden','open','aria-hidden','aria-modal','aria-label','aria-disabled','disabled','inert']});
    }
    const visible=reel&&nextButton(reel.container)&&!autoModal();
    if(!visible){
      autoCancel();autoButton?.remove();return;
    }
    if(!autoButton){
      autoButton=document.createElement('button');
      autoButton.id='tl-shorts-auto';
      autoButton.type='button';
      const icon=document.createElement('span');
      icon.setAttribute('aria-hidden','true');icon.textContent='↓';
      autoButton.append(icon);
      paintAutoButton();
      for(const evt of ['pointerdown','pointerup','touchstart','touchend','dblclick'])
        autoButton.addEventListener(evt,e=>e.stopPropagation());
      autoButton.addEventListener('click',e=>{
        e.stopPropagation();
        if(autoModal()||!autoReel())return;
        autoEnabled=!autoEnabled;autoCancel();paintAutoButton();
      });
    }
    if(!autoButton.isConnected)document.body.append(autoButton);
  }
  function queueAdvance(reel,loop){
    if(autoTimer||sameReel(autoMoved,reel)||!autoReady())return;
    // Let YouTube's own transition win, including a slot swap that happens
    // before the URL reflects it. Never retry a click on the same reel.
    autoEnd=loop?null:reel;
    autoTimer=setTimeout(()=>{
      autoTimer=0;autoEnd=null;
      const current=autoReel(),v=reel.video;
      if(!autoEnabled||!autoReady()||!sameReel(reel,current)||v.seeking||
         (!v.ended&&(v.paused||v.currentTime>Math.max(1.5,v.playbackRate))))return;
      const next=nextButton(current.container);
      if(!next)return;
      autoMoved=current;
      next.click();
    },400);
  }
  function observePlayback(e){
    if(!autoEnabled)return;
    const video=e.target;
    const slot=video.closest?.('#carousel-player-slot,shorts-video,#shorts-video');
    if(video.localName!=='video'||!slot)return;
    const reel=autoReel();
    if(!reel||video!==reel.video)return;
    if(!autoReady()){autoCancel();return;}
    const previous=sameReel(autoSample,reel)?autoSample:null;
    const now=performance.now(),time=video.currentTime;
    const elapsed=previous?(now-previous.now)/1000:0;
    const rate=video.playbackRate;
    const edge=Math.min(reel.duration/3,Math.max(.36,rate*.5));
    const nearEnd=previous?.progressed&&rate>0&&elapsed<1&&
      reel.duration-previous.time<=edge&&reel.duration-previous.time<=elapsed*rate+.14;
    // Some native media loops dispatch seeking before timeupdate. Accept
    // only a boundary-to-boundary jump on a playing looping element and
    // only after continuous forward playback close to the boundary.
    const wrapped=nearEnd&&video.loop&&!video.paused&&time<edge&&previous.time-time>edge;
    if(wrapped){autoSample=null;queueAdvance(reel,true);return;}
    if(e.type==='seeking'){
      // Some YouTube players rewind themselves after emitting ended.
      if(!sameReel(autoEnd,reel)||time>=edge)autoCancel();
      return;
    }
    if(e.type==='pause'){if(!video.ended)autoCancel();return;}
    if(e.type==='ended'){
      autoSample=null;
      if(nearEnd&&video.ended)queueAdvance(reel,false);
      return;
    }
    if(video.seeking||video.paused||rate<=0)return;
    const delta=previous?time-previous.time:0;
    if(delta===0&&previous)return;
    if(delta<0||elapsed>1){autoCancel();}
    autoSample={...reel,now,time,progressed:delta>0&&elapsed<1&&delta<=elapsed*rate+.14};
  }
  for(const evt of ['timeupdate','seeking','ended','pause'])document.addEventListener(evt,observePlayback,true);
  for(const evt of ['pointerdown','pointerup','pointercancel'])document.addEventListener(evt,e=>{
    if(!shortId()||e.target.closest?.('#tl-shorts-auto'))return;
    if(evt==='pointerdown')pointers.add(e.pointerId);else pointers.delete(e.pointerId);
    if(autoEnabled)blockAuto(450);
  },{capture:true,passive:true});
  document.addEventListener('keydown',e=>{
    if(autoEnabled&&shortId()&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','PageUp','PageDown',' ','j','k','l'].includes(e.key)&&
      !e.target.closest?.('#tl-shorts-auto'))blockAuto(450);
  },true);
  document.addEventListener('wheel',()=>{if(autoEnabled&&shortId())blockAuto(500);},{capture:true,passive:true});
  document.addEventListener('tubelens-shorts-seek',()=>{if(autoEnabled)blockAuto(650);});
  document.addEventListener('focusin',e=>{if(e.target.closest?.(modals))autoCancel();},true);
  document.addEventListener('yt-navigate-start',()=>{pointers.clear();blockAuto(650);},true);
  document.addEventListener('visibilitychange',()=>{pointers.clear();autoCancel();});
  for(const evt of ['pagehide','blur'])window.addEventListener(evt,()=>{pointers.clear();autoCancel();});

  const rowSelector='ytm-comment-renderer,ytm-comment-view-model';
  // Use the reply icon's count on the same comment. The like counter is
  // optional, so indexing the collection of count labels is unsafe.
  const threadTag='ytm-comment-thread-renderer';
  const replyLabels=new WeakMap();
  function replyText(n){
    const lang=TubeLens.options.uiLanguage||'ko';
    const labels={
      ko:'답글 #개',ja:'返信 # 件','zh-Hans':'# 条回复','zh-Hant':'# 則回覆',
      en:n===1?'# reply':'# replies',es:n===1?'# respuesta':'# respuestas',
      pt:n===1?'# resposta':'# respostas',de:n===1?'# Antwort':'# Antworten',
      fr:n===1?'# réponse':'# réponses',it:n===1?'# risposta':'# risposte',
      tr:'# yanıt',ar:'الردود (#)',vi:'# phản hồi',id:'# balasan',hi:'# जवाब',th:'การตอบกลับ # รายการ',
      ru:n%10===1&&n%100!==11?'# ответ':n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?'# ответа':'# ответов'
    };
    return (Object.hasOwn(labels,lang)?labels[lang]:labels.en).replace('#',n.toLocaleString(lang));
  }
  function updateReplies(thread){
    const replies=thread.querySelector('ytm-comment-replies-renderer');
    if(!replies||replies.closest(threadTag)!==thread)return;
    const button=replies.querySelector('ytm-continuation-item-renderer .YtmContinuationItemRendererButton button');
    if(!button||button.closest(threadTag)!==thread)return;
    const label=button.querySelector('.ytSpecButtonShapeNextButtonTextContent [role=text]');
    if(!label||label.childElementCount)return;
    const saved=replyLabels.get(button);
    const details=thread.querySelector('ytm-comment-renderer .YtmCommentRendererDetails');
    const icons=details?.querySelectorAll(':scope > .YtmCommentRendererIcons');
    const raw=icons?.length===3&&details.closest(threadTag)===thread&&
      icons[2].querySelector(':scope > .YtmCommentRendererCount')?.textContent.trim();
    const count=/^[1-9]\d{0,8}$/.test(raw)?Number(raw):0;
    // An expanded continuation is for the remaining replies, not the total.
    const collapsed=!replies.querySelector(rowSelector)&&button.getAttribute('aria-expanded')!=='true';
    if(saved&&saved.label===label&&label.textContent===saved.text){
      if(count&&collapsed&&saved.text===replyText(count)&&button.getAttribute('aria-label')===saved.text)return;
      label.textContent=saved.original;
      if(button.getAttribute('aria-label')===saved.text)button.setAttribute('aria-label',saved.original);
    }
    replyLabels.delete(button);
    const original=label.textContent;
    if(!count||!collapsed||!original||original!==button.getAttribute('aria-label')||/\p{N}/u.test(original))return;
    const text=replyText(count);
    replyLabels.set(button,{original,label,text});
    label.textContent=text;
    button.setAttribute('aria-label',text);
  }
  const replyChanges=new MutationObserver(records=>{
    const dirty=new Set();
    for(const record of records){
      const target=record.target.nodeType===1?record.target:record.target.parentElement;
      const thread=target?.closest(threadTag);
      if(thread)dirty.add(thread);
      for(const node of record.addedNodes){
        if(node.nodeType!==1)continue;
        if(node.matches(threadTag))dirty.add(node);
        for(const row of node.querySelectorAll(threadTag))dirty.add(row);
      }
    }
    for(const thread of dirty)if(panel?.contains(thread))updateReplies(thread);
  });
  function refreshReplies(){
    if(panel)for(const thread of panel.querySelectorAll(threadTag))updateReplies(thread);
  }
  let previousRows=new WeakSet(),leaving=false;
  function rememberRows(sheet){
    previousRows=new WeakSet(sheet.querySelectorAll(rowSelector));
  }
  // The carousel may recycle both the sheet and its content wrapper. Until
  // the old rows leave, keep their original video ID on that sheet.
  function replacedRows(sheet,id){
    if(!id||sheet.dataset.tlDiscussion===id)return false;
    const rows=sheet.querySelectorAll(rowSelector);
    return rows.length>0&&Array.from(rows).every(row=>!previousRows.has(row));
  }
  function stopCarry(){
    if(pending)schedule();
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
    rememberOpening(button);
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
        // A sheet often opens with just a heading. Track lazy rows as they
        // arrive, but freeze ownership during a navigation hand-off.
        if(panel&&!leaving&&panel.dataset.tlDiscussion===shortId()&&panel.contains(r.target)){
          for(const n of r.addedNodes){
            if(n.nodeType!==1)continue;
            if(n.matches(rowSelector))previousRows.add(n);
            for(const row of n.querySelectorAll(rowSelector))previousRows.add(row);
          }
        }
        if(!panel||panel.dataset.tlDiscussion!==shortId()||content===panel||!content?.isConnected||!panel.contains(r.target)||
            r.target.closest?.('h2,.engagement-panel-section-list-header')||
            !r.target.closest?.('.engagement-panel-content-wrapper'))schedule();
        continue;
      }
      const selector=modals+','+nextSelector;
      if([...r.removedNodes,...r.addedNodes].some(n=>
        n.nodeType===1&&(n.matches(selector)||n.querySelector(selector))))schedule();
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
    forgetOpening();
    replyChanges.disconnect();
    previousRows=new WeakSet();leaving=false;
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
    syncAuto();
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
    const newDiscussion=next!==panel||content!==inner||replacedRows(next,id);
    const changed=newDiscussion||stage!==reel||root.dataset.tlShorts!==mode;
    if(changed){
      const opening=!panel;
      if(panel&&panel!==next){panel.removeAttribute('data-tl-discussion');panel.removeAttribute('data-tl-continued');}
      if(stage&&stage!==reel)stage.removeAttribute('data-tl-reel');
      panel=next;stage=reel;content=inner;
      attributes.disconnect();sizes.disconnect();
      root.dataset.tlShorts=mode;
      if(newDiscussion){
        rememberRows(panel);leaving=false;
        panel.setAttribute('data-tl-discussion',id);
        replyChanges.disconnect();
        refreshReplies();
        replyChanges.observe(panel,{subtree:true,childList:true,characterData:true,attributes:true,
          attributeFilter:['aria-expanded','aria-label']});
      }
      stage.setAttribute('data-tl-reel','');
      for(const el of new Set([panel,content,panel.querySelector('ytm-engagement-panel-section-list-renderer')].filter(Boolean))){
        attributes.observe(el,watchAttrs);
        sizes.observe(el);
      }
      if(frame)cancelAnimationFrame(frame);
      measure(performance.now());
      if(opening)TubeLens.send('shortsComments',{open:true});
    }
    checkOpening(next);
    follow(changed?260:0);
  }
  function schedule(){
    if(!scheduled&&!document.hidden)scheduled=requestAnimationFrame(sync);
  }
  document.addEventListener('click',e=>{
    if(!isShort())return;
    const b=e.target.closest?.('button,[role=button]');
    if(e.isTrusted&&openingReel?.button!==b)rememberOpening(b);
    if(panel&&panel.contains(b)&&b.closest('.close-button,ytw-scrim,button[aria-label="닫기"],button[aria-label="Close"]')){
      closed=true;stopCarry();
    }
    if(!pending)expectUntil=!panel&&/댓글|comments?|コメント/i.test(b?.getAttribute('aria-label')||'')?performance.now()+1600:0;
    schedule();
  },true);
  for(const evt of ['transitionrun','animationstart','touchend','touchcancel'])
    document.addEventListener(evt,e=>{if(panel&&(e.target===panel||e.target===content||evt.startsWith('touch')&&panel.contains(e.target)))follow(340);},{capture:true,passive:true});
  document.addEventListener('yt-navigate-start',()=>{
    if(panel&&!leaving&&panel.dataset.tlDiscussion===shortId()){
      rememberRows(panel);leaving=true;
    }
  },true);
  document.addEventListener('yt-navigate-finish',()=>{leaving=false;},true);
  for(const evt of ['yt-navigate-finish','yt-page-data-updated','visibilitychange','loadedmetadata','durationchange','playing','emptied','fullscreenchange'])
    document.addEventListener(evt,schedule,true);
  for(const evt of ['resize','pageshow','popstate'])window.addEventListener(evt,schedule);
  window.visualViewport?.addEventListener('resize',schedule);
  TubeLens.on(m=>{
    if(m.op==='config'||m.op==='uiLanguage'){refreshReplies();if(autoButton)paintAutoButton();}
    if(['silence','dismissShorts','hide'].includes(m.op))forgetOpening();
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
