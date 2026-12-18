'use strict';
const TubeLensTranslate=(()=>{
  const {normalizeText:clean,videoId,decodeTrack,nativeTrack,nativeRows,LIVE_CHAT_ROWS,visibleChat,sensitiveSocialText,commentLookahead}=TubeLensTrack;
  const opts=TubeLens.options,cache=new Map(),inflight=new Map(),waiting=new Set();
  const localizedLabels={"en":{"on":"Translating…","limit":"Check your usage and rate limits.","error":"Check your connection, credentials and model permissions.","label":"Translation settings"},"ko":{"on":"번역 중…","limit":"사용량과 요청 한도를 확인하세요.","error":"연결 상태와 인증 정보, 모델 권한을 확인하세요.","label":"번역 설정"},"ja":{"on":"翻訳中…","limit":"使用量とリクエスト制限を確認してください。","error":"接続、認証情報、モデルの権限を確認してください。","label":"翻訳設定"},"zh-Hans":{"on":"翻译中…","limit":"请检查用量和请求限制。","error":"请检查连接、凭据和模型权限。","label":"翻译设置"},"zh-Hant":{"on":"翻譯中…","limit":"請檢查用量和請求限制。","error":"請檢查連線、憑證和模型權限。","label":"翻譯設定"},"es":{"on":"Traduciendo…","limit":"Revisa el consumo y los límites.","error":"Revisa la conexión, credenciales y permisos del modelo.","label":"Ajustes de traducción"},"pt":{"on":"Traduzindo…","limit":"Confira o uso e os limites.","error":"Confira a conexão, credenciais e permissões do modelo.","label":"Configurações de tradução"},"de":{"on":"Wird übersetzt…","limit":"Nutzung und Limits prüfen.","error":"Verbindung, Anmeldedaten und Modellrechte prüfen.","label":"Übersetzung"},"fr":{"on":"Traduction…","limit":"Vérifiez la consommation et les limites.","error":"Vérifiez la connexion, les identifiants et les droits du modèle.","label":"Réglages de traduction"},"ru":{"on":"Перевод…","limit":"Проверьте расход и лимиты.","error":"Проверьте подключение, учетные данные и доступ к модели.","label":"Настройки перевода"},"it":{"on":"Traduzione…","limit":"Controlla utilizzo e limiti.","error":"Verifica connessione, credenziali e autorizzazioni del modello.","label":"Impostazioni di traduzione"},"tr":{"on":"Çevriliyor…","limit":"Kullanımı ve sınırları kontrol edin.","error":"Bağlantıyı, kimlik bilgilerini ve model izinlerini kontrol edin.","label":"Çeviri ayarları"},"ar":{"on":"جارٍ الترجمة…","limit":"تحقق من الاستخدام والحدود.","error":"تحقق من الاتصال وبيانات الدخول وأذونات النموذج.","label":"إعدادات الترجمة"},"vi":{"on":"Đang dịch…","limit":"Kiểm tra mức dùng và giới hạn.","error":"Kiểm tra kết nối, thông tin xác thực và quyền dùng mô hình.","label":"Cài đặt dịch"},"id":{"on":"Menerjemahkan…","limit":"Periksa penggunaan dan batas.","error":"Periksa koneksi, kredensial dan izin model.","label":"Setelan terjemahan"},"hi":{"on":"अनुवाद जारी है…","limit":"उपयोग और सीमाएँ जाँचें।","error":"कनेक्शन, लॉगिन और मॉडल की अनुमतियाँ जाँचें।","label":"अनुवाद सेटिंग"},"th":{"on":"กำลังแปล…","limit":"ตรวจสอบการใช้งานและขีดจำกัด","error":"ตรวจสอบการเชื่อมต่อ ข้อมูลเข้าสู่ระบบ และสิทธิ์โมเดล","label":"การตั้งค่าการแปล"}};
  const rowLinks=new Map(),retryCommentAt=new Map();
  const failed=new Set(),attempts=new Map();
  const holds=new Set(['paused','emergency','quota_exhausted','signed_out','protection_unavailable']);
  const temporary=new Set(['busy','models','limit','network','server','rate']);
  const salt=crypto.getRandomValues(new Uint32Array(2));
  let hold='',failureNote='',remoteCooldown=0;
  function fingerprint(k){
    let a=salt[0],b=salt[1];
    for(let i=0;i<k.length;i++){
      const c=k.charCodeAt(i);
      a=Math.imul(a^c,16777619);
      b=Math.imul(b^c,2246822519);
    }
    return [k.length,a,b].join(':');
  }
  const suppressed=k=>!opts.localModel&&failed.has(fingerprint(k));
  const available=k=>!cache.has(k)&&!waiting.has(k)&&!suppressed(k);
  function forgetItems(keys){
    if(!opts.localModel)for(const k of keys)if(!cache.has(k))failed.add(fingerprint(k));
  }
  function retryDelay(keys,note,wait){
    if(opts.localModel||!['network','server','rate'].includes(note))return wait;
    const limit=note==='rate'?1:2;
    let delay=note==='rate'?Math.max(5000,wait):wait;
    for(const k of keys){
      if(cache.has(k))continue;
      const id=fingerprint(k);
      const count=(attempts.get(id)||0)+1;
      attempts.set(id,count);
      if(count>limit)failed.add(id);
      else if(note!=='rate')delay=Math.max(delay,1000*2**(count-1));
    }
    return delay;
  }
  let socialRoot=null,visibleCommentsWaiting=false,commentBatch=12;
  let firstSocial=true,starterBatch=0,starterReady=false,rowsTimer=0,rowsDue=0;
  let navigating=false;
  let decodedWatchVideo;
  function watchVideo(){
    return TubeLens.watch&&document.getElementById('movie_player')?.querySelector('video.html5-main-video,video');
  }
  function waitingForFirstFrame(){
    const video=watchVideo();
    if(!video||video===decodedWatchVideo)return false;
    if(video.readyState>=2)decodedWatchVideo=video;
    return video.readyState<2&&!video.error&&!!(video.currentSrc||video.src||video.srcObject);
  }
  const chatFrame='ytd-live-chat-frame iframe,#chat-container iframe,iframe#chatframe';
  const ownResult='.tubelens-result';
  const readerAttribute='data-tubelens-reader';
  let pendingSince=0,lastPendingReport=0,commentBusySince=0;
  const commentRetryWindow=12000;
  let cc,layer,identity='',timeline=null,activeTrack=0,lastDisplay='';
  let serial=0,lastSocial=0,quietUntil=0,issue='',lastReport=0,lastRowsReport=0,nextRows=0;
  let visible=true,reading=true,refreshAt=0,trackSince=0;
  const pathId=()=>!TubeLens.watch&&location.pathname.startsWith('/shorts/')?
    /^\/shorts\/([\w-]{11})\/?$/.exec(location.pathname)?.[1]||'':videoId(new URL(location.href));
  const enabled=()=>opts.on&&visible&&reading&&!navigating&&!document.hidden&&innerWidth>0;
  function scheduleRows(delay=80){
    if(!enabled()||(!opts.comments&&!opts.chat))return;
    const due=Date.now()+delay;
    if(rowsTimer&&rowsDue<=due)return;
    clearTimeout(rowsTimer);
    rowsDue=due;
    rowsTimer=setTimeout(()=>{
      rowsTimer=0;nextRows=0;tick();
    },delay);
  }
  const wakeRows=()=>scheduleRows();
  const socialObserver=new MutationObserver(records=>{
    if(records.some(record=>!record.target.matches?.(ownResult)&&
        (!['style','class'].includes(record.attributeName)||record.target.closest?.(commentExpander)||record.target.matches?.(selectors.comments))&&
        (record.type!=='childList'||
        [...record.addedNodes,...record.removedNodes].some(node=>!node.matches?.(ownResult)))))wakeRows();
  });
  const contextObserver=new MutationObserver(wakeRows);
  function watchSocial(root){
    if(root===socialRoot)return;
    socialObserver.disconnect();
    if(socialRoot?.nodeType===9){
      try{socialRoot.removeEventListener('scroll',wakeRows,true);}catch{}
    }
    socialRoot=root;
    if(!root)return;
    socialObserver.observe(root,{subtree:true,childList:true,characterData:true,attributes:true,
      attributeFilter:root.nodeType===9?['hidden','inert','aria-hidden','is-deleted','deleted','is-retracted','retracted']:
        ['hidden','inert','aria-hidden','aria-expanded','expanded','collapsed','style','class']});
    if(root.nodeType===9)root.addEventListener('scroll',wakeRows,{capture:true,passive:true});
  }
  function commentPending(pending,now=Date.now()){
    if(!pending){
      if(!lastPendingReport)return;
      lastPendingReport=0;
    }else{
      if(now-lastPendingReport<900)return;
      lastPendingReport=now;
    }
    TubeLens.send('commentPending',{epoch:opts.epoch,active:pending});
  }
  const target=()=>opts.target||'ko';
  const key=(cat,lang,text)=>target()+'\n'+cat+'\n'+lang+'\n'+text;
  const get=(cat,lang,text)=>cache.get(key(cat,lang,text));
  const worth=text=>{
    if(!text||text.length>6000)return false;
    const body=text.replace(/(?:https?:\/\/|www\.)\S+|[@#][\p{L}\p{N}_.-]+/gu,'').trim();
    if(!/\p{L}/u.test(body))return false;
    return true;
  };
  function forget(){
    for(const batch of inflight.values())clearTimeout(batch.timeout);
    inflight.clear();waiting.clear();retryCommentAt.clear();commentBatch=12;quietUntil=0;issue='';lastSocial=0;
    commentBusySince=0;
    commentPending(false);
  }
  function currentCaption(video,revision){
    const state=cc?.state();
    return state?.video===video&&state.enabled&&state.revision===revision;
  }
  function send(cat,lang,candidates,limit=12,root=null){
    if(!enabled()||hold||!opts[cat]||inflight.size>=(opts.localModel?1:2)||Date.now()<Math.max(quietUntil,remoteCooldown))return;
    const list=[],keys=[];
    let count=0;
    for(const text of candidates){
      if(!worth(text))continue;
      const k=key(cat,lang,text);
      if(!available(k)||keys.includes(k))continue;
      if(count+text.length>12000||list.length>=Math.min(limit,opts.localModel?1:cat==='comments'?commentBatch:12))break;
      list.push(text);keys.push(k);count+=text.length;
    }
    if(!list.length)return;
    const batch=++serial,video=identity,track=activeTrack;
    for(const k of keys)waiting.add(k);
    inflight.set(batch,{keys,cat,root,video,track,timeout:setTimeout(()=>{
      for(const k of keys)waiting.delete(k);
      inflight.delete(batch);
      forgetItems(keys);
      if(!enabled()||pathId()!==video)return;
      if(cat==='captions'&&!currentCaption(video,track)){tick();return;}
      quietUntil=Date.now()+4500;issue='error';
      scheduleRows();
    },95000)});
    TubeLens.send('translate',{epoch:opts.epoch,batch,category:cat,language:lang,items:list,partial:true,video});
    if(cat!=='captions')lastSocial=Date.now();
    TubeLens.log('llm request '+cat+' items='+list.length+' size='+count);
    return batch;
  }
  function remember(k,value){
    if(typeof value!=='string'||!value.length||value.length>16000)return false;
    cache.set(k,value);
    while(cache.size>1400)cache.delete(cache.keys().next().value);
    return true;
  }
  function observeProtection(note){
    if(opts.localModel)return;
    if(holds.has(note)){
      hold=note;
      commentPending(false);
    }else if(['refused','safety','policy','blocked','caution','response','invalid_rows'].includes(note)){
      failureNote=note;
    }else return;
    status();
  }
  function receive(msg){
    const batch=inflight.get(msg.batch);
    if(!batch||msg.epoch!==opts.epoch)return;
    const current=opts.on&&opts[batch.cat]&&!navigating&&batch.video===pathId()&&
      (batch.cat==='captions'?currentCaption(batch.video,batch.track):
        batch.root===resolveSocialRoot(batch.cat,false));
    if(msg.op==='resultPartial'){
      const k=Number.isInteger(msg.index)&&batch.keys[msg.index];
      if(!hold&&current&&k&&remember(k,msg.value)){
        if(msg.batch===starterBatch)starterReady=true;
        if(batch.cat==='captions')tick();else scheduleRows(0);
      }
      return;
    }
    clearTimeout(batch.timeout);inflight.delete(msg.batch);
    for(const k of batch.keys)waiting.delete(k);
    const split=opts.localModel&&batch.cat==='comments'&&msg.note==='invalid_rows';
    const note=split?'':msg.note||'';
    const wait=Number.isSafeInteger(msg.wait)&&msg.wait>0?msg.wait:0;
    observeProtection(note);
    if(!current){
      if(note&&!temporary.has(note))forgetItems(batch.keys);
      if(batch.cat==='captions')tick();else scheduleRows();
      return;
    }
    if(split&&batch.keys.length>1)commentBatch=Math.ceil(batch.keys.length/2);
    let filled=0;
    for(const [i,k] of batch.keys.entries()){
      const value=msg.items?.[i];
      const original=k.split('\n').slice(3).join('\n');
      const echoedFailure=!opts.localModel&&note&&value===original;
      if((!hold&&!echoedFailure&&remember(k,value))||cache.has(k)){
        filled++;
        if(!opts.localModel)attempts.delete(fingerprint(k));
      }else if(opts.localModel&&batch.cat==='comments'&&!wait&&(!split||batch.keys.length===1)){
        retryCommentAt.set(k,Date.now()+(split?60000:3000));
      }
    }
    if(!temporary.has(note)&&!holds.has(note))forgetItems(batch.keys);
    if(msg.batch===starterBatch&&filled&&!wait)starterReady=true;
    if(batch.cat==='comments'&&filled===batch.keys.length&&filled>=commentBatch)commentBatch=Math.min(12,commentBatch+1);
    if(batch.cat==='comments'){
      if(note==='busy')commentBusySince||=Date.now();
      else commentBusySince=0;
    }
    const delay=retryDelay(batch.keys,note,wait);
    if(delay){
      if(!opts.localModel&&['network','server','rate','limit'].includes(note))remoteCooldown=Math.max(remoteCooldown,Date.now()+delay);
      else quietUntil=Math.max(quietUntil,Date.now()+Math.min(65000,delay));
    }
    issue=note==='busy'?'':note;
    TubeLens.log('llm result '+batch.cat+' items='+filled+' state='+(note||'ok')+' wait='+delay);
    nextRows=0;
    tick();
  }
  // Use the player's selected track without making a transcript request.
  document.addEventListener('tubelens-caption-data',event=>{
    if(!opts.captions||typeof event.detail!=='string'||event.detail.length>7*1024*1024)return;
    try{
      const msg=JSON.parse(event.detail);
      if(msg.id!==pathId()||!/^[a-z]{2,3}(?:-[a-z0-9]+)*$/i.test(msg.lang)||!msg.data)return;
      if(msg.auto&&opts.allowAutoCaptions!==true)return;
      const state=cc?.state();
      if(state?.video!==msg.id)return;
      const text=value=>typeof value==='string'&&value.length<=128?value:'';
      const fields={vss:text(msg.track?.vss),name:text(msg.track?.name),id:text(msg.track?.id)};
      const source=Captions.resolve(msg.lang.toLowerCase(),msg.auto===true,fields,state.tracks);
      if(!source||cc.key(source)!==state.selected)return;
      const order=Number.isSafeInteger(msg.order)?msg.order:0;
      if(timeline?.track===state.revision&&timeline.order>=order)return;
      const rows=decodeTrack(msg.data).slice(0,40000);
      if(!rows.length)return;
      timeline={id:msg.id,track:state.revision,auto:!!msg.auto,rows,order};
      TubeLens.log('llm track '+msg.lang+' rows='+rows.length);
    }catch{}
  });
  function windowRows(rows,time){
    if(!rows?.length)return [];
    let low=0,high=rows.length;
    while(low<high){
      const mid=(low+high)>>>1;
      if(rows[mid].start<time-40)low=mid+1;else high=mid;
    }
    const selected=[];
    for(let i=low;i<rows.length&&rows[i].start<=time+60&&selected.length<100;i++){
      if(rows[i].end>time)selected.push(rows[i]);
    }
    return selected;
  }
  function original(){
    if(layer){layer.remove();layer=null;}
    lastDisplay='';
    document.documentElement?.removeAttribute('data-tubelens-translated');
  }
  function paint(lines,translated){
    const text=translated.join(' ');
    if(!text||!lines.length||lines.join(' ')===text){original();return;}
    // Only replace the player's caption once its translation is ready.
    // The original-text preference is for titles, descriptions and discussion.
    if(lastDisplay===text&&layer?.isConnected)return;
    lastDisplay=text;
    if(!layer?.isConnected){
      layer=document.createElement('div');layer.id='tubelens-subtitle';layer.lang=target();layer.dir='auto';
      layer.setAttribute('translate','no');
      document.body.append(layer);
    }
    const output=document.createElement('div');output.textContent=text;
    layer.replaceChildren(output);
    document.documentElement.setAttribute('data-tubelens-translated','');
  }
  function captions(now){
    if(globalThis.TLSpeech?.active()){original();return;}
    const state=!TubeLens.watch&&opts.captions?cc.update?.()||cc.state():cc.state();
    const v=state.videoElement,player=state.player;
    const track=state?.video===identity&&state.enabled&&Captions.selectedTrack(state);
    const code=(track?.languageCode||'').toLowerCase();
    const revision=state?.video===identity?state.revision:0;
    if(revision!==activeTrack){
      activeTrack=revision;trackSince=now;
      if(timeline?.track!==revision)timeline=null;
      refreshAt=0;original();
    }
    if(!v?.isConnected||!opts.captions||!track||!player?.contains(v)||
        !Captions.allowed(track)||Captions.lang(track)===Captions.language(target())||player.matches('.ad-showing,.ad-interrupting')||
        v.ended||v.seeking){original();return;}
    const time=v.currentTime;
    if(!Number.isFinite(time))return;
    const auto=Captions.generated(track);
    let ready=timeline?.id===identity&&timeline?.track===revision;
    if(!ready){
      const native=nativeTrack(v);
      const ambiguous=state.tracks.some(t=>t!==track&&t.languageCode.toLowerCase()===code);
      if(native&&!ambiguous&&native.language?.toLowerCase()===code){
        timeline={id:identity,track:revision,auto,rows:nativeRows(native).slice(0,40000)};ready=true;
      }else if(now-trackSince>1800&&!refreshAt){
        refreshAt=now;
        // Translation may have been enabled after the player loaded a track.
        try{(player.wrappedJSObject||player).setOption?.('captions','reload',true);}catch{}
      }
    }
    const rows=ready?windowRows(timeline.rows,time):[];
    const current=rows.filter(r=>r.start<=time+.02&&r.end>time).map(r=>r.source);
    const visibleLines=[];
    for(const cue of player.querySelectorAll('.caption-window:not(.ytp-caption-window-rollup-info) .ytp-caption-segment,ytm-caption-window-renderer')){
      if(cue.closest('.ytp-caption-settings,.ytp-caption-window-settings')||!cue.getClientRects().length)continue;
      const text=clean(cue.textContent);
      if(text&&!/^(?:자막 설정|자막 스타일|설정에서 자막|Caption settings)/i.test(text))visibleLines.push(text);
    }
    const lines=current.length?current:visibleLines;
    if(lines.length){
      const results=lines.map(s=>worth(s)?get('captions',code,s):s);
      if(results.every(Boolean))paint(lines,results);else original();
    }else original();
    const ahead=rows.find(r=>worth(r.source)&&available(key('captions',code,r.source)));
    const urgent=lines.some(s=>worth(s)&&available(key('captions',code,s)));
    const request=()=>send('captions',code,[...lines,...rows.map(r=>r.source)]);
    if(urgent)request();
    if(now-lastReport>6500&&TubeLens.debug){
      TubeLens.log('llm caption lang='+code+' timeline='+ready+' window='+rows.length+' active='+lines.length+' cue='+visibleLines.length+' painted='+!!layer);
    }
    if(!urgent&&ahead&&ahead.start<=time+22)return {request,soon:ahead.start<=time+3};
  }

  // Restore only nodes we own. YouTube reuses renderer elements while scrolling.
  function restore(node){
    const state=rowLinks.get(node);
    if(!state)return;
    rowLinks.delete(node);
    // Gecko invalidates wrappers when the replay iframe is replaced. Release
    // those references before touching the old document, even if it no longer exists.
    try{if(!state.added.ownerDocument.defaultView)return;}catch{return;}
    state.added.remove();
    if(node.getAttribute('data-tubelens-source')===state.mode)node.removeAttribute('data-tubelens-source');
    restoreStyles(node,state);
  }
  function restoreStyles(node,state){
    // Chat is in a separate document. Undo just the properties we still own,
    // including when a live chat renderer is recycled for the next message.
    for(const {property,old,priority,applied} of state.styles){
      if(node.style.getPropertyValue(property)!==applied||node.style.getPropertyPriority(property)!=='important')continue;
      if(old)node.style.setProperty(property,old,priority);
      else node.style.removeProperty(property);
    }
    state.styles.length=0;
  }
  function restoreAll(){
    for(const node of rowLinks.keys())restore(node);
    watchSocial(null);
    firstSocial=true;starterBatch=0;starterReady=false;
    visibleCommentsWaiting=false;pendingSince=0;commentPending(false);
  }
  const commentRenderer='ytd-comment-view-model,ytd-comment-renderer,ytm-comment-renderer,ytm-comment-view-model';
  const commentFull='#expanded,#expanded-content,[slot=expanded]';
  const commentContinuation='#continuation,[slot=continuation]';
  const commentExpander='ytd-expander,ytd-text-inline-expander,ytm-expandable-text,ytm-expandable-text-renderer,yt-expandable-text';
  const commentAnchor=node=>{
    const row=node.closest(commentRenderer),expander=node.closest(commentExpander);
    return row&&row.contains(expander)?expander:node;
  };
  function readText(node,includeHidden=false){
    if(!node||node.closest('textarea,input,[contenteditable=true],[contenteditable=""],[role=textbox],form'))return '';
    const copy=node.cloneNode(true);
    for(const img of copy.querySelectorAll('img[alt]'))img.replaceWith(img.alt);
    for(const skip of copy.querySelectorAll('button,[role=button],#more,#less,#expand-button,#collapse-button,script,style,.tubelens-result,.tl-comment-gif,' + commentRenderer + ',ytd-comment-replies-renderer,ytm-comment-replies-renderer'+(includeHidden?'':',[hidden],[aria-hidden=true],[inert]')))skip.remove();
    return (copy.textContent||'').replace(/\u200b|\ufeff/g,'').replace(/[ \t]+/g,' ').trim().normalize('NFC');
  }
  function sourceText(node,chat){
    const preview=readText(node);
    if(chat)return preview;
    const anchor=commentAnchor(node);
    if(!anchor.matches(commentExpander))return preview;
    const prefix=preview.replace(/[.…\s]+$/u,'');
    const owner=node.closest(commentRenderer);
    let source=preview;
    // Full text may already be in a sibling or a hidden fragment of the body.
    const bodies=anchor.querySelectorAll('#content-text,[slot=content],.comment-text,.YtmCommentRendererText,.yt-core-attributed-string[role=text],'+commentFull+','+commentContinuation);
    for(const body of bodies){
      if(body===node||body.contains(node))continue;
      if(body.closest(commentRenderer)!==owner)continue;
      const loaded=readText(body,true);
      const full=prefix&&body.matches(commentContinuation)&&!loaded.startsWith(prefix)?
        (prefix+' '+loaded).trim():loaded;
      if(full.length>source.length&&(!prefix||full.startsWith(prefix)))source=full;
    }
    if(source===preview){
      let full=readText(node,true);
      if(prefix&&/[.…]$/.test(preview)&&full.startsWith(preview)&&full.length>preview.length)
        full=prefix+full.slice(preview.length);
      if(!prefix||full.startsWith(prefix))source=full;
    }
    return source;
  }

  const commentControls='#more,#less,#expand,#collapse,#expand-button,#collapse-button,button[aria-expanded],[role=button][aria-expanded]';
  function clippedLines(node,anchor){
    const body=node.getBoundingClientRect();
    if(!body.height)return 0;
    let lines=0;
    const within=anchor.closest(commentRenderer);
    for(let el=node;el&&el!==within;el=el.parentElement){
      const style=getComputedStyle(el),clamp=parseInt(style.webkitLineClamp,10);
      if(el.clientHeight>0&&/(?:hidden|clip)/.test(style.overflowY)&&el.scrollHeight>el.clientHeight+1){
        const edge=el.getBoundingClientRect().top+el.clientTop+el.clientHeight;
        const lineHeight=parseFloat(getComputedStyle(node).lineHeight)||parseFloat(getComputedStyle(node).fontSize)*1.2;
        const measured=Math.max(1,Math.floor((edge-body.top+1)/lineHeight));
        const count=clamp>0?clamp:measured;
        if(Number.isFinite(count)&&count<100)lines=lines?Math.min(lines,count):count;
      }
      if(el===anchor)break;
    }
    return lines;
  }
  function commentFold(node,source,previous){
    const anchor=commentAnchor(node);
    const expanded=anchor.getAttribute('aria-expanded')??node.getAttribute('aria-expanded');
    const controls=anchor.querySelectorAll(commentControls);
    if(expanded==='true'||anchor.matches('[expanded]:not([expanded="false"]),[is-expanded="true"]')||[...controls].some(button=>
      button.getAttribute('aria-expanded')==='true'&&button.getClientRects().length))return {fraction:1,lines:0};
    const preview=readText(node),prefix=preview.replace(/[.…\s]+$/u,'');
    const separate=preview!==source&&prefix&&prefix!==source&&source.startsWith(prefix);
    const fraction=separate?[...prefix].length/[...source].length:1;
    const fullVisible=separate&&[...anchor.querySelectorAll(commentFull)].some(body=>{
      const rect=body.getBoundingClientRect();
      return body!==node&&!hiddenBody(body)&&rect.height&&getComputedStyle(body).visibility==='visible'&&
        rect.bottom<=anchor.getBoundingClientRect().bottom+1&&
        readText(body,true)===source;
    });
    if(fullVisible)return {fraction:1,lines:0};
    // The native text may be hidden by translation-only mode. Retain its last
    // measured line limit while the expander itself continues to own state.
    const lines=node.getClientRects().length?clippedLines(node,anchor):
      node.getAttribute('data-tubelens-source')==='hidden'?previous?.lines||0:0;
    return {fraction,lines};
  }
  function translatedPreview(value,fraction){
    if(fraction>=1)return value;
    const characters=typeof Intl.Segmenter==='function'?
      [...new Intl.Segmenter().segment(value)].map(({segment})=>segment):[...value];
    if(characters.length<2)return value;
    const length=Math.max(1,Math.min(characters.length-1,Math.round(characters.length*fraction)));
    const start=characters.slice(0,length).join('').trimEnd();
    const end=characters[length];
    const partial=typeof end==='string'&&/[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}]$/u.test(start)&&
      /^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}]/u.test(end);
    const trimmed=partial?start.replace(/\s+\S+$/u,''):start;
    return trimmed.replace(/[.…\s]+$/u,'')+'…';
  }
  function renderTranslation(node,state,value){
    const fold=state.chat?{fraction:1,lines:0}:commentFold(node,state.source,state.fold);
    if(state.value===value&&state.fold?.fraction===fold.fraction&&state.fold?.lines===fold.lines)return;
    const result=state.added;
    const text=translatedPreview(value,fold.fraction);
    if(result.textContent!==text)result.textContent=text;
    if(!state.chat&&state.fold?.lines!==fold.lines){
      if(fold.lines){
        result.style.setProperty('display','-webkit-box','important');
        result.style.setProperty('-webkit-box-orient','vertical');
        result.style.setProperty('-webkit-line-clamp',String(fold.lines));
        result.style.setProperty('overflow','hidden');
      }else{
        for(const property of ['display','-webkit-box-orient','-webkit-line-clamp','overflow'])result.style.removeProperty(property);
      }
    }
    state.fold=fold;state.value=value;
  }
  function attach(node,source,value,chat){
    if(!node.isConnected||!value||value===source)return;
    const wrapper=chat?node:commentAnchor(node);
    // Keep the text pair together above attachments when the wrapper cannot clip it.
    const anchor=wrapper!==node&&node.nextElementSibling?.matches('img,video,picture,.tl-comment-gif')&&
      !wrapper.hasAttribute('collapsed')&&getComputedStyle(wrapper).overflowY==='visible'?node:wrapper;
    const previous=rowLinks.get(node);
    if(previous?.added.isConnected&&previous.source===source&&
        (previous.mode==='primary'?previous.added.previousElementSibling===anchor:previous.added.nextElementSibling===anchor)){
      renderTranslation(node,previous,value);
      return;
    }
    restore(node);
    const result=node.ownerDocument.createElement('span');
    result.className='tubelens-result';result.lang=target();result.dir='auto';
    result.setAttribute('translate','no');
    const state={source,added:result,anchor,chat,mode:'',styles:[]};
    renderTranslation(node,state,value);
    layoutRow(node,state);
    rowLinks.set(node,state);
  }
  function layoutRow(node,state){
    const {added:result,anchor,chat}=state;
    const originalFirst=opts.dual&&opts.originalFirst;
    restoreStyles(node,state);
    state.mode=opts.dual?(originalFirst?'primary':'secondary'):'hidden';
    const apply=(property,v)=>{
      const old=node.style.getPropertyValue(property),priority=node.style.getPropertyPriority(property);
      node.style.setProperty(property,v,'important');
      state.styles.push({property,old,priority,applied:node.style.getPropertyValue(property)});
    };
    // Keep the site's original nodes, links, emoji, image and reply controls.
    if(originalFirst)anchor.after(result);
    else anchor.before(result);
    node.setAttribute('data-tubelens-source',state.mode);
    result.toggleAttribute('data-tubelens-secondary',originalFirst);
    if(chat){
      const dark=node.ownerDocument.documentElement.hasAttribute('dark')||opts.dark;
      const gray=dark?'#b1b1b8':'#64646b';
      result.style.cssText='overflow-wrap:anywhere;white-space:pre-wrap;margin:0;';
      result.style.setProperty('display',originalFirst?'block':'inline','important');
      result.style.fontSize=originalFirst?'min(12px,.85em)':'inherit';
      result.style.lineHeight=originalFirst?'1.42':'inherit';
      result.style.fontWeight=originalFirst?'400':'500';
      result.style.color=originalFirst?gray:'var(--yt-live-chat-primary-text-color,'+(dark?'#f6f6f6':'#171719')+')';
      if(opts.dual&&!originalFirst){
        apply('display','block');apply('color',gray);
        apply('font-size','12px');apply('line-height','1.42');apply('font-weight','400');
        apply('overflow-wrap','anywhere');
      }
    }
    if(!opts.dual&&(chat||!node.querySelector(commentControls)))apply('display','none');
  }
  const selectors={
    comments:'ytd-comment-view-model #content-text,ytd-comment-renderer #content-text,ytm-comment-renderer :is(.comment-text,.YtmCommentRendererText),ytm-comment-view-model #content-text,ytm-comment-view-model .yt-core-attributed-string[role="text"],'+
      ':is('+commentRenderer+') :is('+commentExpander+') :is('+commentFull+')',
    chat:LIVE_CHAT_ROWS.split(',').map(r=>r+' #message').join(',')
  };
  const hiddenDiscussion='[hidden],[inert],[aria-hidden=true]';
  const deletedChat='[is-deleted],[deleted],[is-retracted],[retracted]';
  function hiddenBody(node){
    if(node.getAttribute('data-tubelens-source')!=='hidden'&&getComputedStyle(node).display==='none')return true;
    // Shorts exposes the accessible label on the wrapping button. Only the
    // visible body itself can be aria-hidden, never its row or panel.
    if(!TubeLens.watch&&node.matches('ytm-comment-renderer button.YtmCommentRendererContent > p.YtmCommentRendererText[aria-hidden=true]'))
      return node.hidden||node.inert||!!node.parentElement.closest(hiddenDiscussion);
    return !!node.closest(hiddenDiscussion);
  }
  function rowView(node,linked,chat){
    const view=!opts.dual&&linked?.added.isConnected?linked.added:chat?node:commentAnchor(node);
    if(!view.getClientRects().length&&view.ownerDocument.defaultView.getComputedStyle(view).display==='contents')
      return view.firstElementChild||view.parentElement||view;
    return view;
  }
  function commentRoot(requireVisible){
    const root=TubeLens.watch?document.querySelector('ytd-comments#comments'):
      [...document.querySelectorAll('[data-tl-discussion]')].find(panel=>panel.dataset.tlDiscussion===identity);
    if(!root||!requireVisible)return root;
    if(root.closest(hiddenDiscussion))return null;
    for(let node=root;node;node=node.parentElement){
      const style=getComputedStyle(node);
      if(style.display==='none'||style.visibility!=='visible'||style.opacity==='0'||style.contentVisibility==='hidden')return null;
    }
    return root;
  }
  function resolveSocialRoot(kind,requireVisible=true){
    if(TubeLens.watch){
      const video=document.querySelector('ytd-watch-flexy[video-id]')?.getAttribute('video-id');
      if(video&&video!==pathId())return null;
    }
    if(kind==='comments')return commentRoot(requireVisible);
    const frame=document.querySelector(chatFrame);
    try{
      const doc=frame?.contentDocument;
      const allowed=doc&&doc.location.origin===location.origin&&/^\/live_chat(?:_replay)?\/?$/.test(doc.location.pathname);
      const pane=frame?.closest('[data-tubelens-chat]')||frame;
      const ready=allowed&&(!requireVisible||(!frame.closest(hiddenDiscussion)&&visibleChat(frame,pane)));
      if(requireVisible&&Date.now()-lastReport>6500&&TubeLens.debug)
        TubeLens.log('llm frame found='+!!frame+' access='+!!doc+' allowed='+!!ready+' box=' + TubeLens.rect(frame));
      if(ready)return doc;
    }catch{}
    return null;
  }
  function socialReady(now,interval){
    if(inflight.size>=(opts.localModel?1:2))return false;
    // The first completed row lets the rest of the first screen use a free slot.
    // Subsequent batches keep their original pacing.
    const due=Math.max(quietUntil,remoteCooldown,starterReady?0:lastSocial+interval);
    if(now>=due)return true;
    scheduleRows(Math.min(65000,due-now));
    return false;
  }
  function sendSocial(kind,root,interval,visibleItems,ahead=[]){
    const priority=firstSocial&&!opts.localModel&&visibleItems.length>3;
    const batch=send(kind,'',priority?visibleItems:[...visibleItems,...ahead],priority?3:12,root);
    if(!batch)return;
    if(visibleItems.length)firstSocial=false;
    starterBatch=priority?batch:0;starterReady=false;
    if(priority)scheduleRows(interval);
  }
  function pendingChat(delay,root){
    const rows=delay?.heldChat?.(root);
    const sources=new Set();
    for(const row of rows||[]){
      if(row.closest(hiddenDiscussion+','+deletedChat)||!row.matches(LIVE_CHAT_ROWS))continue;
      const node=row.querySelector('#message');
      if(!node||node.closest(hiddenDiscussion))continue;
      const source=sourceText(node,true);
      if(worth(source)&&!sensitiveSocialText(source)&&available(key('chat','',source)))sources.add(source);
      if(sources.size>=4)break;
    }
    return [...sources];
  }
  function social(now,allowAhead){
    visibleCommentsWaiting=false;
    const reader=document.documentElement.getAttribute(readerAttribute);
    const kind=TubeLens.watch?reader:location.pathname.startsWith('/shorts/')?'comments':'';
    if(!['comments','chat'].includes(kind)||!opts[kind]){restoreAll();return;}
    const chat=kind==='chat',root=resolveSocialRoot(kind);
    if(!root){restoreAll();return;}
    if(root!==socialRoot){restoreAll();watchSocial(root);}
    const delay=chat?globalThis.TLMobileDelay?.current(TubeLens.video()):null;
    const nodes=Array.from(root.querySelectorAll(selectors[kind]));
    if(chat)nodes.reverse();
    const eligible=new Set(),items=[],distinct=chat?new Set():null;
    const anchors=new Set();
    const check=now-lastRowsReport>5000&&TubeLens.debug;let inView=0,unclipped=0,read=0;
    let count=0,visibleComment=null,visibleTop=Infinity;
    for(const node of nodes){
      // Bound DOM work even if a burst consists entirely of duplicate chat
      // rows. Repeated messages can share a translation and its request slot.
      if(chat?(count>=48||distinct.size>=28):count>=28)break;
      const linked=rowLinks.get(node);
      if(linked&&!linked.added.isConnected)restore(node);
      if(chat&&(node.closest(deletedChat)||delay?.isChatHeld?.(node.closest(LIVE_CHAT_ROWS)))){restore(node);continue;}
      if(!chat&&hiddenBody(node))continue;
      const anchor=chat?node:commentAnchor(node);
      if(anchors.has(anchor))continue;
      const view=rowView(node,linked,chat);
      const rect=view.getBoundingClientRect();
      if(rect.bottom<=0||rect.top>=view.ownerDocument.defaultView.innerHeight||!rect.width||!rect.height)continue;
      inView++;
      if(!visibleChat(view,chat?undefined:root))continue;
      unclipped++;
      if(!chat&&TubeLens.watch&&rect.bottom<=root.getBoundingClientRect().top)continue;
      if(chat&&rect.bottom<38)continue;
      if(!chat&&rect.top<visibleTop){visibleComment=view;visibleTop=rect.top;}
      const source=sourceText(node,chat);
      if(source)read++;
      if(linked&&linked.source!==source)restore(node);
      if(!source||!worth(source)||sensitiveSocialText(source))continue;
      count++;eligible.add(node);anchors.add(anchor);
      const value=get(kind,'',source);
      if(value)attach(node,source,value,chat);
      else if(!suppressed(key(kind,'',source))&&!distinct?.has(source))items.push(chat?source:{source,top:rect.top});
      distinct?.add(source);
    }
    for(const [node,saved] of rowLinks){
      if(!node.isConnected||!root.contains(node)||!saved.added.isConnected||
          (!eligible.has(node)&&(anchors.has(saved.anchor)||rowLinks.size>48||sourceText(node,saved.chat)!==saved.source)))restore(node);
    }
    if(chat){
      pendingSince=0;
      commentPending(false,now);
      const visibleItems=items.filter(source=>available(key(kind,'',source)));
      const interval=items.length>=8?1800:3900;
      // Visible chat gets the available slots first. Held rows only populate
      // the normal translation cache, which the visible-row scan reads later.
      const ahead=allowAhead&&visibleItems.length<=3&&!hold&&inflight.size<(opts.localModel?1:2)?pendingChat(delay,root):[];
      if((visibleItems.length||ahead.length)&&socialReady(now,interval))sendSocial(kind,root,interval,visibleItems,ahead);
    }else{
      for(const [k,retryAt] of retryCommentAt)if(now>=retryAt)retryCommentAt.delete(k);
      const ready=source=>{
        const k=key(kind,'',source);
        return available(k)&&!retryCommentAt.has(k);
      };
      const visibleItems=[...new Set(items.sort((a,b)=>a.top-b.top).map(item=>item.source).filter(ready))];
      visibleCommentsWaiting=visibleItems.length>0;
      const until=Math.max(quietUntil,remoteCooldown);
      const canRetry=now>=until||(!issue&&until-now<=commentRetryWindow);
      const keys=items.map(({source})=>key(kind,'',source));
      const working=keys.some(k=>waiting.has(k));
      const pending=!hold&&(working||keys.some(k=>{
        return canRetry&&(retryCommentAt.get(k)||0)-now<=3000;
      }));
      pendingSince=pending?pendingSince||now:0;
      const shortBusy=!commentBusySince||now-commentBusySince<commentRetryWindow;
      commentPending(shortBusy&&pending&&(working||now-pendingSince<commentRetryWindow),now);
      const mayLookAhead=opts.commentAhead===true&&allowAhead&&visibleComment;
      if((visibleItems.length||mayLookAhead)&&socialReady(now,700)){
        const ahead=[];
        if(mayLookAhead&&(!firstSocial||visibleItems.length<=3)&&(visibleItems.length||!pending&&!inflight.size)){
          const near=commentLookahead(root,visibleComment,hiddenBody);
          if(near){
            const seen=new Set(items.map(({source})=>source));
            let nearby=0;
            const nearbyRows=nodes.filter(node=>!anchors.has(commentAnchor(node))&&!hiddenBody(node))
              .map(node=>({node,top:near(rowView(node,rowLinks.get(node),false))}))
              .filter(row=>Number.isFinite(row.top)).sort((a,b)=>a.top-b.top);
            for(const {node} of nearbyRows){
              if(nearby>=6)break;
              const source=sourceText(node,false);
              if(!worth(source)||sensitiveSocialText(source)||seen.has(source))continue;
              seen.add(source);nearby++;
              if(ready(source))ahead.push(source);
            }
          }
        }
        sendSocial(kind,root,700,visibleItems,ahead);
      }
    }
    if(check){
      lastRowsReport=now;
      TubeLens.log('llm '+kind+' nodes='+nodes.length+' inView='+inView+' shown='+rowLinks.size+' items='+read+'/'+unclipped+' eligible='+count+' box='+TubeLens.rect(nodes[0]));
    }
  }
  function status(){
    for(const button of document.querySelectorAll('.tubelens-translation,#tubelens-home-config')){
      const reason=opts.on?(hold||failureNote||issue):'';
      const limit=['limit','rate','quota_exhausted'].includes(reason);
      const error=opts.localModel?reason==='error':reason&&!temporary.has(reason);
      const flag=opts.on?(limit?'limit':error?'error':'on'):'off';
      if(button.dataset.tubelensState!==flag||button.dataset.tubelensLocale!==(opts.uiLanguage||'ko')||
          button.dataset.tubelensIssue!==reason){
        button.dataset.tubelensLocale=opts.uiLanguage||'ko';
        button.dataset.tubelensState=flag;
        button.dataset.tubelensIssue=reason;
        const ui=localizedLabels[opts.uiLanguage||'ko']||localizedLabels.en;
        const message=typeof tubeLensProtectionLabel==='function'?tubeLensProtectionLabel(opts.uiLanguage,reason):'';
        const label=message||ui[flag];
        button.setAttribute('aria-label','TubeLens · '+ui.label+(label?' · '+label:''));
        if(message){button.title=message;button.dataset.tubelensProtectionTitle='';}
        else if('tubelensProtectionTitle' in button.dataset){
          button.removeAttribute('title');delete button.dataset.tubelensProtectionTitle;
        }
      }
    }
  }
  function tick(){
    const now=Date.now();
    if(!enabled()||!document.body||!cc){
      clearTimeout(rowsTimer);rowsTimer=0;
      pendingSince=0;commentPending(false);
      watchSocial(null);
      return;
    }
    try{
      const id=pathId();
      if(id!==identity){
        identity=id;decodedWatchVideo=null;activeTrack=0;original();restoreAll();forget();nextRows=0;
        if(timeline?.id!==id)timeline=null;
      }
      // Timed text interception continues independently. Delay the
      // automatic DOM scans until the watch player can show its first frame.
      if(!id||waitingForFirstFrame())return;
      const nextCaption=captions(now);
      if(!opts.localModel)nextCaption?.request();
      if(now>=nextRows){
        nextRows=now+550;
        social(now,!opts.localModel||!nextCaption?.soon);
        status();
      }
      // A local model has one slot. Current cues still go first, but distant
      // subtitle cues should leave a turn for comments the user is reading.
      if(opts.localModel&&!visibleCommentsWaiting)nextCaption?.request();
      if(now-lastReport>6500)lastReport=now;
    }catch(e){if(now-lastReport>6500){TubeLens.log('llm error '+e.name+' '+e.lineNumber);lastReport=now;}}
  }
  TubeLens.on(m=>{
    if(m.op==='shortChanged')shortReady();
    if(m.op==='displayOrder'){
      if(opts.dual)for(const [node,state] of rowLinks){
        try{
          if(node.isConnected&&state.added.isConnected)layoutRow(node,state);
        }catch{
          // A replaced Gecko chat iframe invalidates its DOM wrappers.
          rowLinks.delete(node);
        }
      }
      scheduleRows(0);
      return;
    }
    if(m.op==='uiLanguage'){status();return;}
    if(m.op==='config'){
      hold='';failureNote='';remoteCooldown=0;
      forget();cache.clear();original();restoreAll();status();
      if(!opts.captions||timeline?.auto&&opts.allowAutoCaptions!==true)timeline=null;
      cc?.update?.();
      activeTrack=0;nextRows=0;
    }
    if(m.op==='show'||m.op==='reading'){
      if(m.op==='show')visible=!!m.value||TubeLens.watch&&!!m.inline;
      else reading=!!m.value;
      nextRows=0;
    }
    if(m.op==='result'||m.op==='resultPartial')receive(m);
    if(m.op==='config'||m.op==='show'||m.op==='reading')tick();
  });
  document.addEventListener('visibilitychange',()=>{nextRows=0;tick();});
  document.addEventListener('yt-navigate-start',()=>{
    navigating=true;restoreAll();original();forget();
  });
  const resume=()=>{navigating=false;nextRows=0;tick();};
  function shortReady(){
    const id=!TubeLens.watch&&location.pathname.startsWith('/shorts/')&&pathId();
    if(navigating&&id&&id!==identity)resume();
    else wakeRows();
  }
  document.addEventListener('yt-navigate-finish',resume);
  document.addEventListener('yt-page-data-updated',shortReady);
  window.addEventListener('popstate',resume);
  window.addEventListener('pageshow',resume);
  window.addEventListener('resize',wakeRows);
  window.addEventListener('pagehide',()=>{navigating=true;restoreAll();forget();});
  document.addEventListener('load',event=>{if(event.target.matches?.(chatFrame))wakeRows();},true);
  document.addEventListener('scroll',event=>{
    if(socialRoot&&event.target.nodeType)wakeRows();
  },{capture:true,passive:true});
  document.addEventListener('seeking',original,true);
  document.addEventListener('seeked',tick,true);
  for(const event of ['loadeddata','playing','error']){
    document.addEventListener(event,e=>{if(e.target===watchVideo())tick();},true);
  }
  return {observeProtection,chatRowsChanged:()=>scheduleRows(0),bind(controller){
    cc=controller;
    cc.onSelection?.(state=>document.dispatchEvent(new CustomEvent('tubelens-caption-select',{
      detail:JSON.stringify([state.video,state.revision,state.selected,state.tracks.map(cc.key)])
    })));
    contextObserver.observe(document,{subtree:true,attributes:true,
      attributeFilter:[readerAttribute,'data-tl-discussion','video-id']});
    setInterval(()=>{if(opts.on)tick();},285);
  }};
})();
