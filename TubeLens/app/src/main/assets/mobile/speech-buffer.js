// SPDX-License-Identifier: GPL-3.0-only
// MAIN world. Keep a bounded, in-memory window of the player's existing
// audio appends. No requests, storage, credentials or native messages here.
(()=>{
  'use strict';
  if(typeof MediaSource!=='function'||typeof WeakRef!=='function'||!URL.createObjectURL)return;
  const urls=new Map(),tracks=new WeakMap();
  const create=URL.createObjectURL,add=MediaSource.prototype.addSourceBuffer;
  const append=SourceBuffer.prototype.appendBuffer;
  const max=4*1024*1024;
  const headerMax=128*1024;
  // Keep just codec initialization while priming is off.
  let priming=false,histories=new WeakMap();
  const trackAt=url=>tracks.get(urls.get(url)?.deref());
  document.addEventListener('tl-delay-prime',()=>{priming=true;});
  document.addEventListener('tl-delay-release',()=>{
    priming=false;histories=new WeakMap();
    for(const url of urls.keys())trackAt(url)?.reader?.close();
  });
  function remember(track,bytes,offset){
    const header=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const code=i=>bytes.length>=i+4?header.getUint32(i):0;
    const init=code(0)===0x1a45dfa3||code(4)===0x66747970;
    const segment=code(0)===0x1f43b675||code(4)===0x6d6f6f66||code(4)===0x73747970;
    if(init){track.init=[];track.headers=true;track.head=0;histories.delete(track);}
    if(segment)track.headers=false;
    if(track.headers){
      if(track.head+bytes.length<=headerMax){
        const part={bytes:bytes.slice(),offset,segment};
        track.init.push(part);track.head+=bytes.length;
        track.reader?.push(part);
      }else{
        track.headers=false;track.init=[];track.reader?.close();
      }
      return;
    }
    if(!priming||!track.init.length)return;
    if(bytes.length>max){histories.delete(track);track.reader?.close();return;}
    let history=histories.get(track);
    if(!history){
      if(!segment)return;
      history={parts:[],size:0};histories.set(track,history);
    }
    if(!history.parts.length&&!segment){
      if(track.reader)track.reader.push({bytes:bytes.slice(),offset,segment});
      return;
    }
    const part={bytes:bytes.slice(),offset,segment};
    history.parts.push(part);history.size+=bytes.length;
    if(history.size+track.head>max||history.parts.length>900){
      do{history.size-=history.parts.shift().bytes.length;}
      while(history.parts.length&&(!history.parts[0].segment||history.size>max*.75||history.parts.length>700));
    }
    track.reader?.push(part);
  }
  function observe(buffer,type,source){
    const track={type,init:[],head:0,headers:false,reader:null};
    tracks.set(source,track);
    buffer.appendBuffer=function(data){
      const result=append.call(this,data);
      if(this===buffer)try{
        const view=ArrayBuffer.isView(data)?new Uint8Array(data.buffer,data.byteOffset,data.byteLength):new Uint8Array(data);
        if(view.length)remember(track,view,buffer.timestampOffset);
      }catch{}
      return result;
    };
  }
  MediaSource.prototype.addSourceBuffer=function(type){
    const buffer=add.call(this,type);
    try{if(/^audio\/(webm|mp4)\b/i.test(type))observe(buffer,type,this);}catch{}
    return buffer;
  };
  URL.createObjectURL=function(value){
    const url=create.call(this,value);
    if(value instanceof MediaSource){
      if(urls.size>=24){
        const oldest=urls.keys().next().value;
        trackAt(oldest)?.reader?.close();urls.delete(oldest);
      }
      urls.set(url,new WeakRef(value));
    }
    return url;
  };
  function open(video){
    if(!priming||!(video instanceof HTMLVideoElement)||!video.isConnected||video.mediaKeys)return '';
    const track=trackAt(video.currentSrc),history=histories.get(track);
    if(!history?.parts.length)return '';
    track.reader?.close();
    const media=new MediaSource(),url=create.call(URL,media);
    const queue=track.init.concat(history.parts);
    let buffer,closed=false,pending=track.head+history.size;
    function close(){
      if(closed)return;
      closed=true;queue.length=0;
      if(track.reader===reader)track.reader=null;
      URL.revokeObjectURL(url);
    }
    function drain(){
      if(closed||!buffer||buffer.updating||media.readyState!=='open')return;
      try{
        const cutoff=video.currentTime-25;
        if(cutoff>0&&buffer.buffered.length&&buffer.buffered.start(0)<cutoff-8){
          buffer.remove(0,cutoff);return;
        }
        if(!queue.length)return;
        const p=queue.shift();pending-=p.bytes.length;
        if(buffer.timestampOffset!==p.offset)buffer.timestampOffset=p.offset;
        append.call(buffer,p.bytes);
      }catch{close();}
    }
    const reader=track.reader={url,close,push(part){
      if(closed)return;
      pending+=part.bytes.length;
      if(pending>max*2||queue.length>1600)return close();
      queue.push(part);drain();
    }};
    media.addEventListener('sourceopen',()=>{
      if(closed)return;
      try{
        buffer=add.call(media,track.type);
        buffer.addEventListener('updateend',drain);
        buffer.addEventListener('error',close);
        drain();
      }catch{close();}
    },{once:true});
    media.addEventListener('sourceclose',close,{once:true});
    return url;
  }
  Object.defineProperty(window,'__tlDelayedAudio',{value:Object.freeze({open,close(url){
    for(const sourceUrl of urls.keys()){
      const reader=trackAt(sourceUrl)?.reader;
      if(reader?.url===url)reader.close();
    }
  }})});
})();
