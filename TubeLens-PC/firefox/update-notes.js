// SPDX-License-Identifier: GPL-3.0-only
'use strict';

globalThis.TubeLensUpdateNotes = (() => {
  const version = '0.1.21';
  const translations = {
    en: ['What’s new', 'Dismiss',
      'Use the Translation prompt tab in Settings to set preferred terms and tone. The Translate button now stays visible while you compose text. Translate comment, reply, and live chat drafts before posting. TubeLens never posts them for you.',
      'Temporary model list errors preserve your automatic translation setting. Automatic translation pauses for a model if access is denied.',
      'Open settings screens stay in sync. If the model or destination changes after you review sample test costs, the request is stopped. Compatible APIs can return compressed model lists. Key and permission errors are shown separately, and sample tests count toward the per-minute request limit.',
      'Subtitle changes work between tracks in the same language. Switching videos cancels the previous video’s subtitle and comment requests.',
    ],
    ko: ['업데이트 안내', '닫기',
      '설정의 번역 프롬프트에서 원하는 용어와 말투를 지정할 수 있습니다. 한글을 입력할 때 번역 버튼이 깜빡이던 문제를 고쳤습니다. 댓글·답글·실시간 채팅 초안을 게시 전에 번역할 수 있습니다. 튜브렌즈가 대신 게시하지 않습니다.',
      '일시적인 모델 목록 오류가 발생해도 자동 번역 설정을 유지합니다. 권한 오류가 발생한 모델의 자동 번역은 일시 중지됩니다.',
      '열린 설정 화면에 모델과 자동 번역 변경을 반영하고, 예문 확인 후 모델이나 대상이 바뀌면 요청을 중단합니다. 호환 API의 압축 모델 목록을 읽고, 키 오류와 권한 오류를 구분하며, 예문 테스트에도 분당 요청 한도를 적용합니다.',
      '같은 언어의 자막 트랙 전환을 감지하고, 영상을 바꾸면 이전 영상의 자막·댓글 요청을 취소합니다.',
    ],
    ja: ['更新内容', '閉じる',
      '設定の翻訳プロンプトで用語や口調を指定できます。文字変換中に翻訳ボタンがちらつく問題も修正しました。 コメント、返信、ライブチャットの下書きを投稿前に翻訳できます。自動で投稿されることはありません。',
      'モデル一覧の取得で一時的なエラーが起きても、自動翻訳の設定が維持されます。 アクセスが拒否されたモデルの自動翻訳を一時停止します。',
      '開いている設定画面は同期されます。例文テストの料金を確認した後にモデルや送信先が変わると、リクエストを中止します。 互換APIの圧縮されたモデル一覧に対応し、キーと権限のエラーを区別します。例文テストも1分あたりのリクエスト上限に含まれます。',
      '同じ言語の字幕トラックを切り替えられます。動画を切り替えると、前の動画の字幕とコメントのリクエストをキャンセルします。',
    ],
    es: ['Novedades', 'Cerrar',
      'Define la terminología y el tono en la pestaña de instrucciones de traducción de Ajustes. El botón Traducir ya no parpadea al escribir. Traduce borradores de comentarios, respuestas y mensajes del chat en directo. TubeLens nunca los publica por ti.',
      'Los errores temporales al cargar los modelos conservan tu ajuste de traducción automática. La traducción automática se pausa para el modelo si se deniega el acceso.',
      'Las pantallas de ajustes abiertas se sincronizan. Si el modelo o el destino cambia tras consultar el coste de la prueba, se cancela la solicitud. Las API compatibles admiten listas de modelos comprimidas y distinguen los errores de clave de los de permisos. Las pruebas cuentan para el límite de solicitudes por minuto.',
      'Puedes cambiar entre pistas de subtítulos en el mismo idioma. Al cambiar de vídeo, se cancelan las solicitudes de subtítulos y comentarios del anterior.',
    ],
    'zh-Hans': ['更新内容', '关闭',
      '在设置的翻译提示词选项卡中指定用词和语气。修复了输入文字时翻译按钮闪烁的问题。 可在发布前翻译评论、回复和直播聊天草稿。TubeLens 不会代你发布。',
      '模型列表暂时无法加载时，仍会保留自动翻译设置。 如果模型访问被拒绝，将暂停该模型的自动翻译。',
      '已打开的设置界面会同步更新。确认例句测试费用后，如果模型或请求地址发生变化，应用会取消请求。 兼容 API 支持压缩模型列表，并分别提示密钥错误和权限错误。例句测试也计入每分钟请求上限。',
      '支持切换同一语言的字幕轨道。切换视频时会取消上一个视频的字幕和评论请求。',
    ],
    'zh-Hant': ['更新內容', '關閉',
      '在設定的翻譯提示詞分頁指定用詞和語氣。已修正輸入文字時翻譯按鈕閃爍的問題。 可在發布前翻譯留言、回覆和直播聊天室草稿。TubeLens 不會代你發布。',
      '模型清單暫時無法載入時，會保留自動翻譯設定。 如果模型存取遭拒，將暫停該模型的自動翻譯。',
      '已開啟的設定畫面會同步更新。確認例句測試費用後，若模型或傳送目的地變更，應用程式會取消請求。 相容 API 支援壓縮模型清單，並分別提示金鑰錯誤和權限錯誤。例句測試也計入每分鐘請求上限。',
      '支援切換同語言的字幕軌。切換影片時會取消上一部影片的字幕和留言請求。',
    ],
    pt: ['Novidades', 'Fechar',
      'Defina termos e tom na aba de instruções de tradução nas configurações. O botão Traduzir não pisca mais ao digitar. Traduza rascunhos de comentários, respostas e mensagens do chat ao vivo. O TubeLens nunca publica por você.',
      'Erros temporários na lista de modelos preservam sua configuração de tradução automática. A tradução automática é pausada para o modelo se o acesso for negado.',
      'As telas de configurações abertas são sincronizadas. Se o modelo ou o destino mudar depois de você conferir os custos do teste, a solicitação é cancelada. As APIs compatíveis aceitam listas de modelos compactadas e distinguem erros de chave de erros de permissão. Os testes contam para o limite de solicitações por minuto.',
      'Alterne entre faixas de legenda no mesmo idioma. Ao trocar de vídeo, as solicitações de legendas e comentários do vídeo anterior são canceladas.',
    ],
    fr: ['Nouveautés', 'Fermer',
      'Choisissez vos termes et le ton dans l’onglet des consignes de traduction des paramètres. Le bouton Traduire ne clignote plus pendant la saisie. Traduisez vos brouillons de commentaires, de réponses et de messages du chat en direct. TubeLens ne les publie jamais à votre place.',
      'Les erreurs temporaires de chargement des modèles préservent le réglage de traduction automatique. La traduction automatique est suspendue pour le modèle si son accès est refusé.',
      'Les écrans de paramètres ouverts restent synchronisés. Si le modèle ou la destination change après l’affichage des frais du test, la requête est annulée. Les API compatibles gèrent les listes de modèles compressées et distinguent les erreurs de clé et d’autorisation. Les essais comptent dans la limite de requêtes par minute.',
      'Vous pouvez changer de piste de sous-titres dans une même langue. Changer de vidéo annule les requêtes de sous-titres et de commentaires de la vidéo précédente.',
    ],
    de: ['Neuerungen', 'Schließen',
      'Lege in den Einstellungen unter Übersetzungsanweisungen Begriffe und Tonfall fest. Die Schaltfläche zum Übersetzen flackert beim Tippen nicht mehr. Übersetze Entwürfe für Kommentare, Antworten und Livechat-Nachrichten. TubeLens sendet sie nie für dich ab.',
      'Bei vorübergehenden Fehlern der Modellliste bleibt die Einstellung für automatische Übersetzung erhalten. Bei verweigertem Zugriff pausiert die automatische Übersetzung für dieses Modell.',
      'Geöffnete Einstellungen bleiben synchron. Ändert sich nach dem Prüfen der Testkosten das Modell oder das Ziel, wird die Anfrage abgebrochen. Kompatible APIs unterstützen komprimierte Modelllisten und unterscheiden Schlüssel- von Berechtigungsfehlern. Beispieltests zählen zum Anfragelimit pro Minute.',
      'Untertitelspuren derselben Sprache lassen sich wechseln. Beim Videowechsel werden die Untertitel- und Kommentaranfragen des vorherigen Videos abgebrochen.',
    ],
    it: ['Novità', 'Chiudi',
      'Scegli termini e tono nella scheda delle istruzioni di traduzione nelle impostazioni. Il pulsante Traduci non lampeggia più mentre scrivi. Traduci le bozze di commenti, risposte e messaggi della chat dal vivo. TubeLens non le pubblica al posto tuo.',
      'Gli errori temporanei nel caricamento dei modelli preservano l’impostazione della traduzione automatica. Se viene negato l’accesso a un modello, la traduzione automatica con quel modello si interrompe.',
      'Le schermate delle impostazioni aperte restano sincronizzate. Se il modello o la destinazione cambia dopo la verifica dei costi del test, la richiesta viene annullata. Le API compatibili gestiscono elenchi di modelli compressi e distinguono gli errori di chiave da quelli di autorizzazione. I test contano nel limite di richieste al minuto.',
      'Puoi cambiare traccia di sottotitoli nella stessa lingua. Quando cambi video, le richieste di sottotitoli e commenti del video precedente vengono annullate.',
    ],
    ru: ['Что нового', 'Закрыть',
      'Задайте термины и тон на вкладке инструкций по переводу в настройках. Кнопка перевода больше не мигает при вводе текста. Переводите черновики комментариев, ответов и сообщений в прямом эфире. TubeLens не отправляет их за вас.',
      'Временные ошибки загрузки списка моделей сохраняют настройку автоматического перевода. Если доступ к модели запрещён, автоматический перевод с её помощью приостанавливается.',
      'Открытые экраны настроек синхронизируются. Если модель или адрес меняются после просмотра стоимости теста, запрос отменяется. Поддерживаются сжатые списки моделей совместимых API, а ошибки ключа и прав доступа отображаются отдельно. Тесты учитываются в лимите запросов в минуту.',
      'Поддерживается смена дорожек субтитров на одном языке. При смене видео запросы субтитров и комментариев предыдущего видео отменяются.',
    ],
    hi: ['नया क्या है', 'बंद करें',
      'सेटिंग में अनुवाद निर्देश टैब पर शब्दावली और लहजा चुनें। टाइप करते समय अनुवाद बटन अब नहीं झिलमिलाता। पोस्ट करने से पहले टिप्पणियों, जवाबों और लाइव चैट के ड्राफ़्ट का अनुवाद करें। TubeLens आपकी ओर से उन्हें पोस्ट नहीं करता।',
      'मॉडल सूची लोड करने में अस्थायी त्रुटि होने पर अपने आप अनुवाद की सेटिंग बनी रहती है। किसी मॉडल की अनुमति न मिलने पर उस मॉडल के लिए अपने आप अनुवाद रुक जाता है।',
      'खुली सेटिंग स्क्रीन एक-दूसरे से सिंक रहती हैं। परीक्षण का शुल्क देखने के बाद मॉडल या गंतव्य बदलने पर अनुरोध रद्द हो जाता है। संगत API की संपीड़ित मॉडल सूचियाँ पढ़ी जा सकती हैं। कुंजी और अनुमति की त्रुटियाँ अलग दिखती हैं। उदाहरण जाँच भी प्रति मिनट अनुरोध सीमा में गिनी जाती है।',
      'एक ही भाषा के अलग-अलग सबटाइटल ट्रैक चुन सकते हैं। वीडियो बदलने पर पिछले वीडियो के सबटाइटल और टिप्पणियों के अनुरोध रद्द हो जाते हैं।',
    ],
    id: ['Yang baru', 'Tutup',
      'Atur istilah dan gaya bahasa di tab instruksi terjemahan dalam setelan. Tombol Terjemahkan tidak lagi berkedip saat mengetik. Terjemahkan draf komentar, balasan, dan pesan live chat. TubeLens tidak mempostingnya untuk Anda.',
      'Setelan terjemahan otomatis tetap tersimpan saat daftar model gagal dimuat sementara. Terjemahan otomatis untuk model tersebut dijeda jika akses ditolak.',
      'Halaman pengaturan yang terbuka tetap sinkron. Jika model atau tujuan berubah setelah biaya uji ditinjau, permintaan dibatalkan. API yang kompatibel mendukung daftar model terkompresi dan membedakan kesalahan kunci dari kesalahan izin. Pengujian dihitung dalam batas permintaan per menit.',
      'Anda dapat beralih di antara trek subtitel dengan bahasa yang sama. Beralih video membatalkan permintaan subtitel dan komentar untuk video sebelumnya.',
    ],
    vi: ['Tính năng mới', 'Đóng',
      'Đặt thuật ngữ và giọng điệu trong thẻ hướng dẫn dịch ở phần cài đặt. Nút Dịch không còn nhấp nháy khi nhập. Dịch bản nháp bình luận, câu trả lời và tin nhắn trò chuyện trực tiếp. TubeLens không tự đăng thay bạn.',
      'Lỗi tạm thời khi tải danh sách mô hình vẫn giữ nguyên cài đặt dịch tự động. Tính năng dịch tự động tạm dừng với mô hình bị từ chối truy cập.',
      'Các màn hình cài đặt đang mở được đồng bộ. Nếu mô hình hoặc máy chủ đích thay đổi sau khi xem chi phí thử nghiệm, yêu cầu sẽ bị hủy. API tương thích hỗ trợ danh sách mô hình nén và phân biệt lỗi khóa với lỗi quyền truy cập. Bài kiểm tra được tính vào giới hạn yêu cầu mỗi phút.',
      'Có thể chuyển giữa các bản phụ đề cùng ngôn ngữ. Khi đổi video, các yêu cầu phụ đề và bình luận của video trước sẽ bị hủy.',
    ],
    th: ['มีอะไรใหม่', 'ปิด',
      'กำหนดคำศัพท์และน้ำเสียงในแท็บคำสั่งการแปลในการตั้งค่า ปุ่มแปลจะไม่กะพริบขณะพิมพ์อีกต่อไป แปลฉบับร่างความคิดเห็น ข้อความตอบกลับ และข้อความแชทสดได้ก่อนโพสต์ TubeLens จะไม่โพสต์แทนคุณ',
      'ระบบเก็บการตั้งค่าการแปลอัตโนมัติไว้เมื่อโหลดรายการโมเดลไม่สำเร็จชั่วคราว ระบบจะหยุดแปลอัตโนมัติชั่วคราวสำหรับโมเดลที่ถูกปฏิเสธการเข้าถึง',
      'หน้าการตั้งค่าที่เปิดอยู่จะอัปเดตพร้อมกัน หากโมเดลหรือปลายทางเปลี่ยนหลังจากตรวจสอบค่าใช้จ่ายในการทดสอบ ระบบจะยกเลิกคำขอ รองรับรายการโมเดลแบบบีบอัดจาก API ที่เข้ากันได้ และแยกข้อผิดพลาดของคีย์ออกจากข้อผิดพลาดด้านสิทธิ์ การทดสอบจะนับรวมในขีดจำกัดคำขอต่อนาที',
      'สลับแทร็กคำบรรยายในภาษาเดียวกันได้ เมื่อเปลี่ยนวิดีโอ ระบบจะยกเลิกคำขอคำบรรยายและความคิดเห็นของวิดีโอก่อนหน้า',
    ],
    ar: ['ما الجديد', 'إغلاق',
      'حدّد المصطلحات والأسلوب في علامة تبويب تعليمات الترجمة في الإعدادات. لم يعد زر الترجمة يومض أثناء الكتابة. ترجم مسودات التعليقات والردود ورسائل الدردشة المباشرة. لا ينشرها TubeLens نيابةً عنك.',
      'تظل إعدادات الترجمة التلقائية محفوظة عند حدوث خطأ مؤقت في تحميل قائمة النماذج. تتوقف الترجمة التلقائية مؤقتًا للنموذج عند رفض الوصول إليه.',
      'تتزامن شاشات الإعدادات المفتوحة. إذا تغيّر النموذج أو وجهة الإرسال بعد مراجعة تكلفة الاختبار، يُلغى الطلب. تدعم الواجهات المتوافقة قوائم النماذج المضغوطة، وتُعرض أخطاء المفتاح والأذونات بشكل منفصل. تُحتسب الاختبارات ضمن حد الطلبات في الدقيقة.',
      'يمكن تبديل مسارات الترجمة النصية باللغة نفسها. عند تبديل الفيديو، تُلغى طلبات الترجمة النصية والتعليقات الخاصة بالفيديو السابق.',
    ],
    tr: ['Yenilikler', 'Kapat',
      'Ayarlardaki çeviri talimatları sekmesinde terimleri ve üslubu belirleyebilirsiniz. Çevir düğmesi yazarken artık yanıp sönmüyor. Yorum, yanıt ve canlı sohbet taslaklarını gönderimden önce çevirin. TubeLens bunları sizin yerinize göndermez.',
      'Geçici model listesi hatalarında otomatik çeviri ayarınız korunur. Erişim reddedildiğinde ilgili model için otomatik çeviri duraklatılır.',
      'Açık ayar ekranları eşitlenir. Örnek test maliyetini inceledikten sonra model veya hedef değişirse istek iptal edilir. Uyumlu API’lerde sıkıştırılmış model listeleri desteklenir, anahtar ve izin hataları ayrı gösterilir. Örnek testler dakikadaki istek sınırına dahildir.',
      'Aynı dildeki altyazı parçaları arasında geçiş yapabilirsiniz. Video değişince önceki videonun altyazı ve yorum istekleri iptal edilir.',
    ],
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
