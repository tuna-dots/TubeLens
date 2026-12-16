'use strict';
const TouchPlayer=(()=>{
  const {get:tr}=TubeLensPlayerText;
  const paths={
    lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',
    timer:'M12 5a8 8 0 1 0 .01 0 M12 9v5l3 1 M10 2h4 M18 6l2-2',
    pip:'M3 4h18v16H3z M11 11h7v6h-7z M6 7l3 3 M6 10h3V7',
    down:'M4 8l8 8 8-8',up:'M4 16l8-8 8 8',right:'M9 5l7 7-7 7',
    close:'M5 5l14 14M5 19L19 5',
    play:'M6 3l14 9-14 9Z',pause:'M5 4h4v16H5zM15 4h4v16h-4z',
    replay:'M3 11a9 9 0 1 1 2 7M3 4v7h7',
    cc:'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2 M10 10a2.5 2.5 0 0 0-4 2 2.5 2.5 0 0 0 4 2 M18 10a2.5 2.5 0 0 0-4 2 2.5 2.5 0 0 0 4 2',
    translate:'M3 5h12M9 2v3M12 5c-1 5-4 9-9 11M5 9c1.4 2.7 3.5 4.5 5.5 5.6M11 21l5-12h1l5 12M13 17h7',
    settings:'M10 2h4l.7 2.6 2 .9 2.4-1.2 2.5 3.2-1.8 2.3.2 2.3 2 1.9-1.8 3.7-2.9-.4-1.8 1.4-.5 3.1H9l-.5-3.1-1.8-1.4-2.9.4L2 14l2-1.9.2-2.3-1.8-2.3 2.5-3.2 2.4 1.2 2-.9Z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
    max:'M3 9V4h5M16 4h5v5M21 15v5h-5M8 20H3v-5',
    min:'M8 4v5H3m18 0h-5V4m0 16v-5h5M3 15h5v5',
    seek:'M20.7 13a8.8 8.8 0 1 1-4.5-7.6L20 8M20 2v6h-6',
    previous:'M5 5h1.6v14H5zM19 5 8.5 12 19 19Z',
    next:'M17.4 5H19v14h-1.6zM5 5l10.5 7L5 19Z',
    speed:'M3 18a10 10 0 1 1 18 0H3Zm9-4 5-6',
    quality:'M3 4h18v14H3zM8 21h8M8 9v5m8-5v5M8 11.5h8',
    check:'M4 12l5 5L20 6',
    loop:'M18 2l4 4-4 4M22 6H8a5 5 0 0 0-5 5m3 11-4-4 4-4M2 18h14a5 5 0 0 0 5-5',
    share:'M4 19c1-8 5-11 11-11V3l7 8-7 8v-5c-5 0-8 1-11 5Z',
    comments:'M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-9l-6 4v-4H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M7 8h10M7 13h6',
    live:'M7 7a7 7 0 0 0 0 10M17 7a7 7 0 0 1 0 10M4 4a11 11 0 0 0 0 16M20 4a11 11 0 0 1 0 16M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    muted:'M3 9h4l6-5v16l-6-5H3ZM16 9l6 6m-6 0 6-6',
    audio:'M3 9h4l6-5v16l-6-5H3ZM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
    crop:'M5 2v15q0 2 2 2h15M2 5h15q2 0 2 2v15'
  };
  function el(tag,cls,parent,txt){
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(txt!==undefined)node.textContent=txt;
    if(parent)parent.append(node);
    return node;
  }
  function icon(type){
    const ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
    const path=document.createElementNS(ns,'path');
    path.setAttribute('d',paths[type]||paths.seek);
    const fill=['play','pause','previous','next'].includes(type);
    path.setAttribute('fill',fill?'currentColor':'none');
    path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width',fill?'1.1':'1.9');
    path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');
    svg.append(path);
    return svg;
  }
  function button(parent,name,label,fn,txt){
    const b=el('button','',parent);b.type='button';b.setAttribute('aria-label',label);
    if(name)b.append(icon(name));if(txt)b.append(document.createTextNode(txt));
    b.addEventListener('click',e=>{if(e.isTrusted){e.preventDefault();e.stopPropagation();fn(e)}});
    return b;
  }
  function change(b,name,label){
    if(b.getAttribute('aria-label')!==label)b.setAttribute('aria-label',label);
    if(b.dataset.icon===name)return;
    b.dataset.icon=name;b.replaceChildren(icon(name));
  }
  function clock(t){
    if(!Number.isFinite(t)||t<0)return '0:00';
    const two=n=>('0'+Math.floor(n)).slice(-2);
    return (t>=3600?Math.floor(t/3600)+':'+two(t%3600/60):Math.floor(t/60))+':'+two(t%60);
  }
  function make(cc){
    const html=document.documentElement;
    const mount=(id)=>{const node=el('div','',document.body);node.id=id;return node};
    const layer=mount('tubelens-controls'), reader=mount('tubelens-reader'), sheet=mount('tubelens-sheet'), message=mount('tubelens-message');
    const row=el('div');row.id='tubelens-row';
    reader.hidden=sheet.hidden=message.hidden=true;
    message.setAttribute('role','status');message.setAttribute('aria-live','polite');
    const strike=el('div','tubelens-strike',layer);
    el('div','tubelens-shade',layer);
    const base=el('div','tubelens-base',layer),progress=el('i','',base);
    const buttons=el('div','tubelens-buttons',layer);
    const head=el('div','tubelens-head',buttons),mid=el('div','tubelens-mid',buttons),foot=el('div','tubelens-foot',buttons);
    let full=false,ad=false,drag=false,timer=0,messageTimer=0,lastTap=0,lastSide=0,focusBefore=null;
    let preferredSpeed=1,repeat=false,crop=false,panel='',refreshMenu=null;
    let delayedRender=0;
    const video=TubeLens.video;
    const delayFor=v=>globalThis.TLMobileDelay?.current(v);
    function tip(text){
      clearTimeout(messageTimer);message.hidden=false;message.textContent=text;
      messageTimer=setTimeout(()=>{message.hidden=true;},1550);
    }
    function show(on=true,force=false){
      clearTimeout(timer);
      if(layer.hasAttribute('data-touch-locked')||html.hasAttribute('data-tl-pip'))on=false;
      if(html.hasAttribute('data-tubelens-mini'))on=false;
      const v=video();
      if(!(delayFor(v)?.paused??v?.paused)&&!drag&&on&&!force)timer=setTimeout(()=>show(false),3300);
      if(drag)return;
      if(!on)html.removeAttribute('data-tubelens-tapped');
      layer.toggleAttribute('data-open',on);
      html.toggleAttribute('data-tubelens-controls',on);
    }
    const labels=[];
    function localizedButton(parent,icon,ariaKey,fn,textKey){
      const node=button(parent,icon,tr(ariaKey),fn);
      const visible=textKey?document.createTextNode(tr(textKey)):null;
      if(visible)node.append(visible);
      labels.push(()=>{
        if(!node.dataset.tubelensState)node.setAttribute('aria-label',tr(ariaKey));
        if(visible)visible.data=tr(textKey);
      });
      return node;
    }
    function toggle(){
      const v=video();if(!v)return;
      const delay=delayFor(v),playback=delay||v;
      if(playback.paused||!delay&&v.ended)playback.play().catch(()=>tip(tr('retryPlay')));
      else playback.pause();
      if(delay)render();
      show();
    }
    const intervals=[5,10,15,20,30,60];
    const interval=()=>intervals.includes(TubeLens.options.seekSeconds)?TubeLens.options.seekSeconds:10;
    let tapTimer=0,series=0,tapVideo=null,tapRoute='';
    function releaseTapArea(){
      clearTimeout(tapTimer);
      strike.removeAttribute('data-tl-repeat');
    }
    function resetTaps(){
      releaseTapArea();lastTap=lastSide=series=0;tapVideo=null;
    }
    let unlockTimer=0;
    function revealUnlock(){
      clearTimeout(unlockTimer);unlock.hidden=false;
      unlockTimer=setTimeout(()=>{unlock.hidden=true;},3200);
    }
    function unlockPlayer(){
      if(playerGestures.locked())playerGestures.toggleLock();
    }
    const unlock=localizedButton(layer,'lock','unlock',unlockPlayer,'unlock');
    // Android may suppress the compatibility click immediately after a swipe.
    let unlockStart=null;
    unlock.addEventListener('touchstart',e=>{
      unlockStart=e.isTrusted&&e.touches.length===1?e.touches[0]:null;
    },{passive:true});
    unlock.addEventListener('touchcancel',()=>{unlockStart=null;});
    unlock.addEventListener('touchend',e=>{
      const start=unlockStart,end=e.changedTouches[0];
      unlockStart=null;
      if(!start||!e.isTrusted||e.touches.length||start.identifier!==end?.identifier||
         Math.hypot(start.clientX-end.clientX,start.clientY-end.clientY)>10)return;
      if(e.cancelable)e.preventDefault();
      unlockPlayer();
    },{passive:false});
    unlock.className='tubelens-unlock';unlock.hidden=true;
    const playerGestures=TubeLensPlayerGestures.bind({
      layer,strike,video,tr,announce:tip,isFullscreen:()=>full,onGestureStart:resetTaps,
      canGesture:()=>!ad&&!drag&&panel!=='sheet'&&!html.hasAttribute('data-tubelens-mini')&&!html.hasAttribute('data-tl-pip'),
      onLockChange(on){
        resetTaps();clearTimeout(unlockTimer);unlock.hidden=true;
        TubeLens.send('touchLock',{on});
        if(on){show(false);revealUnlock();}else show();
      }
    });
    let adjacentPending=false;
    function updateAdjacent(){
      const noPrev=!window.TubeLensAdjacent?.available(-1),noNext=!window.TubeLensAdjacent?.available(1);
      if(previous.disabled!==noPrev)previous.disabled=noPrev;
      if(next.disabled!==noNext)next.disabled=noNext;
    }
    function refreshAfterTap(){
      // Keep playlist DOM traversal out of the frame that reveals the controls.
      // The actual navigation still resolves its destination on the button tap.
      if(adjacentPending)return;
      adjacentPending=true;
      requestAnimationFrame(()=>setTimeout(()=>{
        adjacentPending=false;
        if(layer.isConnected&&layer.hasAttribute('data-open')&&!ad&&!document.hidden)updateAdjacent();
      },0));
    }
    function singleTap(){
      resetTaps();
      if(panel==='sheet'||ad||drag||html.hasAttribute('data-tubelens-mini'))return;
      const open=!layer.hasAttribute('data-open')||(full&&!html.hasAttribute('data-tubelens-tapped'));
      show(open);
      if(open){render(false,true);refreshAfterTap();}
      if(open&&full)html.setAttribute('data-tubelens-tapped','');
    }
    function adjacent(direction){
      resetTaps();
      if(!ad&&!window.TubeLensAdjacent?.go(direction))render();
    }
    function fold(){if(full)TubeLens.send('full',{on:false});else TubeLens.send('minimize');}
    localizedButton(head,'down','mini',fold);
    const ccBtn=localizedButton(head,'cc','captions',()=>{
      const s=cc.update();
      if(!s.tracks.length){tip(tr('noCaptions'));return;}
      const target=s.tracks.find(t=>cc.key(t)===s.selected)||s.tracks[0];
      cc.select(s.enabled?'off':target);tip(s.enabled?tr('disableCaptions'):cc.state().label(target));show();
    });
    // Caption activation can finish after a tap, even while playback is paused.
    cc.onIndicator?.(renderCaptions);
    if(globalThis.TLSpeech){
      const voice=el('button','tubelens-voice',head,'TL');
      voice.type='button';
      globalThis.TLSpeech.attach(voice,cc);
    }
    localizedButton(head,'lock','touchLock',()=>playerGestures.toggleLock()).className='tubelens-lock';
    localizedButton(head,'settings','playback',settings);
    const previous=localizedButton(mid,'previous','previous',()=>adjacent(-1));
    const play=localizedButton(mid,'play','play',toggle);play.className='tubelens-play';
    const next=localizedButton(mid,'next','next',()=>adjacent(1));
    let cancelNext,playNext,previewRequest;
    const countdown=el('div','tubelens-countdown',layer);
    countdown.hidden=true;
    countdown.setAttribute('role','group');
    const preview=el('div','tl-next-card',countdown);
    const countdownText=el('div','tl-next-time',preview);
    const cover=el('div','tl-next-cover',preview);
    cover.append(icon('play'));
    const thumb=el('img','',cover);
    thumb.alt='';thumb.referrerPolicy='no-referrer';
    thumb.addEventListener('error',()=>{thumb.hidden=true;});
    const details=el('div','tl-next-details',preview);
    const title=el('div','tl-next-title',details);
    const channel=el('div','tl-next-channel',details);
    title.dir=channel.dir='auto';
    const actions=el('div','tl-next-actions',preview);
    const stop=button(actions,null,'',()=>cancelNext?.());
    const start=button(actions,'play','',()=>playNext?.());
    const playLabel=el('span','',start);
    function paintPreview(target){
      title.textContent=target.title||tr('next');
      channel.textContent=target.channel;
      channel.hidden=!target.channel;
    }
    // Some end cards provide just a watch link. Request public metadata only
    // for the pinned video, without sending cookies, referrer or playlist data.
    async function fillPreview(target,request){
      try{
        const url=new URL('https://www.youtube.com/oembed');
        url.searchParams.set('url','https://www.youtube.com/watch?v='+target.id);
        url.searchParams.set('format','json');
        const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:request.signal});
        if(!response.ok)return;
        const info=await response.json();
        if(request.signal.aborted||request!==previewRequest||countdown.hidden)return;
        if(typeof info.title==='string')target.title||=info.title.trim().slice(0,220);
        if(typeof info.author_name==='string')target.channel||=info.author_name.trim().slice(0,100);
        paintPreview(target);
      }catch{} // The preview still works offline or with embedding disabled.
    }
    function setCountdown(seconds,cancel,target,playNow){
      cancelNext=cancel;playNext=playNow;
      countdown.hidden=seconds==null;
      if(seconds==null){
        previewRequest?.abort();previewRequest=null;
        thumb.removeAttribute('src');
        if(countdown.contains(document.activeElement))play.focus({preventScroll:true});
        return;
      }
      if(thumb.getAttribute('src')!==target.thumbnail){
        thumb.hidden=false;
        thumb.src=target.thumbnail;
      }
      countdownText.textContent=tr('upNext',seconds);
      paintPreview(target);
      if(!previewRequest&&(!target.title||!target.channel)&&/^[\w-]{11}$/.test(target.id)){
        previewRequest=new AbortController();
        fillPreview(target,previewRequest);
      }
      countdown.setAttribute('aria-label',tr('next'));
      stop.textContent=tr('cancelNext');
      stop.setAttribute('aria-label',tr('stopAutoplay'));
      playLabel.textContent=tr('playNow');
      start.setAttribute('aria-label',tr('playNow'));
    }
    const time=el('span','tubelens-time',foot);
    const mute=localizedButton(foot,'audio','mute',()=>{
      const v=video();if(!v)return;
      const delay=delayFor(v);
      const muted=!(delay?.muted??v.muted)&&!!v.volume;
      if(delay)delay.setMuted(muted);
      else v.muted=muted;
      if(!v.volume)v.volume=1;
      show();render();
    });
    const fullBtn=localizedButton(foot,'max','full',()=>{TubeLens.send('full',{on:!full});show()});
    const range=el('input','',buttons);
    range.type='range';range.min='0';range.max='10000';range.step='1';range.value='0';
    range.setAttribute('aria-label',tr('position'));
    range.addEventListener('pointerdown',()=>{drag=true;clearTimeout(timer)});
    range.addEventListener('input',()=>{
      const v=video();if(!v||!Number.isFinite(v.duration))return;
      const pos=v.duration*Number(range.value)/10000;
      time.textContent=clock(pos)+' / '+clock(v.duration);range.style.setProperty('--tubelens-progress',Number(range.value)/100+'%');
    });
    range.addEventListener('change',()=>{
      const v=video();if(v&&!ad&&Number.isFinite(v.duration))v.currentTime=v.duration*(Number(range.value)/10000);
      drag=false;show();
    });
    for(const ev of ['pointerup','pointercancel','blur'])range.addEventListener(ev,()=>{drag=false;show()});
    const adUp=localizedButton(layer,'down','minimize',fold);adUp.className='tubelens-ad-up';
    strike.addEventListener('click',e=>{
      if(!e.isTrusted)return;
      if(playerGestures.locked()){revealUnlock();return;}
      if(playerGestures.consumeClick())return;
      const bounds=layer.getBoundingClientRect(),x=(e.clientX-bounds.left)/bounds.width;
      const side=x<.36?-1:x>.64?1:0;
      const v=video(),now=performance.now();
      if(!side||!v||ad||TubeLens.live()||!Number.isFinite(v.duration)||v.duration<=0){singleTap();return;}
      if(lastSide===side&&tapVideo===v&&tapRoute===location.href&&now-lastTap<(series?600:320)){
        releaseTapArea();lastTap=now;
        const before=delayFor(v)?.time()??v.currentTime;
        v.currentTime=Math.max(0,Math.min(v.duration,before+side*interval()));
        series+=Math.abs(v.currentTime-before);
        show(false);tip(tr(side<0?'rewind':'forward',Math.round(series)));
        return;
      }
      // Respond on the first tap. Only the touched spot needs protection
      // from a newly revealed button taking the second tap of a seek.
      const hidden=!layer.hasAttribute('data-open');
      singleTap();
      lastTap=now;lastSide=side;tapVideo=v;tapRoute=location.href;
      if(hidden&&layer.hasAttribute('data-open')){
        strike.style.setProperty('--tl-tap-x',(e.clientX-bounds.left)+'px');
        strike.style.setProperty('--tl-tap-y',(e.clientY-bounds.top)+'px');
        strike.setAttribute('data-tl-repeat','');
        tapTimer=setTimeout(releaseTapArea,320);
      }
    });
    document.addEventListener('yt-navigate-start',resetTaps);
    document.addEventListener('visibilitychange',resetTaps);
    buttons.addEventListener('pointerdown',resetTaps,true);
    LensGestures.bind({
      layer,sheet,slideRelated,full:()=>full,
      canSwipe:()=>countdown.hidden&&!playerGestures.ownsGesture()&&!ad&&!drag&&panel!=='sheet',
      canRefresh:()=>!playerGestures.ownsGesture()&&!full&&!ad&&!drag&&!panel&&!!video(),
      swipe(action){
        resetTaps();
        if(action==='expand')TubeLens.send('full',{on:true});
        else fold();
      },
      snapshot(){
        const v=video();
        const delay=delayFor(v),ended=!delay&&v.ended;
        return {id:new URL(location.href).searchParams.get('v'),paused:(delay?.paused??v.paused)&&!ended,
          time:!TubeLens.live()&&Number.isFinite(v.duration)&&!ended?Math.round((delay?.time()??v.currentTime)*1000):0,
          muted:delay?.muted??v.muted,rate:preferredSpeed,repeat};
      }
    });
    const comments=localizedButton(row,'comments','openComments',()=>openReader('comments'),'comments');comments.append(icon('right'));
    const chat=localizedButton(row,'live','openChat',()=>openReader('chat'),'chat');chat.hidden=true;
    localizedButton(row,'share','shareVideo',()=>TubeLens.send('share'),'share');
    localizedButton(row,'close','closePlayer',()=>TubeLens.send('close'));
    const readerName=el('strong','',reader);
    const prefsBtn=localizedButton(reader,'translate','translation',()=>TubeLens.send('settings'));
    prefsBtn.className='tubelens-translation';
    localizedButton(reader,'close','close',dismiss);
    // The rail only switches the existing YouTube surfaces. Keeping a single
    // copy preserves the live iframe, replies, translations and sign-in state.
    const rail=mount('tubelens-rail');
    rail.setAttribute('role','group');rail.setAttribute('aria-label',tr('sidePanel'));
    const tabs={
      related:localizedButton(rail,null,'recommendation',()=>{if(panel)dismiss();},'recommended'),
      comments:localizedButton(rail,null,'comments',()=>openReader('comments'),'comments'),
      chat:localizedButton(rail,null,'liveChat',()=>openReader('chat'),'chat')
    };
    tabs.chat.hidden=true;
    const railPrefs=localizedButton(rail,'translate','translation',()=>TubeLens.send('settings'));
    railPrefs.className='tubelens-translation';
    localizedButton(rail,'share','shareVideo',()=>TubeLens.send('share'));
    localizedButton(rail,'close','closePlayer',()=>TubeLens.send('close'));
    function updateTabs(){
      const current=html.dataset.tubelensReader||'related';
      for(const [key,tab] of Object.entries(tabs)){
        const pressed=String(key===current);
        if(tab.getAttribute('aria-pressed')!==pressed)tab.setAttribute('aria-pressed',pressed);
      }
    }
    let restoreTab='';
    updateTabs();
    function openReader(which,resume=false){
      if(full||panel===which)return;
      if(!panel)focusBefore=document.activeElement;
      panel=which;
      readerName.textContent=which==='comments'?tr('comments'):tr('liveChat');
      html.dataset.tubelensReader=which;
      updateTabs();
      reader.hidden=false;
      const target=document.querySelector(which==='comments'?'ytd-comments#comments':'ytd-live-chat-frame#chat');
      if(target){
        if(!resume)target.scrollTop=0;
        if(which==='chat'){
          let clicked=false;
          const open=()=>{
            if(panel!=='chat'||clicked)return;
            const frame=document.querySelector('ytd-live-chat-frame#chat');
            if(!frame)return;
            const label=/^(?:(?:실시간)?채팅(?:다시보기)?(?:표시|열기)|show(?:live)?chat(?:replay)?)$/i;
            const controls=frame.querySelectorAll('button,[role=button],#show-hide-button');
            const button=Array.from(controls).find(b=>b.getClientRects().length&&
              [b.getAttribute('aria-label'),b.textContent].some(txt=>txt&&label.test(txt.replace(/\s+/g,''))));
            const trigger=button?.querySelector('button,[role=button]')||button;
            if(TubeLens.debug)TubeLens.log('chat opener collapsed='+frame.hasAttribute('collapsed')+' buttons='+controls.length+' type='+(trigger?.localName||'none'));
            if(trigger){clicked=true;trigger.click();}
          };
          setTimeout(open,160);setTimeout(open,1500);
        }
      }
      (html.hasAttribute('data-tubelens-wide')?tabs[which]:prefsBtn).focus({preventScroll:true});
      TubeLens.send('panel',{open:true});
      setTimeout(()=>{if(panel===which&&!document.querySelector(which==='comments'?'ytd-comments#comments':'ytd-live-chat-frame#chat')){dismiss();tip(which==='comments'?tr('commentsError'):tr('chatError'))}},2400);
    }
    function dismiss(){
      const preview=sheet.hasAttribute('data-preview');
      clearTimeout(relatedTimer);sheet.removeAttribute('data-related');sheet.removeAttribute('data-preview');
      sheet.hidden=reader.hidden=true;sheet.replaceChildren();panel='';refreshMenu=null;
      delete html.dataset.tubelensReader;updateTabs();
      if(!preview)TubeLens.send('panel',{open:false});
      focusBefore?.focus?.({preventScroll:true});focusBefore=null;
    }
    function list(heading,parent,preview=false){
      if(sheet.hidden)focusBefore=document.activeElement;
      if(!reader.hidden){reader.hidden=true;delete html.dataset.tubelensReader;updateTabs();}
      panel='sheet';sheet.hidden=false;sheet.replaceChildren();refreshMenu=null;
      sheet.setAttribute('role','dialog');sheet.setAttribute('aria-modal','true');sheet.setAttribute('aria-label',heading);
      const wrap=el('div','tubelens-list',sheet),hdr=el('div','tubelens-heading',wrap);
      el('strong','',hdr,heading);
      if(preview){
        sheet.setAttribute('data-preview','');
        button(hdr,null,tr('close'),dismiss);
        return wrap;
      }
      button(hdr,parent?'down':'close',parent?tr('back'):tr('close'),parent||dismiss);
      TubeLens.send('panel',{open:true});
      hdr.querySelector('button').focus({preventScroll:true});
      return wrap;
    }
    let relatedTimer=0;
    // Keep the sheet on the compositor. During a drag only the transform
    // changes, even if delayed thumbnails arrive or the finger reverses.
    function slideRelated(opening){
      if(playerGestures.ownsGesture())return;
      if(!full||ad||drag||opening&&panel||!opening&&(!sheet.hasAttribute('data-related')||sheet.hasAttribute('data-preview')))return;
      resetTaps();
      const wrap=opening?recommendations():sheet.firstElementChild;
      const height=wrap.offsetHeight;
      let offset=opening?height:0;
      function move(distance){
        offset=opening?Math.max(0,height-distance):Math.min(height,distance);
        wrap.style.transform='translate3d(0,'+offset+'px,0)';
      }
      function finish(commit){
        if(!wrap.isConnected)return;
        const open=opening===commit;
        const target=open?0:wrap.offsetHeight;
        const from=wrap.style.transform;
        wrap.style.transform=open?'':'translate3d(0,100%,0)';
        if(opening&&open){
          sheet.removeAttribute('data-preview');
          TubeLens.send('panel',{open:true});
          wrap.querySelector('button').focus({preventScroll:true});
        }
        const rest=Math.abs(target-offset);
        if(rest<1||matchMedia('(prefers-reduced-motion: reduce)').matches){
          if(!open)dismiss();
          return;
        }
        const settle=wrap.animate([{transform:from},{transform:open?'translate3d(0,0,0)':wrap.style.transform}],
          {duration:Math.min(220,95+rest*.6),easing:'cubic-bezier(.16,.72,.25,1)'});
        if(!open)settle.onfinish=()=>{if(wrap.isConnected)dismiss()};
      }
      return {move,finish,threshold:Math.max(48,Math.min(84,height*.32))};
    }
    function recommendations(){
      show(false);
      const wrap=list(tr('recommendation'),null,true);
      sheet.setAttribute('data-related','');
      const row=el('div','tl-related-row',wrap);
      const status=el('p','',row,'…');status.setAttribute('role','status');
      const current=new URL(location.href).searchParams.get('v');
      const seen=new Set([current]);
      // Use the watch page's own recommendations. Never copy handlers, tracking
      // parameters, HTML, or image URLs from an arbitrary link into the overlay.
      function fill(attempt=0){
        if(!wrap.isConnected)return;
        if(current!==new URL(location.href).searchParams.get('v'))return dismiss();
        const source=document.querySelector('ytd-watch-flexy:not([hidden]) #related')||
          document.querySelector('#related,ytd-watch-next-secondary-results-renderer');
        for(const card of source?.querySelectorAll('yt-lockup-view-model,ytd-compact-video-renderer,ytd-video-renderer')||[]){
          if(seen.size>=25)break;
          if(card.closest('[hidden],ytd-ad-slot-renderer,ytd-promoted-sparkles-web-renderer,ad-slot-renderer,ytd-reel-shelf-renderer'))continue;
          const link=card.querySelector('a[href*="/watch?"],a[href*="/live/"]');
          const url=TubeLens.destination(link);
          const id=url?.pathname==='/watch'?url.searchParams.get('v'):url?.pathname.match(/^\/live\/([\w-]{11})\/?$/)?.[1];
          if(!id||!/^[-\w]{11}$/.test(id)||seen.has(id))continue;
          const heading=card.querySelector('h3,h4,#video-title,.yt-lockup-metadata-view-model__title,.yt-lockup-metadata-view-model-wiz__title');
          const title=(heading?.textContent?.trim()||link.title||link.getAttribute('aria-label')||'').slice(0,220);
          if(!title)continue;
          seen.add(id);status.remove();
          const pick=button(row,null,title,()=>{
            if(!wrap.isConnected||!full||ad)return;
            dismiss();
            TubeLens.send('route',{url:'https://www.youtube.com/watch?v='+id,keepFull:true});
          });
          const thumb=el('div','tl-related-thumb',pick);
          const img=el('img','',thumb);img.alt='';img.loading='lazy';img.decoding='async';
          img.referrerPolicy='no-referrer';img.src='https://i.ytimg.com/vi/'+id+'/mqdefault.jpg';
          const stamp=card.querySelector('ytd-thumbnail-overlay-time-status-renderer,.yt-badge-shape__text,.yt-badge-shape-wiz__text')?.textContent?.trim();
          if(stamp&&/^\d{1,3}:\d\d(?::\d\d)?$/.test(stamp))el('span','',thumb,stamp);
          el('strong','',pick,title).dir='auto';
          const channel=card.querySelector('ytd-channel-name a,a[href^="/@"],a[href^="/channel/"]')?.textContent?.trim();
          if(channel)el('small','',pick,channel.slice(0,100)).dir='auto';
        }
        // Lazy-rendered lists may initially contain only a skeleton.
        if(attempt<5&&seen.size<25)relatedTimer=setTimeout(()=>fill(attempt+1),250*2**attempt);
        if(attempt===4&&seen.size===1)status.textContent=tr('noRelated');
      }
      fill();
      return wrap;
    }
    function item(container,ic,label,select,current){
      const buttonEl=button(container,ic,label,select,label);
      if(current)el('span','',buttonEl,current);
      return buttonEl;
    }
    function choices(menu,entries,current,select){
      const rows=entries.map(([value,label])=>[value,item(menu,null,label,()=>{select(value);update();})]);
      function update(active=current()){
        for(const [value,row] of rows){
          const selected=value===active;
          if(row.getAttribute('aria-pressed')===String(selected))continue;
          row.setAttribute('aria-pressed',String(selected));
          if(selected){
            const check=icon('check');
            check.classList.add('tubelens-choice-check');
            row.append(check);
          }else row.querySelector('.tubelens-choice-check')?.remove();
        }
      }
      update();
      return update;
    }
    function speed(){
      const menu=list(tr('speed'),settings);
      const speeds=[.25,.5,.75,1,1.25,1.5,1.75,2];
      refreshMenu=choices(menu,speeds.map(rate=>[rate,tr('speedValue',rate)]),()=>preferredSpeed,rate=>{
        preferredSpeed=rate;if(video()&&!ad)video().playbackRate=rate;
      });
    }
    function captionList(){
      const menu=list(tr('captions'),settings);
      const s=cc.update();
      const tracks=new Map(s.tracks.map(track=>[cc.key(track),track]));
      let selected=s.enabled?s.selected:'off';
      choices(menu,[['off',tr('off')],...Array.from(tracks,([key,track])=>[key,s.label(track)])],()=>selected,key=>{
        selected=key;cc.select(tracks.get(key)||'off');
      });
      if(!s.tracks.length)el('p','',menu,tr('noCaptions'));
    }
    const openPrefs=()=>{dismiss();TubeLens.send('settings')};
    function qualityDescription(state){
      const mode=LensQuality.name(state.override||state.choice);
      return state.actual&&state.actual!==mode?mode+' · '+state.actual:mode;
    }
    function qualityList(){
      const menu=list(tr('quality'),settings);
      const summary=el('div','tubelens-quality-note',menu);
      const defaults=item(menu,'settings',tr('qualitySettings'),openPrefs,' ');
      let signature='';
      let updateChoices=null;
      function paint(s){
        summary.textContent=s.actual?tr('currentQuality',s.actual):tr('checkingQuality');
        defaults.querySelector('span').textContent=s.network+' · '+LensQuality.name(s.choice);
      }
      function fill(){
        if(!menu.isConnected)return;
        const s=LensQuality.status();
        const key=[s.canSet,...s.available].join('/');
        paint(s);
        if(key!==signature){
          signature=key;
          while(defaults.nextElementSibling)defaults.nextElementSibling.remove();
          updateChoices=null;
          if(!s.canSet||!s.available.length){
            el('div','tubelens-quality-note',menu,tr('qualityChecking'));
          }else{
            const entries=[['',tr('useDefault')],...['auto',...s.available].map(code=>[code,LensQuality.name(code)])];
            updateChoices=choices(menu,entries,()=>LensQuality.status().override,code=>{
              if(!LensQuality.select(code)){tip(tr('qualityUnavailable'));return;}
              paint(LensQuality.status());
            });
          }
        }
        updateChoices?.(s.override);
        setTimeout(fill,1000);
      }
      fill();
    }
    function seekList(){
      const menu=list(tr('seekInterval'),settings);
      refreshMenu=choices(menu,intervals.map(seconds=>[seconds,tr('seconds',seconds)]),interval,seconds=>{
        TubeLens.options.seekSeconds=seconds;
        TubeLens.send('seekInterval',{seconds});
      });
    }
    const sleepLeft=()=>Math.max(0,Math.ceil(((TubeLens.options.sleepUntil||0)-Date.now())/60000));
    function timerList(){
      const menu=list(tr('sleepTimer'),settings);
      const durations=[5,10,15,30,45,60,90,0];
      refreshMenu=choices(menu,durations.map(minutes=>[minutes,minutes?tr('timerMinutes',minutes):tr('timerOff')]),sleepLeft,minutes=>{
        TubeLens.options.sleepUntil=minutes?Date.now()+minutes*60000:0;
        TubeLens.send('sleepTimer',{minutes});
      });
    }
    let pendingPipHome=null;
    const pipHome=()=>pendingPipHome??!!TubeLens.options.pipHome;
    TubeLens.on(m=>{
      if(m.op==='resetTools'||m.op==='show'&&!m.value||m.op==='pip'&&m.value)playerGestures.reset();
      if(m.op==='init'||m.op==='pipUnavailable'||m.op==='playerTools'&&!!TubeLens.options.pipHome===pendingPipHome)pendingPipHome=null;
      if(['init','playerTools','pipUnavailable','timerDone','quality'].includes(m.op))refreshMenu?.();
      if(m.op==='pipUnavailable')tip(tr('pipUnavailable'));
      if(m.op==='timerDone')tip(tr('timerDone'));
    });
    function settings(){
      const menu=list(tr('playback'));
      const updates=[];
      function valueRow(ic,key,open,read,toggle=false){
        const row=item(menu,ic,tr(key),open);
        const value=el('span','',row);
        updates.push(()=>{
          const current=read(),text=toggle?tr(current?'on':'disabled'):current;
          if(value.textContent!==text)value.textContent=text;
          if(toggle&&row.getAttribute('aria-pressed')!==String(current))row.setAttribute('aria-pressed',String(current));
        });
      }
      cc.update();
      valueRow('quality','quality',qualityList,()=>qualityDescription(LensQuality.status()));
      valueRow('speed','speed',speed,()=>tr('speedValue',preferredSpeed));
      valueRow('timer','sleepTimer',timerList,()=>{const left=sleepLeft();return left?tr('timerMinutes',left):tr('off');});
      if(TubeLens.options.pipSupported){
        item(menu,'pip',tr('pip'),()=>{dismiss();TubeLens.send('pipNow');});
        valueRow('pip','pipHome',()=>{
          pendingPipHome=!pipHome();
          TubeLens.send('pipHome',{on:pendingPipHome});
          refreshMenu?.();
        },pipHome,true);
      }
      valueRow('seek','seekInterval',seekList,()=>tr('seconds',interval()));
      valueRow('cc','captions',captionList,()=>{
        const s=cc.state(),track=s.tracks.find(v=>cc.key(v)===s.selected);
        return s.enabled&&track?s.label(track):tr('off');
      });
      valueRow('translate','translation',openPrefs,()=>tr(TubeLens.options.on?'translationOn':'settings'));
      const adjacentPlayer=window.TubeLensAdjacent;
      if(!TubeLens.live()&&adjacentPlayer?.autoplayEnabled)valueRow('next','autoplay',()=>{
        adjacentPlayer.setAutoplay(!adjacentPlayer.autoplayEnabled());refreshMenu?.();
      },adjacentPlayer.autoplayEnabled,true);
      if(!TubeLens.live())valueRow('loop','loop',()=>{
        repeat=!repeat;if(video())video().loop=repeat;refreshMenu?.();
      },()=>repeat,true);
      if(full)valueRow('crop','fill',()=>{
        crop=!crop;html.toggleAttribute('data-tubelens-crop',crop);refreshMenu?.();
      },()=>crop,true);
      item(menu,'share',tr('share'),()=>{dismiss();TubeLens.send('share')});
      item(menu,'close',tr('closePlayer'),()=>{dismiss();TubeLens.send('close')});
      refreshMenu=()=>{for(const update of updates)update();};
      refreshMenu();
    }
    sheet.addEventListener('click',e=>{if(e.target===sheet)dismiss()});
    sheet.addEventListener('keydown',e=>{
      if(e.key==='Escape'){dismiss();return;}
      if(e.key!=='Tab')return;
      const buttons=sheet.querySelectorAll('button'), first=buttons[0],last=buttons[buttons.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
      if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
    });
    function layout(){
      const anchor=document.querySelector('ytd-watch-metadata,#above-the-fold');
      if(anchor&&anchor.nextElementSibling!==row)anchor.after(row);
      const frame=document.querySelector('ytd-live-chat-frame#chat');
      if(frame){
        const outer=frame.closest('#chat-container')||frame;
        if(!outer.hasAttribute('data-tubelens-chat'))outer.setAttribute('data-tubelens-chat','');
        for(const b of document.querySelectorAll('#above-the-fold button')){
          if(!/^(패널 열기|Open panel)$/i.test((b.textContent||b.getAttribute('aria-label')||'').trim()))continue;
          for(let p=b.parentElement;p&&p.id!=='above-the-fold'&&p.localName!=='ytd-watch-metadata';p=p.parentElement){
            const label=p.textContent?.trim()||'';
            if(label.length<350&&/^(?:실시간 채팅|Live chat)/i.test(label)&&!p.querySelector('h1,#owner,#description')){
              if(!p.hasAttribute('data-tubelens-teaser'))p.setAttribute('data-tubelens-teaser','');
              break;
            }
          }
        }
      }
      const live=TubeLens.live(),hideChat=!frame,hideComments=live&&!!frame;
      if(chat.hidden!==hideChat)chat.hidden=hideChat;
      if(comments.hidden!==hideComments)comments.hidden=hideComments;
      if(tabs.chat.hidden!==hideChat)tabs.chat.hidden=hideChat;
      if(tabs.comments.hidden!==hideComments)tabs.comments.hidden=hideComments;
      const related=document.querySelector('#related');
      const side=related?.closest('#secondary')||related||document.querySelector('#secondary');
      if(side&&!side.hasAttribute('data-tubelens-side')){
        document.querySelector('[data-tubelens-side]')?.removeAttribute('data-tubelens-side');
        side.setAttribute('data-tubelens-side','');
      }
      row.toggleAttribute('data-chat',!!frame);
      row.toggleAttribute('data-live',live);
    }
    let language=TubeLensPlayerText.language();
    function renderCaptions(){
      const {enabled,tracks}=cc.state();
      const captionState=enabled?'on':tracks.length?'off':'none';
      if(ccBtn.dataset.cc!==captionState)ccBtn.dataset.cc=captionState;
      const pressed=String(enabled);
      if(ccBtn.getAttribute('aria-pressed')!==pressed)ccBtn.setAttribute('aria-pressed',pressed);
    }
    function renderPosition(v,delay,known,live){
      const position=delay?.time()??v.currentTime;
      const label=live?tr('live'):clock(position)+(known?' / '+clock(v.duration):v.duration===Infinity?' · '+tr('live'):'');
      if(time.textContent!==label)time.textContent=label;
      const ratio=known?Math.max(0,Math.min(1,position/v.duration)):0;
      const value=String(Math.round(ratio*10000));
      if(range.value!==value)range.value=value;
      if(range.getAttribute('aria-valuetext')!==label)range.setAttribute('aria-valuetext',label);
      progress.style.transform='scaleX('+ratio+')';
      range.style.setProperty('--tubelens-progress',ratio*100+'%');
    }
    let renderedVideo;
    function render(clockOnly=false,deferAdjacent=false){
      // A timeupdate does not need to rescan captions, playlists or related
      // videos while the controls are hidden. Keep the thin progress line live.
      if(clockOnly===true&&html.hasAttribute('data-tubelens-dragging'))return;
      if(clockOnly===true&&!drag&&!panel&&!ad&&!layer.hasAttribute('data-open')){
        if(full||html.matches('[data-tubelens-mini],[data-tubelens-dragging],[data-tl-pip]'))return;
        const current=video();
        if(!current||current.ended||!Number.isFinite(current.duration)||current.duration<=0)return;
        const ratio=(delayFor(current)?.time()??current.currentTime)/current.duration;
        progress.style.transform='scaleX('+Math.min(1,Math.max(0,ratio))+')';
        return;
      }
      clearTimeout(delayedRender);
      const currentLanguage=TubeLensPlayerText.language();
      const languageChanged=language!==currentLanguage;
      if(languageChanged){
        language=currentLanguage;labels.forEach(update=>update());
        range.setAttribute('aria-label',tr('position'));rail.setAttribute('aria-label',tr('sidePanel'));
        fullBtn.setAttribute('aria-label',tr(full?'exitFull':'full'));
        head.firstElementChild.setAttribute('aria-label',tr(full?'exitFull':'mini'));
        if(panel==='comments'||panel==='chat')readerName.textContent=tr(panel==='comments'?'comments':'liveChat');
      }
      const v=video();if(!v)return;
      const realAd=!!document.querySelector('#movie_player.ad-showing,#movie_player.ad-interrupting');
      // Caption changes notify the button separately from the playback clock.
      // A language change also needs to restore state-dependent action labels.
      if(clockOnly===true&&!languageChanged&&renderedVideo===v&&!realAd&&!ad&&!drag&&!panel&&
          !v.ended&&!layer.hasAttribute('data-ended')&&!delayFor(v)&&
          !range.hidden&&Number.isFinite(v.duration)&&v.duration>0&&!TubeLens.live()){
        renderPosition(v,null,true,false);
        return;
      }
      renderedVideo=v;
      playerGestures.sync();
      if(realAd!==ad){
        if(realAd)playerGestures.reset();
        ad=realAd;layer.toggleAttribute('data-ad',ad);
        if(!ad){show();v.playbackRate=preferredSpeed;}
        else{if(v.loop)v.loop=false;if(!sheet.hidden)dismiss();}
      }
      const atEnd=!ad&&v.ended&&!delayFor(v);
      if(layer.hasAttribute('data-ended')!==atEnd){
        layer.toggleAttribute('data-ended',atEnd);
        if(atEnd){
          resetTaps();drag=false;
          html.removeAttribute('data-tubelens-tapped');
          playerGestures.reset();
          show();
        }else setCountdown(null);
      }
      if(ad)return;
      if(v.loop!==repeat)v.loop=repeat;
      const delay=delayFor(v),ended=!delay&&v.ended;
      const live=TubeLens.live(),playing=!(delay?.paused??v.paused)&&!ended,known=!live&&Number.isFinite(v.duration)&&v.duration>0;
      const muted=(delay?.muted??v.muted)||!v.volume;
      // The original no longer emits timeupdate while the delayed tail plays.
      if(delay&&v.ended&&!document.hidden)delayedRender=setTimeout(render,200);
      layer.toggleAttribute('data-live',live);
      change(play,ended?'replay':playing?'pause':'play',ended?tr('replay'):playing?tr('pause'):tr('play'));
      change(mute,muted?'muted':'audio',muted?tr('unmute'):tr('mute'));
      renderCaptions();
      refreshMenu?.();
      if(range.hidden===known)range.hidden=!known;
      if(clockOnly!==true&&!deferAdjacent)updateAdjacent();
      if(!drag)renderPosition(v,delay,known,live);
    }
    function onFull(value,renderNow=true){
      if(value!==full){resetTaps();html.removeAttribute('data-tubelens-tapped');}
      if(value&&!full&&html.hasAttribute('data-tubelens-wide'))restoreTab=html.dataset.tubelensReader||'';
      if(panel&&(!value||!full||!sheet.hasAttribute('data-related')))dismiss();
      full=value;
      playerGestures.sync();
      html.toggleAttribute('data-tubelens-full',full);
      change(fullBtn,full?'min':'max',full?tr('exitFull'):tr('full'));
      head.firstElementChild.setAttribute('aria-label',full?tr('exitFull'):tr('mini'));
      if(!full&&restoreTab){
        const last=restoreTab;restoreTab='';
        if(!tabs[last].hidden)openReader(last,true);
      }
      show();
      if(renderNow)render();
    }
    function resume(saved){
      preferredSpeed=saved.rate||1;repeat=!!saved.repeat;
      const v=video();
      if(!v)return;
      if(saved.paused)v.pause();
      v.muted=!!saved.muted;
      v.playbackRate=preferredSpeed;
      if(saved.time>0&&Number.isFinite(v.duration)&&!TubeLens.live())v.currentTime=Math.min(v.duration,saved.time/1000);
      if(!saved.paused&&v.paused)v.play().catch(()=>{});
      show();render();
    }
    show();
    return {render,show,layout,dismiss,onFull,tip,settings,resume,setCountdown,get panel(){return panel}};
  }
  return {make};
})();
