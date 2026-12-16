(()=>{
  const {get:tr}=TubeLensPlayerText;
  if(TubeLens.watch)return;
  const cc=Captions.create(true);
  TubeLensTranslate.bind(cc);
  function measureCard(card){
    // Some shelves set a pixel width on every nested wrapper, independent
    // of the card's flex basis. Mark the path to the poster, never its badges.
    const image=Array.from(card.querySelectorAll('img')).find(img=>img.clientWidth>=78&&img.clientHeight>=42);
    if(!image)return [];
    const rect=card.getBoundingClientRect(),poster=image.getBoundingClientRect();
    if(!rect.width||!poster.width||poster.height<40)return [];
    const blocks=[];
    for(let el=image;el&&el!==card;el=el.parentElement){
      const r=el.getBoundingClientRect();
      if(!r.width||r.width<poster.width*.75)continue;
      const frame=r.height>=poster.height*.8&&r.height<=poster.height*1.24;
      blocks.push([el,frame?'poster':'body']);
    }
    // Cap metadata at the card edge and release the old fixed text width.
    const heading=card.querySelector('h3,h4,.media-item-headline,.compact-media-item-headline');
    for(let el=heading?.parentElement;el&&el!==card&&!el.contains(image);el=el.parentElement){
      if(el.clientWidth>=poster.width*.86)blocks.push([el,'body']);
    }
    return blocks;
  }
  function sizeRow(row,cards,shorts){
    // Finish measuring the entire row before updating any flex bases. A
    // partial update makes the last unmeasured cards shrink to a few pixels.
    const layout=[];
    for(const item of row.children){
      if(!(item.matches(cards)||item.querySelector(cards)))continue;
      if(item.hasAttribute('data-tl-shelf-card')&&item.querySelector('img[data-tl-card-part]'))continue;
      layout.push([item,measureCard(item)]);
    }
    if(shorts)row.setAttribute('data-tl-short-row','');
    for(const [item,blocks] of layout){
      item.dataset.tlShelfCard=shorts?'shorts':'video';
      for(const [el,type] of blocks)el.dataset.tlCardPart=type;
    }
  }
  // The library's recent videos and playlists are horizontal shelves. Different
  // mobile layouts wrap the cards in different renderers. Only resize a row of
  // actual thumbnails, never the account header, chips or navigation.
  function tabletFeed(){
    const root=document.documentElement;
    if(!root||document.hidden)return;
    const library=TubeLens.options.tablet&&/^\/feed\/(you|library|history|playlists)\/?$/.test(location.pathname);
    if(!TubeLens.options.tablet||!document.body||location.pathname.startsWith('/shorts/'))return;
    const cards='a[href*="/watch?"],a[href*="/playlist?"],a[href*="/shorts/"],img[src*="ytimg.com/vi"]';
    const shelves=library?document.querySelectorAll('ytm-browse,ytm-app'):
      document.querySelectorAll('ytm-reel-shelf-renderer,ytm-shorts-shelf-renderer,ytm-horizontal-card-list-renderer,ytm-rich-section-renderer');
    const seen=new Set(),rows=new Set();
    for(const shelf of shelves){
      if(!shelf.getClientRects().length)continue;
      for(const media of Array.from(shelf.querySelectorAll(cards)).slice(0,100)){
        if(seen.has(media))continue;
        seen.add(media);
        const scaled=media.closest('[data-tl-shelf-card]');
        if(scaled){
          const row=scaled.parentElement;
          if(!rows.has(row)&&!scaled.querySelector('img[data-tl-card-part]')){
            rows.add(row);sizeRow(row,cards,scaled.dataset.tlShelfCard==='shorts');
          }
          continue;
        }
        let card=media;
        for(let depth=0;depth<10&&card&&card!==shelf;depth++,card=card.parentElement){
          const row=card.parentElement;
          if(!row||row.children.length<2||row===document.body)continue;
          const peer=card.nextElementSibling||card.previousElementSibling;
          if(!peer||!(peer.matches(cards)||peer.querySelector(cards)))continue;
          const a=card.getBoundingClientRect(),b=peer.getBoundingClientRect();
          if(a.width<60||a.height<60||b.width<60||Math.abs(a.top-b.top)>12||Math.abs(a.left-b.left)<50)continue;
          const shorts=!!row.closest('ytm-reel-shelf-renderer,ytm-shorts-shelf-renderer')||
            !library&&(media.matches('a[href*="/shorts/"]')||!!card.querySelector('a[href*="/shorts/"]'));
          if(!shorts&&!row.closest('ytm-horizontal-card-list-renderer')&&
              ![row,row.parentElement,row.parentElement?.parentElement].some(n=>n&&
                (n.scrollWidth>n.clientWidth+8||/auto|scroll/.test(getComputedStyle(n).overflowX))))continue;
          if(!rows.has(row)){rows.add(row);sizeRow(row,cards,shorts);}
          break;
        }
      }
    }
  }
  let feedTimer;
  function scheduleFeed(){
    if(feedTimer||!TubeLens.options.tablet||document.hidden)return;
    feedTimer=setTimeout(()=>{feedTimer=0;tabletFeed();},180);
  }
  TubeLens.ready(()=>{scheduleFeed();setInterval(scheduleFeed,3200);});
  TubeLens.on(m=>{if(m.op==='init'||m.op==='resize'||m.op==='show')scheduleFeed();});
  for(const name of ['yt-navigate-finish','yt-page-data-updated','visibilitychange'])
    document.addEventListener(name,scheduleFeed);
  document.addEventListener('load',e=>{if(e.target?.localName==='img')scheduleFeed()},true);
  function settingsButton(){
    const head=document.querySelector('ytm-mobile-topbar-renderer header.mobile-topbar-header');
    if(!head||document.hidden)return;
    let button=head.querySelector('#tubelens-home-config');
    const search=head.querySelector('button[aria-label*="검색"],button[aria-label*="Search"],.topbar-menu-button-avatar-button');
    const editable=head.querySelector('input:not([type=hidden]),[contenteditable=true]');
    const show=location.pathname==='/'&&(!editable||!editable.getClientRects().length)&&head.clientWidth>=285;
    if(!show){button?.remove();return;}
    if(!button){
      button=document.createElement('button');button.type='button';button.id='tubelens-home-config';
      const ns='http://www.w3.org/2000/svg';
      const svg=document.createElementNS(ns,'svg');
      svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
      const path=document.createElementNS(ns,'path');
      path.setAttribute('d','M3 5h12M9 2v3M12 5c-1 5-4 9-9 11M5 9c1.4 2.7 3.5 4.5 5.5 5.6M11 21l5-12h1l5 12M13 17h7');
      svg.append(path);button.append(svg);
      button.addEventListener('click',event=>{
        if(!event.isTrusted)return;
        event.preventDefault();event.stopImmediatePropagation();TubeLens.send('settings');
      },true);
      head.appendChild(button);
    }
    const language=TubeLensPlayerText.language();
    if(button.dataset.tlLanguage!==language){
      button.dataset.tlLanguage=language;
      button.setAttribute('aria-label',tr('homeSettings'));
    }
    const box=search?.getBoundingClientRect();
    const end=box?.width?Math.max(48,Math.round(head.getBoundingClientRect().right-box.left)):48;
    button.style.right=end+'px';
    if(!TubeLens.options.on)button.dataset.tubelensState='off';
    else if(!button.dataset.tubelensState||button.dataset.tubelensState==='off')button.dataset.tubelensState='on';
  }
  TubeLens.ready(()=>{settingsButton();setInterval(settingsButton,1100);});
  document.addEventListener('yt-navigate-finish',settingsButton);
  TubeLens.on(m=>{if(m.op==='config'||m.op==='uiLanguage'||m.op==='resize')settingsButton()});
  let active='',lastAction=0;
  function applyShorts(){
    if(document.hidden)return;
    const current=location.pathname.startsWith('/shorts/')?location.pathname:'';
    if(current!==active){
      active=current;
      for(const node of document.querySelectorAll('[data-tubelens-authored]'))node.removeAttribute('data-tubelens-authored');
      if(active)TubeLens.send('shorts');
    }
    if(active){cc.update();LensQuality.apply();}
    globalThis.TLSpeech?.refreshShort?.(active,cc);
  }
  function schedule(){
    clearTimeout(lastAction);
    lastAction=setTimeout(applyShorts,80);
  }
  for(const event of ['play','loadedmetadata','playing','yt-navigate-finish','visibilitychange'])document.addEventListener(event,schedule,true);
  document.addEventListener('click',e=>{
    if(!active||!e.isTrusted)return;
    if(e.target.closest?.('.ytp-subtitles-button,ytm-closed-captioning-button,#closed-caption-button,[aria-label^="자막"]')){
      const state=cc.state();
      if(state.tracks.length)cc.select(state.enabled?'off':state.tracks[0]);
      schedule();
    }
  },true);
  setInterval(applyShorts,1900);
  function diagnose(){
    if(!TubeLens.debug||document.hidden)return;
    const data=['ytm-app','ytm-mobile-topbar-renderer','ytm-pivot-bar-renderer','ytm-rich-grid-renderer','ytm-video-with-context-renderer','ytm-compact-video-renderer','ytm-search','ytm-background-promo-renderer','ytm-slim-video-metadata-renderer','a[href^="/watch"]']
      .map(sel=>[sel,document.querySelectorAll(sel)]).filter(([,all])=>all.length).map(([sel,all])=>sel+'('+all.length+')='+TubeLens.rect(all[0])).join(' ');
    TubeLens.log('feed '+location.pathname.split('/')[1]+' '+innerWidth+'x'+innerHeight+' html='+document.documentElement.scrollWidth+' '+data);
    if(active){
      let chain='',node=document.querySelector('video');
      for(let i=0;node&&i<10;i++,node=node.parentElement){
        chain+=node.tagName+'#'+String(node.id).slice(0,22)+':'+typeof node.wrappedJSObject?.getPlayerResponse+' ';
      }
      const c=cc.state();
      TubeLens.log('shorts '+chain+' captions='+c.tracks.length+'/'+c.enabled+' boxes='+[...document.querySelectorAll('.caption-window,.ytp-caption-window-container,ytm-caption-window-renderer')].map(n=>n.localName+'='+TubeLens.rect(n)).join(' '));
    }
  }
  function changed(){
    if(location.pathname.startsWith('/shorts'))TubeLens.send('shorts');
    if(location.pathname==='/watch')TubeLens.send('route',{url:location.href});
  }
  document.addEventListener('yt-navigate-finish',changed);
  document.addEventListener('play',e=>{
    if(location.pathname==='/watch'&&e.target instanceof HTMLMediaElement)e.target.pause();
    if(location.pathname.startsWith('/shorts'))TubeLens.send('shorts');
  },true);
  TubeLens.ready(()=>{changed();setTimeout(diagnose,2000);setTimeout(diagnose,6500);});
  TubeLens.on(m=>{if(m.op==='init'&&TubeLens.debug)setInterval(diagnose,9000);});
})();
