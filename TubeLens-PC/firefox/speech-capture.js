// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// Runs in the isolated world. Only a trusted click can start audio capture.
function tubeLensSpeech({extension,clientLanguage,page,requestTranslation,chatDelay,accountKey,getHold,onFailure,protectionRevision,errorLabel,shortVideo}){
  const copy={
    ko:['음성 번역 자막','음성 번역 중지','음성 인식 중…','이 영상의 음성을 인식해 자막으로 번역할까요?','음성','인식한 텍스트','API 사용 시 별도 요금이 발생합니다. 탭을 벗어나거나 TL을 다시 누르면 중지합니다.','역할별 모델에서 음성 인식과 자막 모델을 선택한 뒤 적용해 주세요. 설정을 열까요?','이 영상에서 음성을 읽을 수 없습니다.','음성 번역을 중지했습니다.'],
    ja:['音声翻訳字幕','音声翻訳を停止','音声認識中…','この動画の音声から翻訳字幕を作成しますか？','音声','認識したテキスト','APIは別料金です。タブを離れるか、TLをもう一度押すと停止します。','役割別モデルで音声認識と字幕を設定しますか？','音声を取得できません。','音声翻訳を停止しました。'],
    en:['Translate video audio','Stop audio translation','Listening…','Translate this video’s audio into subtitles?','Audio','Transcript','API use is billed separately. Leave the tab or press TL again to stop.','Choose speech recognition and caption models under Roles. Open settings?','Cannot access audio for this video.','Audio translation stopped.']
  };
  const t=copy[clientLanguage(copy)]||copy.en;
  const labels={ko:'음성 번역',ja:'音声翻訳',en:'Voice translation',es:'Traducir audio',
    'zh-Hans':'语音翻译','zh-Hant':'語音翻譯',pt:'Traduzir áudio',fr:'Traduire l’audio',de:'Audio übersetzen',
    it:'Traduci audio',ru:'Перевод речи',hi:'आवाज़ अनुवाद',id:'Terjemahkan audio',vi:'Dịch giọng nói',
    ar:'ترجمة الصوت',th:'แปลเสียง',tr:'Sesi çevir'};
  const buttonText=labels[clientLanguage(labels)]||labels.en;
  const bufferMessages={
    ko:['자막 준비 중','영상 지연을 사용할 수 없어요. 설정에서 동영상 지연을 끄고 TL을 다시 눌러 주세요.'],
    ja:['字幕を準備中','映像を遅延できません。設定で動画の遅延をオフにして、もう一度 TL を押してください。'],
    en:['Preparing subtitles','Video delay is unavailable. Turn off video delay in settings and press TL again.']
  };
  const messages=bufferMessages[clientLanguage(bufferMessages)]||bufferMessages.en;
  let button,player,video,active,settings={},id,caption,timer;
  const creatorLabels={
    ko:'제작자 자막이 있어 음성 인식을 건너뜁니다.',en:'Speech recognition skipped because creator captions are available.',
    ja:'投稿者の字幕があるため、音声認識をスキップします。',es:'Hay subtítulos del creador. Se omite el reconocimiento de voz.',
    'zh-Hans':'已有创作者字幕，跳过语音识别。','zh-Hant':'已有創作者字幕，略過語音辨識。',
    pt:'Há legendas do criador. O reconhecimento de voz foi ignorado.',fr:'Sous-titres du créateur disponibles. Reconnaissance vocale désactivée.',
    de:'Untertitel des Kanals verfügbar. Spracherkennung übersprungen.',it:'Sottotitoli del creator disponibili. Riconoscimento vocale disattivato.',
    ru:'Доступны авторские субтитры. Распознавание речи отключено.',hi:'क्रिएटर के सबटाइटल उपलब्ध हैं। आवाज़ पहचानने का चरण छोड़ दिया गया है।',
    id:'Subtitel kreator tersedia. Pengenalan suara dilewati.',vi:'Có phụ đề từ nhà sáng tạo nên bỏ qua nhận dạng giọng nói.',
    ar:'تتوفّر ترجمة من منشئ المحتوى، لذا تم تخطّي التعرّف على الكلام.',th:'มีคำบรรยายจากครีเอเตอร์ จึงข้ามการรู้จำเสียงพูด',tr:'Üretici altyazıları mevcut. Konuşma tanıma atlandı.'
  };
  const creatorNotice=creatorLabels[clientLanguage(creatorLabels)]||creatorLabels.en;
  function preferCaptions(){
    return settings.preferCreatorCaptions!==false&&
      !player.dispatchEvent(new Event('tubelens-pc-check-creator-cc',{cancelable:true}));
  }
  const here=()=>page(new URL(location.href)).id;
  const ad=()=>player?.matches('.ad-showing,.ad-interrupting');
  const onShort=()=>location.pathname.startsWith('/shorts/');
  const live=a=>a===active&&!document.hidden&&here()===id&&video.isConnected&&
      (!onShort()||shortVideo?.()===video)&&player.contains(video)&&!ad()&&extension.runtime.id;
  function draw(text,ms=5000){
    clearTimeout(timer);caption?.remove();caption=null;
    if(!text||!player?.isConnected)return;
    caption=document.createElement('div');
    caption.className='tubelens-pc-caption tubelens-speech-caption';
    caption.textContent=text;player.append(caption);
    timer=setTimeout(()=>draw(''),ms);
  }
  function state(){
    if(!button)return;
    const on=!!active;
    if(button.getAttribute('aria-pressed')===String(on))return;
    button.title=t[on?1:0];button.setAttribute('aria-label',button.title);
    button.setAttribute('aria-pressed',String(on));
  }
  function stop(reason){
    const a=active;
    active=null;
    if(a){
      a.events.abort();clearTimeout(a.idle);clearInterval(a.pulse);
      a.buffer?.close();chatDelay?.reset();
      a.queue.length=a.cues.length=0;
      if(a.processor)a.processor.onaudioprocess=null;
      a.source?.disconnect();a.processor?.disconnect();
      a.stream?.getTracks().forEach(track=>track.stop());
      a.context?.close().catch(()=>{});
      try{extension.runtime.sendMessage({...a.scope,type:'speechStop'}).catch(()=>{});}catch{}
      player?.classList.remove('tubelens-speech-active');
    }
    state();draw(reason||'',4800);
  }
  const reasonFor=reply=>errorLabel?.(reply?.error,reply?.retryAfterMs)||t[9];
  const base64=pcm=>{
    const bytes=new Uint8Array(pcm.buffer,pcm.byteOffset,pcm.byteLength);
    let value='';
    for(let i=0;i<bytes.length;i+=8192)value+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(value);
  };
  async function drain(a){
    if(!live(a)||a.pending||!a.authorized)return;
    while(a.queue.length&&a.buffer&&a.queue[0].end<=a.buffer.outputTime())a.queue.shift();
    if(!a.queue.length)return;
    if(preferCaptions())return stop(creatorNotice);
    const {pcm,epoch,start,end}=a.queue.shift();
    a.pending=true;
    try{
      const reply=await requestTranslation({...a.scope,type:'speechChunk',audio:base64(pcm)});
      if(!live(a))return;
      if(!reply?.ok)onFailure?.(a.providers,reply,a.protectionRevision);
      if(!live(a)||a.epoch!==epoch)return;
      if(!reply?.ok){
        if(!['refusal','safety','protected_duplicate'].includes(reply?.error))return stop(reasonFor(reply));
        if(a.buffer)a.readyUntil=end;
        else draw(reasonFor(reply));
        return;
      }
      const line=reply.translations?.[0];
      if(a.buffer){
        a.readyUntil=end;
        if(line&&end>a.buffer.outputTime())a.cues.push({start,end,line});
      }else if(line)draw(line,Math.min(8800,Math.max(3700,line.length*135)));
    }catch{if(active===a)stop(t[9]);}
    finally{
      a.pending=false;
      if(active===a){
        if(a.queue.length)void drain(a);
        else if(a.ending&&!a.buffer)finishTail(a);
      }
    }
  }
  function finishTail(a){
    clearTimeout(a.idle);
    a.idle=setTimeout(()=>{if(active===a)stop();},6500);
  }
  function flush(a){
    if(a.size>=8000&&a.voiced>=1600){
      // Bound latency when a remote model is slower than playback.
      const end=a.buffer?.inputTime()||0;
      const start=Math.max(0,end-a.size/16000);
      if(a.queue.length>=(a.buffer?4:1))a.queue.shift();
      a.queue.push({pcm:a.pcm.slice(0,a.size),epoch:a.epoch,start,end});
      void drain(a);
    }else if(a.buffer&&!a.pending&&!a.queue.length)a.readyUntil=a.buffer.inputTime();
    a.size=a.voiced=a.quiet=0;
  }
  function process(a,block){
    if(!live(a)){if(active===a)stop();return;}
    if(a.ending||video.seeking||video.paused||video.ended)return;
    if(a.size+block.length>a.pcm.length)flush(a);
    let sum=0;
    for(const sample of block){
      sum+=sample*sample;
      a.pcm[a.size++]=Math.max(-32768,Math.min(32767,Math.round(sample*32768)));
    }
    if(sum/block.length>0.000008){a.voiced+=block.length;a.quiet=0;a.sound=true;}
    else a.quiet+=block.length;
    a.frames+=block.length;
    if(!a.sound&&a.frames>16000*12&&!a.warned){a.warned=true;draw(t[8]);}
    if(a.size>=a.limit||a.size>=a.minimum&&a.quiet>=4096)flush(a);
  }
  function present(a){
    if(!live(a)){if(active===a)stop();return;}
    const output=a.buffer.outputTime();
    if(settings.delayChat)chatDelay?.clock(a.buffer.inputTime(),output);
    else if(a.chat)chatDelay?.reset();
    a.chat=settings.delayChat;
    if(output<0){
      const elapsed=Math.floor(a.buffer.inputTime());
      if(elapsed!==a.elapsed){
        a.elapsed=elapsed;
        draw(messages[0]+' · '+elapsed+'s',65000);
      }
      return;
    }
    while(a.cues.length&&a.cues[0].end<=output)a.cues.shift();
    const cue=a.cues[0]?.start<=output?a.cues[0]:null;
    if(a.shown!==cue){
      a.shown=cue;
      draw(cue?.line,90000);
    }
  }
  function toggle(event){
    if(!event.isTrusted)return;
    event.preventDefault();event.stopPropagation();
    if(active){stop();return;}
    if(document.hidden||id!==here()||ad()||!video)return;
    if(onShort()&&shortVideo?.()!==video)return;
    if(preferCaptions())return draw(creatorNotice);
    const speech=settings.speech,cc=settings.textRoute;
    if(!speech||!cc||!settings.consent){
      if(confirm(t[7]))void extension.runtime.sendMessage({type:'openDraftSettings'}).catch(()=>{});
      return;
    }
    const providers=[...new Set([speech.provider,cc.provider])];
    const hold=getHold?.(providers);
    if(hold){draw(reasonFor(hold));return;}
    const describe=entry=>({api:'OpenAI API',local:'Local',chatgpt:'ChatGPT'}[entry.provider]||entry.provider)+' · '+entry.model;
    if(!confirm([t[3],t[4]+' → '+describe(speech),t[5]+' → '+describe(cc)+' → '+settings.target,t[6]].join('\n')))return;
    const a=active={scope:{token:crypto.randomUUID(),binding:settings.binding,provider:settings.provider,
      roleRevision:settings.roleRevision,videoId:id},events:new AbortController(),epoch:0,pcm:new Int16Array(144000),
      providers,protectionRevision:protectionRevision?.(),queue:[],cues:[],readyUntil:0,authorized:false,
      size:0,voiced:0,quiet:0,frames:0,minimum:80000,limit:settings.voiceMode==='quality'?110000:86000};
    state();
    try{
      const capture=video.captureStream||video.mozCaptureStream;
      a.stream=capture.call(video);
      const track=a.stream.getAudioTracks()[0];
      if(!track||track.readyState==='ended')throw Error();
      if(settings.delayVideo){
        a.buffer=tubeLensBuffer({video,player,stream:a.stream,ready:()=>a.readyUntil>=8,
          fail:reason=>{if(active===a)stop(reason==='ended'?null:messages[1]);}});
        present(a);
        a.pulse=setInterval(()=>present(a),80);
      }else a.stream.getVideoTracks().forEach(v=>v.stop());
      const options={signal:a.events.signal};
      const reset=()=>{
        if(a.buffer){stop(t[9]);return;}
        a.epoch++;a.queue.length=0;a.size=a.voiced=a.quiet=a.frames=0;draw('');
      };
      const finish=()=>{if(active===a)stop();};
      const end=()=>{
        if(active!==a||a.ending)return;
        a.ending=true;flush(a);
        if(a.buffer)a.buffer.finish();
        else if(!a.pending)finishTail(a);
      };
      track.addEventListener('ended',end,options);
      for(const name of ['emptied','abort'])video.addEventListener(name,finish,options);
      video.addEventListener('ended',end,options);
      video.addEventListener('seeking',()=>a.ending?finish():reset(),options);
      video.addEventListener('pause',()=>{clearTimeout(a.idle);a.idle=setTimeout(finish,60000);},options);
      video.addEventListener('playing',()=>{if(a.ending)finish();else clearTimeout(a.idle);},options);
      a.context=new AudioContext({sampleRate:16000});
      a.source=a.context.createMediaStreamSource(new MediaStream([track]));
      a.processor=a.context.createScriptProcessor(2048,1,1);
      // Collect locally during setup. Only an authorized session can drain audio.
      const resumed=a.context.resume();
      a.processor.onaudioprocess=e=>process(a,e.inputBuffer.getChannelData(0));
      a.source.connect(a.processor);a.processor.connect(a.context.destination);
      if(!a.buffer)draw(t[2],10000);
      Promise.all([resumed,extension.runtime.sendMessage({...a.scope,type:'speechStart',consent:true})])
        .then(([,reply])=>{
          if(!live(a)){
            if(active===a)stop();
            else if(reply?.ok)void extension.runtime.sendMessage({...a.scope,type:'speechStop'}).catch(()=>{});
            return;
          }
          if(!reply?.ok){
            onFailure?.(a.providers,reply,a.protectionRevision);
            if(active===a)stop(reasonFor(reply));
            return;
          }
          player.classList.add('tubelens-speech-active');
          a.authorized=true;void drain(a);
        }).catch(()=>{if(active===a)stop(t[8]);});
    }catch(error){stop(error?.message==='buffer'?messages[1]:t[8]);}
  }
  function sync(next,videoId){
    const players='#movie_player, #shorts-player, .html5-video-player, ytm-player';
    const short=onShort()&&shortVideo?.();
    const movie=videoId&&!document.hidden&&(onShort()?short?.closest(players)||short?.parentElement:
      [...document.querySelectorAll(players)].find(p=>p.querySelector('video')&&
        !p.closest('[hidden],[inert],[aria-hidden="true"],ytd-reel-video-renderer,ytm-reel-video-renderer')&&p.getBoundingClientRect().width>0));
    const media=movie&&(short||movie.querySelector('video'));
    if(!extension.runtime.id||!media||movie!==player||media!==video||videoId!==id||
       next.roleRevision!==settings.roleRevision||next.binding!==settings.binding||next.target!==settings.target||
       next.consent!==settings.consent||next.delayVideo!==settings.delayVideo||ad()){
      if(active||caption)stop();
      button?.remove();button=null;
    }
    settings=next;player=movie||null;video=media;id=videoId;
    // YouTube can clone an entire reel (including a stale, inert control).
    if(!button||onShort()){
      for(const stale of document.querySelectorAll('.tubelens-speech-toggle'))if(stale!==button)stale.remove();
    }
    if(!media||!extension.runtime.id||ad())return;
    if(active&&preferCaptions())stop(creatorNotice);
    if(!button){
      button=document.createElement('button');
      button.type='button';button.textContent='TL · '+buttonText;
      button.className='tubelens-speech-toggle';
      button.addEventListener('click',toggle,true);
      for(const name of ['mousedown','pointerdown','dblclick'])button.addEventListener(name,e=>e.stopPropagation());
      state();
    }
    // Player control clusters can be hidden, replaced or clipped by YouTube.
    if(button.parentElement!==player)player.append(button);
  }
  window.addEventListener('pagehide',()=>stop());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  return {sync,active:()=>!!active,protect:(scope,message)=>{
    if(active?.providers.some(provider=>accountKey?.(provider,settings)===scope))stop(message);
  }};
}
