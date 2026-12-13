'use strict';
// MAIN world. No native messaging, login state, extension resources or cross-origin requests.
(()=>{
  let on=location.hostname==='www.youtube.com'&&location.pathname==='/watch'&&location.hash==='#tl-shield';
  if(on)try{history.replaceState(history.state,'',location.pathname+location.search);}catch{}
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
  function cleanWatchEntry(entry){
    if(!entry||typeof entry!=='object')return entry;
    const direct=entry.playerResponse,nested=entry.player?.response;
    const cleanDirect=playerPayload(direct),cleanNested=playerPayload(nested);
    const raw=playerPayload(entry.raw_player_response);
    if(cleanDirect===direct&&cleanNested===nested&&raw===entry.raw_player_response)return entry;
    const result={...entry};
    if(raw!==entry.raw_player_response)result.raw_player_response=raw;
    if(cleanDirect!==direct)result.playerResponse=cleanDirect;
    if(cleanNested!==nested)result.player={...entry.player,response:cleanNested};
    return result;
  }
  function cleanWatch(value){
    if(!on)return value;
    if(!Array.isArray(value))return cleanWatchEntry(value);
    const result=value.map(cleanWatchEntry);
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
    if(!marker.test(raw)&&!(filter===cleanWatch&&/"(?:playerResponse|raw_player_response|player)"\s*:/.test(raw)))return raw;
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
    const scrub=(obj,key)=>{
      try{
        const original=obj?.[key],clean=playerPayload(original,true);
        if(clean!==original)obj[key]=clean;
      }catch{}
    };
    const args=window.ytplayer?.config?.args;
    scrub(args,'raw_player_response');
    scrub(args,'player_response');
    for(const data of [event?.detail,event?.detail?.pageData]){
      scrub(data,'playerResponse');
      scrub(data?.player,'response');
    }
  }
  for(const name of ['yt-page-data-fetched','yt-page-data-updated','yt-navigate-finish'])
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
  let active = false, latest, sequence = 0, allowAuto = false;
  const maxSize = 6 * 1024 * 1024;
  const videoId = () => new URL(location.href).searchParams.get('v') ||
    location.pathname.match(/^\/(?:shorts|embed|live)\/([^/?]+)/)?.[1] || '';
  function emit() {
    if (active && latest && latest.id === videoId()) {
      document.dispatchEvent(new CustomEvent('tubelens-caption-data', {detail: JSON.stringify(latest)}));
    }
  }
  const api = {resume() { active = true; emit(); }};
  Object.defineProperty(window, marker, {value: api});
  const clear = () => { sequence++; latest = null; };
  // YouTube may announce navigation while initializing the current video.
  // Do not invalidate a pending response until the actual video changes.
  document.addEventListener('yt-navigate-finish', () => {
    if (latest && latest.id !== videoId()) latest = null;
  });
  document.addEventListener('tubelens-caption-pause', () => { active = false; sequence++; });
  document.addEventListener('tubelens-caption-off', () => { active = false; clear(); });
  document.addEventListener('tubelens-caption-read', event => {
    const next = event.detail === 'asr';
    if (next !== allowAuto) { sequence++; if (latest?.auto) latest = null; }
    allowAuto = next;
    api.resume();
  });
  document.addEventListener('tubelens-page-check',()=>document.dispatchEvent(new CustomEvent('tubelens-page-ready')));
  document.dispatchEvent(new CustomEvent('tubelens-page-ready'));
  function identify(input) {
    if (!active || !input || typeof input !== 'string' || !input.includes('/api/timedtext')) return;
    try {
      const url = new URL(input, location.href);
      if (url.origin !== location.origin || url.pathname !== '/api/timedtext') return;
      const q = url.searchParams, id = q.get('v');
      if (!id || id !== videoId() || q.get('type') === 'list') return;
      const auto = /^asr$/i.test(q.get('kind')||'') || /^a\./i.test(q.get('vssId')||q.get('vssid')||'');
      if(q.has('tlang') || q.has('tlangCode') || (auto && !allowAuto)) return;
      const lang = (q.get('lang') || '').slice(0,32);
      if(!/^[a-z]{2,3}(?:-[a-z0-9]+)*$/i.test(lang))return;
      return {id, lang, auto, order:++sequence};
    } catch {}
  }
  function accept(meta, data) {
    if (!active || meta.order !== sequence || meta.id !== videoId()) return;
    if (typeof data !== 'string' || data.length > maxSize) data = '';
    latest = {id:meta.id, lang:meta.lang, data};
    if(meta.auto) latest.auto=true;
    emit();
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
