// SPDX-License-Identifier: GPL-3.0-only
// Android uses in-panel language buttons instead of a browser select prompt.
// Runs in the isolated content world. Drafts never enter the automatic reader.
'use strict';
function tubeLensDraftComposer({android=false, config, translate, configure, errorLabel}) {
  const draftStrings = {
    "en": [
      "Translate",
      "Translate draft",
      "Target language",
      "Copy",
      "Copied",
      "Insert into editor",
      "Draft changed. Open the translator again.",
      "Translation failed. Try again.",
      "Close",
      "Open translation settings",
      "Translating…",
      "Text too long.",
      "Copy failed. Select the text to copy it.",
      "Check the editor before posting.",
      "Translate sends your draft and any saved translation prompt to the selected model.",
    ],
    "ko": [
      "번역",
      "초안 번역",
      "번역할 언어",
      "복사",
      "복사됨",
      "입력란에 넣기",
      "초안이 바뀌었어요. 번역 창을 다시 열어 주세요.",
      "번역하지 못했어요. 다시 시도해 주세요.",
      "닫기",
      "번역 설정 열기",
      "번역 중…",
      "텍스트가 너무 길어요.",
      "복사하지 못했어요. 텍스트를 선택해 복사해 주세요.",
      "게시하기 전에 입력란을 확인해 주세요.",
      "번역을 누르면 선택한 모델에 초안과 저장된 번역 프롬프트를 보냅니다.",
    ],
    "ja": [
      "翻訳",
      "下書きを翻訳",
      "翻訳先の言語",
      "コピー",
      "コピーしました",
      "入力欄に挿入",
      "下書きが変わりました。翻訳画面を開き直してください。",
      "翻訳できませんでした。もう一度お試しください。",
      "閉じる",
      "翻訳設定を開く",
      "翻訳中…",
      "テキストが長すぎます。",
      "コピーできませんでした。テキストを選択してコピーしてください。",
      "投稿前に入力欄を確認してください。",
      "「翻訳」を押すと、選んだモデルに下書きと保存済みの翻訳プロンプトが送られます。",
    ],
    "es": [
      "Traducir",
      "Traducir borrador",
      "Idioma de destino",
      "Copiar",
      "Copiado",
      "Insertar en el editor",
      "El borrador ha cambiado. Vuelve a abrir el traductor.",
      "No se pudo traducir. Inténtalo de nuevo.",
      "Cerrar",
      "Abrir ajustes de traducción",
      "Traduciendo…",
      "El texto es demasiado largo.",
      "No se pudo copiar. Selecciona el texto para copiarlo.",
      "Revisa el editor antes de publicar.",
      "Al pulsar Traducir, se envían el borrador y las instrucciones de traducción guardadas al modelo elegido.",
    ],
    "zh-Hans": [
      "翻译",
      "翻译草稿",
      "目标语言",
      "复制",
      "已复制",
      "插入输入框",
      "草稿已更改，请重新打开翻译窗口。",
      "翻译失败，请重试。",
      "关闭",
      "打开翻译设置",
      "正在翻译…",
      "文本过长。",
      "复制失败，请选中文本后复制。",
      "发布前请检查输入框。",
      "点击翻译后，草稿和已保存的翻译提示词会发送到所选模型。",
    ],
    "zh-Hant": [
      "翻譯",
      "翻譯草稿",
      "目標語言",
      "複製",
      "已複製",
      "插入輸入欄",
      "草稿已變更，請重新開啟翻譯視窗。",
      "翻譯失敗，請再試一次。",
      "關閉",
      "開啟翻譯設定",
      "翻譯中…",
      "文字太長。",
      "複製失敗，請選取文字後複製。",
      "發布前請檢查輸入欄。",
      "按下翻譯後，草稿和已儲存的翻譯提示詞會傳送至所選模型。",
    ],
    "pt": [
      "Traduzir",
      "Traduzir rascunho",
      "Idioma de destino",
      "Copiar",
      "Copiado",
      "Inserir no editor",
      "O rascunho mudou. Abra o tradutor novamente.",
      "Não foi possível traduzir. Tente novamente.",
      "Fechar",
      "Abrir configurações de tradução",
      "Traduzindo…",
      "O texto é muito longo.",
      "Não foi possível copiar. Selecione o texto para copiá-lo.",
      "Confira o editor antes de publicar.",
      "Ao tocar em Traduzir, o rascunho e as instruções de tradução salvas são enviados ao modelo escolhido.",
    ],
    "fr": [
      "Traduire",
      "Traduire le brouillon",
      "Langue cible",
      "Copier",
      "Copié",
      "Insérer dans l’éditeur",
      "Le brouillon a changé. Rouvrez le traducteur.",
      "Échec de la traduction. Réessayez.",
      "Fermer",
      "Ouvrir les paramètres de traduction",
      "Traduction en cours…",
      "Le texte est trop long.",
      "Échec de la copie. Sélectionnez le texte pour le copier.",
      "Vérifiez le texte dans l’éditeur avant de publier.",
      "Traduire envoie le brouillon et les consignes de traduction enregistrées au modèle choisi.",
    ],
    "de": [
      "Übersetzen",
      "Entwurf übersetzen",
      "Zielsprache",
      "Kopieren",
      "Kopiert",
      "Ins Eingabefeld einfügen",
      "Der Entwurf hat sich geändert. Öffne die Übersetzung erneut.",
      "Übersetzung fehlgeschlagen. Versuche es erneut.",
      "Schließen",
      "Übersetzungseinstellungen öffnen",
      "Übersetzung läuft…",
      "Der Text ist zu lang.",
      "Kopieren fehlgeschlagen. Markiere den Text, um ihn zu kopieren.",
      "Prüfe das Eingabefeld vor dem Absenden.",
      "„Übersetzen“ sendet den Entwurf und gespeicherte Übersetzungsvorgaben an das gewählte Modell.",
    ],
    "it": [
      "Traduci",
      "Traduci bozza",
      "Lingua di destinazione",
      "Copia",
      "Copiato",
      "Inserisci nell’editor",
      "La bozza è cambiata. Riapri il traduttore.",
      "Traduzione non riuscita. Riprova.",
      "Chiudi",
      "Apri le impostazioni di traduzione",
      "Traduzione in corso…",
      "Il testo è troppo lungo.",
      "Copia non riuscita. Seleziona il testo per copiarlo.",
      "Controlla l’editor prima di pubblicare.",
      "Con Traduci, la bozza e le istruzioni di traduzione salvate vengono inviate al modello scelto.",
    ],
    "ru": [
      "Перевести",
      "Перевести черновик",
      "Язык перевода",
      "Копировать",
      "Скопировано",
      "Вставить в поле ввода",
      "Черновик изменился. Откройте переводчик снова.",
      "Не удалось перевести. Попробуйте ещё раз.",
      "Закрыть",
      "Открыть настройки перевода",
      "Переводим…",
      "Текст слишком длинный.",
      "Не удалось скопировать. Выделите текст, чтобы скопировать его.",
      "Проверьте текст в поле ввода перед отправкой.",
      "Кнопка «Перевести» отправляет выбранной модели черновик и сохранённые инструкции по переводу.",
    ],
    "hi": [
      "अनुवाद करें",
      "ड्राफ़्ट का अनुवाद",
      "अनुवाद की भाषा",
      "कॉपी करें",
      "कॉपी हो गया",
      "लिखने के बॉक्स में डालें",
      "ड्राफ़्ट बदल गया। अनुवाद विंडो फिर से खोलें।",
      "अनुवाद नहीं हो सका। फिर कोशिश करें।",
      "बंद करें",
      "अनुवाद की सेटिंग खोलें",
      "अनुवाद हो रहा है…",
      "टेक्स्ट बहुत लंबा है।",
      "कॉपी नहीं हुआ। टेक्स्ट चुनकर कॉपी करें।",
      "पोस्ट करने से पहले लिखने का बॉक्स जाँचें।",
      "अनुवाद दबाने पर चुने हुए मॉडल को ड्राफ़्ट और सहेजे गए अनुवाद निर्देश भेजे जाते हैं।",
    ],
    "id": [
      "Terjemahkan",
      "Terjemahkan draf",
      "Bahasa tujuan",
      "Salin",
      "Disalin",
      "Masukkan ke editor",
      "Draf berubah. Buka kembali penerjemah.",
      "Terjemahan gagal. Coba lagi.",
      "Tutup",
      "Buka setelan terjemahan",
      "Menerjemahkan…",
      "Teks terlalu panjang.",
      "Gagal menyalin. Pilih teks untuk menyalinnya.",
      "Periksa editor sebelum memposting.",
      "Tombol Terjemahkan mengirim draf dan petunjuk terjemahan yang tersimpan ke model yang dipilih.",
    ],
    "vi": [
      "Dịch",
      "Dịch bản nháp",
      "Ngôn ngữ đích",
      "Sao chép",
      "Đã sao chép",
      "Chèn vào ô soạn thảo",
      "Bản nháp đã thay đổi. Hãy mở lại cửa sổ dịch.",
      "Không dịch được. Hãy thử lại.",
      "Đóng",
      "Mở cài đặt dịch",
      "Đang dịch…",
      "Văn bản quá dài.",
      "Không sao chép được. Hãy chọn văn bản để sao chép.",
      "Kiểm tra ô soạn thảo trước khi đăng.",
      "Khi bạn nhấn Dịch, bản nháp và hướng dẫn dịch đã lưu được gửi đến mô hình đã chọn.",
    ],
    "th": [
      "แปล",
      "แปลฉบับร่าง",
      "ภาษาปลายทาง",
      "คัดลอก",
      "คัดลอกแล้ว",
      "แทรกในช่องพิมพ์",
      "ฉบับร่างเปลี่ยนไปแล้ว ให้เปิดหน้าต่างแปลอีกครั้ง",
      "แปลไม่สำเร็จ ลองอีกครั้ง",
      "ปิด",
      "เปิดการตั้งค่าการแปล",
      "กำลังแปล…",
      "ข้อความยาวเกินไป",
      "คัดลอกไม่สำเร็จ ให้เลือกข้อความเพื่อคัดลอก",
      "ตรวจข้อความในช่องพิมพ์ก่อนโพสต์",
      "เมื่อกดแปล ระบบจะส่งฉบับร่างและคำสั่งการแปลที่บันทึกไว้ไปยังโมเดลที่เลือก",
    ],
    "ar": [
      "ترجمة",
      "ترجمة المسودة",
      "اللغة المستهدفة",
      "نسخ",
      "تم النسخ",
      "إدراج في المحرر",
      "تغيّرت المسودة. افتح نافذة الترجمة مجددًا.",
      "فشلت الترجمة. حاول مجددًا.",
      "إغلاق",
      "فتح إعدادات الترجمة",
      "جارٍ الترجمة…",
      "النص طويل جدًا.",
      "تعذّر النسخ. حدّد النص لنسخه.",
      "راجع المحرر قبل النشر.",
      "عند الضغط على «ترجمة»، تُرسل المسودة وتعليمات الترجمة المحفوظة إلى النموذج المختار.",
    ],
    "tr": [
      "Çevir",
      "Taslağı çevir",
      "Hedef dil",
      "Kopyala",
      "Kopyalandı",
      "Yazma alanına ekle",
      "Taslak değişti. Çeviri penceresini yeniden açın.",
      "Çeviri başarısız oldu. Tekrar deneyin.",
      "Kapat",
      "Çeviri ayarlarını aç",
      "Çevriliyor…",
      "Metin çok uzun.",
      "Kopyalanamadı. Kopyalamak için metni seçin.",
      "Göndermeden önce yazma alanını kontrol edin.",
      "Çevir’e basınca taslak ve kayıtlı çeviri talimatları seçilen modele gönderilir.",
    ],
  };
  const languages = {ko:'한국어', en:'English', ja:'日本語', 'zh-Hans':'简体中文', 'zh-Hant':'繁體中文',
    es:'Español', pt:'Português', fr:'Français', de:'Deutsch', it:'Italiano', ru:'Русский',
    tr:'Türkçe', ar:'العربية', hi:'हिन्दी', id:'Bahasa Indonesia', vi:'Tiếng Việt', th:'ไทย'};
  const boxes = [
    'ytd-commentbox','ytm-commentbox','ytd-comment-simplebox-renderer','ytm-comment-simplebox-renderer',
    'ytd-comment-replybox-renderer','ytm-comment-replybox-renderer','ytm-comment-section-renderer',
    'ytm-commentbox-renderer','ytm-commentbox-dialog','ytm-comment-dialog','ytm-comment-reply-dialog',
    'ytm-comment-thread-renderer','yt-comment-view-model','ytd-comments','ytm-comments-entry-point-header-renderer',
    '#commentbox','#comment-dialog','#comment-input','.commentbox','.commentbox-input','.comment-textarea',
    'yt-live-chat-message-input-renderer','yt-live-chat-text-input-field-renderer','ytm-live-chat-message-input-renderer'
  ].join(',');
  const chatFrame = 'ytd-live-chat-frame iframe,#chat-container iframe,iframe#chatframe';
  const attached = new WeakSet();
  let lastLanguage;
  const style = [
    ':host{all:initial!important;position:fixed!important;z-index:2147483646!important;display:block!important;inset:auto!important;top:var(--tl-y)!important;left:var(--tl-x)!important;color-scheme:light dark;font:14px/1.45 system-ui,sans-serif!important}',
    '*{box-sizing:border-box}button,select{border:0;border-radius:12px;font:inherit;font-weight:600;line-height:1.25;cursor:pointer;background:var(--surface);color:inherit;padding:10px 12px;min-height:36px;overflow-wrap:anywhere}',
    'button:disabled{cursor:default;opacity:.6}button:hover:not(:disabled){filter:brightness(1.1)}button:focus-visible,select:focus-visible{outline:2px solid #f53a66;outline-offset:2px}',
    'main{--bg:#fff;--surface:#f1f2f5;--muted:#5b5f69;color:#18191e;direction:inherit}main.dark{--bg:#202127;--surface:#34363f;--muted:#c1c3cc;color:#fafafa;color-scheme:dark}',
    '.pill,.panel{border:1px solid #9195a444;box-shadow:0 3px 16px #0003;background:var(--bg)}.pill{display:flex;align-items:center;gap:6px;border-radius:22px;padding:6px 12px;min-height:34px;font-size:13px}.pill b{color:#e62f5c;font-size:16px}.dark .pill b{color:#ff769a}',
    '.panel{padding:14px;border-radius:18px;overflow:auto;overscroll-behavior:contain;width:340px;scrollbar-width:thin}',
    'header,.row{display:flex;align-items:center;gap:8px}header{justify-content:space-between;font-size:16px;font-weight:700}header button{padding:3px;min-width:32px;min-height:32px;font-size:21px;border-radius:50%}',
    '.row{margin-top:10px}.row button{max-width:65%}.primary{background:#c31849;color:white}.dark .primary{background:#fa668a;color:#270310}',
    '.row .language{display:flex;align-items:center;justify-content:space-between;text-align:start;gap:8px;min-width:0;max-width:none;flex:1;font-weight:500;min-height:44px}.language:after{content:"";width:7px;height:7px;flex:none;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg) translateY(-2px)}.language[aria-expanded=true]:after{transform:rotate(225deg) translateY(-2px)}',
    '.languages{margin-top:8px;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:thin;border-radius:12px;background:var(--surface);padding:3px}.languages button{display:flex;align-items:center;justify-content:space-between;width:100%;min-height:44px;text-align:start;font-weight:500}.languages [aria-pressed=true]{background:var(--bg);font-weight:700}.languages [aria-pressed=true]:after{content:"✓";color:#ee4776}.panel [hidden]{display:none!important}',
    'small{display:block;margin-top:8px;color:var(--muted);font-size:12px}output{display:block;font-size:15px;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;margin-top:12px;max-height:12em;overflow:auto}output:empty,small:empty,.row:empty{display:none}'
  ].join('\n');

  const read = el => (el.tagName === 'TEXTAREA' ? el.value : el.innerText).replace(/\r\n?/g,'\n');
  function replace(el, original, value) {
    const doc = el.ownerDocument, win = doc.defaultView;
    el.focus({preventScroll:true});
    if (doc.activeElement !== el || read(el) !== original || !el.isConnected) return false;
    if (el.tagName === 'TEXTAREA') {
      const setter = Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype,'value').set;
      setter.call(el,value);
      el.dispatchEvent(new win.Event('input',{bubbles:true}));
    } else {
      // Do not flatten mention chips, custom emoji or embedded attachments.
      if (el.querySelector('img,a,[contenteditable=false],[role=img]')) return false;
      const selection = doc.getSelection();
      if (!selection) return false;
      selection.selectAllChildren(el);
      if (!doc.execCommand('insertText',false,value)) {
        if (selection.rangeCount) selection.collapseToEnd();
        return false;
      }
    }
    return read(el).trim() === value.trim();
  }

  function attach(doc) {
    if (!doc || attached.has(doc)) return;
    attached.add(doc);
    const win = doc.defaultView;
    let ui, composing;
    const context = () => {
      const here = doc.location;
      const route = config().context;
      if (!route || /^\/(?:login|signin|accounts|consent|logout)/.test(here.pathname) || (doc !== document && (!win.frameElement?.isConnected ||
          here.origin !== location.origin || !/^\/live_chat\/?$/.test(here.pathname)))) return '';
      return route + '\n' + here.pathname + here.search;
    };
    const eligible = el => el && el.nodeType === 1 && el.isConnected &&
      (el.tagName === 'TEXTAREA' || el.isContentEditable) && el.closest(boxes) &&
      !el.matches(':disabled,[readonly]') && !el.closest('[hidden],[inert],[aria-disabled=true],[aria-hidden=true]');
    const valid = state => ui === state && state.host.isConnected && eligible(state.editor) &&
      state.route === context() && !doc.hidden;
    function close() {
      if (!ui) return;
      const old = ui;
      ui = null;
      win.clearInterval(old.timer);
      win.cancelAnimationFrame(old.frame);
      old.host.remove();
    }
    function position() {
      const state = ui;
      if (!state) return;
      state.frame = 0;
      if (!valid(state)) return close();
      const {host,editor,panel} = state, box = editor.getBoundingClientRect();
      const view = win.visualViewport;
      const left = view?.offsetLeft || 0, top = view?.offsetTop || 0;
      const width = view?.width || win.innerWidth, height = view?.height || win.innerHeight;
      if (!box.width || !box.height || box.right <= left || box.left >= left+width ||
          box.bottom <= top || box.top >= top+height || win.getComputedStyle(editor).visibility !== 'visible') return close();
      if (panel) {
        panel.style.maxWidth = Math.max(0,width-16)+'px';
        panel.style.maxHeight = Math.max(0,height-16)+'px';
        if (state.menu) state.menu.style.maxHeight = Math.min(240,Math.max(88,height-152))+'px';
      }
      const {width:w,height:h} = host.getBoundingClientRect();
      const x = Math.max(left+8,Math.min(box.right-w,left+width-w-8));
      const above = box.top-h-6;
      const fitsBelow = box.bottom+6+h <= top+height-8;
      const y = Math.max(top+8,Math.min(above >= top+6 || !fitsBelow ? above : box.bottom+6,top+height-h-8));
      host.style.setProperty('--tl-x',Math.round(x)+'px');
      host.style.setProperty('--tl-y',Math.round(y)+'px');
    }
    const move = () => { if (ui && !ui.frame) ui.frame = win.requestAnimationFrame(position); };
    function show(editor) {
      if (!eligible(editor) || !context()) return close();
      if (!read(editor).trim()) {
        if (composing === editor && ui?.editor === editor && !ui.panel) return move();
        return close();
      }
      if (ui?.editor === editor && valid(ui) && !ui.panel) return move();
      close();
      const {lang,target} = config();
      const [label,title,choose,copy,copied,insert,changed,failed,dismiss,setup,busy,tooLong,copyFailed,verify,notice] =
        draftStrings[lang] || draftStrings.en;
      const node = (tag,text,cls) => {
        const el = doc.createElement(tag);
        if (text) el.textContent = text;
        if (cls) el.className = cls;
        return el;
      };
      const button = (text,action,cls) => {
        const b = node('button',text,cls);
        b.type = 'button';
        b.addEventListener('mousedown',e=>{if(composing !== editor)e.preventDefault();});
        b.addEventListener('click', e=>{
          e.stopPropagation();
          if (e.isTrusted && !b.disabled && b.isConnected && valid(state)) action();
        });
        return b;
      };
      const host = node('div');
      host.setAttribute('translate','no');
      host.setAttribute('data-tubelens-draft','');
      const shadow = host.attachShadow({mode:'closed'});
      const main = node('main');
      main.dir = lang === 'ar' ? 'rtl' : 'ltr';
      main.lang = lang || 'en';
      main.classList.toggle('dark',doc.documentElement.hasAttribute('dark') ||
        doc.documentElement.getAttribute('theme') === 'dark' || win.matchMedia('(prefers-color-scheme: dark)').matches);
      shadow.append(node('style',style),main);
      const state = ui = {editor,host,route:context()};
      const pill = button(label,open,'pill');
      const icon = node('b','文');
      icon.setAttribute('aria-hidden','true');
      pill.prepend(icon);
      pill.setAttribute('aria-label',title);
      main.append(pill);
      (editor.closest('dialog[open]') || doc.body).append(host);
      state.timer = win.setInterval(move,450);
      position();

      function open() {
        const original = read(editor);
        if (!original.trim()) return close();
        const panel = state.panel = node('section',null,'panel');
        panel.setAttribute('role','dialog');
        panel.setAttribute('aria-label',title);
        const header = node('header',title);
        const exit = button('×',close);
        exit.setAttribute('aria-label',dismiss);
        header.append(exit);
        panel.append(header);
        main.replaceChildren(panel);
        const cfg = config();
        if (!cfg.ready) {
          const row = node('div',null,'row');
          row.append(button(setup,()=>{close();configure();},'primary'));
          panel.append(row);
          return position();
        }
        const limit = cfg.maxLength || 6000;
        if (original.length > limit) {
          panel.append(node('small',tooLong+' ('+original.length+' / '+limit+')'));
          return position();
        }
        const controls = node('div',null,'row');
        const select = button('',()=>expand(menu.hidden),'language');
        const menu = state.menu = node('div',null,'languages');
        menu.id = 'draft-languages';
        menu.hidden = true;
        menu.setAttribute('role','group');
        menu.setAttribute('aria-label',choose);
        select.setAttribute('aria-controls',menu.id);
        select.setAttribute('aria-expanded','false');
        let names;
        try { names = new Intl.DisplayNames([lang],{type:'language'}); } catch {}
        for (const [code,name] of Object.entries(languages)) {
          const option = button(names?.of(code) || name,()=>{
            if (menu.hidden || select.disabled) return;
            if (code !== select.value) reset();
            lastLanguage = code;
            setLanguage(code);
            expand(false);
          });
          option.dataset.language = code;
          menu.append(option);
        }
        function setLanguage(code) {
          select.value = code;
          for (const option of menu.children) {
            const active = option.dataset.language === code;
            option.setAttribute('aria-pressed',String(active));
            if (active) {
              select.textContent = option.textContent;
              select.setAttribute('aria-label',choose+' · '+option.textContent);
            }
          }
        }
        setLanguage(lastLanguage || (target === 'ko' && /\p{Script=Hangul}/u.test(original) ? 'en' :
          target === 'en' && /^[\p{Script=Latin}\p{P}\p{Z}\d\s]+$/u.test(original) ? 'ja' :
          Object.hasOwn(languages,target) ? target : 'en'));
        const status = node('small',notice);
        status.setAttribute('role','status');
        const result = node('output');
        result.dir = 'auto';
        const actions = node('div',null,'row');
        const reset = () => {result.replaceChildren();actions.replaceChildren();status.textContent=notice;move();};
        function expand(open) {
          select.setAttribute('aria-expanded',String(open));
          menu.hidden = !open;
          run.disabled = open;
          status.hidden = result.hidden = actions.hidden = open;
          position();
          if (open) {
            const active = menu.querySelector('[aria-pressed=true]');
            menu.scrollTop += active.getBoundingClientRect().top-menu.getBoundingClientRect().top
              -(menu.clientHeight-active.clientHeight)/2;
          }
        }
        const run = button(label,async()=>{
          reset();
          const language = select.value;
          if (!Object.hasOwn(languages,language) || read(editor)!==original) {
            status.textContent=changed;
            return;
          }
          lastLanguage = language;
          run.disabled = select.disabled = true;
          status.textContent = busy;
          try {
            const value = await translate(original,language);
            if (!valid(state) || language !== select.value) return;
            if (original !== read(editor)) {status.textContent=changed;return;}
            if (typeof value !== 'string' || !value.trim()) throw Error();
            result.textContent = value;
            result.lang = language;
            status.textContent = '';
            const copyButton = button(copy,async()=>{
              try {
                await win.navigator.clipboard.writeText(value);
                copyButton.textContent = copied;
              } catch {status.textContent = copyFailed;}
              move();
            });
            const apply = button(insert,()=>{
              if (read(editor) !== original) {status.textContent=changed;return;}
              try {
                state.inserting = true;
                if (replace(editor,original,value)) return close();
              } catch {} finally {state.inserting = false;}
              status.textContent = verify;
              apply.disabled = true;
              move();
            },'primary');
            if (editor.maxLength >= 0 && value.length > editor.maxLength) {
              apply.disabled = true;
              status.textContent = tooLong+' ('+value.length+' / '+editor.maxLength+')';
            }
            actions.append(copyButton,apply);
          } catch (error) {
            if (ui === state) status.textContent = errorLabel?.(error?.message,error?.retryAfterMs) || failed;
          }
          finally {run.disabled = select.disabled = false;move();}
        },'primary');
        controls.append(select,run);
        panel.append(controls,menu,status,result,actions);
        position();
      }
    }
    function inspect(event) {
      if (ui?.inserting || event.target === ui?.host) return;
      if (event.type === 'focusin' && event.target !== ui?.editor) {
        composing = null;
        close();
      }
      if (eligible(event.target)) show(event.target);
    }
    doc.addEventListener('focusin',inspect,true);
    doc.addEventListener('input',e=>{if(e.isTrusted)inspect(e);},true);
    // Korean IMEs start a new composition for each syllable. Keep the pill
    // mounted across those boundaries, including transient empty edits.
    doc.addEventListener('compositionstart',e=>{
      if (e.isTrusted && eligible(e.target)) composing = e.target;
    },true);
    doc.addEventListener('compositionend',e=>{
      const editor = e.target;
      if (editor !== composing) return;
      composing = null;
      win.requestAnimationFrame(()=>{
        if (ui?.editor === editor && !ui.panel && doc.activeElement === editor) show(editor);
      });
    },true);
    doc.addEventListener('pointerdown',e=>{
      if (ui && e.target !== ui.host && !ui.editor.contains(e.target)) close();
    },true);
    doc.addEventListener('keydown',e=>{if (ui && e.key === 'Escape') close();},true);
    doc.addEventListener('scroll',move,{passive:true,capture:true});
    win.addEventListener('resize',move);
    win.visualViewport?.addEventListener('resize',move);
    win.visualViewport?.addEventListener('scroll',move);
    win.addEventListener('pagehide',close);
    doc.addEventListener('yt-navigate-start',close);
    doc.addEventListener('visibilitychange',()=>{if(doc.hidden)close();});
    if (eligible(doc.activeElement)) show(doc.activeElement);
  }

  attach(document);
  if (android) {
    const connect = frame => {
      try {
        const doc = frame.contentDocument;
        if (doc?.location.origin === location.origin && /^\/live_chat\/?$/.test(doc.location.pathname)) attach(doc);
      } catch {}
    };
    document.addEventListener('load',e=>{if(e.target.matches?.(chatFrame))connect(e.target);},true);
    document.querySelectorAll(chatFrame).forEach(connect);
  }
}


