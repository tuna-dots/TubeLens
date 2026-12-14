'use strict';
(()=>{
  if(!TubeLens.watch)return;
  const hosts=['www.youtube.com','m.youtube.com','youtube.com'];
  const videoId=/^[\w-]{11}$/;
  const playlistId=/^[\w-]{2,100}$/;
  const ignored='[hidden],ytd-ad-slot-renderer,ad-slot-renderer,ytd-promoted-sparkles-web-renderer,ytd-reel-shelf-renderer';
  const historyKey='tubelens.watchHistory';
  const historyLimit=30;
  const listPanel='ytd-playlist-panel-renderer,ytd-playlist-panel-renderer-modern';
  const listRow='ytd-playlist-panel-video-renderer';
  const linkSelector='a[href*="/watch?"],a[href*="/live/"]';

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
    TubeLens.send('route',{url:target.url,keepFull:true});
    return true;
  }
  function previousWatch(){
    const previous=past.at(-2);
    if(!previous||past.at(-1)?.id!==current.id)return;
    return ()=>{
      past.pop();
      save();
      cached=null;
      return route(previous);
    };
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
    return ()=>{
      try{
        if(typeof player.playVideoAt==='function')player.playVideoAt(index);
        else player[step]();
        return true;
      }catch{return false;}
    };
  }
  function playlistTarget(target){
    return target?.list===current.list&&(target.id!==current.id||target.index&&target.index!==current.index);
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
        if(!row||row.closest(ignored)||!playlistTarget(target))return;
        // A repeated video ID only advances via the playlist's own endpoint.
        if(target.id===current.id)return ()=>{row.querySelector(linkSelector).click();return true;};
        return ()=>route(target);
      };
    }
    return ()=>undefined;
  }
  function playerLink(node,delta){
    const anchor=node.querySelector(delta<0?'a.ytp-prev-button':'a.ytp-next-button,a.ytp-autonav-endscreen-upnext-play-button');
    if(anchor?.matches('[disabled],[aria-disabled=true]'))return;
    const target=linked(anchor);
    if(current.list?!playlistTarget(target):!target||target.id===current.id||target.list)return;
    if(target.id===current.id)return ()=>{anchor.click();return true;};
    return ()=>route(target);
  }
  function recommendation(scope){
    const related=scope.querySelector('#related,ytd-watch-next-secondary-results-renderer');
    if(!related)return;
    for(const card of related.querySelectorAll('yt-lockup-view-model,ytd-compact-video-renderer,ytd-video-renderer')){
      if(card.closest(ignored))continue;
      const target=linked(card.querySelector(linkSelector));
      if(target&&target.id!==current.id&&!target.list)return ()=>route(target);
    }
  }
  function scan(){
    const node=document.getElementById('movie_player');
    if(!current||!node||node.matches('.ad-showing,.ad-interrupting,.ytp-player-minimized'))return [[],[]];
    const scope=node.closest('ytd-watch-flexy')||document;
    const player=activePlayer(node);
    if(!player)return [[],[]];
    if(current.list){
      const playlist=playerPlaylist(player);
      const link=playlistLinks(scope);
      return [-1,1].map(delta=>[
        playlistStep(player,playlist,delta),link(delta),playerLink(node,delta),delta<0?previousWatch():null
      ].filter(Boolean));
    }
    return [[previousWatch()].filter(Boolean),[playerLink(node,1)||recommendation(scope)].filter(Boolean)];
  }
  function choices(delta,fresh){
    if(delta!==-1&&delta!==1)return [];
    sync();
    // timeupdate also renders the buttons. Recheck the DOM on demand and
    // always resolve the destination again for the actual click.
    if(fresh||!cached||cached.until<Date.now())cached={actions:scan(),until:Date.now()+650};
    return cached.actions[delta===-1?0:1];
  }
  window.TubeLensAdjacent={
    available(delta){return choices(delta,false).length>0;},
    go(delta){return choices(delta,true).some(action=>action());}
  };
  sync();
  for(const event of ['yt-navigate-finish','yt-page-data-updated','loadedmetadata']){
    document.addEventListener(event,()=>{sync();cached=null;},true);
  }
  for(const event of ['pageshow','popstate'])window.addEventListener(event,()=>{sync();cached=null;});
})();
