// SPDX-License-Identifier: GPL-3.0-only
'use strict';

(() => {
  const LANGUAGES = new Set(['ko', 'en', 'ja', 'es', 'zh-Hans', 'zh-Hant', 'pt', 'fr', 'de', 'it', 'ru', 'hi', 'id', 'vi', 'th', 'ar', 'tr']);
  const HOSTS = new Set(['www.youtube.com', 'm.youtube.com']);
  const MAX_TEXT = 6000;
  const MAX_LINES = 12;
  const normalize = text => typeof text === 'string' ? text.normalize('NFC').replace(/[\u200b\ufeff]/g, '').replace(/\s+/g, ' ').trim() : '';
  function language(tag) {
    try {
      const locale = new Intl.Locale(tag.replace(/_/g, '-'));
      if (locale.language !== 'zh') return locale.language;
      if (!locale.region && !locale.script) return 'zh';
      return 'zh-' + locale.maximize().script;
    } catch { return ''; }
  }
  function rank(lang, priority = [], auto = false) {
    const order = priority.length ? priority : ['ko', 'ja', 'en'];
    const i = order.indexOf(language(lang));
    return (auto ? order.length + 1 : 0) + (i < 0 ? order.length : i);
  }

  function settings(value) {
    return {
      enabled: value?.enabled === true,
      captions: value?.captions !== false,
      captionPriority: Array.isArray(value?.captionPriority) ?
        [...new Set(value.captionPriority.filter(code => LANGUAGES.has(code)))] : [],
      allowAutoCaptions: value?.allowAutoCaptions === true,
      preferCreatorCaptions: value?.preferCreatorCaptions !== false,
      delayVideo: value?.delayVideo === true,
      delayChat: value?.delayChat === true && value?.delayVideo === true,
      comments: value?.comments === true,
      commentAhead: value?.commentAhead === true,
      chat: value?.chat === true,
      dual: value?.dual !== false,
      displayOrder: value?.displayOrder === 'original-first' ? 'original-first' : 'translation-first',
      target: LANGUAGES.has(value?.target) ? value.target : 'ko',
      model: value?.rolePlan ? 'by-role' : typeof value?.model === 'string' ? value.model : '',
      roleRevision: value?.roleRevision || 0,
      roles: value?.rolePlan?.roles,
      speech: value?.rolePlan?.roles?.speech,
      textRoute: value?.rolePlan?.roles?.caption,
      voiceMode: value?.rolePlan?.mode,
      modelBlocked: !value?.rolePlan && !!value?.model && Array.isArray(value.blockedModels) && value.blockedModels.includes(value.model),
      autoStop: !value?.rolePlan && Object.hasOwn(value?.autoFailures || {}, value?.model) ? value.autoFailures[value.model]?.reason || '' : '',
      provider: typeof value?.provider === 'string' ? value.provider : 'chatgpt',
      binding: Number.isSafeInteger(value?.binding) ? value.binding : 0,
      consent: value?.consent === true&&(value.consentProvider===(value.provider??'chatgpt')||
        (!value.consentProvider&&!value.binding&&['chatgpt','api'].includes(value.provider??'chatgpt'))),
    };
  }

  function page(url) {
    if (url.protocol !== 'https:' || !HOSTS.has(url.hostname) || url.port) return {};
    if (/^\/live_chat(?:_replay)?\/?$/.test(url.pathname)) return {chat: true};
    const id = url.pathname === '/watch' ? url.searchParams.get('v') :
      url.pathname.match(/^\/(?:shorts|live)\/([\w-]+)(?:\/|$)/)?.[1];
    return id && /^[\w-]{1,32}$/.test(id) ? {id} : {};
  }

  function uniqueBatch(values) {
    const batch = new Set();
    let total = 0;
    for (const value of values) {
      if (typeof value !== 'string' || !value || batch.has(value) || value.length > MAX_TEXT || total + value.length > MAX_TEXT) continue;
      batch.add(value);
      total += value.length;
      if (batch.size === MAX_LINES) break;
    }
    return [...batch];
  }

  const reader = typeof module !== 'undefined' && module.exports ? require('./track.js') : TubeLensTrack;
  // Segmented responses can accumulate more text than any single response.
  function fitCaptionRows(rows, now) {
    let textLength = 0;
    for (const row of rows) textLength += row.value.length;
    if (rows.length <= reader.MAX_ROWS && textLength <= reader.MAX_TRACK_BYTES) return rows;

    let first = reader.cueLowerBound(rows, now);
    let last = first;
    textLength = 0;
    while (last - first < reader.MAX_ROWS && (first > 0 || last < rows.length)) {
      const before = rows[first - 1];
      const after = rows[last];
      const takeBefore = before && (!after || Math.max(0, now - before.end) <= after.start - now);
      const value = takeBefore ? before.value : after.value;
      if (textLength + value.length > reader.MAX_TRACK_BYTES) break;
      textLength += value.length;
      if (takeBefore) first--;
      else last++;
    }
    return rows.slice(first, last);
  }

  function decodeTrack(raw) {
    const rows = [];
    for (const {start, end, source} of reader.decodeTrack(raw)) {
      if (start > 7 * 86400 || end - start > reader.MAX_CUE_DURATION || source.length > 1000) continue;
      rows.push({start, end, value: source});
    }
    return rows;
  }

  function parseCapture(detail, id) {
    if (!id || typeof detail !== 'string' || detail.length > reader.MAX_TRACK_BYTES * 2 + 4096) return;
    try {
      const track = JSON.parse(detail);
      if (track?.id !== id || typeof track.lang !== 'string' ||
          !/^[a-z]{2,3}(?:-[a-z0-9]{1,8}){0,3}$/i.test(track.lang)) return;
      const rows = decodeTrack(track.body);
      if (rows.length) return {id, lang: track.lang, auto: track.auto === true, rows,
        ...(track.trackId ? {trackId: captionTrackId(track.trackId)} : {})};
    } catch {}
  }
  const captionTrackId = value => typeof value === 'string' && value.length <= 2400 ? value : '';

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {decodeTrack, page, parseCapture, rank, settings, uniqueBatch, language};
    return;
  }

  const extension = globalThis.browser ?? globalThis.chrome;
  // A tab can outlive an extension reload. Stop that entire document once,
  // including work queued before the runtime became inaccessible.
  const lifetime = new AbortController();
  const {signal} = lifetime;
  let runtimeId;
  try { runtimeId = extension.runtime.id; } catch { return; }
  function contextAlive() {
    if (signal.aborted) return false;
    try {
      if (extension.runtime && extension.runtime.id === runtimeId) return true;
    } catch { /* Access to runtime.id itself can throw after a reload. */ }
    lifetime.abort();
    return false;
  }
  async function sendToHost(message) {
    if (contextAlive()) {
      try {
        const result = await extension.runtime.sendMessage(message);
        if (contextAlive()) return result;
      } catch (error) {
        if (contextAlive() && !/extension context invalidated/i.test(error?.message)) throw error;
        lifetime.abort();
      }
    }
    return {ok:false,error:'disabled'};
  }
  // UI locale start
  function clientLanguage(supported) {
    for (const language of [...(navigator.languages || []), navigator.language, 'en']) {
      try {
        const loc = new Intl.Locale(language);
        const code = loc.language === 'zh' ? 'zh-' + loc.maximize().script : loc.language;
        if (Object.hasOwn(supported, code)) return code;
      } catch {}
    }
    return 'en';
  }
  const apiErrors = {
    "en": ["The selected model rejected the request. Choose another model, or run the connection test in settings.", "Automatic translation paused after 3 failed requests. Run the connection test, translate a title, or choose another model.", "The saved Gemini model is unavailable for translation. Choose a text model."],
    "ko": ["선택한 모델이 요청을 거절했어요. 설정에서 다른 모델을 고르거나 연결을 테스트해 주세요.", "요청이 3회 실패해 자동 번역을 멈췄어요. 연결을 테스트하거나, 제목을 번역하거나, 다른 모델을 선택해 주세요.", "저장된 Gemini 모델은 번역에 사용할 수 없어요. 텍스트 모델을 선택해 주세요."],
    "ja": ["選んだモデルがリクエストを拒否しました。設定で別のモデルを選ぶか、接続をテストしてください。", "リクエストが3回失敗したため、自動翻訳を一時停止しました。接続をテストするか、タイトルを翻訳するか、別のモデルを選んでください。", "保存済みの Gemini モデルは翻訳に使えません。テキストモデルを選んでください。"],
    "zh-Hans": ["所选模型拒绝了请求。请在设置中选择其他模型或测试连接。", "请求失败 3 次，已暂停自动翻译。请测试连接、翻译标题或选择其他模型。", "已保存的 Gemini 模型无法用于翻译。请选择文本模型。"],
    "zh-Hant": ["選取的模型拒絕了要求。請在設定中選擇其他模型或測試連線。", "要求失敗 3 次，已暫停自動翻譯。請測試連線、翻譯標題或選擇其他模型。", "已儲存的 Gemini 模型無法用於翻譯。請選擇文字模型。"],
    "es": ["El modelo rechazó la solicitud. Elige otro modelo o prueba la conexión en los ajustes.", "La traducción automática se pausó tras 3 solicitudes fallidas. Prueba la conexión, traduce un título o elige otro modelo.", "El modelo de Gemini guardado no admite traducciones. Elige un modelo de texto."],
    "pt": ["O modelo rejeitou a solicitação. Escolha outro modelo ou teste a conexão nas configurações.", "A tradução automática foi pausada após 3 falhas. Teste a conexão, traduza um título ou escolha outro modelo.", "O modelo do Gemini salvo não pode traduzir. Escolha um modelo de texto."],
    "fr": ["Le modèle a rejeté la requête. Choisissez un autre modèle ou testez la connexion dans les réglages.", "La traduction automatique est suspendue après 3 échecs. Testez la connexion, traduisez un titre ou choisissez un autre modèle.", "Le modèle Gemini enregistré ne peut pas traduire. Choisissez un modèle de texte."],
    "de": ["Das Modell hat die Anfrage abgelehnt. Wähle ein anderes Modell oder teste die Verbindung in den Einstellungen.", "Die automatische Übersetzung wurde nach 3 fehlgeschlagenen Anfragen pausiert. Teste die Verbindung, übersetze einen Titel oder wähle ein anderes Modell.", "Das gespeicherte Gemini-Modell kann nicht übersetzen. Wähle ein Textmodell."],
    "it": ["Il modello ha rifiutato la richiesta. Scegli un altro modello o verifica la connessione nelle impostazioni.", "Traduzione automatica in pausa dopo 3 richieste fallite. Verifica la connessione, traduci un titolo o scegli un altro modello.", "Il modello Gemini salvato non supporta la traduzione. Scegli un modello di testo."],
    "ru": ["Модель отклонила запрос. Выберите другую модель или проверьте подключение в настройках.", "Автоперевод приостановлен после 3 ошибок. Проверьте подключение, переведите заголовок или выберите другую модель.", "Сохранённая модель Gemini недоступна для перевода. Выберите текстовую модель."],
    "tr": ["Model isteği reddetti. Ayarlarda başka bir model seçin veya bağlantıyı test edin.", "Otomatik çeviri 3 başarısız istekten sonra duraklatıldı. Bağlantıyı test edin, bir başlığı çevirin veya başka bir model seçin.", "Kayıtlı Gemini modeli çeviri yapamıyor. Bir metin modeli seçin."],
    "ar": ["رفض النموذج الطلب. اختر نموذجًا آخر أو اختبر الاتصال من الإعدادات.", "توقفت الترجمة التلقائية بعد فشل 3 طلبات. اختبر الاتصال أو ترجم عنوانًا أو اختر نموذجًا آخر.", "نموذج Gemini المحفوظ غير متاح للترجمة. اختر نموذجًا نصيًا."],
    "hi": ["मॉडल ने अनुरोध अस्वीकार कर दिया। सेटिंग में दूसरा मॉडल चुनें या कनेक्शन जाँचें।", "3 अनुरोध विफल होने पर अपने आप अनुवाद रुक गया। कनेक्शन जाँचें, कोई शीर्षक अनुवाद करें या दूसरा मॉडल चुनें।", "सहेजा गया Gemini मॉडल अनुवाद के लिए उपलब्ध नहीं है। टेक्स्ट मॉडल चुनें।"],
    "id": ["Model menolak permintaan. Pilih model lain atau uji koneksi di pengaturan.", "Terjemahan otomatis dijeda setelah 3 permintaan gagal. Uji koneksi, terjemahkan judul, atau pilih model lain.", "Model Gemini yang tersimpan tidak dapat menerjemahkan. Pilih model teks."],
    "vi": ["Mô hình đã từ chối yêu cầu. Hãy chọn mô hình khác hoặc kiểm tra kết nối trong phần cài đặt.", "Đã tạm dừng dịch tự động sau 3 yêu cầu thất bại. Hãy kiểm tra kết nối, dịch một tiêu đề hoặc chọn mô hình khác.", "Mô hình Gemini đã lưu không thể dịch. Hãy chọn một mô hình văn bản."],
    "th": ["โมเดลปฏิเสธคำขอ เลือกโมเดลอื่นหรือทดสอบการเชื่อมต่อในการตั้งค่า", "หยุดการแปลอัตโนมัติชั่วคราวหลังคำขอล้มเหลว 3 ครั้ง ทดสอบการเชื่อมต่อ แปลชื่อวิดีโอ หรือเลือกโมเดลอื่น", "โมเดล Gemini ที่บันทึกไว้ไม่รองรับการแปล เลือกโมเดลข้อความ"],
  };
  const videoLabels = {"en":{"title":"Translate title","description":"Translate description","original":"Hide translation","pending":"Translating…","retry":"Translation failed. Check the connection in settings.","consent":"Allow translation in the extension settings first.","retryIn":"Try again in %s s.","quota":"Check your usage and rate limits."},"ko":{"title":"제목 번역","description":"설명 번역","original":"번역 닫기","pending":"번역 중…","retry":"번역할 수 없어요. 설정에서 연결 상태를 확인해 주세요.","consent":"확장 프로그램 설정에서 전송에 동의해 주세요.","retryIn":"%s초 후 다시 시도해 주세요.","quota":"사용량과 요청 한도를 확인하세요."},"ja":{"title":"タイトルを翻訳","description":"説明を翻訳","original":"翻訳を閉じる","pending":"翻訳中…","retry":"設定で接続を確認してください。","consent":"拡張機能の設定で送信に同意してください。","retryIn":"%s秒後に再試行してください。","quota":"使用量とリクエスト制限を確認してください。"},"zh-Hans":{"title":"翻译标题","description":"翻译简介","original":"隐藏译文","pending":"翻译中…","retry":"请在设置中检查连接。","consent":"请先在扩展设置中同意发送。","retryIn":"请在%s秒后重试。","quota":"请检查用量和请求限制。"},"zh-Hant":{"title":"翻譯標題","description":"翻譯說明","original":"隱藏譯文","pending":"翻譯中…","retry":"請在設定中檢查連線。","consent":"請先在擴充功能設定中同意傳送。","retryIn":"請在%s秒後重試。","quota":"請檢查用量和請求限制。"},"es":{"title":"Traducir título","description":"Traducir descripción","original":"Ocultar traducción","pending":"Traduciendo…","retry":"Comprueba la conexión en los ajustes.","consent":"Autoriza el envío en los ajustes de la extensión.","retryIn":"Reintenta en %s s.","quota":"Revisa el consumo y los límites."},"pt":{"title":"Traduzir título","description":"Traduzir descrição","original":"Ocultar tradução","pending":"Traduzindo…","retry":"Verifique a conexão nas configurações.","consent":"Autorize o envio nas configurações da extensão.","retryIn":"Tente em %s s.","quota":"Confira o uso e os limites."},"de":{"title":"Titel übersetzen","description":"Beschreibung übersetzen","original":"Übersetzung ausblenden","pending":"Wird übersetzt…","retry":"Prüfe die Verbindung in den Einstellungen.","consent":"Bitte erlaube die Übertragung in der Erweiterung.","retryIn":"In %s s erneut versuchen.","quota":"Nutzung und Limits prüfen."},"fr":{"title":"Traduire le titre","description":"Traduire la description","original":"Masquer la traduction","pending":"Traduction…","retry":"Vérifiez la connexion dans les réglages.","consent":"Autorisez l’envoi dans les réglages de l’extension.","retryIn":"Réessayez dans %s s.","quota":"Vérifiez la consommation et les limites."},"ru":{"title":"Перевести название","description":"Перевести описание","original":"Скрыть перевод","pending":"Перевод…","retry":"Проверьте подключение в настройках.","consent":"Разрешите отправку в настройках расширения.","retryIn":"Повторите через %s с.","quota":"Проверьте расход и лимиты."},"it":{"title":"Traduci titolo","description":"Traduci descrizione","original":"Nascondi traduzione","pending":"Traduzione…","retry":"Verifica la connessione nelle impostazioni.","consent":"Autorizza l’invio nelle impostazioni dell’estensione.","retryIn":"Riprova tra %s s.","quota":"Controlla utilizzo e limiti."},"tr":{"title":"Başlığı çevir","description":"Açıklamayı çevir","original":"Çeviriyi gizle","pending":"Çevriliyor…","retry":"Ayarlardan bağlantıyı kontrol edin.","consent":"Eklenti ayarlarından gönderime izin verin.","retryIn":"%s sn sonra tekrar deneyin.","quota":"Kullanımı ve sınırları kontrol edin."},"ar":{"title":"ترجمة العنوان","description":"ترجمة الوصف","original":"إخفاء الترجمة","pending":"جارٍ الترجمة…","retry":"تحقق من الاتصال في الإعدادات.","consent":"اسمح بالإرسال في إعدادات الإضافة.","retryIn":"حاول بعد %s ثانية.","quota":"تحقق من الاستخدام والحدود."},"vi":{"title":"Dịch tiêu đề","description":"Dịch mô tả","original":"Ẩn bản dịch","pending":"Đang dịch…","retry":"Kiểm tra kết nối trong cài đặt.","consent":"Cho phép gửi trong cài đặt tiện ích.","retryIn":"Thử lại sau %s giây.","quota":"Kiểm tra mức dùng và giới hạn."},"id":{"title":"Terjemahkan judul","description":"Terjemahkan deskripsi","original":"Sembunyikan terjemahan","pending":"Menerjemahkan…","retry":"Periksa koneksi di setelan.","consent":"Izinkan pengiriman di setelan ekstensi.","retryIn":"Coba lagi dalam %s dtk.","quota":"Periksa penggunaan dan batas."},"hi":{"title":"शीर्षक का अनुवाद करें","description":"विवरण का अनुवाद करें","original":"अनुवाद छिपाएँ","pending":"अनुवाद जारी है…","retry":"सेटिंग में कनेक्शन जाँचें।","consent":"एक्सटेंशन सेटिंग में भेजने की अनुमति दें।","retryIn":"%s सेकंड बाद कोशिश करें।","quota":"उपयोग और सीमाएँ जाँचें।"},"th":{"title":"แปลชื่อวิดีโอ","description":"แปลคำอธิบาย","original":"ซ่อนคำแปล","pending":"กำลังแปล…","retry":"ตรวจสอบการเชื่อมต่อในการตั้งค่า","consent":"โปรดอนุญาตให้ส่งข้อความในการตั้งค่าส่วนขยาย","retryIn":"ลองอีกครั้งใน %s วินาที","quota":"ตรวจสอบการใช้งานและขีดจำกัด"}};
  const labels = videoLabels[clientLanguage(videoLabels)];
  const selectors = {
    title: 'ytd-watch-metadata h1, #above-the-fold #title h1, ytd-video-primary-info-renderer h1, yt-watch-metadata-view-model :is(h1, [role="heading"][aria-level="1"]), #above-the-fold yt-video-title-view-model [role="heading"], ytm-watch-metadata h1, ytm-slim-video-metadata-section-renderer h2, ytm-slim-video-metadata-renderer h2, ytd-reel-video-renderer[is-active] h2',
    description: ':is(#description-inline-expander, ytd-expandable-video-description-body-renderer #inline-expander) :is(#expanded, #attributed-snippet-text, yt-attributed-string), :is(ytd-watch-metadata, yt-watch-metadata-view-model, #above-the-fold) :is(#attributed-description, #attributed-snippet-text, #description-text, #description yt-attributed-string, .ytVideoDescriptionViewModelDescription), ytm-structured-description-content-renderer .expandable-video-description-container, ytm-watch-metadata .description-text',
    comments: 'ytd-comment-view-model #content-text, ytd-comment-renderer #content-text, ytm-comment-renderer :is(.comment-text,.YtmCommentRendererText), ytm-comment-view-model #content-text, ytm-comment-view-model .yt-core-attributed-string[role="text"]',
    chat: 'yt-live-chat-text-message-renderer #message, yt-live-chat-paid-message-renderer #message, yt-live-chat-membership-item-renderer #message',
  };
  const chatRows = 'yt-live-chat-text-message-renderer,yt-live-chat-paid-message-renderer,yt-live-chat-membership-item-renderer';
  const deletedChat = '[is-deleted],[deleted]';
  const isTop = window === window.top;
  const chatDelay = typeof tubeLensChatDelay==='function' ? tubeLensChatDelay(signal, scheduleRows) : null;
  const mounted = new Map();
  const manual = new Map();
  const cache = new Map();
  const chatCache = new Map();
  const delayedChatResults = new Map();
  const MAX_CHAT_ROWS = 120000;
  const MAX_CHAT_TEXT_UNITS = 8000000;
  let chatTextUnits = 0;

  function deleteChatTranslation(id) {
    const text = chatCache.get(id);
    if (text !== undefined) chatTextUnits -= id.length + text.length;
    chatCache.delete(id);
    delayedChatResults.delete(id);
  }

  function saveChatTranslation(id, text, delayed) {
    deleteChatTranslation(id);
    if (delayed) delayedChatResults.set(id, delayed);
    chatCache.set(id, text);
    chatTextUnits += id.length + text.length;
    // Only keep text for this chat. Bound both Map overhead and string storage.
    while (chatCache.size > MAX_CHAT_ROWS || chatTextUnits > MAX_CHAT_TEXT_UNITS) {
      deleteChatTranslation(chatCache.keys().next().value);
    }
  }

  function chatRoute(url) {
    if (isTop) return url.href;
    try {
      const owner = new URL(window.top.location.href);
      const video = page(owner).id;
      // Replay can change its continuation URL while the same video is open.
      if (video) return `${url.origin}${url.pathname}:${video}`;
    } catch { /* Fall back to the exact frame URL when the parent is cross-origin. */ }
    return url.href;
  }
  const streams = new Map();
  const started = new Set();
  const recent = new Map();
  // Same-tab video revisits only. Never save source text to extension storage.
  function leaveVideo(next) {
    if (route && isTop && cache.size) {
      const rows = new Map();
      let budget = 96000;
      for (const [id,text] of [...cache].reverse()) {
        if (!/^(comments|captions)\x00/.test(id) || text === id.slice(id.indexOf('\x00') + 1)) continue;
        budget -= id.length + text.length;
        if (budget < 0 || rows.size >= 160) break;
        rows.set(id, text);
      }
      if (rows.size) recent.set(route, rows);
    }
    const saved = recent.get(next);
    recent.delete(next);
    while (recent.size > 3) recent.delete(recent.keys().next().value);
    clear(true, false, true);
    if (saved) for (const [id,text] of saved) cache.set(id,text);
  }
  const pending = new Set();
  const busy = new Set();
  const cooldown = new Map();
  const accountCooldown = new Map();
  const providerCooldown = new Map();
  const accountStops = new Map();
  const failedItems = new Map();
  const attempts = new Map();
  const routeRoles = {captions:'caption', comments:'comment', chat:'chat', title:'metadata', description:'metadata', draft:'draft'};
  const providerFor = (kind, cfg = current) => cfg.roles?.[routeRoles[kind]]?.provider || cfg.provider;
  const accountKey = (provider, cfg = current) => JSON.stringify([provider,cfg.binding]);
  const blockedKinds = new Set(['account_warning','account_suspended','protection_paused',
    'protection_emergency','protection_unavailable','quota_exhausted','signed_out','key_rejected']);
  const itemRefusals = new Set(['refusal','safety','policy','protected_duplicate']);
  const holdReason = response => response?.level === 'emergency' ?
    (['policy','account_warning','account_suspended'].includes(response.error) ? response.error : 'protection_emergency') :
    blockedKinds.has(response?.error) ? response.error :
    response?.level === 'paused' ? 'protection_paused' : '';
  let protectionRevision = 0;
  // Keep only salted fingerprints of failed inputs in this document. The host
  // remembers policy blocks across documents and processes.
  const fingerprintSalt = crypto.getRandomValues(new Uint32Array(2));
  function itemKey(scope, value) {
    let a = fingerprintSalt[0], b = fingerprintSalt[1];
    for (let i = 0; i < value.length; i++) {
      const c = value.charCodeAt(i);
      a = Math.imul(a ^ c, 16777619);
      b = Math.imul(b ^ c, 2246822519);
    }
    return JSON.stringify([scope,value.length,a,b]);
  }
  const failedItem = (kind,value) => failedItems.get(itemKey(accountKey(providerFor(kind)),value));
  const accountStop = kind => accountStops.get(accountKey(providerFor(kind)));
  const automaticHeld = kind => accountStop(kind) || (accountCooldown.get(accountKey(providerFor(kind))) || 0) > Date.now();

  let current = settings(null);
  let route = '';
  let generation = 0;
  let promptRevision = 0;
  let track;
  let overlay;
  let markedPlayer;
  let captureWindow = 0;
  let captures = 0;
  let lastTick = 0;
  let captureOn = false;
  let selectedTrack = null;
  let captionRevision = 0;
  let pendingTick = false;
  // Counts for this route only. Never expose comment text, URLs or credentials.
  const newStats = () => ({found: 0, visible: 0, sent: 0, shown: 0, state: 'idle'});
  let stats = newStats();
  const newCCStats = () => ({source:'idle',rows:0,sent:0,shown:0,state:'idle'});
  let ccStats = newCCStats();
  extension.runtime.onMessage?.addListener((msg, sender, reply) => {
    if (!contextAlive() || sender.id !== runtimeId) return;
    if (isTop && msg?.type === 'speechRecognized' && !sender.tab) {
      speechControl?.recognized?.(msg);
      reply({ok:true});
      return;
    }
    if (msg?.type === 'protectionReset' && !sender.tab) {
      protectionRevision++;
      for (const [scope, error] of accountStops) {
        if ((!msg.provider || JSON.parse(scope)[0] === msg.provider) &&
            (blockedKinds.has(error) || error === 'policy')) accountStops.delete(scope);
      }
      cooldown.clear();
      scheduleRows();
      reply({ok:true});
      return;
    }
    if (isTop && msg?.type === 'captionStatus') {
      reply({ok:true,...ccStats,state:mode('captions') && current.autoStop || accountStop('captions') || ccStats.state,source:mode('captions') ? ccStats.source : 'off'});
      return;
    }
    if (msg?.type === 'translationRow') {
      if (!sender.tab) streams.get(msg.stream)?.(msg.index, msg.text);
      reply({ok: true});
      return;
    }
    if (!isTop || msg?.type !== 'commentStatus') return;
    reply({ok: true, ...stats, state: !mode('comments') ? 'off' : current.autoStop || accountStop('comments') || stats.state});
  });
  let commentBatch = MAX_LINES;
  const deferred = new Map();
  const requests = new Set();
  let light;
  let commentWork = false;
  let commentRetryUntil = 0;
  const echoed = new Set();
  function syncLight() {
    if (signal.aborted || (!requests.size && !commentWork) || document.hidden) {
      light?.remove();
      light = null;
      return;
    }
    if (light?.isConnected) return;
    // A same-origin chat iframe shares the watch page's corner and fullscreen state.
    let host = document;
    try {
      if (!isTop && window.top.location.origin === location.origin) host = window.top.document;
    } catch { /* Cross-origin chat popouts keep their own indicator. */ }
    if (!host.body) return;
    light = host.createElement('span');
    light.className = 'tubelens-pc-translating';
    light.setAttribute('aria-hidden', 'true');
    host.body.append(light);
  }
  function cancelRows(kind) {
    for (const request of requests) {
      if (kind && request.kind !== kind) continue;
      // Only cancel work this document submitted. A navigation may also
      // invalidate the extension context before the message can be sent.
      void sendToHost({type:'cancelTranslation',jobId:request.jobId}).catch(()=>{});
    }
    if (kind) cooldown.delete(kind);
  }
  async function requestTranslation(request, accountScope) {
    request.accountScope = accountScope;
    request.jobId = request.stream || crypto.randomUUID();
    requests.add(request);
    syncLight();
    try {
      const message = {...request};
      delete message.accountScope;
      return await sendToHost(message);
    }
    finally { requests.delete(request); syncLight(); }
  }
  document.addEventListener('visibilitychange', syncLight, {signal});

  if (typeof tubeLensDraftComposer === 'function') {
    const draftContext = () => {
      if (!contextAlive()) return '';
      const url = new URL(location.href);
      const info = page(url);
      return (isTop && info.id || info.chat && /^\/live_chat\/?$/.test(url.pathname))
        ? JSON.stringify([url.href,current.provider,current.binding,current.model,current.consent,promptRevision]) : '';
    };
    const draftReady = () => current.consent && !!current.model && !current.modelBlocked;
    tubeLensDraftComposer({
      signal,
      config: () => ({
        ready: draftReady(), lang: clientLanguage(videoLabels), target: current.target, context: draftContext(),
      }),
      translate: async (text, target) => {
        if (!draftContext() || document.hidden || typeof text !== 'string' || !text.trim() ||
            text.length > MAX_TEXT || !LANGUAGES.has(target)) throw new Error('invalid');
        if (!draftReady()) throw new Error(current.modelBlocked ? 'permission' : 'consent');
        const scope = accountKey(providerFor('draft'));
        const blocked = failedItems.get(itemKey(scope,text));
        const hold = accountStops.get(scope) || (itemRefusals.has(blocked) ? blocked : '');
        if (hold) throw new Error(hold);
        const delay = (accountCooldown.get(scope) || 0) - Date.now();
        if (delay > 0) throw Object.assign(new Error('rate'),{retryAfterMs:delay});
        const revision = protectionRevision;
        const answer = await requestTranslation({type: 'translate', kind: 'draft', texts: [text], target,
          provider: current.provider, binding: current.binding,roleRevision:current.roleRevision},scope);
        if (answer?.ok !== true) {
          observeProtection(scope, answer, revision);
          const error = answer?.error || 'response';
          if (itemRefusals.has(error)) rememberFailure(scope,[text],error);
          throw Object.assign(new Error(error),{retryAfterMs:answer?.retryAfterMs});
        }
        const [value] = Array.isArray(answer.translations) && answer.translations.length === 1 ? answer.translations : [];
        if (typeof value !== 'string' || !value.trim() || value.length > MAX_TEXT * 2) throw new Error('response');
        return value;
      },
      errorLabel: (error, delay) => protectionLabel(error) || rateLabel(error, delay),
      configure: () => {
        if (draftContext()) void sendToHost({type: 'openDraftSettings'}).catch(() => {});
      },
    });
  }

  // A completed row or a newly inserted comment should not wait for the player timer.
  let fastFrame = 0;
  function scheduleRows() {
    if (signal.aborted || fastFrame || document.hidden) return;
    fastFrame = requestAnimationFrame(() => {
      fastFrame = 0;
      tick();
    });
  }

  function schedule() {
    if (signal.aborted || pendingTick) return;
    pendingTick = setTimeout(() => {
      pendingTick = false;
      tick();
    }, Math.max(0, 160 - (Date.now() - lastTick)));
  }

  function mode(kind) {
    return current.consent && (kind === 'title' || kind === 'description' || (current.enabled && current[kind]));
  }
  function apiErrorLabel(outcome) {
    const index = ['bad_request', 'paused', 'unsupported_model'].indexOf(outcome);
    return apiErrors[clientLanguage(apiErrors)][index];
  }

  function key(kind, value) {
    return `${kind}\u0000${value}`;
  }

  const protectionCopy = {
    en:[
      'The AI model declined this translation. This item will not be retried automatically.',
      'The AI provider blocked this content. Further sends of this item have stopped.',
      'Automatic translation is paused after repeated policy refusals. Review account protection in settings to resume.',
      'The provider reported a policy or account restriction. Requests for this account have stopped. Check the provider’s official guidance.',
      'Account protection is unavailable. Check the helper and account protection in settings.',
      'The account’s usage allowance is exhausted. Check usage with the provider.',
      'Check your sign-in or API key in extension settings.',
      'The provider has declined several different requests. Review the translation queue and account protection in settings.',
      'This item was previously declined and has been skipped.',
    ],
    ko:[
      'AI 모델이 번역을 거부했어요. 이 항목은 자동으로 다시 시도하지 않아요.',
      'AI 제공업체가 콘텐츠를 차단했어요. 이 항목의 추가 전송을 중단했어요.',
      '정책 관련 거부가 반복되어 자동 번역을 일시 중단했어요. 설정에서 계정 보호 상태를 확인한 뒤 재개할 수 있어요.',
      '제공업체가 정책 또는 계정 관련 제한을 알렸어요. 이 계정의 요청을 중단했어요. 제공업체의 공식 안내를 확인해 주세요.',
      '계정 보호 기능을 사용할 수 없어요. 도우미와 설정의 계정 보호 상태를 확인해 주세요.',
      '계정 사용량 한도에 도달했어요. 제공업체에서 사용량을 확인해 주세요.',
      '확장 프로그램 설정에서 로그인 상태나 API 키를 확인해 주세요.',
      '제공업체가 서로 다른 요청을 여러 번 거부했어요. 번역 대기열과 설정의 계정 보호 상태를 확인해 주세요.',
      '이전에 번역이 거부된 항목을 건너뛰었어요.',
    ],
    ja:[
      'AIモデルが翻訳を拒否しました。この項目は自動で再試行されません。',
      'AIプロバイダーがコンテンツをブロックしました。この項目の追加送信を停止しました。',
      'ポリシーに関する拒否が続いたため、自動翻訳を一時停止しました。設定でアカウント保護を確認して再開してください。',
      'プロバイダーからポリシーまたはアカウントの制限が通知されました。このアカウントのリクエストを停止しました。公式案内を確認してください。',
      'アカウント保護を利用できません。ヘルパーと設定のアカウント保護を確認してください。',
      'アカウントの使用量上限に達しました。プロバイダーで使用量を確認してください。',
      '拡張機能の設定でログイン状態またはAPIキーを確認してください。',
      'プロバイダーが複数の異なるリクエストを拒否しました。翻訳キューと設定のアカウント保護を確認してください。',
      '以前に翻訳が拒否された項目をスキップしました。',
    ],
  };
  const protectionCodes = [['refusal'],['safety','policy'],['protection_paused'],
    ['account_warning','account_suspended','protection_emergency'],['protection_unavailable'],
    ['quota_exhausted'],['signed_out','key_rejected'],['caution'],['protected_duplicate']];
  function protectionLabel(error) {
    return protectionCopy[clientLanguage(protectionCopy)][protectionCodes.findIndex(codes => codes.includes(error))];
  }
  function rateLabel(error, delay) {
    const labels = videoLabels[clientLanguage(videoLabels)];
    if (error === 'quota' && !delay) return labels.quota;
    if (['busy','rate','quota'].includes(error)) return labels.retryIn.replace('%s', String(Math.ceil((delay || 5000) / 1000)));
  }
  let protectionNotice, noticeTimer;
  function showProtection(error) {
    const message = protectionLabel(error);
    if (signal.aborted || !message || document.hidden || !document.body || protectionNotice?.textContent === message) return;
    protectionNotice?.remove();
    clearTimeout(noticeTimer);
    const notice = protectionNotice = makeText('button','tubelens-pc-note',message);
    notice.type = 'button';
    notice.setAttribute('aria-live','polite');
    Object.assign(notice.style,{position:'fixed',right:'16px',bottom:'16px',zIndex:'2147483646',
      maxWidth:'min(420px, calc(100vw - 32px))',padding:'10px 14px',borderRadius:'8px',
      border:'1px solid #687387',background:'#182335',color:'#fff',cursor:'pointer',textAlign:'start'});
    notice.addEventListener('click',()=>void sendToHost({type:'openDraftSettings'}).catch(()=>{}));
    document.body.append(notice);
    noticeTimer = setTimeout(()=>{notice.remove();protectionNotice=null;},12000);
  }
  function rememberFailure(scope, batch, error) {
    for (const value of batch) failedItems.set(itemKey(scope,value),error);
  }
  function observeProtection(scope, response, revision) {
    if (revision !== protectionRevision) return;
    const delay = response?.retryAfterMs;
    if (['rate','quota'].includes(response?.error) && Number.isSafeInteger(delay) && delay > 0) {
      accountCooldown.set(scope,Math.max(accountCooldown.get(scope) || 0,Date.now() + delay));
      if (!response.appMinuteLimit)
        providerCooldown.set(scope,Math.max(providerCooldown.get(scope) || 0,Date.now() + delay));
    }
    const stop = holdReason(response);
    if (!stop) {
      if (response?.level === 'caution') showProtection('caution');
      return;
    }
    accountStops.set(scope,stop);
    for (const request of requests) {
      if (request.accountScope !== scope) continue;
      void sendToHost({type:'cancelTranslation',jobId:request.jobId}).catch(()=>{});
    }
    speechControl?.protect(scope,protectionLabel(stop));
    showProtection(stop);
  }
  function autoFailure(kind, scope, batch, response) {
    const error = response?.error || 'response';
    const retryAfterMs = Number.isSafeInteger(response?.retryAfterMs) && response.retryAfterMs > 0 ? response.retryAfterMs : 0;
    if (error === 'protected_duplicate') {
      const indices = Array.isArray(response.blockedIndexes) ?
        response.blockedIndexes.filter(i => Number.isInteger(i) && i >= 0 && i < batch.length) : [];
      rememberFailure(scope,indices.length ? indices.map(i => batch[i]) : batch,error);
      return;
    }
    if (holdReason(response)) {
      if (error === 'policy' || error === 'safety' || error === 'refusal') rememberFailure(scope,batch,error);
      return;
    }
    if (error === 'busy' && (response.admissionBusy === true || !retryAfterMs) && !response.level) {
      if (response.requestCount || response.requestFailed === true) {
        rememberFailure(scope,batch,error);
        return;
      }
      // Local admission can be full while another role is busy. Scan the
      // currently eligible rows again after a short delay.
      const until = Date.now() + Math.max(2000,retryAfterMs);
      cooldown.set(kind,until);
      if (kind === 'comments') commentRetryUntil = until;
      return;
    }
    if (['busy','rate','quota','network','server'].includes(error)) {
      const limit = error === 'busy' ? 6 : error === 'network' || error === 'server' ? 2 : 1;
      let wait = 0;
      for (const value of batch) {
        const id = itemKey(scope,value);
        const count = (attempts.get(id) || 0) + 1;
        attempts.set(id,count);
        if (count > limit || error === 'quota' && !retryAfterMs) failedItems.set(id,error);
        else wait = Math.max(wait,(error === 'busy' ? 2000 : error === 'network' || error === 'server' ? 1000 : 5000) * 2 ** (count - 1));
      }
      if (error === 'rate' || error === 'quota')
        accountCooldown.set(scope, Math.max(accountCooldown.get(scope) || 0, Date.now() + Math.max(wait,retryAfterMs,5000)));
      if (wait || retryAfterMs) cooldown.set(kind,Date.now() + Math.max(wait,retryAfterMs));
      if (kind === 'comments') commentRetryUntil = error === 'busy' && retryAfterMs <= 3000 ? cooldown.get(kind) : 0;
      return;
    }
    if (['permission','bad_request','paused','unsupported_model','consent','disabled'].includes(error)) {
      cooldown.set(kind,Date.now() + 30000);
      return;
    }
    rememberFailure(scope,batch,error);
  }

  async function translate(kind, values, stillRequested = null, delayedChat = null) {
    const info = page(new URL(location.href));
    const validPage = kind === 'chat' ? info.chat : isTop && info.id;
    const provider = providerFor(kind);
    const scope = accountKey(provider);
    const local = provider === 'local';
    if (!validPage || !mode(kind) || document.hidden) return false;
    if (accountStops.has(scope)) return accountStops.get(scope);
    const rateWait = (accountCooldown.get(scope) || 0) - Date.now();
    if (rateWait > 0) return {error:'rate',retryAfterMs:rateWait};
    const manualBlock = stillRequested && failedItem(kind,values[0]);
    if (itemRefusals.has(manualBlock)) return manualBlock;
    if (!stillRequested && (current.modelBlocked || current.autoStop || busy.has(kind) ||
        (cooldown.get(kind) ?? 0) > Date.now())) return false;
    const social = kind === 'comments' || kind === 'chat';
    const translations = kind === 'chat' ? chatCache : cache;
    const batch = uniqueBatch(values.filter(value => !translations.has(kind === 'chat' ? value : key(kind, value)) && !pending.has(key(kind, value)) && (stillRequested || !failedItem(kind,value))));
    const starter = social && !started.has(kind) && batch.length > 3;
    if (starter) batch.splice(3);
    let handedOff = false;
    if (!batch.length) return true;
    const saved = generation;
    const protection = protectionRevision;
    const locationKey = route;
    const revision = kind === 'captions' ? captionRevision : null;
    const obsolete = () => saved !== generation || locationKey !== route ||
      (kind === 'captions' && revision !== captionRevision);
    function saveTranslation(value, text) {
      if (kind === 'chat') {
        const delayed = delayedChat?.get(value);
        if (delayed && (!current.delayChat || !chatDelay.valid(delayed.row, delayed.entry))) return;
        saveChatTranslation(value, text, delayed);
        return;
      }
      cache.set(key(kind, value), text);
      if (cache.size > 1600) cache.delete(cache.keys().next().value);
    }
    if (social) started.add(kind);
    const stream = !stillRequested && (social || kind === 'captions') ? crypto.randomUUID() : null;
    if (stream) {
      const seen = new Set();
      streams.set(stream, (index, text) => {
        if (obsolete() || accountStops.has(scope) || !mode(kind) || !Number.isInteger(index) ||
            index < 0 || index >= batch.length || seen.has(index) ||
            typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT * 2) return;
        const original = batch[index];
        if (text.trim() === original) return; // final validation decides whether to retry an echo
        seen.add(index);
        // Only the first small group may overlap its successor. A fresh
        // scan will drop rows that have scrolled away or are already pending.
        if (starter && !handedOff && requests.size === 1) {
          handedOff = true;
          busy.delete(kind);
        }
        saveTranslation(original, text.trim());
        scheduleRows();
      });
    }
    busy.add(kind);
    for (const value of batch) pending.add(key(kind, value));
    try {
      const request = {type: 'translate', kind, texts: batch, target: current.target, ...(stream ? {stream} : {}),
        provider:current.provider,binding:current.binding,roleRevision:current.roleRevision};
      if (kind === 'captions') {
        ccStats.sent += batch.length;
        ccStats.state = 'pending';
      }
      if (kind === 'comments') {
        stats.sent += batch.length;
        stats.state = 'pending';
      }
      let response = await requestTranslation(request, scope);
      // Only busy means the helper refused the job before contacting the provider.
      // Never repeat an uncertain, rate-limited or signed-out request.
      if (stillRequested && response?.error === 'busy') {
        const deadline = Date.now() + 16000;
        for (const delay of [500, 1000, 2000, 3000, 4000, 4000]) {
          await new Promise(resolve => setTimeout(resolve, delay));
          if (saved !== generation || locationKey !== route || page(new URL(location.href)).id !== info.id ||
              accountStops.has(scope) || !mode(kind) || document.hidden || !stillRequested() || Date.now() > deadline) break;
          response = await requestTranslation(request, scope);
          if (response?.error !== 'busy') break;
        }
      }
      observeProtection(scope,response,protection);
      if (response?.ok !== true && ['refusal','safety','policy'].includes(response?.error))
        rememberFailure(scope,batch,response.error);
      if (obsolete() || !mode(kind)) return false;
      if (response?.ok !== true || !Array.isArray(response.translations) || response.translations.length !== batch.length ||
          response.translations.some(value => typeof value !== 'string' || (kind === 'comments' && !value.trim()) || value.length > MAX_TEXT * 2)) {
        const error = response?.error || 'response';
        if (kind === 'captions') ccStats.state = error;
        if (kind === 'comments') stats.state = error;
        if (local && kind === 'comments' && (response?.invalidRows === true || response?.ok === true)) {
          if (batch.length > 1) commentBatch = Math.ceil(batch.length / 2);
          else {
            deferred.set(batch[0],Date.now() + 60000);
            if (deferred.size > 64) deferred.delete(deferred.keys().next().value);
          }
          commentRetryUntil = Date.now() + 650;
          cooldown.set(kind,commentRetryUntil);
          return false;
        }
        if (!stillRequested) {
          if (!holdReason(response)) showProtection(error);
          autoFailure(kind,scope,batch,response);
        }
        if (['busy','rate','quota'].includes(error)) {
          const delay = Number.isSafeInteger(response.retryAfterMs) && response.retryAfterMs > 0 ? response.retryAfterMs : 0;
          if (stillRequested && delay && error !== 'busy') accountCooldown.set(scope,Date.now()+delay);
          return {error,retryAfterMs:delay};
        }
        return holdReason(response) || error;
      }
      if (accountStops.has(scope)) return accountStops.get(scope);
      if (kind === 'comments') {
        stats.state = 'ok';
        commentRetryUntil = 0;
        if (batch.length >= commentBatch) commentBatch = Math.min(MAX_LINES, commentBatch + 1);
      }
      if (kind === 'captions') ccStats.state = 'ok';
      for (const [index, value] of batch.entries()) {
        const translated = response.translations[index].trim();
        // If a model copied an obviously foreign sentence, give it one
        // isolated attempt. Names, links and same-language rows are normal.
        attempts.delete(itemKey(scope,value));
        if (local && kind === 'comments' && translated === value && !echoed.has(value) && foreignSentence(value)) {
          echoed.add(value);
          if (echoed.size > 128) echoed.delete(echoed.values().next().value);
          continue;
        }
        saveTranslation(value, translated);
      }
      return true;
    } catch {
      if (obsolete()) return false;
      if (saved === generation && kind === 'comments') stats.state = 'connection';
      if (saved === generation && kind === 'captions') ccStats.state = 'connection';
      if (!stillRequested) rememberFailure(scope,batch,'connection');
      return false;
    } finally {
      if (stream) streams.delete(stream);
      if (saved === generation) {
        for (const value of batch) pending.delete(key(kind, value));
        if (!handedOff) busy.delete(kind);
        scheduleRows();
      }
    }
  }

  function makeText(tag, className, content) {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = content;
    return node;
  }

  function resultBlock(translation) {
    const node = document.createElement('div');
    node.className = 'tubelens-pc-result';
    node.lang = current.target;
    node.append(makeText('span', 'tubelens-pc-text', translation));
    return node;
  }

  function arrangeResult(source, node, anchor, translationOnlyAnchor = anchor) {
    const originalFirst = current.dual && current.displayOrder === 'original-first';
    if (!current.dual) {
      if (translationOnlyAnchor.nextElementSibling !== node) translationOnlyAnchor.after(node);
    } else if (originalFirst) {
      if (anchor.nextElementSibling !== node) anchor.after(node);
    } else if (anchor.previousElementSibling !== node) anchor.before(node);
    source.classList.toggle('tubelens-pc-source-secondary', current.dual && !originalFirst);
    source.classList.toggle('tubelens-pc-source-primary', originalFirst);
    node.classList.toggle('tubelens-pc-result-secondary', originalFirst);
  }

  function chatOriginalFirst() {
    return current.dual && current.displayOrder === 'original-first';
  }

  function arrangeChat(source, node) {
    const originalFirst = chatOriginalFirst();
    const neighbor = originalFirst ? source.nextElementSibling : source.previousElementSibling;
    if (neighbor !== node) {
      if (originalFirst) source.after(node);
      else source.before(node);
    }
    source.classList.toggle('tubelens-pc-chat-original', current.dual && !originalFirst);
    source.classList.toggle('tubelens-pc-chat-hidden', !current.dual);
    source.classList.toggle('tubelens-pc-source-primary', originalFirst);
    node.classList.toggle('tubelens-pc-chat-secondary', originalFirst);
  }

  function releaseSocial(source, {node, kind}) {
    node.remove();
    source.classList.remove('tubelens-pc-source-primary');
    if (kind === 'chat') source.classList.remove('tubelens-pc-chat-original', 'tubelens-pc-chat-hidden');
    else source.classList.remove('tubelens-pc-source-secondary');
  }

  function releaseManual(source, entry) {
    entry.result?.remove();
    entry.result = null;
    source.classList.remove('tubelens-pc-source-primary', 'tubelens-pc-source-secondary');
    entry.anchor.classList.remove('tubelens-pc-description-primary', 'tubelens-pc-description-secondary');
  }

  function arrangeManual(source, {anchor, button, kind, result}) {
    arrangeResult(source, result, anchor, button);
    if (kind === 'description' && anchor !== source) {
      anchor.classList.toggle('tubelens-pc-description-primary', source.classList.contains('tubelens-pc-source-primary'));
      anchor.classList.toggle('tubelens-pc-description-secondary', source.classList.contains('tubelens-pc-source-secondary'));
    }
  }

  function removeOverlay() {
    markedPlayer?.classList.remove('tubelens-pc-captions-visible');
    markedPlayer = null;
    overlay?.remove();
    overlay = null;
  }

  function updateCapture(enabled, force = false) {
    if (enabled === captureOn && !force) return;
    captureOn = enabled;
    // String details cross Firefox's isolated-world boundary without object wrappers.
    if (!enabled) selectedTrack = null;
    const detail = enabled ? JSON.stringify({priority: current.captionPriority, auto: current.allowAutoCaptions}) : 'off';
    document.dispatchEvent(new CustomEvent('tubelens-pc-caption-config', {detail}));
  }

  function clear(removeManual = true, keepTrack = false, navigating = false) {
    if (navigating) nativeSchedule = null;
    cancelRows();
    if (!navigating) recent.clear();
    streams.clear();
    started.clear();
    generation++;
    stats = newStats();
    ccStats = newCCStats();
    deferred.clear();
    echoed.clear();
    commentWork = false;
    commentRetryUntil = 0;
    commentBatch = MAX_LINES;
    if (!keepTrack) track = null;
    captureWindow = 0;
    captures = 0;
    updateCapture(false);
    removeOverlay();
    cache.clear();
    chatCache.clear();
    chatTextUnits = 0;
    delayedChatResults.clear();
    pending.clear();
    requests.clear();
    syncLight();
    busy.clear();
    cooldown.clear();
    for (const [source, entry] of mounted) releaseSocial(source, entry);
    mounted.clear();
    for (const [source, entry] of manual) {
      releaseManual(source, entry);
      entry.button.textContent = labels[entry.kind];
      entry.button.disabled = false;
      if (removeManual) entry.button.remove();
    }
    if (removeManual) manual.clear();
  }

  function visible(node) {
    return node.getClientRects().length > 0 && reader.visibleChat(node);
  }

  function readSource(node, kind) {
    const controls = 'button, [role="button"], .tubelens-pc-result, .kbt-output';
    if (node.querySelector(controls)) {
      node = node.cloneNode(true);
      node.querySelectorAll(controls).forEach(item => item.remove());
    }
    if (kind !== 'description') return normalize(node.textContent);
    // Keep paragraph breaks and unexpanded desktop details when they exist in the DOM.
    return node.textContent.normalize('NFC').replace(/[\u200b\ufeff]/g, '').trim().slice(0, MAX_TEXT);
  }

  // Metadata controls are also useful below the fold. Screen clipping is
  // only a visibility constraint for automatic comment and chat translation.
  function visibleMetadata(node) {
    return !!node.getClientRects().length && !node.closest('[hidden], [inert], [aria-hidden="true"]') &&
      getComputedStyle(node).visibility === 'visible';
  }

  function scanManual() {
    const isWatch = location.pathname === '/watch' || location.pathname.startsWith('/live/');
    const canShow = isWatch ? visibleMetadata : visible;
    for (const [source, entry] of manual) {
      if (!source.isConnected || !entry.button.isConnected || (isWatch && !canShow(source)) ||
          readSource(source, entry.kind) !== entry.sourceText) {
        releaseManual(source, entry);
        entry.button.remove();
        manual.delete(source);
      }
    }
    for (const kind of ['title', 'description']) {
      if ([...manual.values()].some(entry => entry.kind === kind)) continue;
      const candidates = [...document.querySelectorAll(selectors[kind])];
      const source = candidates.find(node => canShow(node) && readSource(node, kind));
      if (!source || !source.parentElement) continue;
      const descriptionBox = kind === 'description' && source.closest('#description-inline-expander, ytd-expandable-video-description-body-renderer #inline-expander');
      const watchTitle = isWatch && kind === 'title' &&
        (source.closest('#title') || source.closest('yt-video-title-view-model'));
      const watchDescription = isWatch && kind === 'description' &&
        (source.closest('#description') || descriptionBox || source.closest('yt-video-description-view-model'));
      const anchor = watchTitle || watchDescription || descriptionBox || source;
      const sourceText = readSource(source, kind);
      const button = makeText('button', 'tubelens-pc-button', labels[kind]);
      button.type = 'button';
      const entry = {button, kind, sourceText, anchor, result: null};
      // Place actions outside the title clamp and collapsed description.
      if (kind === 'description' && anchor !== source) anchor.before(button);
      else anchor.after(button);
      manual.set(source, entry);
      button.addEventListener('click', async event => {
        if (!event.isTrusted || manual.get(source) !== entry) return;
        if (entry.result) {
          const translated = entry.result.classList.contains('tubelens-pc-result');
          releaseManual(source, entry);
          button.textContent = labels[kind];
          if (translated) return;
        }
        const show = result => {
          entry.result = result;
          if (result.classList.contains('tubelens-pc-result')) arrangeManual(source, entry);
          else button.after(result);
        };
        if (!mode(kind)) {
          show(makeText('span', 'tubelens-pc-note', labels.consent));
          return;
        }
        if (current.provider === 'gemini' && (!current.model || current.autoStop === 'unsupported_model')) {
          show(makeText('span', 'tubelens-pc-note', apiErrorLabel('unsupported_model')));
          return;
        }
        const readValue = () => {
          if (kind !== 'description' || anchor === source) return readSource(source, kind);
          // The full description can be populated after the control mounts.
          const candidates = anchor.querySelectorAll(selectors.description);
          let text = readSource(source, kind);
          for (const candidate of candidates) {
            const value = readSource(candidate, kind);
            if (value.length > text.length) text = value;
          }
          return text;
        };
        const value = readValue();
        const saved = generation;
        button.disabled = true;
        button.textContent = labels.pending;
        const outcome = await translate(kind, [value], () =>
          manual.get(source) === entry && button.isConnected && source.isConnected && readValue() === value);
        if (saved !== generation || manual.get(source) !== entry || !button.isConnected) return;
        button.disabled = false;
        const translation = outcome === true && cache.get(key(kind, value));
        const error = outcome?.error || outcome;
        const errorLabel = protectionLabel(error) || rateLabel(error,outcome?.retryAfterMs) || apiErrorLabel(error) || labels.retry;
        button.textContent = translation ? labels.original : labels[kind];
        const result = translation ? resultBlock(translation) : makeText('span', 'tubelens-pc-note', errorLabel);
        if (translation && kind === 'title') result.classList.add('tubelens-pc-title-result');
        show(result);
      });
    }
  }

  function foreignSentence(value) {
    const text = value.replace(/(?:https?:\/\/|www\.)\S+|[@#]\S+/gu, '');
    const script = {ko:/\p{Script=Hangul}/u, ja:/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u,
      'zh-Hans':/\p{Script=Han}/u, 'zh-Hant':/\p{Script=Han}/u, ru:/\p{Script=Cyrillic}/u,
      hi:/\p{Script=Devanagari}/u, ar:/\p{Script=Arabic}/u, th:/\p{Script=Thai}/u}[current.target] || /\p{Script=Latin}/u;
    return !script.test(text) && (text.match(/\p{L}/gu)?.length || 0) >= 12;
  }

  function commentParts(value) {
    if (!value || value.length > 20000 || reader.sensitiveSocialText(value)) return [];
    if (value.length <= MAX_TEXT) return [value];
    const parts = [];
    while (value.length > 4000) {
      let end = value.lastIndexOf(' ', 4000);
      if (end < 2200) end = /[\uD800-\uDBFF]/.test(value[3999]) ? 3999 : 4000;
      parts.push(value.slice(0, end));
      value = value.slice(end).trimStart();
    }
    if (value) parts.push(value);
    return parts;
  }

  const commentExpander = 'ytd-expander, ytd-text-inline-expander, ytm-expandable-text, ytm-expandable-text-renderer, yt-expandable-text';
  const commentControls = 'button, [role="button"], #more, #less, #expand-button, #collapse-button, #ellipsis, .tubelens-pc-result, .kbt-output';
  const commentFull = '#expanded, #expanded-content, [slot="expanded"]';
  const commentContinuation = '#continuation, [slot="continuation"]';
  const commentPrefix = text => text.replace(/[.…\s]+$/u, '');

  function commentBody(node, includeContinuation) {
    const excluded = commentControls + ', [hidden], [aria-hidden="true"]';
    if (!node.querySelector(excluded)) return normalize(node.textContent);
    const copy = node.cloneNode(true);
    for (const child of copy.querySelectorAll(excluded)) {
      if (includeContinuation && !child.matches(commentControls) && child.closest(commentContinuation)) continue;
      child.remove();
    }
    return normalize(copy.textContent);
  }

  function commentText(source) {
    const body = commentBody(source, true);
    const anchor = source.closest(commentExpander);
    const prefix = commentPrefix(commentBody(source, false));
    if (!anchor || !prefix) return body;
    let full = body;
    for (const candidate of anchor.querySelectorAll(commentFull + ', ' + commentContinuation)) {
      if (candidate.contains(source)) continue;
      const loaded = commentBody(candidate, true);
      const separateContinuation = candidate.matches(commentContinuation) && !source.contains(candidate);
      const combined = separateContinuation && !loaded.startsWith(prefix) ? prefix + ' ' + loaded : loaded;
      if (combined.startsWith(prefix) && combined.length > full.length) full = combined;
    }
    return full;
  }

  function commentPreview(source, anchor, value) {
    const expander = source.closest(commentExpander);
    const toggle = expander?.querySelector('button[aria-expanded], [role="button"][aria-expanded]');
    const explicit = expander?.getAttribute('aria-expanded') ?? toggle?.getAttribute('aria-expanded');
    const expanded = explicit === 'true' || expander?.matches('[is-expanded]:not([is-expanded="false"]), [expanded]:not([expanded="false"])');
    if (expanded) return null;

    let lines = 0;
    let lineHeight = 0;
    const start = source.getBoundingClientRect().top;
    for (let element = source; element; element = element === anchor ? null : element.parentElement) {
      const style = getComputedStyle(element);
      if (!lineHeight) lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2;
      const clamp = parseInt(style.webkitLineClamp, 10);
      const overflow = element.clientHeight > 0 && element.scrollHeight > element.clientHeight + 1;
      if (clamp > 0 && overflow) lines = clamp;
      if (lineHeight && overflow && /^(clip|hidden)$/.test(style.overflowY)) {
        const edge = element.getBoundingClientRect().top + element.clientTop + element.clientHeight;
        const clipped = Math.max(1, Math.floor((edge - start + 1) / lineHeight));
        lines = lines ? Math.min(lines, clipped) : clipped;
      }
    }

    const visibleBody = commentBody(source, false);
    const prefix = commentPrefix(visibleBody);
    const partial = visibleBody !== value && prefix.length && prefix.length < value.length && value.startsWith(prefix);
    const fullVisible = partial && [...anchor.querySelectorAll(commentFull)].some(body =>
      !body.contains(source) && body.checkVisibility?.({visibilityProperty: true}) &&
      commentBody(body, true) === value && body.getBoundingClientRect().bottom <= anchor.getBoundingClientRect().bottom + 1);
    if (explicit !== 'false' && fullVisible) return null;
    const collapsed = explicit === 'false' || expander?.matches('[collapsed]:not([collapsed="false"]), [is-expanded="false"], [expanded="false"]');
    if (!lines && !partial && !collapsed) return null;
    return {lines: lines || 3, prefix: partial ? prefix : value};
  }

  function arrangeComment(source, entry) {
    const {node, anchor, value, translation} = entry;
    arrangeResult(source, node, anchor);
    const preview = commentPreview(source, anchor, value);
    const lines = preview ? String(preview.lines) : '';
    if (node.style.getPropertyValue('--tubelens-pc-comment-lines') !== lines) {
      if (lines) node.style.setProperty('--tubelens-pc-comment-lines', lines);
      else node.style.removeProperty('--tubelens-pc-comment-lines');
      node.classList.toggle('tubelens-pc-comment-preview', !!preview);
    }
    const prefix = preview?.prefix || value;
    if (entry.prefix === prefix) return;
    entry.prefix = prefix;
    let text = translation;
    if (prefix !== value) {
      // The full translation remains cached. Approximate the visible prefix
      // where YouTube stores the remainder separately, then apply its line cap.
      const graphemes = new Intl.Segmenter(current.target);
      const length = string => Array.from(graphemes.segment(string)).length;
      const translated = Array.from(graphemes.segment(translation));
      const estimate = Math.max(1, Math.round(translated.length * length(prefix) / length(value)));
      const end = translated[estimate]?.index ?? translation.length;
      const words = new Intl.Segmenter(current.target, {granularity: 'word'});
      let boundary = 0;
      for (const {segment, index, isWordLike} of words.segment(translation)) {
        if (index + segment.length > end) break;
        if (isWordLike) boundary = index + segment.length;
      }
      text = translation.slice(0, boundary || end).trimEnd() + '…';
    }
    const textNode = node.firstElementChild;
    if (textNode.textContent !== text) textNode.textContent = text;
  }

  function visibleComment(source) {
    if (visible(source)) return true;
    // Absolute panels may escape a zero-height overflow ancestor. Ask the
    // browser to confirm that a point hits the text, never an obscuring layer.
    if (!source.checkVisibility?.({opacityProperty: true, visibilityProperty: true}) ||
        source.closest('[hidden]')) return false;
    const rect = source.getBoundingClientRect();
    // For line-clamped text the center of the full box can be many
    // screens below the visible preview. Hit-test only inside its clip.
    const clip = source.closest(commentExpander)?.getBoundingClientRect();
    const left = Math.max(0, rect.left, clip?.width ? clip.left : 0);
    const right = Math.min(innerWidth, rect.right, clip?.width ? clip.right : innerWidth);
    const top = Math.max(0, rect.top, clip?.height ? clip.top : 0);
    const bottom = Math.min(innerHeight, rect.bottom, clip?.height ? clip.bottom : innerHeight);
    if (right <= left || bottom <= top) return false;
    return [top + Math.min(6, (bottom-top)/2), (top+bottom)/2, bottom - 1].some(y =>
      source.contains(document.elementFromPoint((left+right)/2, y)));
  }

  const commentList = 'ytd-comments, ytm-comments, ytm-engagement-panel, ytm-engagement-panel-section-list-renderer, #comments';
  const closedThread = '[hidden], [inert], [aria-hidden="true"], [visibility="ENGAGEMENT_PANEL_VISIBILITY_HIDDEN"], [visibility="ENGAGEMENT_PANEL_VISIBILITY_COLLAPSED"]';
  function scrollport(node) {
    for (let parent = node.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      if (parent.scrollHeight > parent.clientHeight && /^(auto|scroll|overlay)$/.test(getComputedStyle(parent).overflowY)) return parent;
    }
    return document.documentElement;
  }

  function addUpcoming(rows, active, candidates) {
    if (!active || candidates.size >= commentBatch) return;
    const nearby = [];
    for (const node of rows) {
      if (mounted.has(node)) continue;
      const top = node.getBoundingClientRect().top;
      if (top < active.bottom || top >= active.bottom + innerHeight) continue;
      if (node.closest(commentList) !== active.list || node.closest(closedThread)) continue;
      if (scrollport(node) !== active.port || !reader.visibleChat(node, active.port, true)) continue;
      nearby.push({node, top});
    }
    let ahead = 0;
    for (const {node} of nearby.sort((a, b) => a.top - b.top)) {
      if (ahead >= 6 || candidates.size >= commentBatch) break;
      const parts = commentParts(commentText(node));
      if (!parts.length) continue;
      // Cached rows consume the lookahead limit too. A stationary viewport
      // must not progressively crawl the rest of the thread.
      ahead++;
      if (parts.some(value => failedItem('comments',value))) continue;
      for (const value of parts) {
        if (candidates.size >= commentBatch) break;
        if (!cache.has(key('comments', value)) && !(deferred.get(value) > Date.now())) candidates.add(value);
      }
    }
  }

  function chatText(source) {
    const value = normalize(source.textContent);
    return value.length <= 1800 && !reader.sensitiveSocialText(value) ? value : '';
  }

  function heldChatCandidates(visibleValues) {
    const delayed = new Map();
    let ahead = 0;
    for (const [row, entry] of chatDelay?.heldRows?.() || []) {
      if (ahead >= 6) break;
      if (!row.matches(chatRows) || row.closest(closedThread) || !chatDelay.valid(row, entry)) continue;
      const source = row.querySelector('#message');
      const value = source && !source.closest(closedThread) && chatText(source);
      if (!value) continue;
      // Keep the same window while it is held, even when all six are cached.
      ahead++;
      if (visibleValues.has(value) || delayed.has(value) || chatCache.has(value) ||
          pending.has(key('chat', value)) || failedItem('chat', value)) continue;
      delayed.set(value, {row, entry});
    }
    return delayed;
  }

  function chatBatch(candidates, delayed) {
    const visibleValues = [...candidates];
    const held = [...(delayed?.keys() || [])];
    // Keep the newest text responsive while reserving places for a visible
    // older row and a row about to be released by delayed playback.
    const batch = [];
    let oldest = 0;
    let newest = visibleValues.length - 1;
    const addNewest = () => { if (oldest <= newest) batch.push(visibleValues[newest--]); };
    const addOldest = () => { if (oldest <= newest) batch.push(visibleValues[oldest++]); };
    const addHeld = () => { if (held.length) batch.push(held.shift()); };
    addNewest();
    addOldest();
    addHeld();
    addNewest();
    addNewest();
    addOldest();
    addHeld();
    while (oldest <= newest && batch.length < MAX_LINES) {
      addNewest();
      addNewest();
      addOldest();
    }
    return batch.concat(held).slice(0, MAX_LINES);
  }

  function scanSocial(kind) {
    const chat = kind === 'chat';
    if (chat) {
      for (const [value, {row, entry}] of delayedChatResults) {
        if (!current.delayChat || !chatDelay.valid(row, entry)) deleteChatTranslation(value);
      }
    }
    for (const [source, entry] of mounted) {
      if (entry.kind === kind && (!mode(kind) || !source.isConnected || !entry.node.isConnected || entry.value !== (chat ? normalize(source.textContent) : commentText(source)) ||
          (chat && (!source.matches(selectors.chat) || source.closest(deletedChat) ||
            chatDelay?.isHeld?.(source.closest(chatRows)) ||
            (chatOriginalFirst() ? source.nextElementSibling : source.previousElementSibling) !== entry.node)))) {
        if (chat && source.closest(deletedChat)) deleteChatTranslation(entry.value);
        releaseSocial(source, entry);
        mounted.delete(source);
      }
    }
    if (!mode(kind)) return;
    // An embedded chat document can report itself visible after its parent
    // panel has been closed. Check the host before collecting any messages.
    if (chat && !isTop && window.frameElement && !visible(window.frameElement)) return;
    const candidates = new Set();
    const sources = document.querySelectorAll(selectors[kind]);
    if (!chat) {
      stats.found = sources.length;
      stats.visible = 0;
      stats.shown = 0;
    }
    let active;
    const lookAhead = !chat && current.commentAhead && !automaticHeld(kind) && !busy.has(kind) && !(cooldown.get(kind) > Date.now());
    for (const source of sources) {
      const linked = mounted.get(source);
      if (!chat && source.closest(closedThread)) {
        if (linked) arrangeComment(source, linked);
        continue;
      }
      const probe = linked && !current.dual ? linked.node : source;
      if (lookAhead && !active && (visibleComment(probe) || (linked && visibleComment(linked.node)))) {
        const list = source.closest(commentList);
        if (list) {
          const port = scrollport(source);
          const bottom = port === document.documentElement ? innerHeight : Math.min(innerHeight, port.getBoundingClientRect().bottom);
          active = {list, port, bottom};
        }
      }
      if (linked) {
        if (!chat) {
          arrangeComment(source, linked);
          stats.shown++;
        }
        continue;
      }
      if (source.closest('.tubelens-pc-result')) continue;
      if (chat) {
        const row = source.closest(chatRows);
        if (source.closest(deletedChat) || chatDelay?.isHeld?.(row) || !reader.visibleChat(row || source)) continue;
      } else if (!visibleComment(source)) continue;
      if (!chat) stats.visible++;
      const value = chat ? chatText(source) : commentText(source);
      const parts = chat ? (value ? [value] : []) : commentParts(value);
      if (!parts.length || parts.some(part => failedItem(kind,part))) continue;
      const missing = parts.filter(part => chat ? !chatCache.has(part) : !cache.has(key(kind, part)));
      if (missing.length) {
        for (const part of missing) {
          if (!chat && candidates.size >= commentBatch) break;
          if (chat ? !pending.has(key(kind, part)) : !(deferred.get(part) > Date.now())) candidates.add(part);
        }
        continue;
      }
      const translation = chat ? chatCache.get(value) : parts.map(part => cache.get(key(kind, part))).join(' ');
      if (chat) delayedChatResults.delete(value);
      if (!translation || translation === value) continue;
      const node = chat ? makeText('span', 'tubelens-pc-result tubelens-pc-chat-result', translation) : resultBlock(translation);
      const anchor = chat ? source : source.closest(commentExpander) || source;
      const entry = {node, kind, value, anchor, translation};
      if (chat) {
        node.lang = current.target;
        arrangeChat(source, node);
      } else {
        arrangeComment(source, entry);
      }
      mounted.set(source, entry);
      if (!chat) { stats.shown++; stats.visible--; }
    }
    if (lookAhead) addUpcoming(sources, active, candidates);
    const delayedChat = chat && current.delayChat ? heldChatCandidates(candidates) : null;
    if (!chat) {
      // Keep a single light between batches until the next DOM pass
      // actually mounts the result. Long failures and quotas are not work.
      const until = cooldown.get(kind) || 0;
      commentWork = candidates.size > 0 && !automaticHeld(kind) && (until <= Date.now() || until === commentRetryUntil);
      syncLight();
    }
    const values = chat ? chatBatch(candidates, delayedChat) : [...candidates];
    if (values.length) {
      const retry = !chat && [...candidates].find(value => echoed.has(value));
      void translate(kind, retry ? [retry] : values, null, delayedChat);
    }
  }

  // Restored tabs and cached CC tracks can have cues without a fresh timedtext
  // response. Use only the actual current source, never a requested language
  // that the player hasn't selected yet. Keep timed text ahead of live DOM cues.
  let nativeSchedule;
  function playerCues(player, video, now) {
    if (!selectedTrack?.confirmed || !selectedTrack.lang) return [];
    const native = reader.nativeTrack(video);
    if (native && !selectedTrack.ambiguous && sameLanguage(native.language, selectedTrack.lang)) {
      const cues = native.cues;
      if(nativeSchedule?.source!==native || nativeSchedule.auto!==selectedTrack.auto || nativeSchedule.length!==cues.length ||
          nativeSchedule.last!==cues[cues.length-1] || nativeSchedule.first!==cues[0]){
        const raw=reader.nativeRows(native).filter(r=>r.end-r.start<=reader.MAX_CUE_DURATION&&r.source.length<=1000)
          .map(({start,end,source})=>({start,end,value:source}));
        nativeSchedule={source:native,auto:selectedTrack.auto,length:cues.length,last:cues[cues.length-1],first:cues[0],
          rows:reader.sentenceRows(raw,native.language,selectedTrack.auto)};
      }
      const rows=reader.cueWindow(nativeSchedule.rows,now,60);
      if (rows.length) return rows;
    }
    // CC overlays may be marked aria-hidden to avoid speaking the captions
    // twice. Only take drawn caption segments from the confirmed player.
    const pieces = [...player.querySelectorAll('.ytp-caption-window-container .ytp-caption-segment, .caption-window .ytp-caption-segment, ytm-caption-window-renderer .ytp-caption-segment')]
      .filter(el => !el.closest('[hidden], [contenteditable="true"]') && el.getClientRects().length &&
        (player === markedPlayer || getComputedStyle(el).visibility === 'visible'))
      .slice(0, 80);
    // DOM-only captions can have several independent windows, including
    // simultaneous speakers. Keep styling spans in the same line together.
    const lines = new Map();
    for (const el of pieces) {
      const line = selectedTrack.auto ? player :
        el.closest('.caption-visual-line, .caption-window, ytm-caption-window-renderer') || player;
      if (!lines.has(line)) lines.set(line, []);
      lines.get(line).push(el.textContent);
    }
    const rows = [];
    for (const spans of lines.values()) {
      const value = normalize(spans.join(' '));
      if (value && value.length <= 1000) rows.push({start:now, end:now + .5, value});
    }
    return rows;
  }

  // Text tracks already carry timestamps. Translate ahead without taking
  // over playback. Only explicit TL speech capture owns video buffering.
  function paintCaptions() {
    const source = track || selectedTrack;
    ccStats.source = !mode('captions') ? 'off' : !source ? 'no-track' : !source.lang ? 'no-source' :
      source.auto && !current.allowAutoCaptions ? 'asr-off' : language(source.lang) === current.target ? 'same' : 'player';
    if (ccStats.source !== 'player') return removeOverlay();
    const shorts = location.pathname.startsWith('/shorts/');
    const id = page(new URL(location.href)).id;
    const players = document.querySelectorAll('#movie_player, #shorts-player, .html5-video-player, ytm-player');
    const player = [...players].find(node => {
      if (shorts && (!selectedTrack || node.getAttribute('data-tubelens-pc-caption-video') !== id)) return false;
      const v = node.querySelector('video');
      if (!v || v.closest('[hidden], [inert], ytd-reel-video-renderer[aria-hidden="true"]')) return false;
      if (visible(node)) return true;
      // A Chromium variant can position a full-size player outside a
      // zero-height ancestor. Verify a hit on its visible playback surface.
      const r = v.getBoundingClientRect();
      const x = (Math.max(0,r.left)+Math.min(innerWidth,r.right))/2;
      const y = (Math.max(0,r.top)+Math.min(innerHeight,r.bottom))/2;
      return r.width > 0 && r.height > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom &&
        getComputedStyle(v).visibility === 'visible' && node.contains(document.elementFromPoint(x,y));
    });
    const video = player?.querySelector('video');
    if (!video || !Number.isFinite(video.currentTime) || player.matches('.ad-showing,.ad-interrupting')) return removeOverlay();
    if (player.querySelector('.ytp-subtitles-button[aria-pressed="false"]')) {
      ccStats.source = 'cc-off';
      return removeOverlay();
    }
    const now = video.currentTime;
    const windowRows = track ? reader.cueWindow(track.timed, now, 60) : [];
    ccStats.source = track ? 'timed' : source.confirmed ? 'waiting' : 'selecting';
    if (!windowRows.some(row => row.start <= now && now < row.end) && selectedTrack?.confirmed) {
      const fallback = playerCues(player, video, now);
      if (fallback.length) {
        ccStats.source = 'player-cc';
        windowRows.unshift(...fallback);
      }
    }
    ccStats.rows = windowRows.length;
    const lookup=value=>cache.get(key('captions',value));
    const missing=new Set();
    for(const row of windowRows){
      if(!row.parts){
        if(!lookup(row.value)&&!failedItem('captions',row.value))missing.add(row.value);
        continue;
      }
      for(const {unit} of row.parts){
        if(unit.last>now+60||lookup(unit.value)||failedItem('captions',unit.value))continue;
        missing.add(unit.value);
      }
    }
    if (missing.size) void translate('captions', [...missing]);
    const captions = windowRows.filter(row => row.start <= now && row.end > now);
    const translations = captions.map(row => reader.translatedCue(row,lookup,current.target));
    if (!translations.length || translations.some(value => !value)) return removeOverlay();
    const original = [...new Set(captions.map(row => row.value))].join('\n');
    const combined = [...new Set(translations)].join('\n');
    if (combined === original) return removeOverlay();
    if (markedPlayer === player && overlay?.isConnected && overlay.dataset.translation === combined && overlay.dataset.original === original) return;
    removeOverlay();
    overlay = resultBlock(combined);
    overlay.classList.add('tubelens-pc-caption');
    ccStats.shown++;
    overlay.dataset.translation = combined;
    overlay.dataset.original = original;
    player.append(overlay);
    markedPlayer = player;
    player.classList.add('tubelens-pc-captions-visible');
  }

  // One control follows the visible reel, outside YouTube's swipe handlers.
  // It also works before the user connects a translation provider.
  function shortsScrubber() {
    const names = {en:'Shorts playback position',ko:'쇼츠 재생 위치',ja:'ショートの再生位置',
      'zh-Hans':'短视频播放位置','zh-Hant':'Shorts 播放位置',es:'Posición del Short',pt:'Posição do Short',
      de:'Wiedergabeposition des Shorts',fr:'Position de lecture du Short',ru:'Позиция воспроизведения Shorts',
      it:'Posizione dello Short',tr:'Shorts oynatma konumu',ar:'موضع تشغيل الفيديو القصير',
      vi:'Vị trí phát Shorts',id:'Posisi pemutaran Shorts',hi:'Shorts चलाने की स्थिति',th:'ตำแหน่งเล่น Shorts'};
    const range = document.createElement('input');
    range.type = 'range';
    range.className = 'tubelens-pc-shorts-seek';
    range.min = '0';
    range.step = 'any';
    range.setAttribute('aria-label', names[clientLanguage(names)]);
    const tip = document.createElement('span');
    tip.className = 'tubelens-pc-shorts-time';
    tip.setAttribute('aria-hidden', 'true');
    let movie, player, drag, frame, routeId, source, duration;
    const reelSelector = 'ytd-reel-video-renderer,ytm-reel-video-renderer,ytm-shorts-lockup-view-model';
    const id = () => location.pathname.match(/^\/shorts\/([\w-]{1,32})\/?$/)?.[1];
    function active() {
      const videos = document.querySelectorAll('ytd-shorts video, #shorts-player video, ytd-reel-video-renderer video, ytm-reel-video-renderer video, #shorts-container video');
      let best, score = 0;
      for (const video of videos) {
        const reel = video.closest(reelSelector);
        if (video.closest('[hidden],[aria-hidden="true"],.ad-showing,.ad-interrupting,.ytp-live') ||
            !Number.isFinite(video.duration) || video.duration <= 0 || getComputedStyle(video).visibility !== 'visible') continue;
        const r = video.getBoundingClientRect();
        const w = Math.min(innerWidth, r.right) - Math.max(0, r.left);
        const h = Math.min(innerHeight, r.bottom) - Math.max(0, r.top);
        if (w < 90 || h < 80 || h < r.height * 0.45) continue;
        const weight = (reel?.matches('[is-active]:not([is-active="false"])') ? 4 : reel ? 2 : 0) + w*h/(innerWidth*innerHeight);
        if (weight > score) { best = video; score = weight; }
      }
      return best;
    }
    function stamp(seconds) {
      const n = Math.max(0, Math.floor(seconds));
      return Math.floor(n/60) + ':' + String(n%60).padStart(2, '0');
    }
    function draw(seconds) {
      const value = Math.max(0, Math.min(duration, seconds || 0));
      const text = stamp(value) + ' / ' + stamp(duration);
      range.value = String(value);
      range.style.setProperty('--tl-played', value/duration*100 + '%');
      if (tip.textContent !== text) {
        tip.textContent = text;
        range.setAttribute('aria-valuetext', text);
      }
    }
    function stop() {
      const pointer = drag;
      drag = undefined;
      if (pointer != null && range.hasPointerCapture(pointer)) range.releasePointerCapture(pointer);
      range.removeAttribute('data-scrub');
    }
    function hide() {
      stop();
      range.remove();
      tip.remove();
      player?.removeAttribute('data-tubelens-seek');
      movie = player = undefined;
    }
    function sync() {
      if (!contextAlive()) return;
      const key = id();
      const video = key && !document.hidden && document.body && active();
      if (!video) { if (movie) hide(); return; }
      const host = document.fullscreenElement || document.body;
      if (host === video || !host.contains(video)) return hide();
      const parent = video.closest('#shorts-player,#movie_player,.html5-video-player') || video.parentElement;
      if (video !== movie || player !== parent || key !== routeId || video.currentSrc !== source ||
          duration !== video.duration || range.parentNode !== host) {
        hide();
        movie = video;
        player = parent;
        source = video.currentSrc;
        duration = video.duration;
        routeId = key;
        range.max = String(duration);
        player.setAttribute('data-tubelens-seek', '');
        host.append(range, tip);
      }
      const rect = movie.getBoundingClientRect();
      const box = player.getBoundingClientRect();
      const left = Math.max(0, rect.left, box.width ? box.left : 0);
      const right = Math.min(innerWidth, rect.right, box.width ? box.right : innerWidth);
      const bottom = Math.min(innerHeight, rect.bottom, box.height ? box.bottom : innerHeight);
      if (right-left < 90 || bottom < 50) return hide();
      range.style.left = left + 6 + 'px';
      range.style.width = right-left-12 + 'px';
      range.style.top = bottom-24 + 'px';
      tip.style.left = (left+right)/2 + 'px';
      tip.style.top = bottom-53 + 'px';
      if (drag == null) draw(movie.currentTime);
    }
    function valid() {
      return movie && movie.isConnected && routeId === id() && source === movie.currentSrc &&
        duration === movie.duration && movie === active();
    }
    function seek(value) {
      if (!valid()) return hide();
      const time = Math.max(0, Math.min(duration, value));
      try { movie.currentTime = time; draw(time); } catch { hide(); }
    }
    function at(event) {
      const rect = range.getBoundingClientRect();
      return duration * Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    }
    range.addEventListener('blur', () => range.removeAttribute('data-touch'));
    range.addEventListener('pointerdown', event => {
      event.stopPropagation();
      if (event.button !== 0 || !event.isPrimary || drag != null) return;
      if (!valid()) return hide();
      event.preventDefault();
      range.focus({preventScroll:true});
      range.setAttribute('data-touch','');
      range.setPointerCapture(event.pointerId);
      drag = event.pointerId;
      range.setAttribute('data-scrub','');
      draw(at(event));
    });
    range.addEventListener('pointermove', event => {
      if (drag === event.pointerId) draw(at(event));
    });
    range.addEventListener('pointerup', event => {
      event.stopPropagation();
      if (drag !== event.pointerId) return;
      seek(at(event));
      stop();
    });
    for (const name of ['pointercancel','lostpointercapture']) range.addEventListener(name, event => {
      if (drag === event.pointerId) { stop(); sync(); }
    });
    for (const name of ['click','dblclick','mousedown','mouseup','keyup']) range.addEventListener(name, e => e.stopPropagation());
    range.addEventListener('input', () => { if (drag == null) seek(range.valueAsNumber); });
    range.addEventListener('keydown', event => {
      range.removeAttribute('data-touch');
      if (!movie) return;
      const now = movie.currentTime;
      const time = {ArrowLeft:now-5,ArrowRight:now+5,ArrowUp:now+5,ArrowDown:now-5,Home:0,End:duration}[event.key];
      if (typeof time !== 'number') return;
      event.stopPropagation();
      event.preventDefault();
      seek(time);
    });
    const queue = () => {
      if (!frame && (movie || id())) frame = requestAnimationFrame(() => { frame = 0; sync(); });
    };
    for (const event of ['scroll','resize','fullscreenchange','loadedmetadata','durationchange','emptied','yt-navigate-finish'])
      window.addEventListener(event,queue,{capture:true,passive:true,signal});
    window.addEventListener('pagehide',hide,{signal});
    signal.addEventListener('abort',()=>{cancelAnimationFrame(frame);hide();},{once:true});
    sync.currentVideo=()=>movie;
    return sync;
  }
  const syncShorts = isTop ? shortsScrubber() : null;
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncShorts?.();},{signal});
  const speechControl = isTop && typeof tubeLensSpeech==='function' ?
    tubeLensSpeech({extension,clientLanguage,page,requestTranslation,chatDelay,accountKey,contextAlive,sendToHost,signal,
      shortVideo:()=>syncShorts?.currentVideo(),
      getHold: providers => providers.map(provider => {
        const scope = accountKey(provider);
        const delay = (providerCooldown.get(scope) || 0) - Date.now();
        return accountStops.has(scope) ? {error:accountStops.get(scope)} : delay > 0 ? {error:'rate',retryAfterMs:delay} : null;
      }).find(Boolean),
      onFailure: (providers,response,revision) => {
        for (const provider of response?.provider && providers.includes(response.provider) ? [response.provider] : providers)
          observeProtection(accountKey(provider),response,revision);
      },
      protectionRevision: () => protectionRevision,
      errorLabel: (error,delay) => protectionLabel(error) || rateLabel(error,delay)}) : null;

  // A watch navigation can insert thousands of nodes while the first
  // frame is still loading. Keep manual controls and the caption listener
  // available, but leave the player and automatic comment layout alone.
  function awaitingFrame() {
    if (!isTop || location.pathname !== '/watch') return false;
    const movie = document.getElementById('movie_player')?.querySelector('video');
    return !!movie && movie.readyState < 2 && !movie.error &&
      !!(movie.currentSrc || movie.src || movie.srcObject);
  }

  function tick() {
    if (!contextAlive()) return;
    syncShorts?.();
    lastTick = Date.now();
    const url = new URL(location.href);
    const info = page(url);
    const nextRoute = info.chat ? chatRoute(url) : info.id ? `${location.pathname}:${info.id}` : '';
    if (route !== nextRoute) {
      leaveVideo(nextRoute);
      route = nextRoute;
    }
    speechControl?.sync(current,info.id);
    updateCapture(Boolean(isTop && info.id && !document.hidden && !speechControl?.active() && mode('captions')));
    if (document.hidden) return removeOverlay();
    if (info.chat) scanSocial('chat');
    if (!isTop || !info.id) return;
    scanManual();
    if (awaitingFrame() && !speechControl?.active()) return;
    scanSocial('comments');
    if(speechControl?.active())removeOverlay();
    else paintCaptions();
  }

  document.addEventListener('tubelens-pc-caption-ready', () => updateCapture(captureOn, true), {signal});
  function sameLanguage(a, b) {
    if (!a || !b) return false;
    if (a.toLowerCase() === b.toLowerCase()) return true;
    // A regional track may be requested by its base code. Do not merge
    // two explicit variants such as pt-PT and pt-BR, or Hans and Hant.
    return (!a.includes('-') || !b.includes('-')) && !!language(a) && language(a) === language(b);
  }
  const matchesSelected = item => item.id === selectedTrack.id && sameLanguage(item.lang, selectedTrack.lang) && item.auto === selectedTrack.auto &&
    (item.trackId || '') === selectedTrack.trackId;
  document.addEventListener('tubelens-pc-caption-selected', event => {
    if (!captureOn) return;
    try {
      const value = JSON.parse(event.detail);
      if (value.id !== page(new URL(location.href)).id || typeof value.lang !== 'string') return;
      if (value.lang && !/^[a-z]{2,3}(?:-[a-z0-9]{1,8}){0,3}$/i.test(value.lang)) return;
      const next = {id: value.id, lang: value.lang.toLowerCase(), auto: value.auto === true, confirmed: value.confirmed === true,
        trackId: captionTrackId(value.trackId), ambiguous: value.ambiguous === true, detail:event.detail};
      if (selectedTrack?.id !== next.id || selectedTrack.trackId !== next.trackId ||
          selectedTrack.lang !== next.lang || selectedTrack.auto !== next.auto) {
        captionRevision++;
        cancelRows('captions');
      }
      selectedTrack = next;
      if (!track || !matchesSelected(track)) {
        track = null;
        removeOverlay();
      }
      schedule();
      if (track || language(value.lang) === current.target) {
        queueMicrotask(() => {
          if (selectedTrack === next) document.dispatchEvent(new CustomEvent('tubelens-pc-caption-loaded', {detail:next.detail}));
        });
      }
    } catch {}
  }, {signal});
  document.addEventListener('tubelens-pc-caption-data', event => {
    if (!captureOn || !mode('captions') || document.hidden) return;
    const now = Date.now();
    if (now >= captureWindow) {
      captureWindow = now + 1000;
      captures = 0;
    }
    if (captures >= 8) return;
    captures++;
    let detail;
    try { detail = event.detail; } catch { return; }
    const incoming = parseCapture(detail, page(new URL(location.href)).id);
    if (!incoming || (incoming.auto && !current.allowAutoCaptions)) return;
    const score = t => rank(t.lang, current.captionPriority, t.auto);
    if (selectedTrack?.id === incoming.id ? !matchesSelected(incoming) :
      incoming.trackId || track?.id === incoming.id && score(incoming) > score(track)) return;
    if (track?.id === incoming.id && track.lang === incoming.lang && track.auto === incoming.auto &&
        track.trackId === incoming.trackId) {
      const first = incoming.rows[0].start;
      const last = incoming.rows.at(-1).start;
      const before = reader.cueLowerBound(track.rows, first);
      let after = reader.cueLowerBound(track.rows, last);
      while (track.rows[after]?.start === last) after++;
      if (incoming.rows.length < 250) {
        const rows = new Map(track.rows.slice(before, after).map(row => [`${row.start}|${row.value}`, row]));
        for (const row of incoming.rows) rows.set(`${row.start}|${row.value}`, row);
        incoming.rows = [...rows.values()].sort((a, b) => a.start - b.start);
      }
      if (before > 0 || after < track.rows.length) {
        // A large response may cover a single seek range in an archived stream.
        incoming.rows = track.rows.slice(0, before).concat(incoming.rows, track.rows.slice(after));
      }
      if (incoming.rows.length > 250) {
        const video = document.querySelector('[data-tubelens-pc-caption-video] video') ||
          document.querySelector('#movie_player video');
        incoming.rows = fitCaptionRows(incoming.rows, video?.currentTime ?? first);
      }
    }
    incoming.timed=reader.sentenceRows(incoming.rows,incoming.lang,incoming.auto);
    track = incoming;
    document.dispatchEvent(new CustomEvent('tubelens-pc-caption-loaded', {detail:selectedTrack?.detail}));
    schedule();
  }, {signal});

  const applySettings = (value, promptChanged = false) => {
    if (!contextAlive()) return;
    const next = settings(value);
    if (promptChanged) { promptRevision++; speechControl?.clearHistory?.(); }
    if (!promptChanged && JSON.stringify({...next, dual: current.dual, displayOrder: current.displayOrder, delayChat:current.delayChat,
      modelBlocked: current.modelBlocked, autoStop: current.autoStop}) === JSON.stringify(current)) {
      const recovered = current.modelBlocked && !next.modelBlocked || current.autoStop && !next.autoStop;
      const layoutChanged = next.dual !== current.dual || next.displayOrder !== current.displayOrder;
      current = next;
      if (recovered) {
        cooldown.clear();
        scheduleRows();
      }
      if (!layoutChanged) return;
      for (const [source, entry] of mounted) {
        if (!source.isConnected) continue;
        if (entry.kind === 'chat') arrangeChat(source, entry.node);
        else arrangeComment(source, entry);
      }
      for (const [source, entry] of manual) {
        if (source.isConnected && entry.result?.classList.contains('tubelens-pc-result')) arrangeManual(source, entry);
      }
      return;
    }
    const sourceAllowed = !track?.auto || next.allowAutoCaptions;
    clear(false, sourceAllowed && next.consent && next.enabled && next.captions && mode('captions'));
    current = next;
    tick();
  };
  let settingsUpdated = false;
  const updateNotes = globalThis.TubeLensUpdateNotes;
  if (updateNotes && isTop && !page(new URL(location.href)).chat) {
    let checkingNotes;
    let showedNotes = false;
    function checkNotes() {
      if (checkingNotes || showedNotes || document.hidden || !document.body || document.fullscreenElement || !contextAlive()) return;
      const locale = clientLanguage(videoLabels);
      checkingNotes = sendToHost({type: 'updateNotesClaim', locale}).then(result => {
        if (signal.aborted || result?.version !== updateNotes.version) return;
        const notice = updateNotes.render(document, locale, {history: result.history, from: result.from, dismiss: () => notice.remove()});
        signal.addEventListener('abort',()=>notice.remove(),{once:true});
        notice.classList.add('tubelens-pc-update-toast');
        document.body.append(notice);
        showedNotes = true;
      }).catch(() => {}).finally(() => { checkingNotes = undefined; });
    }
    document.addEventListener('DOMContentLoaded', checkNotes, {once: true,signal});
    document.addEventListener('visibilitychange', checkNotes, {signal});
    document.addEventListener('fullscreenchange', checkNotes, {signal});
    window.addEventListener('pageshow', checkNotes, {signal});
    extension.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || changes.updateNotesState?.newValue?.pending !== updateNotes.version) return;
      if (checkingNotes) void checkingNotes.then(checkNotes);
      else checkNotes();
    });
    checkNotes();
  }
  extension.storage.onChanged.addListener((changes, area) => {
    if (!contextAlive()) return;
    if (area === 'local' && ('connections' in changes || 'sessionProfile' in changes)) {
      speechControl?.clearHistory?.();
      for (const [scope, error] of accountStops) {
        if (['signed_out','key_rejected','quota_exhausted'].includes(error)) accountStops.delete(scope);
      }
      cooldown.clear();
      if (page(new URL(location.href)).chat) clear(false);
      scheduleRows();
    }
    if (area === 'local' && Object.hasOwn(changes, 'settings')) {
      settingsUpdated = true;
      const {oldValue, newValue} = changes.settings;
      applySettings(newValue, (oldValue?.translationPrompt || '') !== (newValue?.translationPrompt || ''));
    }
  });
  void extension.storage.local.get('settings').then(values => {
    if (!settingsUpdated) applySettings(values.settings);
  }).catch(() => {});
  for (const name of ['DOMContentLoaded', 'yt-navigate-finish', 'scroll', 'loadeddata', 'timeupdate', 'seeked', 'visibilitychange']) {
    document.addEventListener(name, schedule, {capture: true, passive: true,signal});
  }
  window.addEventListener('pagehide', () => clear(false),{signal});
  window.addEventListener('pageshow', schedule,{signal});
  const observeRows = new MutationObserver(records => {
    if (document.hidden || !mode(isTop ? 'comments' : 'chat') || awaitingFrame()) return;
    // Ignore the player's animation churn and our own output. Check each batch of DOM changes once.
    const selector = isTop ? selectors.comments : selectors.chat;
    for (const record of records) {
      const parent = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      if (!parent || parent.closest('.tubelens-pc-result')) continue;
      if (isTop && location.pathname === '/watch' && parent.closest('#movie_player')) continue;
      if (parent.closest(selector) || (isTop && parent.closest(commentExpander)?.querySelector(selector)) ||
          [...record.addedNodes].some(node => node.nodeType === 1 &&
          !node.matches('.tubelens-pc-result') && (node.matches(selector) || node.querySelector(selector)))) {
        // A chat entry needs a frame-level response. A burst of comment
        // mutations only needs one pass in the normal 160 ms scan window.
        if (isTop) schedule();
        else scheduleRows();
        return;
      }
    }
  });
  observeRows.observe(document, {subtree:true,childList:true,characterData:true,attributes:true,
    attributeFilter:['aria-expanded','expanded','is-expanded','collapsed','hidden','is-deleted','deleted']});
  const poll=setInterval(tick, 450);
  signal.addEventListener('abort',()=>{
    clearInterval(poll);
    clearTimeout(pendingTick);
    clearTimeout(noticeTimer);
    cancelAnimationFrame(fastFrame);
    observeRows.disconnect();
    protectionNotice?.remove();
    speechControl?.dispose?.();
    recent.clear();
    clear();
  },{once:true});
  tick();
})();