function tubeLensProtectionLabel(lang,note){
  const groups=[['refused'],['safety','policy'],['paused'],['emergency'],['protection_unavailable'],
    ['quota_exhausted'],['signed_out'],['blocked'],['caution']];
  const messages={
    en:[
      'The AI model declined this item. It will not be retried automatically.',
      'The AI provider blocked this content. Further sends of this item have stopped.',
      'Automatic translation is paused. Review account protection in settings before resuming.',
      'The provider reported a policy or account restriction. Requests for this account have stopped. Check the provider’s official guidance.',
      'Account protection is unavailable. Check translation settings.',
      'The account’s usage allowance is exhausted. Check usage with the provider.',
      'Check your sign-in or API key in translation settings.',
      'This item was previously skipped and will not be resent automatically.',
      'Several translation requests were declined. Review the account and translation settings.',
    ],
    ko:[
      'AI 모델이 번역을 거부했어요. 이 항목은 자동으로 다시 시도하지 않아요.',
      'AI 제공업체가 콘텐츠를 차단했어요. 이 항목의 추가 전송을 중단했어요.',
      '자동 번역을 일시 중단했어요. 재개하기 전에 설정에서 계정 보호 상태를 확인해 주세요.',
      '제공업체가 정책 또는 계정 관련 제한을 알렸어요. 이 계정의 요청을 중단했어요. 제공업체의 공식 안내를 확인해 주세요.',
      '계정 보호 기능을 사용할 수 없어요. 번역 설정을 확인해 주세요.',
      '계정 사용량 한도에 도달했어요. 제공업체에서 사용량을 확인해 주세요.',
      '번역 설정에서 로그인 상태나 API 키를 확인해 주세요.',
      '이전에 건너뛴 항목이에요. 자동으로 다시 보내지 않아요.',
      '여러 번역 요청이 거부됐어요. 계정 상태와 번역 설정을 확인해 주세요.',
    ],
    ja:[
      'AIモデルが翻訳を拒否しました。この項目は自動で再試行されません。',
      'AIプロバイダーがコンテンツをブロックしました。この項目の追加送信を停止しました。',
      '自動翻訳を一時停止しました。再開する前に設定でアカウント保護を確認してください。',
      'プロバイダーからポリシーまたはアカウントの制限が通知されました。このアカウントのリクエストを停止しました。公式案内を確認してください。',
      'アカウント保護を利用できません。翻訳設定を確認してください。',
      'アカウントの使用量上限に達しました。プロバイダーで使用量を確認してください。',
      '翻訳設定でログイン状態またはAPIキーを確認してください。',
      '以前にスキップされた項目です。自動で再送信されません。',
      '複数の翻訳が拒否されました。アカウントと翻訳設定を確認してください。',
    ],
  };
  return (messages[lang]||messages.en)[groups.findIndex(codes=>codes.includes(note))];
}
