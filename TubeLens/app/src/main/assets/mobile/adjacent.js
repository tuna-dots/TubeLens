'use strict';
(()=>{
  if(!TubeLens.watch)return;
  const hosts=['www.youtube.com','m.youtube.com','youtube.com'];
  const videoId=/^[\w-]{11}$/;
  const playlistId=/^[\w-]{2,100}$/;
  const ignored='[hidden],ytd-ad-slot-renderer,ad-slot-renderer,ytd-promoted-sparkles-web-renderer,ytd-reel-shelf-renderer';
  const historyKey='tubelens.watchHistory';
  const historyLimit=30;
  const autoplayKey='tubelens.watchAutoplay';
  let autoplay=true;
  try{autoplay=localStorage.getItem(autoplayKey)!=='off';}catch{}
  const listPanel='ytd-playlist-panel-renderer,ytd-playlist-panel-renderer-modern';
  const listRow='ytd-playlist-panel-video-renderer';
  const linkSelector='a[href*="/watch?"],a[href*="/live/"]';
  const relatedSelector='#related,ytd-watch-next-secondary-results-renderer';
  const cardSelector='yt-lockup-view-model,ytd-compact-video-renderer,ytd-video-renderer';
  const blocked=ignored+', [aria-disabled=true], [disabled], .ytp-ad-module';

  function watch(raw){
    if(typeof raw!=='string'||!raw)return;
    try{
      const url=new URL(raw,location.href);
      if(url.protocol!=='https:'||url.port||url.username||url.password||!hosts.includes(url.hostname))return;
      const id=url.pathname==='/watch'?url.searchParams.get('v'):url.pathname.match(/^\/live\/([\w-]{11})\/?$/)?.[1];
      if(!id||!videoId.test(id))return;
      const value=url.searchParams.get('list');
      const list=value&&playlistId.test(value)?value:'';
      const index=list&&/^\d{1,5}$/.test(url.searchParams.get('index'))?Number(url.searchParams.get('index')):0;
      return {id,list,index,url:'https://www.youtube.com/watch?v='+id+
        (list?'&list='+list+(index?'&index='+index:''):'')};
    }catch{}
  }
  const linked=node=>watch(node?.getAttribute('href'));
  // The watch pane has its own browsing context. Keep only sanitized watch
  // destinations across document loads, and discard them when that pane closes.
  let past=[];
  try{
    const saved=sessionStorage.getItem(historyKey);
    const rows=saved&&saved.length<7000&&JSON.parse(saved);
    if(Array.isArray(rows))past=rows.slice(-historyLimit).map(watch).filter(Boolean);
  }catch{}
  function save(){
    try{sessionStorage.setItem(historyKey,JSON.stringify(past.map(entry=>entry.url)));}catch{}
  }
  let href,current,cached=null;
  function sync(){
    if(href===location.href)return;
    href=location.href;
    current=watch(href);
    cached=null;
    if(!current||past.at(-1)?.url===current.url)return;
    if(past.at(-1)?.id===current.id)past.pop();
    past.push(current);
    if(past.length>historyLimit)past.shift();
    save();
  }
  function route(target){
    if(window.Event)document.dispatchEvent(new window.Event('tubelens-watch-leave'));
    TubeLens.send('route',{url:target.url,keepFull:true});
    return true;
  }
  function previousWatch(){
    const previous=past.at(-2);
    if(!previous||past.at(-1)?.id!==current.id)return;
    return {play(){
      past.pop();
      save();
      cached=null;
      return route(previous);
    }};
  }
  function activePlayer(node){
    const player=node.wrappedJSObject||node;
    try{
      const id=player.getVideoData?.()?.video_id||player.getPlayerResponse?.()?.videoDetails?.videoId;
      if(!id||id===current.id)return player;
    }catch{}
  }
  function playerPlaylist(player){
    try{
      const id=player.getPlaylistId?.();
      const videos=player.getPlaylist?.();
      const index=player.getPlaylistIndex?.();
      if((id&&id!==current.list)||!Array.isArray(videos)||!Number.isInteger(index)||
         videos[index]!==current.id)return;
      return {videos,index};
    }catch{}
  }
  function playlistStep(player,playlist,delta){
    if(!playlist)return;
    const index=playlist.index+delta;
    const id=playlist.videos[index];
    if(typeof id!=='string'||!videoId.test(id))return;
    const step=delta<0?'previousVideo':'nextVideo';
    if(typeof player.playVideoAt!=='function'&&typeof player[step]!=='function')return;
    const target=watch('/watch?v='+id+'&list='+current.list+'&index='+(index+1));
    return {target,play(){
      try{
        if(typeof player.playVideoAt==='function')player.playVideoAt(index);
        else player[step]();
        return true;
      }catch{return false;}
    }};
  }
  function playlistTarget(target){
    return target?.list===current.list&&(target.id!==current.id||target.index&&target.index!==current.index);
  }
  function linkedAction(target,anchor,metadata){
    return {target,metadata,play(){
      // A repeated video ID only advances via the playlist's own endpoint.
      if(target.id===current.id){
        if(linked(anchor)?.url!==target.url||anchor.closest(blocked))return false;
        anchor.click();
        return true;
      }
      return route(target);
    }};
  }
  function playlistLinks(scope){
    for(const panel of scope.querySelectorAll(listPanel)){
      if(panel.closest('[hidden]'))continue;
      const rows=Array.from(panel.querySelectorAll(listRow));
      const targets=rows.map(row=>linked(row.querySelector(linkSelector)));
      const index=rows.findIndex((row,i)=>row.matches('[selected],[aria-current=true]')&&
        targets[i]?.id===current.id&&targets[i].list===current.list&&
        (!current.index||!targets[i].index||current.index===targets[i].index));
      if(index<0)continue;
      return delta=>{
        const row=rows[index+delta],target=targets[index+delta];
        if(!row||row.closest(blocked)||!playlistTarget(target))return;
        const anchor=row.querySelector(linkSelector);
        if(anchor&&!anchor.closest(blocked))return linkedAction(target,anchor,row);
      };
    }
    return ()=>undefined;
  }
  function playerLink(node,delta){
    const anchor=node.querySelector(delta<0?'a.ytp-prev-button':'a.ytp-next-button,a.ytp-autonav-endscreen-upnext-play-button');
    if(anchor?.closest(blocked))return;
    const target=linked(anchor);
    if(current.list?!playlistTarget(target):!target||target.id===current.id||target.list)return;
    return linkedAction(target,anchor,playerMetadata(anchor));
  }
  function* relatedEntries(scope){
    const related=scope.querySelector(relatedSelector);
    for(const card of related?.querySelectorAll(cardSelector)||[]){
      if(card.closest(blocked))continue;
      const anchor=card.querySelector(linkSelector);
      const target=linked(anchor);
      if(target&&!anchor.closest(blocked))yield {target,anchor,card};
    }
  }
  function watchContext(){
    const node=document.getElementById('movie_player');
    if(!current||!node||node.matches('.ad-showing,.ad-interrupting,.ytp-player-minimized'))return;
    const player=activePlayer(node);
    if(player)return {node,player,scope:node.closest('ytd-watch-flexy')||document};
  }
  function playlistActions({player,scope,node},delta){
    return [
      playlistStep(player,playerPlaylist(player),delta),playlistLinks(scope)(delta),playerLink(node,delta)
    ].filter(Boolean);
  }
  function scan(){
    const context=watchContext();
    if(!context)return [[],[]];
    if(current.list){
      return [[...playlistActions(context,-1),previousWatch()].filter(Boolean),playlistActions(context,1)];
    }
    const previous=[previousWatch()].filter(Boolean);
    const next=playerLink(context.node,1);
    if(next)return [previous,[next]];
    for(const {target,anchor,card} of relatedEntries(context.scope)){
      if(target.id!==current.id&&!target.list)return [previous,[linkedAction(target,anchor,card)]];
    }
    return [previous,[]];
  }
  function choices(delta,fresh){
    if(delta!==-1&&delta!==1)return [];
    sync();
    // timeupdate also renders the buttons. Recheck the DOM on demand and
    // always resolve the destination again for the actual click.
    if(fresh||!cached||cached.until<Date.now())cached={actions:scan(),until:Date.now()+650};
    return cached.actions[delta===-1?0:1];
  }
  function autoAction(context){
    const {node,player,scope}=context;
    if(current.list){
      try{
        const activeList=player.getPlaylistId?.();
        if(activeList&&activeList!==current.list)return;
      }catch{}
      return playlistActions(context,1)[0];
    }
    // Never bounce between two recommendations or return to a just-watched video.
    const recent=new Set(past.slice(-8).map(entry=>entry.id));
    const allowed=target=>target&&!target.list&&!recent.has(target.id)&&target.id!==current.id;
    for(const link of node.querySelectorAll('a.ytp-next-button,a.ytp-autonav-endscreen-upnext-play-button,a.ytp-videowall-still,a.ytp-suggestion-link,.ytp-endscreen-content a[href]')){
      if(link.closest(blocked))continue;
      const target=linked(link);
      if(allowed(target))return linkedAction(target,link,playerMetadata(link));
    }
    for(const {target,anchor,card} of relatedEntries(scope)){
      if(allowed(target))return linkedAction(target,anchor,card);
    }
  }
  function playerMetadata(anchor){
    return anchor.matches('.ytp-autonav-endscreen-upnext-play-button')?
      anchor.closest('.ytp-autonav-endscreen')||anchor:anchor;
  }
  const titleSelector='#video-title,.ytp-autonav-endscreen-upnext-title,.ytp-videowall-still-info-title,.ytp-suggestion-title,.yt-lockup-metadata-view-model__title,.yt-lockup-metadata-view-model-wiz__title,h3,h4';
  const channelSelector='#byline,.ytp-autonav-endscreen-upnext-author,.ytp-autonav-endscreen-upnext-byline,.ytp-videowall-still-info-author,.ytp-suggestion-author,ytd-channel-name a,a[href^="/@"],a[href^="/channel/"],.yt-content-metadata-view-model__metadata-row:first-child .yt-core-attributed-string';
  function readMetadata(node,id){
    const heading=node?.querySelector(titleSelector);
    const anchor=node?.querySelector(linkSelector);
    const title=heading?.textContent?.trim()||heading?.getAttribute('title')?.trim()||
      (linked(anchor)?.id===id?anchor.getAttribute('title')?.trim():'')||'';
    // In new lockups the first channel link can be an empty avatar. Prefer
    // the text-bearing byline, including the newer non-linked metadata row.
    const channel=node?.querySelector(channelSelector)?.textContent?.trim()||
      node?.querySelector('.yt-content-metadata-view-model-wiz__metadata-row .yt-core-attributed-string, .yt-content-metadata-view-model__metadata-row .yt-core-attributed-string, .ytp-videowall-still-info-author, #channel-name #text')?.textContent?.trim()||'';
    const image=node?.querySelector('img');
    let thumbnail='';
    try{
      const url=new URL(image?.currentSrc||image?.getAttribute('src'));
      if(url.origin==='https://i.ytimg.com'&&
         (url.pathname.startsWith('/vi/'+id+'/')||url.pathname.startsWith('/vi_webp/'+id+'/'))){
        thumbnail=url.origin+url.pathname;
      }
    }catch{}
    return {title,channel,thumbnail};
  }
  function previewMetadata(action,{scope,player}){
    const {id,list,index}=action.target;
    let {title,channel,thumbnail}=readMetadata(action.metadata,id);
    if(list&&(!title||!channel||!thumbnail)){
      for(const panel of scope.querySelectorAll(listPanel)){
        if(panel.closest(blocked))continue;
        for(const row of panel.querySelectorAll(listRow)){
          const target=linked(row.querySelector(linkSelector));
          if(row.closest(blocked)||target?.list!==list||target.id!==id||
             (index&&target.index&&target.index!==index))continue;
          const info=readMetadata(row,id);
          title||=info.title;
          channel||=info.channel;
          thumbnail||=info.thumbnail;
          if(title&&channel&&thumbnail)break;
        }
        if(title&&channel&&thumbnail)break;
      }
    }
    if(!title||!channel||!thumbnail){
      for(const entry of relatedEntries(scope)){
        if(entry.target.id!==id)continue;
        const info=readMetadata(entry.card,id);
        title||=info.title;
        channel||=info.channel;
        thumbnail||=info.thumbnail;
        if(title&&channel&&thumbnail)break;
      }
    }
    if(!title||!channel){
      try{
        const entries=player.getPlayerResponse?.()?.endscreen?.endscreenRenderer?.elements;
        const video=entries?.find(item=>item.endScreenVideoRenderer?.videoId===id)?.endScreenVideoRenderer;
        const name=field=>field?.simpleText||field?.runs?.[0]?.text||'';
        if(video){
          title||=String(name(video.title)).trim();
          channel||=String(name(video.shortBylineText)||name(video.longBylineText)).trim();
        }
      }catch{}
    }
    if(id===current.id&&(!title||!channel)){
      try{
        const details=player.getPlayerResponse?.()?.videoDetails;
        if(details?.videoId===id){
          title||=typeof details.title==='string'?details.title:'';
          channel||=typeof details.author==='string'?details.author:'';
        }
      }catch{}
    }
    return {title:title.slice(0,220),channel:channel.slice(0,100),
      thumbnail:thumbnail||'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg'};
  }
  // Use the active player's ordered list. Guessing from recommendation
  // links can skip songs, especially when a Mix is refreshed or shuffled.
  // An offscreen player may not mount its playlist until the screen wakes.
  // Carry only the ordered ID suffix, scoped to this exact list and row.
  let carried=null;
  function acceptOrder(order){
    sync();
    carried=null;
    if(!current?.list||order?.list!==current.list||order.index!==current.index||
       !Array.isArray(order.ids)||order.ids.length>64||order.ids[0]!==current.id||
       !order.ids.every(id=>typeof id==='string'&&videoId.test(id)))return;
    carried={source:current,ids:order.ids.slice()};
  }
  function suffix(source,index,videos,offset){
    const ids=[];
    for(let n=offset;n<videos.length&&ids.length<64;n++){
      const id=videos[n];
      if(typeof id!=='string'||!videoId.test(id))break;
      ids.push(id);
    }
    return {list:source.list,index,ids};
  }
  function preparedOrder(player){
    const liveId=player.getPlaylistId?.();
    if(liveId&&liveId!==current.list)return null;
    const info=player.getVideoData?.();
    if(info?.isAd||info?.video_id!==current.id)return null;
    return documentedOrder();
  }
  // A post-roll can clear getPlaylist() before the trusted song end. The
  // page's own list is an independent check, not a recommendation.
  function documentedOrder(allowCarried=true){
    const source=current;
    const page=window.wrappedJSObject?.ytInitialData?.contents?.twoColumnWatchNextResults?.playlist?.playlist;
    let order;
    if(page?.playlistId===source.list&&Number.isInteger(page.currentIndex)&&page.currentIndex>=0&&
       page.contents?.[page.currentIndex]?.playlistPanelVideoRenderer?.videoId===source.id){
      const videos=[];
      for(let i=page.currentIndex+1;i<page.contents.length&&videos.length<64;i++){
        const row=page.contents[i]?.playlistPanelVideoRenderer;
        if(!row||row.isPlayable===false)break;
        videos.push(row.videoId);
      }
      order=suffix(source,(source.index||page.currentIndex+1)+1,videos,0);
    }else if(allowCarried&&carried?.source===source){
      order=suffix(source,source.index+1,carried.ids,1);
    }
    const next=order?.ids[0];
    if(!next||next===source.id||order.index>99999)return null;
    return {key:source.list+'/'+(order.index-2)+'/'+source.id+'/'+next,
      id:source.id,next,index:order.index,order,play:()=>false};
  }
  // The player can switch its active video metadata to a post-roll before
  // dispatching ended for the song. Validate the live row independently,
  // never inferring a new destination from an ad or stale cached order.
  function stillNext(expected,recent=false){
    sync();
    if(!autoplay||!current?.list||!expected||current.id!==expected.id)return false;
    const node=document.getElementById('movie_player');
    if(!node||node.matches('.ytp-player-minimized'))return false;
    try{
      const player=node.wrappedJSObject||node;
      const list=player.getPlaylistId?.();
      if(list&&list!==current.list)return false;
      const ids=player.getPlaylist?.(),index=player.getPlaylistIndex?.();
      if(Array.isArray(ids)&&ids.length){
        // A real change, a missing next row or a rearrangement wins.
        return list===current.list&&Number.isInteger(index)&&index>=0&&ids[index]===current.id&&
          index+2===expected.index&&ids[index+1]===expected.next;
      }
      if(ids!=null&&!Array.isArray(ids))return false;
      const page=documentedOrder(false);
      if(page)return page.key===expected.key&&page.index===expected.index&&page.next===expected.next;
      // Only the post-roll's missing data may fall back to a very recent
      // match from the same playing source, never an explicit clear/change.
      const snapshot=window.wrappedJSObject?.ytInitialData?.contents?.twoColumnWatchNextResults?.playlist?.playlist;
      return !!recent&&!snapshot&&ids==null&&node.matches('.ad-showing,.ad-interrupting');
    }catch{return false;}
  }
  function playlistHandoff(){
    if(!autoplay)return null;
    sync();
    if(!current?.list)return null;
    const context=watchContext();
    if(!context)return null;
    const {node,player}=context;
    try{
      const playlist=player.getPlaylistId?.()===current.list?playerPlaylist(player):null;
      if(!playlist)return TubeLens.options?.ads&&TubeLens.options.epoch?preparedOrder(player):null;
      const target=playlist?.videos[playlist.index+1];
      if(typeof target!=='string'||!videoId.test(target)||typeof player.nextVideo!=='function')return null;
      const source=current;
      const index=playlist.index;
      const key=source.list+'/'+index+'/'+source.id+'/'+target;
      let played=false;
      return {key,id:source.id,next:target,index:index+2,order:suffix(source,index+2,playlist.videos,index+1),play(){
        if(played||!autoplay)return false;
        sync();
        if(current!==source||document.getElementById('movie_player')!==node||
           node.matches('.ad-showing,.ad-interrupting,.ytp-player-minimized')||activePlayer(node)!==player)return false;
        try{
          const latest=playerPlaylist(player);
          if(player.getPlaylistId?.()!==source.list||latest?.index!==index||latest.videos[index+1]!==target)return false;
          played=true;
          player.nextVideo();
          return true;
        }catch{return false;}
      }};
    }catch{return null;}
  }
  function autoplayTarget(){
    if(!autoplay)return null;
    sync();
    const context=watchContext();
    const action=context&&autoAction(context);
    if(!action)return null;
    const source=current;
    const {id,url}=action.target;
    let played=false;
    return {id,...previewMetadata(action,context),play(){
      if(played||!autoplay)return false;
      sync();
      if(current!==source)return false;
      const active=watchContext();
      if(active?.node!==context.node||active.player!==context.player)return false;
      // The playlist index can move while the URL and source video stay the same.
      const next=source.list?autoAction(active):action;
      if(next?.target.url!==url)return false;
      played=true;
      return next.play();
    }};
  }
  window.TubeLensAdjacent={
    autoplayEnabled:()=>autoplay,
    setAutoplay(on){
      autoplay=!!on;
      try{localStorage.setItem(autoplayKey,autoplay?'on':'off');}catch{}
      document.dispatchEvent(new Event('tubelens-autoplay-change'));
    },
    autoplayTarget,
    playlistHandoff,acceptOrder,stillNext,
    available(delta){return choices(delta,false).length>0;},
    go(delta){return choices(delta,true).some(action=>action.play());}
  };
  sync();
  for(const event of ['yt-navigate-finish','yt-page-data-updated','loadedmetadata']){
    document.addEventListener(event,()=>{sync();cached=null;},true);
  }
  for(const event of ['pageshow','popstate'])window.addEventListener(event,()=>{sync();cached=null;});
})();
