// SPDX-License-Identifier: GPL-3.0-only
'use strict';
// Runs in the isolated world. Only a trusted click can start audio capture.
function tubeLensSpeech({contextAlive,sendToHost,clientLanguage,page,requestTranslation,chatDelay,accountKey,getHold,onFailure,protectionRevision,errorLabel,shortVideo}){
  const copy={
    ko:['음성 번역 자막','음성 번역 중지','음성 인식 중…','이 영상의 음성을 인식해 자막으로 번역할까요?','음성','인식한 텍스트','음성 자막에는 앱의 분당 요청 한도가 적용되지 않습니다. API 사용 시 별도 요금이 발생합니다. 다른 탭에서도 이 영상의 번역과 과금이 계속됩니다. TL을 다시 누르면 중지합니다. 같은 영상과 설정에서는 다시 묻지 않습니다.','역할별 모델에서 음성 인식과 자막 모델을 선택한 뒤 적용해 주세요. 설정을 열까요?','이 영상에서 음성을 읽을 수 없습니다.','음성 번역을 중지했습니다.'],
    ja:['音声翻訳字幕','音声翻訳を停止','音声認識中…','この動画の音声から翻訳字幕を作成しますか？','音声','認識したテキスト','音声字幕はアプリの毎分の上限対象外です。APIは別料金です。別のタブでも翻訳と課金が続きます。停止するには TL を押してください。同じ動画と設定では再確認しません。','役割別モデルで音声認識と字幕を設定しますか？','音声を取得できません。','音声翻訳を停止しました。'],
    en:['Translate video audio','Stop audio translation','Listening…','Translate this video’s audio into subtitles?','Audio','Transcript','Voice captions are excluded from the app’s requests-per-minute limit. API use is billed separately. Translation and any charges continue in other tabs. Press TL to stop. You will not be asked again for this video with the same settings.','Choose speech recognition and caption models under Roles. Open settings?','Cannot access audio for this video.','Audio translation stopped.']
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
  const listeners=new AbortController();
  let button,player,video,active,settings={},id,caption,timer;
  const creatorChoices={
    "ko":"제작자 자막이 있습니다. 이 영상에서 음성 번역 자막을 사용하려면 확인을 누르세요. 제작자 자막을 계속 사용하려면 취소를 누르세요.",
    "en":"Creator captions are available. Select OK to use speech translation for this video, or Cancel to keep creator captions.",
    "ja":"投稿者の字幕があります。この動画で音声翻訳を使うには「OK」を、投稿者の字幕を使い続けるには「キャンセル」を選んでください。",
    "es":"Hay subtítulos del creador. Elige Aceptar para usar la traducción de voz en este vídeo o Cancelar para mantener esos subtítulos.",
    "zh-Hans":"此视频有创作者字幕。选择“确定”可使用语音翻译，选择“取消”可保留创作者字幕。",
    "zh-Hant":"此影片有創作者字幕。選取「確定」即可使用語音翻譯，選取「取消」則保留創作者字幕。",
    "pt":"Há legendas do criador. Selecione OK para usar a tradução de fala neste vídeo ou Cancelar para manter as legendas.",
    "fr":"Les sous-titres du créateur sont disponibles. Choisissez OK pour traduire l’audio de cette vidéo ou Annuler pour garder les sous-titres.",
    "de":"Untertitel des Videoerstellers sind verfügbar. Wähle OK für die Sprachübersetzung in diesem Video oder Abbrechen, um die Untertitel beizubehalten.",
    "it":"Sono disponibili i sottotitoli del creator. Scegli OK per tradurre l’audio di questo video o Annulla per mantenere i sottotitoli.",
    "ru":"Доступны субтитры автора. Нажмите «ОК», чтобы перевести речь в этом видео, или «Отмена», чтобы оставить субтитры автора.",
    "hi":"क्रिएटर के कैप्शन उपलब्ध हैं। इस वीडियो के लिए आवाज़ का अनुवाद चालू करने के लिए ठीक चुनें। कैप्शन बनाए रखने के लिए रद्द करें चुनें।",
    "id":"Subtitel kreator tersedia. Pilih OK untuk menerjemahkan audio video ini atau Batal untuk tetap memakai subtitel kreator.",
    "vi":"Có phụ đề của nhà sáng tạo. Chọn OK để dịch giọng nói trong video này, hoặc chọn Hủy để giữ phụ đề.",
    "ar":"تتوفر ترجمة نصية من منشئ الفيديو. اختر «موافق» لترجمة الصوت في هذا الفيديو، أو «إلغاء» للإبقاء على الترجمة النصية.",
    "th":"มีคำบรรยายจากครีเอเตอร์ เลือกตกลงเพื่อแปลเสียงในวิดีโอนี้ หรือเลือกยกเลิกเพื่อใช้คำบรรยายเดิม",
    "tr":"İçerik üreticisinin altyazıları mevcut. Bu videoda konuşmayı çevirmek için Tamam’ı, altyazıları korumak için İptal’i seçin.",
  };
  const creatorChoice=creatorChoices[clientLanguage(creatorChoices)]||creatorChoices.en;
  function usesCreatorCaptions(){
    return settings.preferCreatorCaptions!==false&&
      !player.dispatchEvent(new Event('tubelens-pc-check-creator-cc',{cancelable:true}));
  }
  const here=()=>page(new URL(location.href)).id;
  const ad=()=>player?.matches('.ad-showing,.ad-interrupting');
  const onShort=()=>location.pathname.startsWith('/shorts/');
  const available=()=>!listeners.signal.aborted&&contextAlive();
  const live=a=>a===active&&available()&&here()===id&&video.isConnected&&video.currentSrc===a.url&&
      (!onShort()||(document.hidden?!video.closest('[hidden],[inert],[aria-hidden="true"]'):shortVideo?.()===video))&&player.contains(video)&&!ad();
  function draw(text,ms=5000){
    clearTimeout(timer);caption?.remove();caption=null;
    if(!text||!available()||!player?.isConnected)return;
    caption=document.createElement('div');
    caption.className='tubelens-pc-caption tubelens-speech-caption';
    if(Array.isArray(text)){
      caption.classList.add('tubelens-speech-rows');
      for(const [speaker,line] of text){
        const row=document.createElement('div');
        row.className='tubelens-speech-row';
        if(speaker){
          const badge=document.createElement('b');
          badge.textContent=speaker;
          badge.style.color=['#87e1fc','#ffb3cf','#ffe28c','#a8efba','#cdb7ff'][(speaker.charCodeAt(0)-65)%5];
          row.append(badge);
        }
        const words=document.createElement('span');
        words.dir='auto';words.textContent=line;
        row.append(words);caption.append(row);
      }
    }else caption.textContent=text;
    player.append(caption);
    if(ms)timer=setTimeout(()=>draw(''),ms);
  }
  function presentRows(a,time){
    const archived=a.replay||a.revisit;
    // Backward jumps in the local player do not move the recognition head.
    if(!archived)a.cues=a.cues.filter(row=>row.until>time-(a.buffer?22:0));
    const list=archived?a.history:a.cues;
    let first=0,last=list.length;
    if(archived){
      // A packet spans at most nine seconds before playback-rate scaling.
      while(first<last){
        const mid=(first+last)>>>1;
        if(list[mid].start<time-a.maxSpan)first=mid+1;else last=mid;
      }
    }
    const lines=new Map();
    for(let i=first;i<list.length;i++){
      const cue=list[i];
      if(cue.start>time)break;
      if(cue.until<=time)continue;
      const previous=lines.get(cue.speaker);
      lines.set(cue.speaker,previous?previous+' '+cue.line:cue.line);
    }
    const rows=[...lines],key=JSON.stringify(rows);
    if(a.shown!==key||rows.length&&!caption?.isConnected){
      a.shown=key;draw(rows.length?rows:null,0);
    }
  }
  function overlapTurns(cues){
    // Reading time is independent of the audio timestamps. Keep a previous
    // voice through a quick handoff, never through the same voice's next line.
    for(let i=0;i<cues.length;i++){
      const row=cues[i];
      if(!row.speaker||row.late)continue;
      let nextVoice,cutoff=Infinity;
      for(let j=i+1;j<cues.length;j++){
        const next=cues[j];
        if(next.start>row.end+1.6)break;
        if(next.speaker===row.speaker||!next.speaker){
          cutoff=next.start;break;
        }
        if(next.start<=row.end+.45&&next.start>row.start)nextVoice??=next;
        else if(nextVoice&&next.start>nextVoice.start){cutoff=next.start;break;}
      }
      if(!nextVoice)continue;
      const hold=Math.min(1.6,.85+Array.from(row.line).length*.025);
      row.until=Math.max(row.end,Math.min(cutoff,row.end+1.6,nextVoice.start+hold));
    }
  }
  // Session-only, keyed by the active video/route. Store text and the full
  // processed interval, including silence between cues, never audio samples.
  function cover(a,start,end){
    if(!(end>start&&Number.isFinite(a.duration)))return;
    const ranges=a.ranges;
    let i=ranges.length;
    while(i&&ranges[i-1].end>=start-.12)i--;
    let j=i;
    while(j<ranges.length&&ranges[j].start<=end+.12){
      start=Math.min(start,ranges[j].start);
      end=Math.max(end,ranges[j++].end);
    }
    ranges.splice(i,j-i,{start,end});
    if(ranges.length>4096)ranges.shift();
  }
  function cachedUntil(a,time){
    const range=a.ranges.find(r=>r.start<=time+.08&&time<r.end);
    return range?.end;
  }
  function remember(a,lines,segments,packet){
    if(!Number.isFinite(a.duration))return;
    cover(a,packet.mediaStart,packet.mediaStart+packet.length*packet.rate);
    const added=[];
    for(const [i,line] of lines.entries()){
      if(!line?.trim())continue;
      const seg=segments?.[i];
      const start=packet.mediaStart+(seg?.start||0)*packet.rate;
      const end=Math.min(a.duration,packet.mediaStart+(seg?.end??packet.length)*packet.rate);
      if(end<=start)continue;
      a.maxSpan=Math.max(a.maxSpan,end-start+2);
      a.chars+=line.length;
      added.push({speaker:seg?.speaker||'',line,start,end,until:end});
    }
    if(!added.length)return;
    added.sort((x,y)=>x.start-y.start);
    const outOfOrder=a.history.length&&added[0].start<a.history[a.history.length-1].start;
    a.history.push(...added);
    if(outOfOrder)a.history.sort((x,y)=>x.start-y.start);
    if(a.history.length>50000||a.chars>2000000){
      let cut=0;
      while(a.history.length-cut>48000||a.chars>1900000)a.chars-=a.history[cut++].line.length;
      a.history.splice(0,cut);
      const floor=a.history[0]?.start??Infinity;
      a.ranges=a.ranges.filter(r=>r.end>floor);
      if(a.ranges.length)a.ranges[0].start=Math.max(floor,a.ranges[0].start);
    }
  }
  function schedule(a,reply,packet,sequence){
    const {start,end}=packet;
    const lines=reply.translations||[];

    const timed=reply.segments?.length===lines.length;
    // Archive before filtering late results. Only translated rows, never PCM.
    remember(a,lines,timed?reply.segments:null,packet);
    if(!lines.some(line=>line?.trim())){a.empty++;return;}
    if(a.replay){
      overlapTurns(a.history);
      presentRows(a,video.currentTime);
      return;
    }
    const now=a.buffer?a.buffer.outputTime():performance.now()/1000;
    // A late response must not move later utterances away from the audio.
    // The delayed player is already on the same timeline as the recorded PCM.
    if(!a.buffer){
      if(sequence<a.lastShown)return;
      a.lastShown=sequence;
      clearInterval(a.pulse);
      const incoming=timed&&reply.segments[0].speaker;
      a.cues=a.cues.filter(row=>row.start<=now&&row.until>now&&incoming&&row.speaker&&row.speaker!==incoming);
      for(const row of a.cues){
        row.end=Math.min(now,row.end);
        row.until=Math.min(row.until,now+1);
      }
      a.shown=null;
    }
    const base=a.buffer?start:now-(timed?reply.segments[0].start:0);
    const fresh=[];
    lines.forEach((line,index)=>{
      if(!line?.trim())return;
      const segment=timed?reply.segments[index]:null;
      const from=base+(segment?.start||0);
      let until=segment?base+segment.end:end;
      if(!a.buffer){
        const next=timed?reply.segments.slice(index+1).find(s=>s.start>=segment.end):null;
        const seconds=Math.min(8.8,Math.max(lines.length===1?3.7:1.45,line.length*.135));
        until=Math.max(until,Math.min(from+seconds,next?base+next.start:Infinity));
      }
      if(until>now-(a.buffer?22:0))fresh.push({speaker:segment?.speaker||'',line,start:from,end:until,until,late:until<=now});
      if(a.buffer&&until<=now)a.expired++;
    });
    a.cues.push(...fresh);
    a.cues.sort((l,r)=>l.start-r.start);
    overlapTurns(a.cues);
    if(a.buffer){
      if(now>=0)presentRows(a,now);
    }else{
      const tick=()=>{
        if(!live(a))return;
        presentRows(a,performance.now()/1000);
        if(!a.cues.length)clearInterval(a.pulse);
      };
      a.pulse=setInterval(tick,80);tick();
    }
  }
  function state(){
    if(!button)return;
    const on=!!active;
    if(button.getAttribute('aria-pressed')===String(on))return;
    button.title=t[on?1:0];button.setAttribute('aria-label',button.title);
    button.setAttribute('aria-pressed',String(on));
  }
  function releaseCapture(a){
    if(a.released)return;
    a.released=true;
    if(a.processor)a.processor.onaudioprocess=null;
    a.reader?.cancel().catch(()=>{});
    a.source?.disconnect();a.processor?.disconnect();
    a.sink?.stream.getTracks().forEach(track=>track.stop());
    a.stream?.getTracks().forEach(track=>track.stop());
    a.context?.close().catch(()=>{});
    a.pcm=null;
  }
  function releaseHost(a){
    if(a.startSent&&available())void sendToHost({...a.scope,type:'speechStop'}).catch(()=>{});
    a.startSent=false;
  }
  let retained;
  function stop(reason,preserve=false){
    preparing?.cancel();
    const a=active;
    // On manual stop or terminal failures restore a seekable recording at the frame the
    // viewer was watching, not at the capture head. Never undo a user's seek.
    if(a?.buffer&&(reason||preserve)&&reason!==reasons[1]&&live(a)&&!a.looping&&!video.seeking&&
       !video.ended&&Number.isFinite(video.duration)&&video.seekable?.length){
      const output=a.buffer.outputTime();
      const displayed=Math.max(0,output>=0?output:a.lastOutput||0);
      const lag=Math.max(0,a.buffer.inputTime()-displayed);
      const position=a.mediaClock&&video.playbackRate===1?a.initialTime+displayed:
        Math.max(a.initialTime,video.currentTime-lag*video.playbackRate);
      for(let i=0;i<video.seekable.length;i++){
        if(position>=video.seekable.start(i)&&position<=video.seekable.end(i)&&position<video.currentTime){
          try{video.currentTime=position;}catch{}
          break;
        }
      }
    }
    active=null;
    if(a){
      a.events.abort();clearTimeout(a.idle);clearInterval(a.pulse);clearTimeout(a.wake);
      a.buffer?.close();chatDelay?.reset();
      if(preserve&&accepted&&a.history.length&&Number.isFinite(a.duration)){
        const {history,ranges,chars,maxSpan}=a;
        retained={history,ranges,chars,maxSpan};
      }
      a.queue.length=a.cues.length=0;
      releaseCapture(a);releaseHost(a);
      button.textContent='TL · '+buttonText;
      player?.classList.remove('tubelens-speech-active');
    }
    state();draw(reason||'',4800);
  }
  function dispose(){
    retained=null;listeners.abort();stop();
    button?.remove();button=player=video=null;
    settings={};
  }
  const speechErrors={
    ko:['현재 영상이 바뀌었어요. 새 영상에서 TL을 다시 눌러 주세요.',
      '재생 위치가 바뀌었어요. 이 위치에서 TL을 다시 눌러 주세요.',
      '음성 번역 설정이나 연결이 바뀌었어요. 설정을 확인하고 다시 시도해 주세요.',
      '이 영상 탭에서 번역 연결과 전송 동의를 확인해 주세요.',
      '튜브렌즈 도우미와 연결할 수 없어요. 확장 설정에서 연결을 확인해 주세요.',
      '선택한 모델을 사용할 수 없어요. 역할별 모델과 이용 권한을 확인해 주세요.'],
    en:['The video changed. Press TL on the new video.',
      'Playback position changed. Press TL again to start here.',
      'Voice settings or the connection changed. Check settings and try again.',
      'Check the translation connection and consent in this video tab.',
      'Cannot reach the TubeLens helper. Check the connection in extension settings.',
      'The selected model is unavailable. Check model assignments and access.'],
    ja:['動画が変わりました。新しい動画で TL を押してください。',
      '再生位置が変わりました。ここから始めるには TL をもう一度押してください。',
      '翻訳設定または接続が変わりました。設定を確認して再試行してください。',
      'この動画のタブで翻訳の接続と送信の同意を確認してください。',
      'TubeLens ヘルパーに接続できません。拡張機能の設定で接続を確認してください。',
      '選択したモデルを利用できません。モデル設定とアクセス権を確認してください。']
  };
  const reasons=speechErrors[clientLanguage(speechErrors)]||speechErrors.en;
  const reasonFor=reply=>{
    const error=reply?.error;
    const known=errorLabel?.(error,reply?.retryAfterMs);
    if(known)return known;
    if(error==='speech_video_changed')return reasons[0];
    if(error==='disabled')return reasons[2];
    if(error==='consent')return reasons[3];
    if(error==='host')return reasons[4];
    if(['permission','unsupported_model'].includes(error))return reasons[5];
    return t[9];
  };
  const base64=pcm=>{
    const bytes=new Uint8Array(pcm.buffer,pcm.byteOffset,pcm.byteLength);
    let value='';
    for(let i=0;i<bytes.length;i+=8192)value+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(value);
  };
  function defer(a,reply){
    if(!['busy','rate','quota'].includes(reply?.error)||['paused','emergency'].includes(reply.level))return false;
    const ms=Number.isSafeInteger(reply.retryAfterMs)&&reply.retryAfterMs>0?reply.retryAfterMs:
      reply.error==='quota'?0:5000;
    if(!ms||ms>75000)return false;
    // Keep the player and subtitle clock alive. Do not re-send a packet
    // whose recognition may already have been billed.
    a.waitUntil=Math.max(a.waitUntil||0,Date.now()+ms);
    clearTimeout(a.wake);
    const resume=()=>{
      if(!live(a)){if(active===a)stop();return;}
      const remaining=a.waitUntil-Date.now();
      if(remaining>0){
        button.textContent='TL · ⏳ '+Math.ceil(remaining/1000)+'s';
        a.wake=setTimeout(resume,Math.min(remaining,1000));
        return;
      }
      button.textContent='TL · '+buttonText;
      a.waitUntil=0;
      void drain(a);
    };
    resume();
    return true;
  }
  function discard(a){a.queue.shift();a.dropped++;}
  async function drain(a){
    if(!live(a)||a.pending>=2||(!a.parallel&&a.recognizing)||!a.authorized)return;
    if(a.waitUntil>Date.now())return;
    while(a.queue.length&&a.buffer&&a.queue[0].end<=a.buffer.outputTime())discard(a);
    if(!a.queue.length){
      if(a.ending&&!a.pending){
        releaseHost(a);
        if(!a.buffer&&!a.looping)finishTail(a);
      }
      return;
    }
    const hold=getHold?.(a.providers);
    if(hold){
      if(!defer(a,hold))stop(reasonFor(hold));
      return;
    }
    const packet=a.queue.shift();
    const {pcm,epoch,end}=packet;
    const sequence=++a.sequence;
    if(!a.parallel)a.recognizing=sequence;
    a.pending++;
    const sent=performance.now();
    try{
      const result=requestTranslation({...a.scope,type:'speechChunk',sequence,audio:base64(pcm)});
      // Use the existing second work slot even when the previous cloud
      // recognition has not reached text translation yet. Never resend audio.
      if(a.parallel&&a.queue.length)void drain(a);
      const reply=await result;
      if(!live(a))return;
      if(!reply?.ok)onFailure?.(a.providers,reply,a.protectionRevision);
      if(!live(a))return;
      if(a.epoch!==epoch){
        // A seek can race a successful, already billed request.
        if(reply?.ok){
          const lines=reply.translations||[];
          remember(a,lines,reply.segments?.length===lines.length?reply.segments:null,packet);
        }
        return;
      }
      if(!reply?.ok){
        a.failed++;
        if(reply?.error==='speech_video_changed')return stop();
        if(defer(a,reply))return;
        if(!['refusal','safety','protected_duplicate'].includes(reply?.error))return stop(reasonFor(reply));
        if(!a.buffer)draw(reasonFor(reply));
        return;
      }
      const latency=(performance.now()-sent)/1000;
      a.latency=a.latency==null?latency:.65*a.latency+.35*latency;
      schedule(a,reply,packet,sequence);
    }catch{if(active===a)stop(t[9]);}
    finally{
      if(a.buffer&&active===a&&a.epoch===epoch){
        // Later translations can finish first. Only count contiguous coverage
        // toward the initial playback reserve.
        a.completed.set(sequence,end);
        while(a.completed.has(a.coverage+1)){
          a.readyUntil=Math.max(a.readyUntil,a.completed.get(++a.coverage));
          a.completed.delete(a.coverage);
        }
      }
      a.pending--;
      if(a.recognizing===sequence)a.recognizing=0;
      if(active===a)void drain(a);
    }
  }
  function finishTail(a){
    clearTimeout(a.idle);
    a.idle=setTimeout(()=>{if(active===a)stop();},Math.max(6500,...a.cues.map(row=>row.until*1000-performance.now()+100)));
  }
  function flush(a){
    if(a.size>=8000&&a.voiced>=1600){
      // Bound latency when a remote model is slower than playback.
      const end=a.audioEnd??a.buffer?.inputTime()??0;
      const start=Math.max(0,end-a.size/16000);
      if(a.queue.length>=(a.buffer?6:1))discard(a);
      const length=a.size/16000,rate=video.playbackRate||1;
      const mediaEnd=a.looping?a.duration:(a.sampleTime??video.currentTime);
      const mediaStart=Math.max(0,mediaEnd-length*rate);
      a.queue.push({pcm:a.pcm.slice(0,a.size),epoch:a.epoch,start,end,mediaStart,length,rate});
      void drain(a);
    }else{
      if(a.size&&a.voiced<1600){
        const end=a.sampleTime??video.currentTime;
        cover(a,Math.max(0,end-a.size/16000*(video.playbackRate||1)),end);
      }
      if(a.buffer&&!a.pending&&!a.queue.length)a.readyUntil=a.audioEnd??a.buffer.inputTime();
    }
    a.size=a.voiced=a.quiet=0;
    // A slow round trip should consume fewer requests per minute. With
    // two slots, aim to cover half a round trip plus a small safety margin.
    // 69 blocks is 8.832 s, below the native 9 s limit.
    if(a.parallel){
      const target=Math.ceil(((a.latency||0)/2+.6)/.128);
      const blocks=Math.min(69,Math.max(a.baseBlocks,target));
      a.limit=blocks*2048;
      a.minimum=Math.max(80000,Math.min(blocks,target-3)*2048);
    }
  }
  function process(a,block,stamp){
    if(!live(a)){if(active===a)stop();return;}
    if(a.ending||a.released||video.seeking||video.paused||video.ended)return;
    if(a.waiting||a.restoreSource!=null)return;
    if(a.revisit){
      revisit(a);
      if(a.revisit||!live(a))return;
    }
    const timed=Number.isFinite(stamp);
    if(timed&&a.lastStamp!=null&&(stamp<=a.lastStamp||stamp-a.lastStamp>.55)){
      if(a.size)flush(a);
      a.origin=null;
    }
    if(a.size+block.length>a.pcm.length)flush(a);
    a.sampleTime=video.currentTime;
    if(a.buffer){
      // Map audio frame timestamps (not main-thread delivery times) onto the
      // recorder timeline. Re-anchor on a pause or a capture clock reset.
      // On seekable VOD, wall time advances through a network stall but
      // the media position does not. Anchor subsequent samples to the video.
      const mediaTime=video.currentTime-a.initialTime;
      const current=a.mediaClock&&mediaTime>=0?mediaTime:a.buffer.inputTime();
      if(Number.isFinite(stamp)){
        if(a.origin==null)a.origin=current-stamp;
        // Correct gradual sample-clock skew without following individual
        // main-thread stalls. Hard discontinuities are split above.
        const drift=current-(a.origin+stamp);
        if(Math.abs(drift)>.04&&Math.abs(drift)<.4)a.origin+=Math.sign(drift)*.002;
        a.audioEnd=a.origin+stamp;
        a.lastStamp=stamp;
      }else a.audioEnd=current;
    }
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
  async function readAudio(a){
    const block=new Float32Array(2048);
    let size=0;
    a.resetAudio=()=>{size=0;};
    try{
      while(live(a)){
        const {value:frame,done}=await a.reader.read();
        if(done)break;
        try{
          if(!live(a))break;
          if(a.ending||video.seeking||video.paused||video.ended){size=0;continue;}
          if(frame.sampleRate!==16000||frame.numberOfChannels!==1)throw Error();
          for(let offset=0;offset<frame.numberOfFrames;){
            const count=Math.min(block.length-size,frame.numberOfFrames-offset);
            frame.copyTo(block.subarray(size,size+count),{planeIndex:0,frameOffset:offset,frameCount:count,format:'f32-planar'});
            size+=count;offset+=count;
            if(size===block.length){
              process(a,block,frame.timestamp/1e6+offset/16000);
              size=0;
            }
          }
        }finally{frame.close();}
      }
      if(active===a&&!a.ending)stop();
    }catch{if(active===a&&!a.released)stop(t[8]);}
    finally{a.reader.releaseLock();}
  }
  function openAudio(a,track){
    // Speech analysis should not open a second audible output device.
    a.context=new AudioContext({sampleRate:16000,sinkId:{type:'none'}});
    a.source=a.context.createMediaStreamSource(new MediaStream([track]));
    if(typeof MediaStreamTrackProcessor==='function'){
      // Web Audio resamples and downmixes before the track reader receives a frame.
      // Use a separate stream destination so this capture is never played aloud.
      a.sink=a.context.createMediaStreamDestination();
      a.sink.channelCount=1;
      try{
        const processor=new MediaStreamTrackProcessor({track:a.sink.stream.getAudioTracks()[0]});
        a.reader=processor.readable.getReader();
      }catch(error){
        if(!(error instanceof TypeError)&&error.name!=='NotSupportedError')throw error;
        a.sink.stream.getTracks().forEach(output=>output.stop());
        a.sink=null;
      }
    }
    if(a.reader){
      a.source.connect(a.sink);
      void readAudio(a);
    }else{
      // Some browsers only expose track processors for video or in workers.
      a.processor=a.context.createScriptProcessor(2048,1,1);
      a.processor.onaudioprocess=e=>{
        e.outputBuffer?.getChannelData(0).fill(0);
        process(a,e.inputBuffer.getChannelData(0),e.playbackTime);
      };
      a.source.connect(a.processor);a.processor.connect(a.context.destination);
    }
    return a.context.resume();
  }
  function timingTitle(a,output){
    if(!button||performance.now()-a.lastTitle<1000)return;
    a.lastTitle=performance.now();
    const ko=t===copy.ko,ja=t===copy.ja;
    const reserve=Math.max(0,a.readyUntil-Math.max(0,output));
    const unit=ko?'초':ja?'秒':'s';
    const delay=a.latency==null?'…':a.latency.toFixed(1)+unit;
    button.title=[t[1],
      (ko?'구간당 처리 시간 ':ja?'処理時間 ':'Processing per clip ')+delay,
      (ko?'준비 여유 ':ja?'先読み ':'Processed ahead ')+reserve.toFixed(1)+unit,
      (ko?'대기 구간 ':ja?'待機中 ':'Queued ')+a.queue.length,
      (ko?'시간이 지난 자막 ':ja?'期限切れ字幕 ':'Late lines ')+a.expired,
      (ko?'건너뛴 구간 ':ja?'スキップ ':'Skipped clips ')+a.dropped,
      (ko?'인식 결과 없음 ':ja?'認識結果なし ':'Empty results ')+a.empty,
      (ko?'실패한 구간 ':ja?'失敗 ':'Failed clips ')+a.failed].join('\n');
  }
  function present(a){
    if(!live(a)){if(active===a)stop();return;}
    if(a.revisit)return revisit(a);
    if(a.replay){presentRows(a,video.currentTime);return;}
    const output=a.buffer.outputTime();
    timingTitle(a,output);
    a.lastOutput=output;
    if(settings.delayChat)chatDelay?.clock(a.buffer.inputTime(),output);
    else if(a.chat)chatDelay?.reset();
    a.chat=settings.delayChat;
    if(output<0){
      const elapsed=Math.floor(a.buffer.inputTime());
      if(elapsed!==a.elapsed||a.paused!==video.paused){
        a.elapsed=elapsed;
        a.paused=video.paused;
        draw((a.paused&&!a.ending?'Ⅱ  ':'')+messages[0]+' · '+elapsed+'s',65000);
      }
      return;
    }
    presentRows(a,output);
  }
  function startDelay(a){
    a.elapsed=a.paused=undefined;
    a.initialTime=video.currentTime;
    a.mediaClock=false;
    a.lastOutput=-1;
    // Reserve space for a slower round trip after a quick warm-up.
    // Only gate the initial play. End-of-stream and the 26s cap still win.
    const quality=settings.voiceMode==='quality';
    const startLead=a.parallel?(quality?22:18):0;
    a.buffer=tubeLensBuffer({video,player,stream:a.stream,
      seekPast:offset=>{
        if(!live(a)||!Number.isFinite(a.duration)||video.playbackRate!==1)return false;
        const time=Math.max(0,a.initialTime+offset);
        if(cachedUntil(a,time)==null)return false;
        for(let i=0;i<video.seekable.length;i++){
          if(time<video.seekable.start(i)||time>video.seekable.end(i))continue;
          try{video.currentTime=time;return true;}catch{return false;}
        }
        return false;
      },
      ready:()=>a.readyUntil>=(quality?12:10)&&(!startLead||a.buffer.inputTime()>=startLead),
      fail:reason=>{
        if(active!==a)return;
        if(reason==='ended'&&a.looping)return replay(a);
        stop(reason==='ended'?null:messages[1]);
      }});
    present(a);
    a.pulse=setInterval(()=>present(a),80);
  }
  function revisit(a){
    if(!live(a)){if(active===a)stop();return;}
    if(video.seeking)return;
    const time=video.currentTime;
    const end=cachedUntil(a,time);
    if(end!=null||video.paused||video.ended||a.ending){
      presentRows(a,time);
      // Refresh only this local host session during long cached playback.
      if(a.startSent&&Date.now()-a.keptAt>30000){
        a.keptAt=Date.now();
        void sendToHost({...a.scope,type:'speechKeep'}).catch(()=>{});
      }
      return;
    }
    a.revisit=false;
    clearInterval(a.pulse);
    a.shown=null;draw('');
    if(settings.delayVideo){
      try{startDelay(a);}catch{stop(messages[1]);}
    }
  }
  function replay(a){
    if(!live(a)){if(active===a)stop();return;}
    a.revisit=false;clearTimeout(a.idle);clearInterval(a.pulse);
    const parked=!!a.buffer;
    a.buffer=null;
    a.replay=true;
    button.title=t[1];
    a.cues.length=0;
    a.shown=null;
    chatDelay?.reset();
    releaseCapture(a);
    overlapTurns(a.history);
    present(a);
    if(active!==a)return;
    a.pulse=setInterval(()=>present(a),80);
    if(parked&&video.paused)video.play().catch(()=>{if(active===a&&video.paused)stop();});
  }
  // Consent lives only in this document, for this video and billing route.
  let accepted;
  const scopeKey=(prefs,watch)=>JSON.stringify([watch,prefs.binding,prefs.roleRevision,prefs.provider,
    prefs.target,prefs.consent,prefs.preferCreatorCaptions!==false,prefs.speech?.provider,prefs.speech?.model,prefs.textRoute?.provider,prefs.textRoute?.model]);
  let preparing;
  async function toggle(event){
    if(!event.isTrusted||!available())return;
    event.preventDefault();event.stopPropagation();
    if(active){stop(null,true);return;}
    if(preparing){
      preparing.cancel();
      return;
    }
    if(document.hidden||id!==here()||ad()||!video)return;
    if(onShort()&&shortVideo?.()!==video)return;
    const speech=settings.speech,cc=settings.textRoute;
    if(!speech||!cc||!settings.consent){
      if(confirm(t[7])&&available())void sendToHost({type:'openDraftSettings'}).catch(()=>{});
      return;
    }
    // A very fast click may beat encoder discovery. Do not split the
    // beginning of the audio and video timelines by starting one early.
    // Wait before showing consent, while the original player remains live.
    if(settings.delayVideo&&typeof prepareTubeLensEncoder==='function'){
      const control=button,media=video,route=scopeKey(settings,id);
      const label=control.textContent;
      let timeout,resolveWait;
      const interrupted=new Promise(resolve=>{resolveWait=resolve;});
      const pending=preparing={cancel(){preparing=null;resolveWait();}};
      control.setAttribute('aria-busy','true');
      control.textContent=label+' …';
      try{
        timeout=setTimeout(resolveWait,3500);
        await Promise.race([prepareTubeLensEncoder(),interrupted]);
      }finally{
        clearTimeout(timeout);
        control.removeAttribute('aria-busy');
        control.textContent=label;
      }
      if(preparing!==pending)return;
      preparing=null;
      if(!available()||active||button!==control||!control.isConnected||video!==media||
         !media.isConnected||media.ended||document.hidden||ad()||id!==here()||
         !settings.delayVideo||scopeKey(settings,id)!==route||
         (onShort()&&shortVideo?.()!==video))return;
    }
    const providers=[...new Set([speech.provider,cc.provider])];
    const hold=getHold?.(providers);
    if(hold){draw(reasonFor(hold));return;}
    const describe=entry=>({api:'OpenAI API',gemini:'Google Gemini API',local:'Local',chatgpt:'ChatGPT',
      xai:'xAI',openrouter:'OpenRouter',groq:'Groq',deepseek:'DeepSeek',qwen:'Qwen (Singapore)',glm:'Z.ai GLM',minimax:'MiniMax'}[entry.provider]||entry.provider)+' · '+entry.model;
    const consentKey=scopeKey(settings,id);
    if(accepted!==consentKey){
      const introduction=usesCreatorCaptions()?creatorChoice:t[3];
      const warning=[introduction,t[4]+' → '+describe(speech),t[5]+' → '+describe(cc)+' → '+settings.target,t[6]];
      if(!confirm(warning.join('\n')))return;
    }
    if(!available()||video.ended||document.hidden||here()!==id||!video.isConnected||ad())return;
    accepted=consentKey;
    const a=active={pending:0,sequence:0,lastShown:0,scope:{token:crypto.randomUUID(),binding:settings.binding,provider:settings.provider,
      roleRevision:settings.roleRevision,videoId:id},events:new AbortController(),epoch:0,pcm:new Int16Array(144000),
      providers,protectionRevision:protectionRevision?.(),queue:[],cues:[],readyUntil:0,completed:new Map(),coverage:0,authorized:false,
      history:[],ranges:[],maxSpan:12,chars:0,url:video.currentSrc,duration:video.duration,lastTime:video.currentTime,initialTime:video.currentTime,
      parallel:settings.delayVideo&&speech.provider!=='local',baseBlocks:settings.voiceMode==='quality'?54:42,
      lastTitle:-Infinity,expired:0,dropped:0,failed:0,empty:0,
      size:0,voiced:0,quiet:0,frames:0,minimum:80000,limit:settings.voiceMode==='quality'?110000:86000};
    if(retained){Object.assign(a,retained);retained=null;}
    state();
    try{
      const capture=video.captureStream||video.mozCaptureStream;
      a.stream=capture.call(video);
      const track=a.stream.getAudioTracks()[0];
      if(!track||track.readyState==='ended')throw Error();
      if(!settings.delayVideo)a.stream.getVideoTracks().forEach(v=>v.stop());
      if(cachedUntil(a,video.currentTime)!=null){
        a.revisit=true;
        a.keptAt=Date.now();
        overlapTurns(a.history);
        presentRows(a,video.currentTime);
        a.pulse=setInterval(()=>present(a),80);
      }else if(settings.delayVideo)startDelay(a);
      if(!a.buffer&&video.paused&&video.readyState>=2)
        video.play().catch(()=>{if(active===a&&video.paused)stop(t[9]);});
      const options={signal:a.events.signal};
      const reset=()=>{
        const cached=cachedUntil(a,video.currentTime)!=null;
        if(a.buffer&&!cached){stop(reasons[1],true);return;}
        clearInterval(a.pulse);
        if(a.buffer){
          a.buffer.close();a.buffer=null;
          chatDelay?.reset();a.chat=false;
        }
        a.resetAudio?.();
        a.epoch++;a.queue.length=a.cues.length=0;
        a.size=a.voiced=a.quiet=a.frames=0;
        a.origin=a.audioEnd=a.lastStamp=a.sampleTime=null;
        a.completed.clear();a.coverage=a.sequence;a.readyUntil=0;
        a.shown=null;a.waiting=false;draw('');
        a.revisit=cached||settings.delayVideo;
        if(a.revisit){
          overlapTurns(a.history);
          a.keptAt=Date.now();
          presentRows(a,video.currentTime);
          a.pulse=setInterval(()=>present(a),80);
        }
      };
      const finish=()=>{if(active===a)stop();};
      const end=()=>{
        if(active!==a||a.ending)return;
        a.ending=true;flush(a);
        if(a.buffer)a.buffer.finish();
        if(!a.pending&&!a.queue.length&&a.authorized)void drain(a);
      };
      function restoreNearSeek(){
        const head=a.restoreSource??Math.max(a.lastTime,a.sampleTime??0);
        const requested=video.currentTime;
        if(a.restoreSource!=null&&Math.abs(requested-head)<.05)return true;
        if(!a.buffer?.seekTo||video.playbackRate!==1||!Number.isFinite(a.duration))return false;
        const displayed=a.buffer.outputTime();
        if(displayed<0||Math.abs(requested-(a.initialTime+displayed))>20)return false;
        if(!video.seekable?.length)return false;
        let restorable=false;
        for(let i=0;i<video.seekable.length;i++){
          if(head>=video.seekable.start(i)&&head<=video.seekable.end(i)){restorable=true;break;}
        }
        if(!restorable||!a.buffer.seekTo(requested-a.initialTime))return false;
        a.restoreSource=head;
        a.buffer.pauseSourceCapture?.();
        if(active!==a)return true;
        try{
          video.currentTime=head;
        }catch{
          a.restoreSource=null;
          a.buffer.resumeSourceCapture?.();
          return false;
        }
        a.origin=a.lastStamp=null;
        a.resetAudio?.();
        present(a);
        return true;
      }
      function seek(){
        if(!live(a))return finish();
        if(a.replay)return present(a);
        const duration=a.duration;
        const edge=Math.min(.9,duration*.2);
        const wrapped=Number.isFinite(duration)&&duration>0&&Math.abs(video.duration-duration)<.25&&
          (a.sawEnd||a.lastTime>=duration-edge)&&video.currentTime<=Math.min(.5,edge);
        if(!wrapped){
          if(a.ending)return finish();
          if(restoreNearSeek())return;
          a.restoreSource=null;
          a.lastTime=video.currentTime;
          return reset();
        }
        // Native loops can seek to zero without ever emitting ended.
        // Hold the source there while the delayed copy plays its last seconds.
        a.looping=true;
        clearTimeout(a.idle);
        end();
        if(active!==a||a.replay)return;
        if(a.buffer)video.pause();
        else replay(a);
      }
      track.addEventListener('ended',end,options);
      for(const name of ['emptied','abort'])video.addEventListener(name,finish,options);
      video.addEventListener('timeupdate',()=>{
        if(!live(a))return finish();
        if(!video.seeking&&a.restoreSource==null&&!a.ending){
          if(!Number.isFinite(a.duration))a.duration=video.duration;
          a.lastTime=video.currentTime;
        }
      },options);
      video.addEventListener('ended',()=>{a.sawEnd=true;end();},options);
      video.addEventListener('seeking',seek,options);
      video.addEventListener('seeked',()=>{
        if(a.restoreSource!=null){
          a.restoreSource=null;
          a.waiting=false;
          a.buffer?.resumeSourceCapture?.();
          if(active===a&&a.buffer)present(a);
        }else if(a.revisit)present(a);
      },options);
      const split=()=>{
        if(!a.ending&&!a.replay&&!a.revisit&&!video.seeking&&a.size)flush(a);
        a.origin=a.lastStamp=null;
        a.resetAudio?.();
      };
      video.addEventListener('waiting',()=>{
        if(video.seeking||a.restoreSource!=null||a.revisit||a.replay||a.ending||!a.frames)return;
        split();a.waiting=true;
        if(Number.isFinite(a.duration)&&video.playbackRate===1)a.mediaClock=true;
      },options);
      video.addEventListener('pause',()=>{
        if(a.looping||!video.paused)return;
        split();clearTimeout(a.idle);a.idle=setTimeout(()=>{if(active===a)stop(null,true);},60000);
      },options);
      video.addEventListener('play',()=>clearTimeout(a.idle),options);
      video.addEventListener('playing',()=>{
        a.waiting=false;
        if(!live(a))return finish();
        if(a.replay)return;
        if(a.looping)return video.pause();
        if(a.ending)return seek();
        clearTimeout(a.idle);
      },options);
      // Collect locally during setup. Only an authorized session can drain audio.
      const resumed=openAudio(a,track);
      if(!a.buffer&&!a.revisit)draw(t[2],10000);
      a.startSent=true;
      Promise.all([resumed,sendToHost({...a.scope,type:'speechStart',consent:true,background:true})])
        .then(([,reply])=>{
          if(!live(a)){
            if(active===a)stop();
            else if(reply?.ok&&available())void sendToHost({...a.scope,type:'speechStop'}).catch(()=>{});
            return;
          }
          if(!reply?.ok){
            onFailure?.(a.providers,reply,a.protectionRevision);
            if(active===a)stop(reply?.error==='speech_video_changed'?null:reasonFor(reply));
            return;
          }
          player.classList.add('tubelens-speech-active');
          a.authorized=true;void drain(a);
        }).catch(()=>{if(active===a)stop(t[8]);});
    }catch(error){stop(error?.message==='buffer'?messages[1]:t[8]);}
  }
  function sync(next,videoId){
    if(!available()){dispose();return;}
    if(accepted&&scopeKey(next,videoId)!==accepted){retained=null;accepted=null;if(active)stop();}
    if(active&&document.hidden&&videoId===id&&live(active)&&next.delayVideo===settings.delayVideo){
      settings=next;return;
    }
    const players='#movie_player, #shorts-player, .html5-video-player, ytm-player';
    const short=onShort()&&shortVideo?.();
    const movie=videoId&&!document.hidden&&(onShort()?short?.closest(players)||short?.parentElement:
      [...document.querySelectorAll(players)].find(p=>p.querySelector('video')&&
        !p.closest('[hidden],[inert],[aria-hidden="true"],ytd-reel-video-renderer,ytm-reel-video-renderer')&&p.getBoundingClientRect().width>0));
    const media=movie&&(short||movie.querySelector('video'));
    if(!media||movie!==player||media!==video||videoId!==id||
       next.roleRevision!==settings.roleRevision||next.binding!==settings.binding||next.target!==settings.target||
       next.consent!==settings.consent||next.delayVideo!==settings.delayVideo||ad()){
      if(active||caption||preparing)stop();
      button?.remove();button=null;
    }
    settings=next;player=movie||null;video=media;id=videoId;
    // YouTube can clone an entire reel (including a stale, inert control).
    if(!button||onShort()){
      for(const stale of document.querySelectorAll('.tubelens-speech-toggle'))if(stale!==button)stale.remove();
    }
    if(!media||ad())return;
    if(!button){
      button=document.createElement('button');
      button.type='button';button.textContent='TL · '+buttonText;
      button.className='tubelens-speech-toggle';
      const prepareDelay=event=>{
        if(event.isTrusted&&!active&&settings.delayVideo&&settings.speech&&settings.textRoute&&
           settings.consent&&typeof prepareTubeLensEncoder==='function')void prepareTubeLensEncoder();
      };
      for(const name of ['pointerenter','focus','pointerdown'])button.addEventListener(name,prepareDelay);
      button.addEventListener('click',toggle,true);
      for(const name of ['mousedown','pointerdown','dblclick'])button.addEventListener(name,e=>e.stopPropagation());
      state();
    }
    // Player control clusters can be hidden, replaced or clipped by YouTube.
    if(button.parentElement!==player)player.append(button);
  }
  const notices={ko:'음성 번역이 중지됐어요. TL을 눌러 다시 시작하세요.',
    ja:'音声翻訳が停止しました。TL を押すと再開できます。',
    en:'Voice translation stopped. Press TL to start again.'};
  const restart=notices[clientLanguage(notices)]||notices.en;
  function resumeAudio(a){
    if(!a||a.released||document.hidden||!live(a)||!a.context)return;
    if(['suspended','interrupted'].includes(a.context.state))
      a.context.resume().catch(()=>{if(active===a&&!document.hidden)stop(restart);});
  }
  function visibility(){
    const a=active;
    if(!a||document.hidden)return;
    if(!live(a))return stop();
    resumeAudio(a);
    if(a.buffer||a.replay||a.revisit)present(a);
    else if(a.cues.length)presentRows(a,performance.now()/1000);
  }
  window.addEventListener('pagehide',()=>{retained=null;accepted=null;stop();},{signal:listeners.signal});
  window.addEventListener('focus',()=>resumeAudio(active),{signal:listeners.signal});
  document.addEventListener('visibilitychange',visibility,{signal:listeners.signal});
  return {sync,dispose,clearHistory(){retained=null;if(active)stop();},active:()=>!!active,recognized:({token,sequence})=>{
    const a=active;
    if(a&&token===a.scope.token&&sequence===a.recognizing){
      a.recognizing=0;void drain(a);
    }
  },protect:(scope,message)=>{
    if(active?.providers.some(provider=>accountKey?.(provider,settings)===scope))stop(message);
  }};
}
