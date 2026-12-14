// SPDX-License-Identifier: GPL-3.0-only
// Shorts on m.youtube.com returns a localized notice and an attachment ID.
// Keep the mobile comments and resolve only the missing images from the same
// public comment page in YouTube's WEB format. Never forward session headers.
(()=>{
  'use strict';
  if(location.origin!=='https://m.youtube.com')return;
  const short=()=>location.pathname.match(/^\/shorts\/([\w-]{11})(?:\/|$)/)?.[1];
  const request=window.fetch.bind(window);
  const routes=new Set(['/youtubei/v1/next','/youtubei/v1/browse']);
  const notices=new Map();
  let serial=0,observing=false;
  const row='ytm-comment-renderer,ytm-comment-view-model';
  // A short, non-printing suffix distinguishes identical notices, including
  // after YouTube recycles a row. Never match ordinary comment text by language.
  function label(text){
    serial=(serial+1)%57600;
    return text+'\u2063'+String.fromCodePoint(0xe0100+Math.floor(serial/240),0xe0100+serial%240);
  }
  function render(node){
    const entry=notices.get(node.data);
    if(!entry||!node.parentElement?.closest(row)||!node.isConnected)return;
    const slot=document.createElement('span');
    slot.className='tl-comment-gif';
    slot.textContent=entry.text;
    node.replaceWith(slot);
    entry.ready.then(url=>{
      if(!url||!slot.isConnected||entry.video!==short())return;
      const img=new Image();
      img.alt='GIF';img.referrerPolicy='no-referrer';img.decoding='async';
      img.onload=()=>{
        if(slot.isConnected&&entry.video===short()&&slot.textContent===entry.text)slot.replaceChildren(img);
      };
      img.src=url;
    });
  }
  function scan(node){
    if(node.nodeType===3)return render(node);
    if(node.nodeType!==1||!node.isConnected||(!node.closest(row)&&!node.querySelector(row)))return;
    const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT),matches=[];
    while(walker.nextNode())if(notices.has(walker.currentNode.data))matches.push(walker.currentNode);
    for(const match of matches)render(match);
  }
  const observer=new MutationObserver(changes=>{
    for(const change of changes){
      if(change.type==='characterData')render(change.target);
      else for(const node of change.addedNodes)scan(node);
    }
  });
  function eachObject(root,visit){
    const queue=[root];
    while(queue.length){
      const obj=queue.pop();
      visit(obj);
      for(const value of Object.values(obj))if(value&&typeof value==='object')queue.push(value);
    }
  }
  // A Shorts browse continuation identifies a particular comment list. Switch
  // only its view name, keeping the short, reply thread, ordering and cursor.
  // The two length-delimited fields each become one byte shorter.
  function webList(value){
    const packed=decodeURIComponent(value);
    const binary=atob(packed.replace(/-/g,'+').replace(/_/g,'/'));
    const header='\xe2\xa9\x85\xb2\x02';
    if(!binary.startsWith(header))return;
    let offset=header.length,length=binary.charCodeAt(offset++);
    if(length>=128)length=(length&127)+128*binary.charCodeAt(offset++);
    if(length<2||length>=16384||offset+length>binary.length||binary.charCodeAt(offset)!==18)return;
    const size=binary.charCodeAt(offset+1);
    const name=binary.slice(offset+2,offset+2+size);
    if(!/^FEcomment_shorts_mweb_(top_level|replies_page)$/.test(name))return;
    const len=length-1;
    const encoded=len<128?String.fromCharCode(len):String.fromCharCode(128+(len%128),len>>7);
    const list=header+encoded+String.fromCharCode(18,size-1)+name.replace('_mweb_','_web_');
    return btoa(list+binary.slice(offset+2+size)).replace(/\+/g,'-').replace(/\//g,'_');
  }
  async function loadPage(body,video,wanted,route){
    try{
      let raw=await body;
      if(!raw||raw.byteLength>256*1024)return;
      if(typeof raw!=='string'){
        if(new Uint8Array(raw)[0]===31){
          const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
          raw=await new Response(stream).text();
        }else raw=new TextDecoder().decode(raw);
      }
      const {context,continuation}=JSON.parse(raw);
      const version=context?.client?.clientVersion;
      if(!/^[\d.]{3,40}$/.test(version)||typeof continuation!=='string'||!continuation||
          continuation.length>32768||video!==short())return;
      const cursor=route.endsWith('/browse')?webList(continuation):continuation;
      if(!cursor)return;
      const response=await request(location.origin+route+'?prettyPrint=false',{
        method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
        headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(5500),
        body:JSON.stringify({context:{client:{clientName:'WEB',clientVersion:version}},continuation:cursor})
      });
      if(!response.ok||video!==short())return;
      const data=await response.json();
      eachObject(data,obj=>{
        const media=obj.commentImageAttachmentViewModel;
        const entries=media&&wanted.get(media.externalImageId);
        if(!entries||!Array.isArray(media.image?.sources))return;
        for(const source of media.image.sources){
          if(typeof source?.url!=='string')continue;
          let url;
          try{url=new URL(source.url);}catch{continue;}
          if(url.origin!=='https://i.ytimg.com'||url.username||url.password)continue;
          for(const entry of entries){
            const prefix='/c_exp/'+entry.comment+'/'+media.externalImageId+'_';
            if(url.pathname.startsWith(prefix)&&/^webp_animated_[\w-]+\.webp$/.test(url.pathname.slice(prefix.length)))
              entry.resolve(url.href);
          }
        }
      });
    }catch{/* Keep YouTube's original notice on timeout, offline or format changes. */}
    finally{for(const entries of wanted.values())for(const entry of entries)entry.resolve(null);}
  }
  function prepare(data,body,video,route){
    if(short()!==video)return false;
    const wanted=new Map();
    eachObject(data,obj=>{
      const comment=obj.commentRenderer;
      const media=comment?.imageAttachmentViewModel?.commentImageAttachmentViewModel;
      if(!media||media.image?.sources?.length||!media.unsupportedText||typeof media.unsupportedText!=='string'||
         !/^[\w.-]{4,160}$/.test(comment.commentId||'')||!/^[\w-]{2,96}$/.test(media.externalImageId||''))return;
      const id=media.externalImageId;
      const entry={text:media.unsupportedText,video,comment:comment.commentId};
      entry.ready=new Promise(resolve=>{entry.resolve=resolve;});
      if(!wanted.has(id))wanted.set(id,[]);
      wanted.get(id).push(entry);
      media.unsupportedText=label(entry.text);
      notices.set(media.unsupportedText,entry);
      if(notices.size>256)notices.delete(notices.keys().next().value);
    });
    if(!wanted.size)return false;
    if(!observing){
      observer.observe(document,{childList:true,subtree:true,characterData:true});
      observing=true;
    }
    void loadPage(body,video,wanted,route);
    return true;
  }
  window.fetch=function(input,init){
    const video=short();
    let body,route;
    try{
      const url=new URL(input?.url||input,location.href);
      if(video&&url.origin===location.origin&&routes.has(url.pathname)&&
         (init?.method||input?.method||'').toUpperCase()==='POST'){
        route=url.pathname;
        if(typeof init?.body==='string')body=init.body;
        else if(init?.body!=null&&!(init.body instanceof ReadableStream))body=new Response(init.body).arrayBuffer().catch(()=>null);
        else if(input instanceof Request)body=input.clone().arrayBuffer().catch(()=>null);
      }
    }catch{}
    const result=request(...arguments);
    if(!body)return result;
    return result.then(async response=>{
      if(!response.ok||response.redirected||video!==short())return response;
      try{
        const text=await response.clone().text();
        if(!text.includes('"commentImageAttachmentViewModel"'))return response;
        const data=JSON.parse(text);
        if(!prepare(data,body,video,route))return response;
        const headers=new Headers(response.headers);
        headers.delete('content-length');headers.delete('content-encoding');
        return new Response(JSON.stringify(data),{status:response.status,statusText:response.statusText,headers});
      }catch{return response;}
    });
  };
})();
