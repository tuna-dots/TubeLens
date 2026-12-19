'use strict';
// MAIN world. No native messaging, login state, extension resources or cross-origin requests.
(()=>{
  const watch=location.hostname==='www.youtube.com'&&location.pathname==='/watch';
  const reserved=watch&&location.hash==='#tl-reserve';
  let on=watch&&(reserved||location.hash==='#tl-shield');
  if(on)try{history.replaceState(history.state,'',location.pathname+location.search);}catch{}
  // A reserved document may fetch and decode its initial buffer, but it
  // must not advance its clock or play audio until the current song ends.
  // The native pane independently denies autoplay while it is reserved.
  if(reserved){
    const proto=HTMLMediaElement.prototype,play=proto.play;
    const pending=new Map();
    let released=false;
    function hold(){
      if(released)return play.call(this);
      if(!pending.has(this)){
        let resolve,reject;
        const promise=new Promise((ok,no)=>{resolve=ok;reject=no;});
        pending.set(this,{promise,resolve,reject});
      }
      return pending.get(this).promise;
    }
    function block(e){
      const v=e.target;
      if(v instanceof HTMLMediaElement){
        v.autoplay=false;
        if(!v.paused)v.pause();
      }
    }
    const events=['loadstart','play','playing'];
    for(const type of events)document.addEventListener(type,block,true);
    proto.play=hold;
    const announce=()=>document.dispatchEvent(new CustomEvent('tubelens-held'));
    document.addEventListener('tubelens-reserve-check',announce);
    document.addEventListener('tubelens-activate',()=>{
      released=true;
      document.removeEventListener('tubelens-reserve-check',announce);
      for(const type of events)document.removeEventListener(type,block,true);
      if(proto.play===hold)proto.play=play;
      const movie=document.getElementById('movie_player');
      const v=movie?.querySelector('video.html5-main-video');
      const safe=!!v&&!movie.matches('.ad-showing,.ad-interrupting');
      for(const [item,req] of pending){
        if(!safe||item!==v)req.reject(new DOMException('Inactive clip','AbortError'));
        else req.resolve(play.call(v));
      }
      if(safe&&!pending.has(v)&&v.paused&&v.currentSrc)play.call(v).catch(()=>{});
      pending.clear();
      document.dispatchEvent(new CustomEvent('tubelens-activated'));
    },{once:true});
  }
  const removed=()=>document.dispatchEvent(new CustomEvent('tubelens-slot-filtered'));
  const mobile=location.hostname==='m.youtube.com';
  const ads=new Set();
  function cleanPlayer(value,inPlace=false){
    if(!on||!value||typeof value!=='object')return value;
    try{
      const fields=['adPlacements','playerAds','adSlots'].filter(field=>
        Array.isArray(value[field])&&value[field].length);
      const heartbeat=Object.hasOwn(value,'adBreakHeartbeatParams');
      if(!fields.length&&!heartbeat)return value;
      const result=inPlace?value:{...value};
      for(const field of fields)result[field]=[];
      if(heartbeat)delete result.adBreakHeartbeatParams;
      removed();
      return result;
    }catch{}
    return value;
  }
  function playerPayload(value,inPlace=false){
    return typeof value==='string'?cleanText(value,cleanPlayer):cleanPlayer(value,inPlace);
  }
  const playerResponseFields=['playerResponse','player_response','raw_player_response'];
  function replacePayloads(owner,fields,inPlace,filter){
    if(!owner||typeof owner!=='object')return owner;
    let result=owner;
    for(const key of fields){
      if(!Object.hasOwn(owner,key))continue;
      const before=owner[key],after=filter(before,key);
      if(after===before)continue;
      if(result===owner&&!inPlace)result={...owner};
      result[key]=after;
    }
    return result;
  }
  function cleanWatchEntry(entry,inPlace=false){
    // These are playback response slots. Leave recommendation rows, autoplay
    // navigation and arbitrary user-facing data untouched.
    return replacePayloads(entry,[...playerResponseFields,'player'],inPlace,(value,key)=>{
      if(key!=='player')return playerPayload(value,inPlace);
      return replacePayloads(value,['response'],inPlace,payload=>playerPayload(payload,inPlace));
    });
  }
  function cleanWatch(value,inPlace=false){
    if(!on)return value;
    const cleanEntry=entry=>{
      const result=cleanWatchEntry(entry,inPlace);
      return replacePayloads(result,['pageData'],inPlace,data=>cleanWatchEntry(data,inPlace));
    };
    if(!Array.isArray(value))return cleanEntry(value);
    if(inPlace){
      for(const entry of value)cleanEntry(entry);
      return value;
    }
    const result=value.map(cleanEntry);
    return result.some((entry,index)=>entry!==value[index])?result:value;
  }
  // A reel sequence describes the NEXT items, not the short on screen.
  // Only a dedicated ad endpoint/slot marks the whole entry. An ordinary
  // short may have shopping stickers, a sponsor disclosure, or ad inventory.
  function isAdEntry(item){
    const endpoint=item?.command?.reelWatchEndpoint||item?.reelWatchEndpoint;
    const params=endpoint?.adClientParams;
    const ad=!!(item?.adSlotRenderer||item?.reelAdRenderer||item?.command?.adSlotRenderer||
      endpoint?.isAd===true||params?.isAd===true||params?.isAd===1||params?.isAd==='true');
    const id=endpoint?.videoId;
    if(typeof id==='string'&&/^[\w-]{11}$/.test(id)){
      // The site may already have consumed a preloaded sequence before
      // settings arrived. Keep only a small, in-memory set, never the URLs.
      if(ad)ads.add(id);
      else ads.delete(id);
      if(ads.size>96)ads.delete(ads.values().next().value);
    }
    return ad;
  }
  function cleanSequence(value){
    if(!on||!mobile||!Array.isArray(value?.entries))return value;
    const kept=value.entries.filter(entry=>!isAdEntry(entry));
    if(kept.length===value.entries.length)return value;
    removed();
    return {...value,entries:kept};
  }
  function cleanText(raw,filter){
    if(!on||typeof raw!=='string'||raw.length>8*1024*1024)return raw;
    const marker=filter===cleanSequence?/"entries"\s*:/:/"(?:playerAds|adPlacements|adSlots|adBreakHeartbeatParams)"\s*:/;
    if(!marker.test(raw)&&!(filter===cleanWatch&&/"(?:playerResponse|player_response|raw_player_response|player)"\s*:/.test(raw)))return raw;
    const prefix=raw.match(/^\)\]\}'(?:\r?\n)?/)?.[0]||'';
    try{
      const obj=JSON.parse(raw.slice(prefix.length));
      const result=filter(obj);
      if(result===obj)return raw;
      return prefix+JSON.stringify(result);
    }catch{return raw;}
  }
  function cleanBytes(bytes,filter){
    if(!on||!bytes?.byteLength||bytes.byteLength>8*1024*1024)return bytes;
    try{
      const raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
      const clean=cleanText(raw,filter);
      if(raw!==clean){
        const result=new TextEncoder().encode(clean);
        return ArrayBuffer.isView(bytes)?result:result.buffer;
      }
    }catch{}
    return bytes;
  }
  const resetInitial=[];
  function initial(field,filter){
    try{
      const desc=Object.getOwnPropertyDescriptor(window,field);
      if(desc&&(!desc.configurable||!desc.writable))return;
      let data=window[field],processed,ready=false;
      const reset=()=>{ready=false;processed=undefined;};
      resetInitial.push(reset);
      Object.defineProperty(window,field,{
        get(){
          if(!on)return data;
          if(filter===cleanPlayer&&typeof data!=='string')return cleanPlayer(data,true);
          if(!ready){
            processed=typeof data==='string'?cleanText(data,filter):filter(data);
            ready=true;
          }
          return processed;
        },
        set(value){data=value;reset();},
        enumerable:true,configurable:true
      });
    }catch{}
  }
  initial('ytInitialPlayerResponse',cleanPlayer);
  if(mobile)initial('ytInitialReelWatchSequenceResponse',cleanSequence);
  // The same watch document can hand off a prefetched player without
  // fetching the response again. Clean only the named playback payloads.
  function scrubPrefetch(event){
    if(!on||mobile)return;
    // An already parsed playlist or Mix can hand these off without another
    // network response. Preserve the page objects the player already holds.
    try{
      cleanWatch(window.ytplayer?.config?.args,true);
      cleanWatch(window.ytInitialData,true);
      cleanWatch(event?.detail,true);
    }catch{}
  }
  for(const name of ['yt-page-data-fetched','yt-page-data-updated','yt-navigate-finish','ytd-watch-player-data-changed'])
    document.addEventListener(name,scrubPrefetch,true);
  document.addEventListener('tubelens-shield',event=>{
    on=event.detail==='on';
    if(!on){ads.clear();for(const reset of resetInitial)reset();return;}
    cleanPlayer(window.ytInitialPlayerResponse,true);
    scrubPrefetch();
    if(mobile)void window.ytInitialReelWatchSequenceResponse;
  });
  // Respond synchronously with a flag. No identifiers leave the page.
  if(mobile)document.addEventListener('tubelens-reel-check',()=>{
    if(on&&ads.size&&ads.has(location.pathname.match(/^\/shorts\/([\w-]{11})(?:\/|$)/)?.[1]))
      document.dispatchEvent(new CustomEvent('tubelens-reel-ad'));
  });
  function filterFor(input){
    try{
      const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input?.url,location.href);
      if(url.origin!==location.origin)return;
      if(url.pathname==='/youtubei/v1/player')return cleanPlayer;
      if(url.pathname==='/youtubei/v1/watch/get_watch'||(!mobile&&url.pathname==='/youtubei/v1/next'))return cleanWatch;
      if(mobile&&url.pathname==='/youtubei/v1/reel/reel_watch_sequence')return cleanSequence;
    }catch{}
  }
  function filterResponse(response,filter){
    if(!response.ok||(response.url&&filterFor(response.url)!==filter))return response;
    try{
      const json=response.json.bind(response),text=response.text.bind(response),clone=response.clone.bind(response);
      response.json=async()=>filter(await json());
      response.text=async()=>cleanText(await text(),filter);
      for(const key of ['arrayBuffer','bytes']){
        if(typeof response[key]!=='function')continue;
        const read=response[key].bind(response);
        response[key]=async()=>cleanBytes(await read(),filter);
      }
      response.clone=()=>filterResponse(clone(),filter);
    }catch{}
    return response;
  }
  const original=window.fetch;
  window.fetch=function(...args){
    const promise=Reflect.apply(original,this,args);
    const filter=filterFor(args[0]);
    if(!filter)return promise;
    return promise.then(response=>filterResponse(response,filter));
  };
  // Scope XHR filtering to the selected endpoints and restore accessors on reuse.
  {
    const proto=XMLHttpRequest.prototype,open=proto.open,seen=new WeakSet();
    proto.open=function(method,url,...rest){
      if(seen.has(this)){
        delete this.responseText;delete this.response;seen.delete(this);
      }
      const result=Reflect.apply(open,this,[method,url,...rest]);
      const filter=filterFor(url);
      if(!filter)return result;
      try{
        let last,clean;
        for(const prop of ['responseText','response']){
          const read=Object.getOwnPropertyDescriptor(proto,prop)?.get;
          if(!read)continue;
          Object.defineProperty(this,prop,{configurable:true,get(){
            const raw=read.call(this);
            if(!on||this.readyState!==4||this.status<200||this.status>=300||
               (this.responseURL&&filterFor(this.responseURL)!==filter))return raw;
            if(raw!==last){
              last=raw;
              clean=typeof raw==='string'?cleanText(raw,filter):
                this.responseType==='arraybuffer'?cleanBytes(raw,filter):filter(raw);
            }
            return clean;
          }});
          seen.add(this);
        }
      }catch{}
      return result;
    };
  }
})();
// MAIN world, enabled only for YouTube caption translation. Observe the
// player's own response. Never fetch a track, change the response, or pass
// request URLs, headers, credentials or player objects to the extension.
(() => {
  const marker = Symbol.for('tubelens.captionSource.1');
  if (window[marker]) { window[marker].resume(); return; }
  let active = false, sequence = 0, allowAuto = false, captureId = '', revision, selected;
  const requests = new Map(), cached = new Map();
  let cachedSize = 0;
  const maxSize = 6 * 1024 * 1024;
  const videoId = () => location.pathname.match(/^\/(?:shorts|embed|live)\/([^/?]+)/)?.[1] ||
    new URL(location.href).searchParams.get('v') || '';
  function clear() {
    requests.clear();cached.clear();cachedSize=0;
  }
  function syncVideo() {
    const id=videoId();
    if(captureId!==id){clear();captureId=id;revision=undefined;selected=undefined;}
  }
  function emit(record) {
    document.dispatchEvent(new CustomEvent('tubelens-caption-data', {detail: JSON.stringify(record)}));
  }
  function replay() {
    syncVideo();
    if(active)for(const record of cached.values())emit(record);
  }
  const api = {resume() { active = true; replay(); }};
  Object.defineProperty(window, marker, {value: api});
  // YouTube may announce navigation while initializing the current video.
  // Do not invalidate a pending response until the actual video changes.
  document.addEventListener('yt-navigate-finish', syncVideo);
  document.addEventListener('tubelens-caption-pause', () => { active = false; requests.clear(); });
  document.addEventListener('tubelens-caption-off', () => { active = false; clear(); });
  function requestTrack(meta,tracks) {
    const fields=Object.values(meta.fields);
    let match,score=-1;
    for(const {key,tag,auto,selectors} of tracks){
      if(auto!==meta.auto||(tag!==meta.lang&&!tag.startsWith(meta.lang+'-')&&!meta.lang.startsWith(tag+'-')))continue;
      const shared=selectors.filter((field,i)=>field&&fields[i]);
      if(selectors.some((field,i)=>field&&fields[i]&&field!==fields[i]))continue;
      const rank=shared.length*2+Number(tag===meta.lang);
      if(rank>score){match=key;score=rank;}
      else if(rank===score)match=undefined;
    }
    return match;
  }
  document.addEventListener('tubelens-caption-select',event=>{
    try{
      syncVideo();
      const [id,next,choice,keys]=JSON.parse(event.detail);
      if(id!==captureId||!Number.isSafeInteger(next)||next===revision)return;
      if(selected&&selected!=='off'){
        const tracks=[...keys];
        if(!tracks.includes(selected))tracks.push(selected);
        const candidates=tracks.map(key=>{
          const [tag,auto,...selectors]=JSON.parse(key);
          return {key,tag,auto,selectors};
        });
        for(const [key,meta] of requests){
          if(requestTrack(meta,candidates)===selected)requests.delete(key);
        }
      }
      revision=next;
      selected=choice;
      replay();
    }catch{}
  });
  document.addEventListener('tubelens-caption-read', event => {
    const next = event.detail === 'asr';
    if (next !== allowAuto) {
      requests.clear();
      if(!next)for(const [key,record] of cached){
        if(record.auto){cachedSize-=record.data.length;cached.delete(key);}
      }
    }
    allowAuto = next;
    api.resume();
  });
  document.addEventListener('tubelens-page-check',()=>document.dispatchEvent(new CustomEvent('tubelens-page-ready')));
  document.dispatchEvent(new CustomEvent('tubelens-page-ready'));
  const selector = value => value?.length <= 128 ? value : '';
  function identify(input) {
    if (!active || !input || typeof input !== 'string' || !input.includes('/api/timedtext')) return;
    try {
      const url = new URL(input, location.href);
      if (url.origin !== location.origin || url.pathname !== '/api/timedtext') return;
      syncVideo();
      const q = url.searchParams, id = q.get('v');
      if (!id || id !== captureId || q.get('type') === 'list') return;
      const fields = {vss:selector(q.get('vssId')||q.get('vssid')||q.get('vss_id')), name:selector(q.get('name')),
        id:selector(q.get('trackId')||q.get('track_id')||q.get('id'))};
      const auto = /^asr$/i.test(q.get('kind')||'') || /^a\./i.test(fields.vss);
      if(q.has('tlang') || q.has('tlangCode') || (auto && !allowAuto)) return;
      const lang = (q.get('lang') || '').slice(0,32).toLowerCase();
      if(!/^[a-z]{2,3}(?:-[a-z0-9]+)*$/i.test(lang))return;
      const key=JSON.stringify([lang,auto,...Object.values(fields)]),order=++sequence;
      const meta={id,lang,auto,fields,key,order};
      requests.delete(key);
      requests.set(key,meta);
      if(requests.size>32)requests.delete(requests.keys().next().value);
      return meta;
    } catch {}
  }
  function accept(meta, data) {
    syncVideo();
    if (!active || meta !== requests.get(meta.key) || meta.id !== captureId) return;
    requests.delete(meta.key);
    if (typeof data !== 'string' || !data || data.length > maxSize) return;
    const record={id:meta.id,lang:meta.lang,data,order:meta.order};
    if(meta.auto)record.auto=true;
    if(Object.values(meta.fields).some(Boolean))record.track=meta.fields;
    cachedSize-=cached.get(meta.key)?.data.length||0;
    cached.delete(meta.key);
    cached.set(meta.key,record);cachedSize+=data.length;
    while(cached.size>8||cachedSize>maxSize){
      const key=cached.keys().next().value;
      cachedSize-=cached.get(key).data.length;cached.delete(key);
    }
    emit(record);
  }
  const fetchOriginal = window.fetch;
  window.fetch = function(...args) {
    const result = Reflect.apply(fetchOriginal, this, args);
    try {
      const input = args[0];
      const meta = identify(typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url);
      if (meta) result.then(async response => {
        if (response.ok && Number(response.headers.get('content-length')) <= maxSize)
          accept(meta, await response.clone().text());
        else accept(meta, '');
      }).catch(() => accept(meta, ''));
    } catch {}
    return result;
  };
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(...args) {
    const result = Reflect.apply(open, this, args);
    try {
      const meta = identify(args[1] instanceof URL ? args[1].href : args[1]);
      if (meta) this.addEventListener('loadend', () => {
        try {
          if (this.status !== 200) return accept(meta, '');
          const body = this.responseType === 'json' ? JSON.stringify(this.response) :
            this.responseType === 'arraybuffer' ? new TextDecoder().decode(this.response) : this.responseText;
          accept(meta, body);
        } catch { accept(meta, ''); }
      }, {once:true});
    } catch {}
    return result;
  };
})();
