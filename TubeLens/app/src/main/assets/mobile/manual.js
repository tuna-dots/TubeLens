'use strict';
// Metadata translation has its own explicit tap path. Never enqueue it from the
// automatic caption/comment/chat scanner, even if all of those switches are on.
(()=>{
  const live=new Map(),pending=new Map(),actions=new WeakMap();
  const opts=TubeLens.options;
  const localizedLabels={"en":{"title":"Translate title","description":"Translate description","original":"Hide translation","pending":"Translating…","retry":"Translation failed. Check the connection in settings.","idle":"Translate","done":"Original","again":"Retry","more":"More","less":"Less","same":"The translation matches the original.","long":"The text is too long.","wait":"Loading the original. Try again shortly.","refused":"This text could not be translated. Showing the original.","retryIn":"Try again in %s s."},"ko":{"title":"제목 번역","description":"설명 번역","original":"번역 닫기","pending":"번역 중…","retry":"번역할 수 없어요. 설정에서 연결 상태를 확인해 주세요.","idle":"번역","done":"원문","again":"재시도","more":"더보기","less":"접기","same":"원문과 번역 결과가 같아요.","long":"원문이 너무 길어요.","wait":"원문을 불러오는 중입니다. 잠시 후 다시 눌러 주세요.","refused":"이 항목은 번역할 수 없어 원문을 유지합니다.","retryIn":"%s초 후 다시 시도해 주세요."},"ja":{"title":"タイトルを翻訳","description":"説明を翻訳","original":"翻訳を閉じる","pending":"翻訳中…","retry":"設定で接続を確認してください。","idle":"翻訳","done":"原文","again":"再試行","more":"もっと見る","less":"閉じる","same":"原文と訳文が同じです。","long":"原文が長すぎます。","wait":"原文を読み込んでいます。後でもう一度お試しください。","refused":"翻訳できないため原文を表示します。","retryIn":"%s秒後に再試行してください。"},"zh-Hans":{"title":"翻译标题","description":"翻译简介","original":"隐藏译文","pending":"翻译中…","retry":"请在设置中检查连接。","idle":"翻译","done":"原文","again":"重试","more":"展开","less":"收起","same":"译文与原文相同。","long":"原文过长。","wait":"正在载入原文，请稍后重试。","refused":"无法翻译，显示原文。","retryIn":"请在%s秒后重试。"},"zh-Hant":{"title":"翻譯標題","description":"翻譯說明","original":"隱藏譯文","pending":"翻譯中…","retry":"請在設定中檢查連線。","idle":"翻譯","done":"原文","again":"重試","more":"展開","less":"收合","same":"譯文與原文相同。","long":"原文過長。","wait":"正在載入原文，請稍後重試。","refused":"無法翻譯，顯示原文。","retryIn":"請在%s秒後重試。"},"es":{"title":"Traducir título","description":"Traducir descripción","original":"Ocultar traducción","pending":"Traduciendo…","retry":"Comprueba la conexión en los ajustes.","idle":"Traducir","done":"Original","again":"Reintentar","more":"Más","less":"Menos","same":"El texto ya coincide.","long":"Texto demasiado largo.","wait":"Cargando el texto. Inténtalo más tarde.","refused":"No se pudo traducir. Se muestra el original.","retryIn":"Reintenta en %s s."},"pt":{"title":"Traduzir título","description":"Traduzir descrição","original":"Ocultar tradução","pending":"Traduzindo…","retry":"Verifique a conexão nas configurações.","idle":"Traduzir","done":"Original","again":"Repetir","more":"Mais","less":"Menos","same":"A tradução é igual ao original.","long":"Texto muito longo.","wait":"Carregando o texto. Tente novamente.","refused":"Não foi possível traduzir. Mostrando o original.","retryIn":"Tente em %s s."},"de":{"title":"Titel übersetzen","description":"Beschreibung übersetzen","original":"Übersetzung ausblenden","pending":"Wird übersetzt…","retry":"Prüfe die Verbindung in den Einstellungen.","idle":"Übersetzen","done":"Original","again":"Erneut","more":"Mehr","less":"Weniger","same":"Der Text ist unverändert.","long":"Der Text ist zu lang.","wait":"Text wird geladen. Bitte erneut versuchen.","refused":"Übersetzung nicht möglich. Original wird angezeigt.","retryIn":"In %s s erneut versuchen."},"fr":{"title":"Traduire le titre","description":"Traduire la description","original":"Masquer la traduction","pending":"Traduction…","retry":"Vérifiez la connexion dans les réglages.","idle":"Traduire","done":"Original","again":"Réessayer","more":"Plus","less":"Moins","same":"La traduction est identique au texte original.","long":"Texte trop long.","wait":"Chargement du texte. Réessayez plus tard.","refused":"Traduction impossible. Texte original affiché.","retryIn":"Réessayez dans %s s."},"ru":{"title":"Перевести название","description":"Перевести описание","original":"Скрыть перевод","pending":"Перевод…","retry":"Проверьте подключение в настройках.","idle":"Перевести","done":"Оригинал","again":"Повторить","more":"Ещё","less":"Свернуть","same":"Перевод совпадает с оригиналом.","long":"Слишком длинный текст.","wait":"Текст загружается. Повторите позже.","refused":"Перевод недоступен. Показан оригинал.","retryIn":"Повторите через %s с."},"it":{"title":"Traduci titolo","description":"Traduci descrizione","original":"Nascondi traduzione","pending":"Traduzione…","retry":"Verifica la connessione nelle impostazioni.","idle":"Traduci","done":"Originale","again":"Riprova","more":"Altro","less":"Riduci","same":"Il testo è invariato.","long":"Testo troppo lungo.","wait":"Caricamento del testo. Riprova più tardi.","refused":"Traduzione non disponibile. Mostro il testo originale.","retryIn":"Riprova tra %s s."},"tr":{"title":"Başlığı çevir","description":"Açıklamayı çevir","original":"Çeviriyi gizle","pending":"Çevriliyor…","retry":"Ayarlardan bağlantıyı kontrol edin.","idle":"Çevir","done":"Aslı","again":"Tekrar","more":"Daha fazla","less":"Daralt","same":"Çeviri aynı.","long":"Metin çok uzun.","wait":"Metin yükleniyor. Tekrar deneyin.","refused":"Çevrilemedi. Özgün metin gösteriliyor.","retryIn":"%s sn sonra tekrar deneyin."},"ar":{"title":"ترجمة العنوان","description":"ترجمة الوصف","original":"إخفاء الترجمة","pending":"جارٍ الترجمة…","retry":"تحقق من الاتصال في الإعدادات.","idle":"ترجمة","done":"الأصل","again":"إعادة","more":"المزيد","less":"أقل","same":"الترجمة مطابقة للأصل.","long":"النص طويل جدًا.","wait":"جارٍ تحميل النص. حاول لاحقًا.","refused":"تعذرت الترجمة. يظهر النص الأصلي.","retryIn":"حاول بعد %s ثانية."},"vi":{"title":"Dịch tiêu đề","description":"Dịch mô tả","original":"Ẩn bản dịch","pending":"Đang dịch…","retry":"Kiểm tra kết nối trong cài đặt.","idle":"Dịch","done":"Bản gốc","again":"Thử lại","more":"Xem thêm","less":"Thu gọn","same":"Bản dịch giống bản gốc.","long":"Văn bản quá dài.","wait":"Đang tải. Hãy thử lại sau.","refused":"Không dịch được. Hiển thị bản gốc.","retryIn":"Thử lại sau %s giây."},"id":{"title":"Terjemahkan judul","description":"Terjemahkan deskripsi","original":"Sembunyikan terjemahan","pending":"Menerjemahkan…","retry":"Periksa koneksi di setelan.","idle":"Terjemah","done":"Asli","again":"Ulangi","more":"Lainnya","less":"Tutup","same":"Terjemahan sama dengan aslinya.","long":"Teks terlalu panjang.","wait":"Memuat teks. Coba lagi nanti.","refused":"Tidak dapat diterjemahkan. Menampilkan teks asli.","retryIn":"Coba lagi dalam %s dtk."},"hi":{"title":"शीर्षक का अनुवाद करें","description":"विवरण का अनुवाद करें","original":"अनुवाद छिपाएँ","pending":"अनुवाद जारी है…","retry":"सेटिंग में कनेक्शन जाँचें।","idle":"अनुवाद","done":"मूल","again":"फिर से","more":"और देखें","less":"कम करें","same":"अनुवाद मूल जैसा है।","long":"पाठ बहुत लंबा है।","wait":"पाठ लोड हो रहा है। बाद में कोशिश करें।","refused":"अनुवाद उपलब्ध नहीं है। मूल दिखाया जा रहा है।","retryIn":"%s सेकंड बाद कोशिश करें।"},"th":{"title":"แปลชื่อวิดีโอ","description":"แปลคำอธิบาย","original":"ซ่อนคำแปล","pending":"กำลังแปล…","retry":"ตรวจสอบการเชื่อมต่อในการตั้งค่า","idle":"แปล","done":"ต้นฉบับ","again":"ลองใหม่","more":"เพิ่มเติม","less":"ย่อ","same":"คำแปลเหมือนต้นฉบับ","long":"ข้อความยาวเกินไป","wait":"กำลังโหลดข้อความ โปรดลองอีกครั้ง","refused":"แปลไม่ได้ แสดงต้นฉบับ","retryIn":"ลองอีกครั้งใน %s วินาที"}};
  const labels=()=>localizedLabels[opts.uiLanguage||'ko']||localizedLabels.en;
  let serial=0,scheduled=0,reading=true,shown=true,tipTimer=0,currentPath='',lastLog=0;
  const active=()=>!document.hidden&&reading&&shown&&document.body;
  const clean=s=>String(s||'').replace(/[\u200b\ufeff]/g,'').replace(/\r\n?/g,'\n').trim().normalize('NFC');
  const id=()=>TubeLensTrack.videoId(new URL(location.href));
  const shortTitle=el=>clean(el.textContent).replace(/\s+/g,' ');
  const disabledSource=s=>!s||s.length>(opts.localModel?360:6000);
  function details(){
    try{
      const el=document.querySelector('#movie_player');
      const data=(el?.wrappedJSObject||el)?.getPlayerResponse?.()?.videoDetails;
      if(data?.videoId===id())return data;
    }catch{}
  }
  function description(original){
    const response=details();
    if(typeof response?.shortDescription==='string')return clean(response.shortDescription);
    // Avoid the shortened preview and the view count, date and controls.
    const full=original.querySelector('#attributed-description, #expanded yt-attributed-string, #expanded yt-formatted-string');
    return clean(full?.textContent||(original.matches('.expandable-video-description-container')?original.textContent:''));
  }
  function source(s){
    if(s.category==='description')return description(s.node);
    return shortTitle(s.node);
  }
  function key(s){
    if(s.type!=='list')return id();
    const link=s.node.closest('a[href]')||s.node.querySelector('a[href]')||
      s.card?.querySelector('a[href*="/watch?"],a[href^="/live/"],a[href^="/shorts/"]');
    const u=TubeLens.destination(link);
    return u?TubeLensTrack.videoId(u):'';
  }
  function valid(s){
    return live.get(s.node)===s&&s.root.isConnected&&s.node.isConnected&&s.btn.isConnected&&
      s.root.contains(s.node)&&s.btn.parentElement===s.root&&s.key===key(s);
  }
  function tip(text){
    let el=document.getElementById('tl-notice');
    if(!el){el=document.createElement('div');el.id='tl-notice';el.setAttribute('role','status');document.body.append(el);}
    el.textContent=text;clearTimeout(tipTimer);tipTimer=setTimeout(()=>el.remove(),3400);
  }
  function state(s,mode){
    s.mode=mode;
    const lang=labels();
    const label=mode==='busy'?'…':mode==='done'?lang.done:mode==='retry'?lang.again:lang.idle;
    s.btn.dataset.tlState=mode;s.text.textContent=label;
    const title=mode==='idle'?lang[s.category]:mode==='busy'?lang.pending:mode==='done'?lang.original:label;
    s.btn.setAttribute('aria-label',title);s.btn.title=title;
    s.btn.dataset.compact=String(label.length>3);
    s.btn.setAttribute('aria-busy',String(mode==='busy'));
    s.btn.setAttribute('aria-pressed',String(mode==='done'));
  }
  function end(s){
    clearTimeout(s.timer);
    pending.delete(s.ticket);s.ticket=0;
  }
  function restore(s,remove=false){
    end(s);
    s.node.removeAttribute('data-tl-replaced');
    s.output?.remove();s.output=null;s.original='';
    if(remove){
      actions.delete(s.btn);s.btn.remove();live.delete(s.node);
      s.root.removeAttribute('data-tl-slot');
    }else state(s,'idle');
  }
  function failure(s,note){
    end(s);state(s,'retry');tip(note);
  }
  function layoutResult(result){
    const text=result.querySelector('.tl-translation'),source=result.querySelector('.tl-source');
    if(source){
      if(opts.originalFirst)text.before(source);
      else text.after(source);
      source.toggleAttribute('data-tl-secondary',!opts.originalFirst);
      text.toggleAttribute('data-tl-secondary',!!opts.originalFirst);
    }
    const more=result.querySelector('.tl-more');
    if(more)requestAnimationFrame(()=>{
      if(!text.isConnected||!text.clientHeight||result.hasAttribute('data-open'))return;
      const clipped=n=>n&&n.scrollHeight>n.clientHeight+2;
      more.hidden=!clipped(text)&&!clipped(source);
    });
  }
  function render(s,value){
    end(s);
    if(value===s.original){state(s,'idle');tip(labels().same);return;}
    const result=document.createElement('div');
    result.className='tl-value';
    result.setAttribute('translate','no');result.setAttribute('aria-live','polite');
    const text=document.createElement('span');
    text.className='tl-translation';text.lang=opts.target||'ko';text.dir='auto';
    text.textContent=value;result.append(text);
    let secondary=null;
    if(opts.dual!==false){
      secondary=document.createElement('span');secondary.className='tl-source';
      secondary.lang='und';secondary.dir='auto';
      secondary.textContent=s.original;result.append(secondary);
    }
    if(s.type==='description'){
      const more=document.createElement('button');
      more.type='button';more.className='tl-action tl-more';
      const expand=on=>{
        result.toggleAttribute('data-open',on);more.setAttribute('aria-expanded',String(on));
        more.textContent=on?labels().less:labels().more;
      };
      actions.set(more,()=>expand(!result.hasAttribute('data-open')));
      expand(false);result.append(more);
    }else if(s.type==='list'&&!s.node.closest('a[href]')){
      const dest=TubeLens.destination(s.node.querySelector('a[href]'))||
        TubeLens.destination(s.card?.querySelector('a[href*="/watch?"],a[href^="/live/"],a[href^="/shorts/"]'));
      if(dest&&TubeLensTrack.videoId(dest)===s.key){
        const link=document.createElement('a');link.href=dest.href;link.append(text);
        if(secondary)link.append(secondary);
        result.append(link);
      }
    }
    s.output=result;s.node.after(result);
    layoutResult(result);
    s.node.setAttribute('data-tl-replaced','');state(s,'done');
  }
  function request(s){
    // Called only for a trusted user tap, or a short local wait for a model list / free slot.
    if(!valid(s)||!active()||!opts.manual||s.original!==source(s)){restore(s);return;}
    const ticket=++serial;s.ticket=ticket;pending.set(ticket,s);
    s.timer=setTimeout(()=>failure(s,labels().retry),90000);
    TubeLens.log('manual request '+s.category+' size='+s.original.length);
    TubeLens.send('manual',{epoch:opts.epoch,batch:ticket,category:s.category,items:[s.original]});
  }
  function press(s){
    if(!active()||!valid(s)||s.mode==='busy')return;
    if(s.mode==='done'){restore(s);return;}
    if(!opts.manual){TubeLens.send('settings');return;}
    s.original=source(s);
    if(disabledSource(s.original)){
      tip(s.original?labels().long:labels().wait);return;
    }
    s.began=Date.now();state(s,'busy');request(s);
  }
  function failureLabel(note,wait){
    const message=typeof tubeLensProtectionLabel==='function'&&tubeLensProtectionLabel(opts.uiLanguage,note);
    if(message)return message;
    if(note==='refused')return labels().refused;
    if(note==='rate'||note==='limit')return labels().retryIn.replace('%s',Math.max(1,Math.ceil((wait||5000)/1000)));
    return labels().retry;
  }
  function receive(m){
    const s=pending.get(m.batch);
    if(!s||m.epoch!==opts.epoch)return;
    end(s);
    if(!active()||!valid(s)||s.original!==source(s)){restore(s);return;}
    TubeLens.log('manual response '+s.category+' state='+(m.note||'ok'));
    if((m.note==='models'||m.note==='busy')&&Date.now()-s.began<10000){
      s.timer=setTimeout(()=>request(s),Math.min(1800,Math.max(500,m.wait||700)));return;
    }
    const value=m.items?.[0];
    if(m.note||typeof value!=='string'||!value.trim()||value.length>16000){
      failure(s,failureLabel(m.note,m.wait));return;
    }
    render(s,value.trim());
  }
  window.addEventListener('click',event=>{
    const btn=event.composedPath().find(n=>actions.has(n));
    if(!btn)return;
    event.preventDefault();event.stopImmediatePropagation();
    if(!event.isTrusted||!btn.isConnected||!btn.getClientRects().length)return;
    actions.get(btn)();
  },true);
  function mount(node,type,card){
    if(!node||live.has(node)||!node.isConnected)return;
    const root=type==='title'?node.closest('#title')||node.parentElement:node.parentElement;
    if(!root||root.hasAttribute('data-tl-slot')||node.closest('form,button,[contenteditable=true]'))return;
    const s={node,root,type,card,category:type==='description'?'description':'title',original:''};
    s.key=key(s);
    if(!s.key||type!=='description'&&!shortTitle(node)||type==='description'&&!description(node))return;
    const btn=document.createElement('button');btn.className='tl-action tl-translate';btn.type='button';
    btn.setAttribute('translate','no');
    const ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
    const path=document.createElementNS(ns,'path');
    path.setAttribute('d','M3 5h12M9 2v3M12 5c-1 5-4 9-9 11M5 9c1.4 2.7 3.5 4.5 5.5 5.6M11 21l5-12h1l5 12M13 17h7');
    svg.append(path);
    s.btn=btn;s.text=document.createElement('span');btn.append(svg,s.text);state(s,'idle');
    actions.set(btn,()=>press(s));live.set(node,s);
    root.setAttribute('data-tl-slot',type);root.append(btn);
  }
  const listSelector=[
    '#related yt-lockup-view-model','#related ytd-compact-video-renderer',
    'ytm-video-with-context-renderer','ytm-compact-video-renderer','ytm-rich-item-renderer',
    'ytm-search yt-lockup-view-model','ytm-rich-grid-renderer yt-lockup-view-model','ytm-item-section-renderer yt-lockup-view-model'
  ].join(',');
  const heading='h3,h4,.media-item-headline,.compact-media-item-headline,#video-title,.yt-lockup-metadata-view-model__title,.yt-lockup-metadata-view-model-wiz__title';
  function scan(){
    scheduled=0;
    if(!active())return;
    // Fullscreen has a separate recommendation sheet. Its hidden watch
    // metadata and cards don't need geometry reads during playback or rotation.
    if(TubeLens.watch&&!opts.tablet&&document.documentElement.hasAttribute('data-tubelens-full'))return;
    const path=location.pathname+location.search;
    for(const s of live.values()){
      if(currentPath!==path||!valid(s))restore(s,true);
      else if(s.original&&s.original!==source(s)||s.output&&!s.output.isConnected)restore(s);
    }
    currentPath=path;
    if(TubeLens.watch){
      mount(document.querySelector('#above-the-fold #title h1, ytd-watch-metadata h1'),'title');
      mount(document.querySelector('#above-the-fold #description-inline-expander,#above-the-fold #description ytd-text-inline-expander'),'description');
    }
    if(location.pathname.startsWith('/shorts/')){
      // Shorts keep previous and upcoming video views in the document.
      for(const title of document.querySelectorAll('yt-shorts-video-title-view-model h1')){
        const r=title.getBoundingClientRect();
        if(r.width&&r.bottom>0&&r.top<innerHeight)mount(title,'short');
      }
      for(const sheet of document.querySelectorAll('ytm-structured-description-content-renderer')){
        const r=sheet.getBoundingClientRect();
        if(!r.width||r.bottom<=0||r.top>=innerHeight)continue;
        mount(sheet.querySelector('yt-video-title-header-view-model h2'),'panel');
        mount(sheet.querySelector('ytm-expandable-video-description-body-renderer .expandable-video-description-container'),'description');
      }
    }else{
      if(TubeLens.watch&&document.documentElement.hasAttribute('data-tl-opening'))return;
      // Finish geometry reads before button insertion can invalidate the next row's layout.
      const pendingCards=[];
      for(const card of document.querySelectorAll(listSelector)){
        const h=card.querySelector(heading);
        if(!h||live.has(h))continue;
        const r=card.getBoundingClientRect();
        if(!r.width||r.top>innerHeight*2||r.bottom<-innerHeight||h.getBoundingClientRect().width<120)continue;
        pendingCards.push([h,card]);
      }
      for(const [h,card] of pendingCards)mount(h,'list',card);
    }
    if(TubeLens.debug&&Date.now()-lastLog>5300){
      lastLog=Date.now();
      const info=n=>n?n.localName+'#'+n.id+'='+TubeLens.rect(n):'-';
      const cards=document.querySelectorAll(listSelector),first=cards[0],h=first?.querySelector(heading);
      TubeLens.log('manual scan watch='+TubeLens.watch+' slots='+live.size+' cards='+cards.length+' first='+info(first)+' h='+info(h)+' parent='+info(h?.parentElement));
      for(const s of Array.from(live.values()).slice(0,4)){
        TubeLens.log('manual slot '+s.type+' node='+info(s.node)+' root='+info(s.root)+' btn='+TubeLens.rect(s.btn)+' out='+TubeLens.rect(s.output));
      }
      const bottom=document.querySelector('#above-the-fold #bottom-row');
      if(bottom)TubeLens.log('metadata box '+info(bottom)+' '+[...bottom.children].slice(0,6).map(info).join(' ')+' source='+TubeLens.rect(bottom.querySelector('.tl-source')));
    }
  }
  function schedule(){
    if(!scheduled&&active())scheduled=setTimeout(scan,150);
  }
  const drafts=new Map();
  const draftContext=()=>JSON.stringify([location.pathname,location.search,opts.epoch]);
  function finishDraft(batch,value,error){
    const draft=drafts.get(batch);
    if(!draft)return;
    drafts.delete(batch);
    clearTimeout(draft.timer);
    if(error)draft.reject(error);
    else draft.resolve(value);
  }
  if(typeof tubeLensDraftComposer==='function')tubeLensDraftComposer({
    android:true,
    config:()=>({
      ready:!!opts.manual,lang:opts.uiLanguage||'ko',target:opts.target,
      context:draftContext(),maxLength:opts.localModel?360:6000
    }),
    configure:()=>TubeLens.send('settings'),
    errorLabel:failureLabel,
    translate:async(text,target)=>{
      if(!opts.manual||!text.trim()||text.length>(opts.localModel?360:6000))throw new Error(labels().retry);
      const batch=++serial,context=draftContext();
      return new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>finishDraft(batch,null,new Error(labels().retry)),90000);
        drafts.set(batch,{context,resolve,reject,timer});
        TubeLens.send('manual',{epoch:opts.epoch,batch,category:'draft',target,items:[text]});
      });
    }
  });
  TubeLens.on(m=>{
    if(m.op==='manualResult'){
      if(m.epoch===opts.epoch&&typeof TubeLensTranslate!=='undefined')TubeLensTranslate.observeProtection(m.note);
      const draft=drafts.get(m.batch);
      if(draft){
        const value=m.items?.[0];
        if(m.epoch!==opts.epoch||draft.context!==draftContext()||m.note||
          typeof value!=='string'||!value.trim()||value.length>16000)
          finishDraft(m.batch,null,Object.assign(new Error(m.note||'response'),{retryAfterMs:m.wait}));
        else finishDraft(m.batch,value);
      }else receive(m);
      return;
    }
    if(m.op==='config')for(const [batch,draft] of drafts){
      if(draft.context!==draftContext()||!opts.manual)finishDraft(batch,null,new Error(labels().retry));
    }
    if(m.op==='uiLanguage'){
      for(const s of live.values()){
        state(s,s.mode);
        const more=s.output?.querySelector('.tl-more');
        if(more)more.textContent=s.output.hasAttribute('data-open')?labels().less:labels().more;
      }
      return;
    }
    if(m.op==='displayOrder'){
      for(const s of live.values())if(s.output?.isConnected)layoutResult(s.output);
      return;
    }
    if(m.op==='reading')reading=!!m.value;
    if(m.op==='show')shown=!!m.value;
    if(m.op==='config'||!reading||!shown)for(const s of live.values()){
      if(m.op==='config'||s.mode==='busy')restore(s);
    }
    if(['config','resize','reading','show','full'].includes(m.op))schedule();
  });
  TubeLens.ready(()=>{schedule();setInterval(schedule,1750);});
  window.addEventListener('scroll',schedule,{passive:true});
  for(const event of ['yt-navigate-finish','yt-page-data-updated','visibilitychange','loadedmetadata'])
    document.addEventListener(event,schedule,true);
})();
