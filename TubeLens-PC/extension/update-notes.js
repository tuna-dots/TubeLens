// SPDX-License-Identifier: GPL-3.0-only
'use strict';

globalThis.TubeLensUpdateNotes = (() => {
  const version = '0.1.34';
  const translations = {
    "ko": [
      "업데이트 안내",
      "닫기",
      "영상 지연, 채팅 동기화, 채팅 자동 번역을 함께 켜면 도착한 채팅을 미리 번역해 영상에 맞춰 보여 줘요.",
      "채팅이 표시되기 전에 영상을 닫아도 이미 보낸 요청은 사용량에 포함될 수 있어요."
    ],
    "en": [
      "What’s new",
      "Dismiss",
      "With video delay, chat sync and automatic chat translation enabled, incoming messages are translated ahead of display and shown in sync with playback.",
      "Requests already sent may count toward usage even if you leave before seeing the messages."
    ],
    "ja": [
      "更新内容",
      "閉じる",
      "動画の遅延、チャット同期、チャットの自動翻訳を有効にすると、届いたメッセージを先に翻訳し、再生に合わせて表示します。",
      "表示前に動画を閉じても、送信済みのリクエストは利用量に含まれる場合があります。"
    ],
    "zh-Hans": [
      "更新内容",
      "关闭",
      "同时开启视频延迟、聊天同步和聊天自动翻译后，收到的消息会提前翻译，随播放进度显示。",
      "即使在消息显示前关闭视频，已发送的请求也可能计入用量。"
    ],
    "zh-Hant": [
      "更新內容",
      "關閉",
      "同時開啟影片延遲、聊天室同步和聊天自動翻譯後，收到的訊息會預先翻譯，配合播放進度顯示。",
      "即使在訊息顯示前關閉影片，已送出的請求仍可能計入用量。"
    ],
    "es": [
      "Novedades",
      "Cerrar",
      "Con el retardo de vídeo, la sincronización del chat y la traducción automática del chat activos, los mensajes se traducen al llegar y se muestran al ritmo del vídeo.",
      "Las solicitudes enviadas pueden consumir cuota aunque cierres el vídeo antes de ver los mensajes."
    ],
    "pt": [
      "Novidades",
      "Fechar",
      "Com o atraso do vídeo, a sincronização do chat e a tradução automática do chat ativados, as mensagens são traduzidas com antecedência e exibidas em sincronia com o vídeo.",
      "Os pedidos enviados podem contar para o consumo mesmo se você sair antes de ver as mensagens."
    ],
    "de": [
      "Neuerungen",
      "Schließen",
      "Wenn Videoverzögerung, Chatsynchronisierung und automatische Chatübersetzung aktiv sind, werden eingehende Nachrichten vorab übersetzt und passend zum Video angezeigt.",
      "Bereits gesendete Anfragen können auch dann zählen, wenn du das Video vor der Anzeige schließt."
    ],
    "fr": [
      "Nouveautés",
      "Fermer",
      "Si le décalage vidéo, la synchronisation du chat et sa traduction automatique sont activés, les messages reçus sont traduits à l’avance et affichés au rythme de la vidéo.",
      "Les requêtes envoyées peuvent être décomptées même si vous quittez la vidéo avant de voir les messages."
    ],
    "ru": [
      "Что нового",
      "Закрыть",
      "Если включены задержка видео, синхронизация и автоперевод чата, поступившие сообщения переводятся заранее и показываются в нужный момент видео.",
      "Отправленные запросы могут учитываться в расходах, даже если закрыть видео до показа сообщений."
    ],
    "it": [
      "Novità",
      "Chiudi",
      "Con ritardo video, sincronizzazione della chat e traduzione automatica della chat attivi, i messaggi ricevuti vengono tradotti in anticipo e mostrati in sincronia con il video.",
      "Le richieste inviate possono essere conteggiate anche se chiudi il video prima di vedere i messaggi."
    ],
    "tr": [
      "Yenilikler",
      "Kapat",
      "Video gecikmesi, sohbet eşitleme ve otomatik sohbet çevirisi açıkken gelen mesajlar önceden çevrilir ve videoyla eş zamanlı gösterilir.",
      "Mesajları görmeden videoyu kapatsanız da gönderilen istekler kullanıma sayılabilir."
    ],
    "ar": [
      "ما الجديد",
      "إغلاق",
      "عند تفعيل تأخير الفيديو ومزامنة الدردشة وترجمتها تلقائيًا، تُترجم الرسائل الواردة مسبقًا وتظهر في وقتها مع الفيديو.",
      "قد تُحتسب الطلبات المرسلة حتى لو أغلقت الفيديو قبل ظهور الرسائل."
    ],
    "vi": [
      "Tính năng mới",
      "Đóng",
      "Khi bật độ trễ video, đồng bộ và tự động dịch cuộc trò chuyện, tin nhắn đến sẽ được dịch trước và hiển thị đúng lúc trong video.",
      "Yêu cầu đã gửi có thể được tính vào mức sử dụng dù bạn đóng video trước khi thấy tin nhắn."
    ],
    "id": [
      "Yang baru",
      "Tutup",
      "Jika penundaan video, sinkronisasi chat, dan terjemahan chat otomatis aktif, pesan masuk diterjemahkan lebih awal dan ditampilkan sesuai waktu video.",
      "Permintaan terkirim bisa tetap dihitung meski video ditutup sebelum pesan terlihat."
    ],
    "hi": [
      "नया क्या है",
      "बंद करें",
      "वीडियो में देरी, चैट सिंक और चैट का अपने आप अनुवाद चालू होने पर आने वाले मैसेज पहले ही अनुवाद हो जाते हैं और वीडियो के साथ सही समय पर दिखते हैं।",
      "मैसेज दिखने से पहले वीडियो बंद करने पर भी भेजे गए अनुरोध उपयोग में गिने जा सकते हैं।"
    ],
    "th": [
      "มีอะไรใหม่",
      "ปิด",
      "เมื่อเปิดการหน่วงวิดีโอ การซิงค์แชต และการแปลแชตอัตโนมัติ ระบบจะแปลข้อความที่ได้รับล่วงหน้าและแสดงให้ตรงกับวิดีโอ",
      "คำขอที่ส่งไปแล้วอาจถูกนับเป็นการใช้งานแม้จะปิดวิดีโอก่อนเห็นข้อความ"
    ]
  };
  function render(document, locale, {dismiss} = {}) {
    const lang = Object.hasOwn(translations, locale) ? locale : 'en';
    const [title, close, ...notes] = translations[lang];
    const section = document.createElement('section');
    section.className = 'tubelens-pc-update-notes';
    section.lang = lang;
    section.dir = lang === 'ar' ? 'rtl' : 'ltr';
    const heading = document.createElement('h3');
    const release = document.createElement('bdi');
    release.textContent = `TubeLens ${version}`;
    heading.append(release, ` · ${title}`);
    const list = document.createElement('ul');
    for (const note of notes) {
      const item = document.createElement('li');
      item.textContent = note;
      list.append(item);
    }
    section.append(heading, list);
    if (dismiss) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = close;
      button.addEventListener('click', dismiss);
      section.append(button);
    }
    return section;
  }

  return {version, render};
})();
