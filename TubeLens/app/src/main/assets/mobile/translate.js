'use strict';
const TubeLensTranslate=(()=>{
  const {normalizeText:clean,videoId,decodeTrack,nativeTrack,nativeRows,LIVE_CHAT_ROWS,visibleChat,sensitiveSocialText,commentLookahead}=TubeLensTrack;
  const opts=TubeLens.options,cache=new Map(),inflight=new Map(),waiting=new Set();
  const localizedLabels={"en":{"on":"Translating…","limit":"Check your usage and rate limits.","error":"Check your connection, credentials and model permissions.","label":"Translation settings"},"ko":{"on":"번역 중…","limit":"사용량과 요청 한도를 확인하세요.","error":"연결 상태와 인증 정보, 모델 권한을 확인하세요.","label":"번역 설정"},"ja":{"on":"翻訳中…","limit":"使用量とリクエスト制限を確認してください。","error":"接続、認証情報、モデルの権限を確認してください。","label":"翻訳設定"},"zh-Hans":{"on":"翻译中…","limit":"请检查用量和请求限制。","error":"请检查连接、凭据和模型权限。","label":"翻译设置"},"zh-Hant":{"on":"翻譯中…","limit":"請檢查用量和請求限制。","error":"請檢查連線、憑證和模型權限。","label":"翻譯設定"},"es":{"on":"Traduciendo…","limit":"Revisa el consumo y los límites.","error":"Revisa la conexión, credenciales y permisos del modelo.","label":"Ajustes de traducción"},"pt":{"on":"Traduzindo…","limit":"Confira o uso e os limites.","error":"Confira a conexão, credenciais e permissões do modelo.","label":"Configurações de tradução"},"de":{"on":"Wird übersetzt…","limit":"Nutzung und Limits prüfen.","error":"Verbindung, Anmeldedaten und Modellrechte prüfen.","label":"Übersetzung"},"fr":{"on":"Traduction…","limit":"Vérifiez la consommation et les limites.","error":"Vérifiez la connexion, les identifiants et les droits du modèle.","label":"Réglages de traduction"},"ru":{"on":"Перевод…","limit":"Проверьте расход и лимиты.","error":"Проверьте подключение, учетные данные и доступ к модели.","label":"Настройки перевода"},"it":{"on":"Traduzione…","limit":"Controlla utilizzo e limiti.","error":"Verifica connessione, credenziali e autorizzazioni del modello.","label":"Impostazioni di traduzione"},"tr":{"on":"Çevriliyor…","limit":"Kullanımı ve sınırları kontrol edin.","error":"Bağlantıyı, kimlik bilgilerini ve model izinlerini kontrol edin.","label":"Çeviri ayarları"},"ar":{"on":"جارٍ الترجمة…","limit":"تحقق من الاستخدام والحدود.","error":"تحقق من الاتصال وبيانات الدخول وأذونات النموذج.","label":"إعدادات الترجمة"},"vi":{"on":"Đang dịch…","limit":"Kiểm tra mức dùng và giới hạn.","error":"Kiểm tra kết nối, thông tin xác thực và quyền dùng mô hình.","label":"Cài đặt dịch"},"id":{"on":"Menerjemahkan…","limit":"Periksa penggunaan dan batas.","error":"Periksa koneksi, kredensial dan izin model.","label":"Setelan terjemahan"},"hi":{"on":"अनुवाद जारी है…","limit":"उपयोग और सीमाएँ जाँचें।","error":"कनेक्शन, लॉगिन और मॉडल की अनुमतियाँ जाँचें।","label":"अनुवाद सेटिंग"},"th":{"on":"กำลังแปล…","limit":"ตรวจสอบการใช้งานและขีดจำกัด","error":"ตรวจสอบการเชื่อมต่อ ข้อมูลเข้าสู่ระบบ และสิทธิ์โมเดล","label":"การตั้งค่าการแปล"}};
  const rowLinks=new Map(),retryCommentAt=new Map();
  let socialRoot=null,visibleCommentsWaiting=false,commentBatch=12;
  let pendingSince=0,lastPendingReport=0,commentBusySince=0;
  const commentRetryWindow=12000;
  let cc,layer,identity='',timeline=null,activeTrack='',lastDisplay='';
  let serial=0,lastSocial=0,quietUntil=0,issue='',lastReport=0,lastRowsReport=0,nextRows=0;
  let visible=true,reading=true,refreshAt=0,trackSince=0;
  const pathId=()=>videoId(new URL(location.href));
  const enabled=()=>opts.on&&visible&&reading&&!document.hidden&&innerWidth>0;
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
  function send(cat,lang,candidates){
    if(!enabled()||!opts[cat]||inflight.size>=(opts.localModel?1:2)||Date.now()<quietUntil)return;
    const list=[],keys=[];
    let count=0;
    for(const text of candidates){
      if(!worth(text))continue;
      const k=key(cat,lang,text);
      if(cache.has(k)||waiting.has(k)||keys.includes(k))continue;
      if(count+text.length>12000||list.length>=(opts.localModel?1:cat==='comments'?commentBatch:12))break;
      list.push(text);keys.push(k);count+=text.length;
    }
    if(!list.length)return;
    const batch=++serial;
    for(const k of keys)waiting.add(k);
    inflight.set(batch,{keys,cat,timeout:setTimeout(()=>{
      for(const k of keys)waiting.delete(k);
      inflight.delete(batch);quietUntil=Date.now()+4500;issue='error';
    },95000)});
    TubeLens.send('translate',{epoch:opts.epoch,batch,category:cat,language:lang,items:list});
    if(cat!=='captions')lastSocial=Date.now();
    TubeLens.log('llm request '+cat+' items='+list.length+' size='+count);
  }
  function receive(msg){
    const batch=inflight.get(msg.batch);
    if(!batch||msg.epoch!==opts.epoch)return;
    clearTimeout(batch.timeout);inflight.delete(msg.batch);
    const split=batch.cat==='comments'&&msg.note==='invalid_rows';
    if(split&&batch.keys.length>1)commentBatch=Math.ceil(batch.keys.length/2);
    let filled=0;
    for(const [i,k] of batch.keys.entries()){
      waiting.delete(k);
      const value=msg.items?.[i];
      if(typeof value!=='string'||!value.length||value.length>16000){
        // A partial result should leave room for the other comments to finish.
        if(batch.cat==='comments'&&!msg.wait&&(!split||batch.keys.length===1)){
          retryCommentAt.set(k,Date.now()+(split?60000:3000));
        }
        continue;
      }
      cache.set(k,value);filled++;
    }
    while(cache.size>1400)cache.delete(cache.keys().next().value);
    if(batch.cat==='comments'&&filled===batch.keys.length&&filled>=commentBatch)commentBatch=Math.min(12,commentBatch+1);
    const note=split?'':msg.note||'';
    if(batch.cat==='comments'){
      if(note==='busy')commentBusySince||=Date.now();
      else commentBusySince=0;
    }
    if(msg.wait)quietUntil=Math.max(quietUntil,Date.now()+Math.min(65000,msg.wait));
    issue=note==='busy'?'':note;
    TubeLens.log('llm result '+batch.cat+' items='+filled+' state='+(note||'ok')+' wait='+msg.wait);
    nextRows=0;
    if(!msg.wait)tick();
  }
  // Use the player's selected track without making a transcript request.
  document.addEventListener('tubelens-caption-data',event=>{
    if(!opts.captions||typeof event.detail!=='string'||event.detail.length>7*1024*1024)return;
    try{
      const msg=JSON.parse(event.detail);
      if(msg.id!==pathId()||!/^[a-z]{2,3}(?:-[a-z0-9]+)*$/i.test(msg.lang)||!msg.data)return;
      if(msg.auto&&opts.allowAutoCaptions!==true)return;
      const rows=decodeTrack(msg.data).slice(0,40000);
      if(!rows.length)return;
      timeline={id:msg.id,lang:msg.lang.toLowerCase(),auto:!!msg.auto,rows};
      TubeLens.log('llm track '+timeline.lang+' rows='+rows.length);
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
    const state=cc?.state(),v=TubeLens.video();
    const track=state?.enabled&&state.tracks.find(t=>cc.key(t)===state.selected);
    const player=document.querySelector('[data-tubelens-authored]');
    const code=(track?.languageCode||'').toLowerCase();
    const newKey=track?cc.key(track):'';
    if(newKey!==activeTrack){
      activeTrack=newKey;trackSince=now;
      refreshAt=0;original();
    }
    if(!v||!opts.captions||!track||!player||!player.contains(v)||
        !Captions.allowed(track)||Captions.lang(track)===Captions.language(target())||player.matches('.ad-showing,.ad-interrupting')||
        v.ended||v.seeking){original();return;}
    const time=v.currentTime;
    if(!Number.isFinite(time))return;
    const auto=Captions.generated(track);
    let ready=timeline?.id===identity&&timeline?.lang===code&&timeline.auto===auto;
    if(!ready){
      const native=nativeTrack(v);
      if(native&&native.language?.toLowerCase()===code){
        timeline={id:identity,lang:code,auto,rows:nativeRows(native).slice(0,40000)};ready=true;
      }else if(now-trackSince>1800&&!refreshAt){
        refreshAt=now;
        // Translation may have been enabled after the player loaded a track.
        try{player.wrappedJSObject?.setOption?.('captions','reload',true);}catch{}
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
    const ahead=rows.find(r=>worth(r.source)&&!get('captions',code,r.source)&&!waiting.has(key('captions',code,r.source)));
    const urgent=lines.some(s=>worth(s)&&!cache.has(key('captions',code,s))&&!waiting.has(key('captions',code,s)));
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
    socialRoot=null;visibleCommentsWaiting=false;pendingSince=0;commentPending(false);
  }
  const commentRenderer='ytd-comment-view-model,ytd-comment-renderer,ytm-comment-renderer,ytm-comment-view-model';
  const commentExpander='ytd-expander,ytd-text-inline-expander,ytm-expandable-text,ytm-expandable-text-renderer,yt-expandable-text';
  const commentAnchor=node=>{
    const row=node.closest(commentRenderer),expander=node.closest(commentExpander);
    return row&&row.contains(expander)?expander:node;
  };
  function readText(node,includeHidden=false){
    if(!node||node.closest('textarea,input,[contenteditable=true],[contenteditable=""],[role=textbox],form'))return '';
    const copy=node.cloneNode(true);
    for(const img of copy.querySelectorAll('img[alt]'))img.replaceWith(img.alt);
    for(const skip of copy.querySelectorAll('button,[role=button],script,style,.tubelens-result,.tl-comment-gif,' + commentRenderer + ',ytd-comment-replies-renderer,ytm-comment-replies-renderer'+(includeHidden?'':',[hidden],[aria-hidden=true],[inert]')))skip.remove();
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
    const bodies=anchor.querySelectorAll('#content-text,#expanded,#expanded-content,[slot=content],[slot=expanded],.comment-text,.YtmCommentRendererText,.yt-core-attributed-string[role=text]');
    for(const body of bodies){
      if(body===node||body.contains(node))continue;
      if(body.closest(commentRenderer)!==owner)continue;
      const full=readText(body,true);
      if(full.length>source.length&&(!prefix||full.startsWith(prefix)))source=full;
    }
    if(source===preview){
      const full=readText(node,true);
      if(!prefix||full.startsWith(prefix))source=full;
    }
    return source;
  }
  function attach(node,source,value,chat){
    if(!node.isConnected||!value||value===source)return;
    const wrapper=chat?node:commentAnchor(node);
    // Keep the text pair together above attachments when the wrapper cannot clip it.
    const anchor=wrapper!==node&&node.nextElementSibling?.matches('img,video,picture,.tl-comment-gif')&&
      !wrapper.hasAttribute('collapsed')&&getComputedStyle(wrapper).overflowY==='visible'?node:wrapper;
    const previous=rowLinks.get(node);
    if(previous?.added.isConnected&&previous.source===source&&
        (previous.mode==='primary'?previous.added.previousElementSibling===anchor:previous.added.nextElementSibling===anchor))return;
    restore(node);
    const result=node.ownerDocument.createElement('span');
    result.className='tubelens-result';result.lang=target();result.dir='auto';
    result.textContent=value;
    result.setAttribute('translate','no');
    const state={source,added:result,anchor,chat,mode:'',styles:[]};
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
    if(!opts.dual)apply('display','none');
  }
  const selectors={
    comments:'ytd-comment-view-model #content-text,ytd-comment-renderer #content-text,ytm-comment-renderer :is(.comment-text,.YtmCommentRendererText),ytm-comment-view-model #content-text,ytm-comment-view-model .yt-core-attributed-string[role="text"]',
    chat:LIVE_CHAT_ROWS.split(',').map(r=>r+' #message').join(',')
  };
  const hiddenDiscussion='[hidden],[inert],[aria-hidden=true]';
  function rowView(node,linked,chat){
    const view=!opts.dual&&linked?.added.isConnected?linked.added:chat?node:commentAnchor(node);
    if(!view.getClientRects().length&&view.ownerDocument.defaultView.getComputedStyle(view).display==='contents')
      return view.firstElementChild||view.parentElement||view;
    return view;
  }
  function commentRoot(){
    const root=TubeLens.watch?document.querySelector('ytd-comments#comments'):
      [...document.querySelectorAll('[data-tl-discussion]')].find(panel=>panel.dataset.tlDiscussion===identity);
    if(!root||root.closest(hiddenDiscussion))return null;
    for(let node=root;node;node=node.parentElement){
      const style=getComputedStyle(node);
      if(style.display==='none'||style.visibility!=='visible'||style.opacity==='0'||style.contentVisibility==='hidden')return null;
    }
    return root;
  }
  function social(now,allowAhead){
    visibleCommentsWaiting=false;
    const reader=document.documentElement.dataset.tubelensReader;
    const kind=TubeLens.watch?reader:location.pathname.startsWith('/shorts/')?'comments':'';
    if(!opts[kind]||!['comments','chat'].includes(kind)){restoreAll();return;}
    const chat=kind==='chat';
    let root;
    if(chat){
      const frame=document.querySelector('ytd-live-chat-frame iframe,#chat-container iframe,iframe#chatframe');
      try{
        const doc=frame?.contentDocument;
        if(doc&&doc.location.origin===location.origin&&/^\/live_chat(?:_replay)?\/?$/.test(doc.location.pathname))root=doc;
        if(now-lastReport>6500&&TubeLens.debug)TubeLens.log('llm frame found='+!!frame+' access='+!!doc+' allowed='+!!root+' box='+TubeLens.rect(frame));
      }catch{}
    }else root=commentRoot();
    if(!root){restoreAll();return;}
    if(root!==socialRoot){restoreAll();socialRoot=root;}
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
      if(!chat&&node.closest(hiddenDiscussion))continue;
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
      else if(!distinct?.has(source))items.push(chat?source:{source,top:rect.top});
      distinct?.add(source);
    }
    for(const [node,saved] of rowLinks){
      if(!node.isConnected||!root.contains(node)||!saved.added.isConnected||
          (!eligible.has(node)&&(anchors.has(saved.anchor)||rowLinks.size>48||sourceText(node,saved.chat)!==saved.source)))restore(node);
    }
    if(chat){
      pendingSince=0;
      commentPending(false,now);
      if(now-lastSocial>=(items.length>=8?1800:3900)&&items.length)send(kind,'',items);
    }else{
      for(const [k,retryAt] of retryCommentAt)if(now>=retryAt)retryCommentAt.delete(k);
      const available=source=>{
        const k=key(kind,'',source);
        return !waiting.has(k)&&!retryCommentAt.has(k);
      };
      const visibleItems=items.sort((a,b)=>a.top-b.top).map(item=>item.source).filter(available);
      visibleCommentsWaiting=visibleItems.length>0;
      const canRetry=now>=quietUntil||(!issue&&quietUntil-now<=commentRetryWindow);
      const keys=items.map(({source})=>key(kind,'',source));
      const working=keys.some(k=>waiting.has(k));
      const pending=working||keys.some(k=>{
        return canRetry&&(retryCommentAt.get(k)||0)-now<=3000;
      });
      pendingSince=pending?pendingSince||now:0;
      const shortBusy=!commentBusySince||now-commentBusySince<commentRetryWindow;
      commentPending(shortBusy&&pending&&(working||now-pendingSince<commentRetryWindow),now);
      if(now-lastSocial>=700&&inflight.size<(opts.localModel?1:2)&&now>=quietUntil){
        const ahead=[];
        if(opts.commentAhead===true&&allowAhead&&visibleComment&&(visibleItems.length||!inflight.size)){
          const near=commentLookahead(root,visibleComment);
          if(near){
            const seen=new Set(visibleItems);
            let nearby=0;
            const nearbyRows=nodes.filter(node=>!anchors.has(commentAnchor(node))&&!node.closest(hiddenDiscussion))
              .map(node=>({node,top:near(rowView(node,rowLinks.get(node),false))}))
              .filter(row=>Number.isFinite(row.top)).sort((a,b)=>a.top-b.top);
            for(const {node} of nearbyRows){
              if(nearby>=6)break;
              const source=sourceText(node,false);
              if(!worth(source)||sensitiveSocialText(source)||seen.has(source))continue;
              seen.add(source);nearby++;
              if(!get(kind,'',source)&&available(source))ahead.push(source);
            }
          }
        }
        send(kind,'',[...visibleItems,...ahead]);
      }
    }
    if(check){
      lastRowsReport=now;
      TubeLens.log('llm '+kind+' nodes='+nodes.length+' inView='+inView+' shown='+rowLinks.size+' items='+read+'/'+unclipped+' eligible='+count+' box='+TubeLens.rect(nodes[0]));
    }
  }
  function status(){
    for(const button of document.querySelectorAll('.tubelens-translation,#tubelens-home-config')){
      const flag=opts.on?(issue==='limit'?'limit':issue==='error'?'error':'on'):'off';
      if(button.dataset.tubelensState!==flag||button.dataset.tubelensLocale!==(opts.uiLanguage||'ko')){
        button.dataset.tubelensLocale=opts.uiLanguage||'ko';
        button.dataset.tubelensState=flag;
        const ui=localizedLabels[opts.uiLanguage||'ko']||localizedLabels.en;
        button.setAttribute('aria-label','TubeLens · '+ui.label+(ui[flag]?' · '+ui[flag]:''));
      }
    }
  }
  function tick(){
    const now=Date.now();
    if(!enabled()||!document.body||!cc){pendingSince=0;commentPending(false);return;}
    try{
      const id=pathId();
      if(id!==identity){
        identity=id;activeTrack='';original();restoreAll();forget();
        if(timeline?.id!==id)timeline=null;
      }
      if(!id)return;
      const nextCaption=captions(now);
      if(!opts.localModel)nextCaption?.request();
      if(now>=nextRows){
        nextRows=now+450;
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
    if(m.op==='displayOrder'){
      if(opts.dual)for(const [node,state] of rowLinks){
        try{
          if(node.isConnected&&state.added.isConnected)layoutRow(node,state);
        }catch{
          // A replaced Gecko chat iframe invalidates its DOM wrappers.
          rowLinks.delete(node);
        }
      }
      return;
    }
    if(m.op==='config'){
      forget();cache.clear();original();restoreAll();status();
      if(!opts.captions||timeline?.auto&&opts.allowAutoCaptions!==true)timeline=null;
      cc?.update?.();
      activeTrack='';nextRows=0;
    }
    if(m.op==='show'||m.op==='reading'){
      if(m.op==='show')visible=!!m.value||TubeLens.watch&&!!m.inline;
      else reading=!!m.value;
      nextRows=0;
    }
    if(m.op==='result')receive(m);
    if(m.op==='config'||m.op==='show'||m.op==='reading')tick();
  });
  document.addEventListener('visibilitychange',tick);
  window.addEventListener('pagehide',()=>commentPending(false));
  document.addEventListener('scroll',event=>{
    if(opts.comments&&socialRoot?.contains(event.target))nextRows=0;
  },{capture:true,passive:true});
  document.addEventListener('seeking',original,true);
  document.addEventListener('seeked',tick,true);
  return {bind(controller){
    cc=controller;
    setInterval(()=>{if(opts.on)tick();},285);
  }};
})();
