// SPDX-License-Identifier: GPL-3.0-only
'use strict';
globalThis.TLSpeech=(()=>{
  const T=TubeLens,watch=T.watch,rate=16000,mediaId=()=>watch?new URL(location.href).searchParams.get('v'):
    /^\/shorts\/([\w-]{11})(?:\/|$)/.exec(location.pathname)?.[1];
  const words=()=>globalThis.TLSpeechText?.()||{start:'TL',stop:'Stop TL',waiting:'TL…',audio:'No audio',failed:'TL error'};
  const reel=()=>document.querySelector('#player-shorts-container #carousel-player-slot video,#shorts-video video,shorts-video video');
  const video=()=>watch?T.video():reel();
  const ad=v=>v?.closest('.ad-showing,.ad-interrupting,[is-ad],[is-advertisement]')||document.querySelector('#movie_player.ad-showing');
  let button,cc,session,ticket=0,layer,painted='',noticeUntil=0;
  const taps=new WeakMap();
  const valid=s=>session===s&&s.id===mediaId()&&s.v.isConnected&&s.v===video()&&s.src===s.v.currentSrc&&!s.v.mediaKeys&&!ad(s.v);
  const event=(s,kind,body)=>T.send(kind,{ticket:s.ticket,video:s.id,...body});
  function label(){
    if(!button)return;
    button.setAttribute('aria-pressed',String(!!session));
    button.setAttribute('aria-label',session?words().stop:words().start);
  }
  function draw(rows){
    const key=JSON.stringify(rows);
    if(key===painted&&layer?.isConnected)return;
    painted=key;
    if(!rows.length){layer?.remove();layer=null;return;}
    if(!layer?.isConnected){
      layer=document.createElement('div');layer.id='tubelens-voice-rows';layer.translate=false;
      document.body.append(layer);
    }
    layer.replaceChildren();
    for(const row of rows){
      const line=document.createElement('div');line.dir='auto';
      if(row.speaker){const tag=document.createElement('b');tag.textContent=row.speaker;line.append(tag);}
      line.append(document.createTextNode(row.text));layer.append(line);
    }
  }
  function notice(key){
    if(!words()[key])return;
    noticeUntil=performance.now()+2600;draw([{text:words()[key]}]);
    setTimeout(()=>{if(!session&&performance.now()>=noticeUntil)draw([])},2650);
  }
  function stop(key,keepPosition=false){
    const s=session;
    if(!s)return;
    session=null;
    event(s,'speechStop');clearInterval(s.tick);
    s.events.abort();
    try{s.delay?.stop(!keepPosition)}catch{}
    try{s.node?.disconnect();s.input?.disconnect();s.sink?.disconnect()}catch{}
    if(!s.tap)s.stream?.getTracks().forEach(t=>t.stop());
    if(!s.tap)s.ctx?.close().catch(()=>{});
    s.pending.clear();s.queue.length=0;s.rows.length=0;
    document.documentElement.removeAttribute('data-tl-speaking');
    noticeUntil=0;draw([]);label();if(key)notice(key);
    T.log('VOICE end '+(key||'manual'));
  }
  // A trusted TL tap chooses speech for this video. Only report tracks
  // belonging to it; the previous player's metadata can linger on navigation.
  function creator(id){
    const state=cc?.state();
    return state?.video===id&&state.tracks.some(Captions.manual);
  }
  function toggle(e){
    if(!e.isTrusted)return;
    e.preventDefault();e.stopPropagation();
    if(session){stop();return;}
    const v=video(),id=mediaId();
    if(!v||!id||!v.currentSrc||ad(v)||v.mediaKeys){notice('audio');return;}
    const s=session={id,v,src:v.currentSrc,ticket:++ticket,pending:new Map(),queue:[],seq:0,rows:[],events:new AbortController(),
      start:v.currentTime,last:v.currentTime,wall:performance.now(),nextShow:0,covered:0};
    // Unlock Web Audio on the actual TL tap. Do not connect the video before consent.
    try{
      s.tap=taps.get(v);
      s.ctx=s.tap?.ctx||new window.AudioContext();
      s.ctx.resume().catch(()=>{});
    }catch{stop('audio');return;}
    noticeUntil=0;draw([]);label();
    event(s,'speechStart',{hasCreator:creator(id)});T.log('VOICE requested');
    s.tick=setInterval(()=>tick(s),100);
  }
  function attach(b,c){
    button=b;cc=c;label();
    b.addEventListener('click',toggle);
    if(T.debug)T.log('VOICE button '+T.rect(b));
  }
  function encoded(samples){
    let data='';
    const bytes=new Uint8Array(samples.buffer,0,samples.byteLength);
    for(let i=0;i<bytes.length;i+=8192)data+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(data);
  }
  function pump(s){
    // Native permits two clips. A completed second slot stays occupied until
    // the first returns, bounding both reordering and memory on a slow link.
    const limit=2;
    while(valid(s)&&s.pending.size<limit&&s.queue.length){
      const item=s.queue.shift(),seq=++s.seq;
      s.pending.set(seq,{from:item.from,to:item.to,rate:item.rate,timed:item.timed,wall:performance.now()});
      event(s,'speechClip',{seq,pcm:encoded(item.samples)});
      T.log('VOICE clip '+seq+' ms '+Math.round(item.samples.length/16));
    }
  }
  function flush(s){
    if(s.used>=8000&&s.energy/s.used>0.00000045){
      const to=(s.decoder||s.v).currentTime,from=Math.max(s.start,to-s.used/rate*s.v.playbackRate);
      s.capturedTo=to;
      s.queue.push({from,to,rate:s.v.playbackRate,timed:!!s.delay?.active,samples:s.samples.slice(0,s.used)});
      if(s.queue.length>2){s.queue.shift();T.log('VOICE drop backlog');}
      pump(s);
    }
    s.used=0;s.energy=0;
  }
  function samples(s,buf){
    const source=s.decoder||s.v;
    if(!valid(s)||source.paused||source.seeking||source.ended||source.readyState<2||s.loop||s.ending)return;
    s.signal=performance.now();
    // After switching back to the player, never pay twice for buffered
    // speech. Retained ahead jobs are still tied to their original media time.
    if(source.currentTime<s.covered)return;
    for(let i=0;i<buf.length;i++){
      s.sum+=buf[i];s.n++;s.phase+=rate;
      if(s.phase<s.ctx.sampleRate)continue;
      const x=Math.max(-1,Math.min(1,s.sum/s.n));
      s.sum=s.n=0;s.phase-=s.ctx.sampleRate;
      s.samples[s.used++]=Math.round(x*32767);s.energy+=x*x;
      if(s.used>=s.samples.length)flush(s);
    }
  }
  async function begin(s,config){
    if(!valid(s)){stop('changed',true);return;}
    s.config=config;s.wall=performance.now();
    const v=s.v;
    const ready=()=>s.rows.length>0&&(config.mode!=='quality'||(s.wait||0)>=16);
    function resumeDirect(){
      if(!valid(s)||s.loop)return;
      s.covered=Math.max(v.currentTime,s.capturedTo||0);
      s.used=s.n=s.sum=s.phase=s.energy=0;s.signal=performance.now();
      if(s.decoder){
        s.decoder=null;
        try{
          s.stream=capture.call(v);
          if(!s.stream.getAudioTracks().length)throw Error('track');
          s.input=ctx.createMediaStreamSource(s.stream);
          if(s.node)s.input.connect(s.node);
        }catch{stop('audio');return;}
      }
      notice('fallback');
    }
    const capture=v.captureStream||v.mozCaptureStream,ctx=s.ctx;
    let stage='context';
    try{
      stage='resume';
      if(v.paused)await v.play();
      if(s.ctx.state!=='running')s.ctx.resume().catch(()=>{});
      if(!valid(s))return;
      stage='capture';
      if(config.delayVideo&&!s.tap){
        const ahead=globalThis.TLMobileDelay?.ahead?.({video:v,context:ctx,live:watch&&T.live(),delayChat:config.delayChat,
          valid:()=>valid(s),ready,notify:x=>{s.wait=x;},
          onTail:()=>{if(valid(s)&&s.used)flush(s);},
          onFallback:resumeDirect});
        if(ahead){s.delay=ahead;s.input=ahead.input;s.decoder=ahead.decoder;}
      }
      if(!s.input&&!s.tap&&capture){
        try{
          s.stream=capture.call(v);
          if(!s.stream.getAudioTracks().length)throw Error('track');
          s.input=ctx.createMediaStreamSource(s.stream);
        }catch(e){
          T.log('VOICE stream unavailable '+e.name);
          s.stream?.getTracks().forEach(t=>t.stop());s.stream=null;
        }
      }
      if(!s.input){
        if(ctx.state!=='running')await ctx.resume();
        if(!valid(s))return;
        stage='element';
        if(!s.tap){
          const output=ctx.createMediaStreamDestination();
          const source=ctx.createMediaElementSource(v);
          source.connect(ctx.destination);source.connect(output);
          s.tap={ctx,source,stream:output.stream};taps.set(v,s.tap);
        }
        s.stream=s.tap.stream;
        s.input=ctx.createMediaStreamSource(s.stream);
      }
      stage='processor';
      s.sink=ctx.createGain();s.sink.gain.value=0;s.sink.connect(ctx.destination);
      Object.assign(s,{samples:new Int16Array(rate*(config.mode==='realtime'?4:6)),phase:0,n:0,sum:0,used:0,energy:0,signal:performance.now()});
      if(ctx.audioWorklet&&typeof AudioWorkletNode==='function'){
        const src="registerProcessor('tl-voice',class extends AudioWorkletProcessor{constructor(){super();this.buf=new Float32Array(4096);this.n=0}process(i){let a=i[0];if(a?.length){for(let j=0;j<a[0].length;j++){let v=0;for(const c of a)v+=c[j];this.buf[this.n++]=v/a.length;if(this.n===4096){this.port.postMessage(this.buf);this.n=0}}}return true}})";
        const url=URL.createObjectURL(new Blob([src],{type:'text/javascript'}));
        try{
          await ctx.audioWorklet.addModule(url);
          if(!valid(s))return;
          s.node=new AudioWorkletNode(ctx,'tl-voice');s.node.port.onmessage=e=>samples(s,e.data);
        }catch{}finally{URL.revokeObjectURL(url)}
      }
      if(!valid(s))return;
      if(!s.node){
        s.node=ctx.createScriptProcessor(4096,1,1);
        s.node.onaudioprocess=e=>samples(s,e.inputBuffer.getChannelData(0));
      }
      stage='connect';
      s.input.connect(s.node);s.node.connect(s.sink);
      s.start=v.currentTime;s.last=s.start;s.wall=performance.now();
      document.documentElement.setAttribute('data-tl-speaking','');
      stage='delay';
      if(config.delayVideo&&!s.tap&&!s.delay)s.delay=globalThis.TLMobileDelay.start({video:v,stream:s.stream,context:ctx,delayChat:config.delayChat,
        live:watch&&T.live(),valid:()=>valid(s),ready,onRestore:t=>{s.restored=t;},
        notify:x=>{if(x==='fallback')resumeDirect();else s.wait=x;}});
      if(config.delayVideo&&s.tap)notice('fallback');
      stage='events';
      v.addEventListener('seeking',()=>{
        if(!valid(s))return;
        const restored=s.restored;s.restored=undefined;
        if(Math.abs(v.currentTime-restored)<.35){s.last=v.currentTime;return;}
        if(v.currentTime<1.1&&v.duration-s.last<1.35&&s.start<1.2){
          s.loop=true;s.queue.length=0;s.used=0;s.last=0;return;
        }
        if(s.ending||Math.abs(v.currentTime-s.last)>0.65){stop('seek',true);return;}
        if(s.decoder&&!s.delay?.active)resumeDirect();
        else if(s.delay&&!s.delay.active&&s.capturedTo>v.currentTime)resumeDirect();
      },{signal:s.events.signal});
      v.addEventListener('ended',()=>{if(valid(s)&&!s.loop&&!v.loop)finish(s)},{signal:s.events.signal});
      T.log('VOICE capture '+s.node.constructor.name+' '+ctx.state+' delay '+!!s.delay?.active);
    }catch(e){T.log('VOICE capture error '+stage+' '+e.name+' L'+e.lineNumber);if(session===s)stop('audio');}
  }
  function finish(s){
    if(s.ending)return;
    if(s.used)flush(s);
    s.ending={at:performance.now(),time:s.v.currentTime};
  }
  function clock(s){
    if(s.delay?.active)return s.delay.time();
    if(s.ending)return s.ending.time+(performance.now()-s.ending.at)/1000;
    return s.v.currentTime;
  }
  function schedule(s,job,msg){
    const now=clock(s),timed=job.timed||s.loop;
    const base=timed?job.from:Math.max(now,s.nextShow);
    for(const r of msg.rows||[]){
      const from=job.from+Math.max(0,r.start)*job.rate;
      const to=Math.min(job.to,job.from+r.end*job.rate);
      if(!r.text||!Number.isFinite(from+to)||to<=from)continue;
      // Reserve a short reading interval at the boundary without adding
      // a fixed delay to every clip in an uninterrupted conversation.
      const offset=Math.max(0,from-job.from);
      const show=timed?from:base+Math.min(offset,Math.max(0,job.to-job.from-.6));
      const hide=show+Math.min(9,Math.max(to-from,Math.min(4,r.text.length/8),1.7));
      s.rows.push({seq:msg.seq,from,to,show,hide,speaker:r.speaker||'',text:r.text});
      if(!timed)s.nextShow=Math.max(s.nextShow,Math.min(base+job.to-job.from,show+1.4));
    }
    if(s.rows.length>300)s.rows.splice(0,s.rows.length-300);
  }
  function result(s,msg){
    const job=s.pending.get(msg.seq);if(!job||job.result)return;
    if(!valid(s)){stop('changed',true);return;}
    job.result=msg;
    for(const [seq,next] of s.pending){
      if(!next.result)break;
      s.pending.delete(seq);
      if(next.result.code==='skipped')T.log('VOICE skipped '+seq);
      else schedule(s,next,next.result);
    }
    pump(s);tick(s);
  }
  function tick(s){
    if(session!==s)return;
    if(!valid(s)){stop('changed',true);return;}
    const v=s.v,wall=performance.now();
    if(!s.config){if(wall-s.wall>90000)stop();return;}
    if(!s.node||s.ctx?.state==='suspended'){if(wall-s.wall>10000){T.log('VOICE startup timeout');stop('audio');}return;}
    if(s.pending.size&&wall-s.pending.values().next().value.wall>125000){stop('failed');return;}
    if(v.ended&&!s.delay?.active&&!v.loop&&!s.loop)finish(s);
    if(s.ending&&!s.delay?.active){
      const due=s.rows.some(r=>r.hide>clock(s));
      if(wall-s.ending.at>24000||(!s.pending.size&&!s.queue.length&&!due)){stop();return;}
    }
    if(v.paused||v.readyState<2||s.decoder?.paused||s.decoder?.readyState<2)s.signal=wall;
    if(!v.paused&&!s.loop&&wall-s.signal>8000){stop('audio');return;}
    s.last=v.currentTime;
    if(wall<noticeUntil)return;
    const time=clock(s);
    let rows=s.rows.filter(r=>s.loop?(r.from<=time&&time<r.to):(r.show<=time&&time<r.hide));
    rows.sort((a,b)=>a.from-b.from);
    rows=rows.filter((r,i)=>!rows.slice(i+1).some(n=>n.speaker===r.speaker)).slice(-3);
    if(s.delay?.waiting||!s.rows.length&&!s.loop){
      const secs=s.delay?.waiting?Math.floor(s.wait||0):Math.floor((wall-s.wall)/1000);
      draw([{text:secs>8&&!s.pending.size&&!s.seq?words().silent:words().waiting+' · '+secs+'s'}]);return;
    }
    if(rows.length&&s.shown!==rows.at(-1).seq){
      s.shown=rows.at(-1).seq;T.log('VOICE displayed '+s.shown+' rows '+rows.length+' ko '+rows.some(r=>/[가-힣]/.test(r.text)));
    }
    draw(rows);
  }
  let prime=false,primed=false;
  function primeAudio(){
    const enabled=prime&&!!mediaId();
    if(primed===enabled)return;
    primed=enabled;
    document.dispatchEvent(new Event(enabled?'tl-delay-prime':'tl-delay-release'));
  }
  T.on(msg=>{
    if(msg.op==='speechDelay'){prime=msg.enabled===true;primeAudio();}
    if(msg.op==='uiLanguage'||msg.op==='config')label();
    const s=session;if(!s||msg.ticket!==s.ticket)return;
    if(msg.op==='speechEnd')stop(msg.code);
    if(msg.op==='speechBegin'&&!s.config)begin(s,msg.config);
    if(msg.op==='speechResult')result(s,msg);
  });
  addEventListener('pagehide',()=>stop(null,true));
  function refreshShort(active,captions){
    if(watch)return;
    primeAudio();
    if(!active){if(button)button.hidden=true;return;}
    if(!button){
      const b=document.createElement('button');b.className='tubelens-voice tl-action';b.type='button';b.textContent='TL';
      b.id='tubelens-short-voice';document.body.append(b);attach(b,captions);
    }
    const v=video();button.hidden=!(mediaId()&&v&&!ad(v));
  }
  return {attach,refreshShort,active:()=>!!session?.node};
})();
