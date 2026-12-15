// SPDX-License-Identifier: GPL-3.0-only
'use strict';

globalThis.TubeLensUpdateNotes = (() => {
  const version = '0.1.33';
  const translations = {
    en: ["What’s new", "Dismiss",
      "TubeLens distinguishes translation refusals, content policy blocks and provider account warnings.",
      "TubeLens stops sending an individual request after a translation refusal or policy block.",
      "Repeated policy blocks can pause automatic translation. A provider account warning triggers emergency protection.",
      "Review the account protection status and diagnostic records in settings. After checking the provider’s guidance, you can resume manually.",
    ],
    ko: ["업데이트 안내", "닫기",
      "번역 거부, 콘텐츠 정책에 따른 차단, 제공업체의 계정 경고를 구분합니다.",
      "번역이 거부되거나 정책에 따라 차단된 요청의 추가 전송을 중단합니다.",
      "정책 차단이 반복되면 자동 번역을 일시 중단할 수 있습니다. 제공업체의 계정 경고를 받으면 긴급 보호가 작동합니다.",
      "설정에서 계정 보호 상태와 진단 기록을 확인할 수 있습니다. 제공업체의 안내를 확인한 뒤 직접 재개하세요.",
    ],
    ja: ["更新内容", "閉じる",
      "翻訳の拒否、コンテンツポリシーによる遮断、提供元からのアカウント警告を区別します。",
      "翻訳が拒否されたリクエストやポリシーで遮断されたリクエストの送信を停止します。",
      "ポリシーによる遮断が続くと自動翻訳が一時停止することがあります。提供元のアカウント警告を受信すると緊急保護が作動します。",
      "設定でアカウントの保護状態と診断履歴を確認できます。提供元の案内を確認してから手動で再開してください。",
    ],
    es: ["Novedades", "Cerrar",
      "TubeLens distingue los rechazos de traducción, los bloqueos por políticas de contenido y los avisos del proveedor sobre la cuenta.",
      "TubeLens deja de enviar una solicitud cuando se rechaza la traducción o se bloquea por una política.",
      "Los bloqueos repetidos pueden pausar la traducción automática. Un aviso del proveedor sobre la cuenta activa la protección de emergencia.",
      "Consulta el estado de protección de la cuenta y los registros de diagnóstico en los ajustes. Tras revisar las indicaciones del proveedor, puedes reanudar manualmente.",
    ],
    "zh-Hans": ["更新内容", "关闭",
      "TubeLens 区分翻译拒绝、内容政策拦截和服务商发出的账号警告。",
      "如果翻译遭到拒绝或请求被政策拦截，TubeLens 将停止发送该请求。",
      "多次被政策拦截可能导致自动翻译暂停。收到服务商的账号警告时会启用紧急保护。",
      "在设置中查看账号保护状态和诊断记录。查看服务商指引后，可以手动恢复。",
    ],
    "zh-Hant": ["更新內容", "關閉",
      "TubeLens 會區分翻譯拒絕、內容政策封鎖及服務商發出的帳號警告。",
      "如果翻譯遭到拒絕或請求被政策封鎖，TubeLens 會停止傳送該請求。",
      "政策封鎖一再發生時，可能會暫停自動翻譯。收到服務商的帳號警告時會啟動緊急保護。",
      "在設定中查看帳號保護狀態與診斷記錄。查閱服務商指引後，可以手動恢復。",
    ],
    pt: ["Novidades", "Fechar",
      "O TubeLens distingue recusas de tradução, bloqueios por políticas de conteúdo e avisos do provedor sobre a conta.",
      "O TubeLens deixa de enviar uma solicitação quando a tradução é recusada ou bloqueada por uma política.",
      "Bloqueios repetidos podem pausar a tradução automática. Um aviso do provedor sobre a conta ativa a proteção de emergência.",
      "Confira o status de proteção da conta e os registros de diagnóstico nas configurações. Após ler as orientações do provedor, retome manualmente.",
    ],
    fr: ["Nouveautés", "Fermer",
      "TubeLens distingue les refus de traduction, les blocages liés aux règles de contenu et les avertissements du fournisseur concernant le compte.",
      "TubeLens cesse d’envoyer une demande après un refus de traduction ou un blocage lié aux règles de contenu.",
      "Des blocages répétés peuvent mettre la traduction automatique en pause. Un avertissement du fournisseur concernant le compte active la protection d’urgence.",
      "Consultez l’état de la protection du compte et les journaux de diagnostic dans les paramètres. Vous pouvez reprendre manuellement après avoir consulté les consignes du fournisseur.",
    ],
    de: ["Neuerungen", "Schließen",
      "TubeLens unterscheidet abgelehnte Übersetzungen, Sperren aufgrund von Inhaltsrichtlinien und Kontowarnungen durch den Anbieter.",
      "Nach einer Ablehnung oder einer Sperre aufgrund einer Richtlinie sendet TubeLens die Anfrage nicht erneut.",
      "Wiederholte Sperren können die automatische Übersetzung pausieren. Eine Kontowarnung des Anbieters löst den Notfallschutz aus.",
      "In den Einstellungen findest du den Kontoschutzstatus und die Diagnosedaten. Nach Prüfung der Hinweise des Anbieters kannst du manuell fortsetzen.",
    ],
    it: ["Novità", "Chiudi",
      "TubeLens distingue i rifiuti di traduzione, i blocchi dovuti alle norme sui contenuti e gli avvisi del fornitore sull’account.",
      "TubeLens interrompe l’invio di una richiesta quando la traduzione viene rifiutata o bloccata a causa delle norme.",
      "Blocchi ripetuti possono mettere in pausa la traduzione automatica. Un avviso del fornitore sull’account attiva la protezione di emergenza.",
      "Controlla lo stato della protezione dell’account e i registri diagnostici nelle impostazioni. Dopo aver verificato le istruzioni del fornitore, puoi riprendere manualmente.",
    ],
    ru: ["Что нового", "Закрыть",
      "TubeLens различает отказ в переводе, блокировку по правилам сервиса и предупреждение сервиса об аккаунте.",
      "TubeLens прекращает отправку конкретного запроса после отказа в переводе или блокировки по правилам сервиса.",
      "Повторные блокировки могут приостановить автоматический перевод. Предупреждение сервиса об аккаунте включает экстренную защиту.",
      "В настройках можно посмотреть состояние защиты аккаунта и журнал диагностики. После проверки рекомендаций сервиса перевод можно возобновить вручную.",
    ],
    hi: ["नया क्या है", "बंद करें",
      "TubeLens अनुवाद अस्वीकार होने, सामग्री नीति के कारण अनुरोध रुकने और सेवा प्रदाता की खाता चेतावनी में अंतर करता है।",
      "अनुवाद अस्वीकार होने या नीति के तहत रोके जाने पर TubeLens उस अनुरोध को भेजना बंद कर देता है।",
      "नीति के तहत बार-बार अनुरोध रुकने पर स्वचालित अनुवाद रुक सकता है। सेवा प्रदाता की खाता चेतावनी पर आपातकालीन सुरक्षा चालू होती है।",
      "सेटिंग में खाता सुरक्षा की स्थिति और निदान रिकॉर्ड देखें। सेवा प्रदाता के निर्देश देखने के बाद, अनुवाद फिर से शुरू कर सकते हैं।",
    ],
    id: ["Yang baru", "Tutup",
      "TubeLens membedakan penolakan terjemahan, pemblokiran karena kebijakan konten, dan peringatan akun dari penyedia.",
      "TubeLens berhenti mengirim permintaan setelah terjemahan ditolak atau diblokir karena kebijakan.",
      "Pemblokiran berulang dapat menjeda terjemahan otomatis. Peringatan akun dari penyedia mengaktifkan perlindungan darurat.",
      "Periksa status perlindungan akun dan catatan diagnostik di pengaturan. Setelah membaca panduan penyedia, Anda dapat melanjutkan secara manual.",
    ],
    vi: ["Tính năng mới", "Đóng",
      "TubeLens phân biệt trường hợp từ chối dịch, chặn do chính sách nội dung và cảnh báo về tài khoản từ nhà cung cấp.",
      "TubeLens ngừng gửi yêu cầu khi yêu cầu dịch bị từ chối hoặc bị chặn do chính sách.",
      "Nhiều lần bị chặn có thể khiến dịch tự động tạm dừng. Cảnh báo về tài khoản từ nhà cung cấp sẽ kích hoạt chế độ bảo vệ khẩn cấp.",
      "Xem trạng thái bảo vệ tài khoản và nhật ký chẩn đoán trong phần cài đặt. Sau khi đọc hướng dẫn của nhà cung cấp, bạn có thể tiếp tục theo cách thủ công.",
    ],
    th: ["มีอะไรใหม่", "ปิด",
      "TubeLens แยกการปฏิเสธการแปล การบล็อกตามนโยบายเนื้อหา และคำเตือนเกี่ยวกับบัญชีจากผู้ให้บริการ",
      "TubeLens หยุดส่งคำขอเมื่อการแปลถูกปฏิเสธหรือคำขอถูกบล็อกตามนโยบาย",
      "การบล็อกซ้ำอาจทำให้การแปลอัตโนมัติหยุดชั่วคราว หากได้รับคำเตือนเกี่ยวกับบัญชี ระบบจะเปิดการปกป้องฉุกเฉิน",
      "ดูสถานะการปกป้องบัญชีและบันทึกการวินิจฉัยในการตั้งค่า เมื่ออ่านคำแนะนำของผู้ให้บริการแล้ว คุณสามารถสั่งให้แปลต่อได้",
    ],
    ar: ["ما الجديد", "إغلاق",
      "يميّز TubeLens بين رفض الترجمة والحظر بموجب سياسة المحتوى وتحذيرات المزوّد بشأن الحساب.",
      "يتوقف TubeLens عن إرسال الطلب بعد رفض ترجمته أو حظره بموجب السياسة.",
      "قد يؤدي تكرار الحظر إلى إيقاف الترجمة التلقائية مؤقتًا. ويؤدي تحذير المزوّد بشأن الحساب إلى تفعيل الحماية الطارئة.",
      "راجع حالة حماية الحساب وسجلات التشخيص في الإعدادات. يمكنك الاستئناف يدويًا بعد مراجعة إرشادات المزوّد.",
    ],
    tr: ["Yenilikler", "Kapat",
      "TubeLens çeviri retlerini, içerik politikası engellerini ve sağlayıcıdan gelen hesap uyarılarını birbirinden ayırır.",
      "Çeviri reddedildiğinde veya politika gereği engellendiğinde TubeLens o isteği göndermeyi durdurur.",
      "Tekrarlanan engeller otomatik çeviriyi duraklatabilir. Sağlayıcıdan gelen hesap uyarısı acil korumayı etkinleştirir.",
      "Hesap koruma durumunu ve tanılama kayıtlarını ayarlardan inceleyebilirsiniz. Sağlayıcının yönergelerini kontrol ettikten sonra çeviriyi elle sürdürebilirsiniz.",
    ],
  };
  const speechNotes = {
  "ko": "지연 재생에서 음성 인식이 늦을 때 자막이 빠지는 문제를 줄였습니다. 준비 중 잠깐 멈췄다가 다시 재생해도 영상 지연이 유지됩니다. TL 위에 마우스를 올리면 처리 상태가 표시됩니다.",
  "en": "Delayed playback now overlaps slow speech requests to reduce missing captions and handles pauses during startup. Hover over TL for processing times.",
  "ja": "遅延再生で音声認識が遅いときの字幕抜けを減らし、準備中の一時停止に対応しました。TL にカーソルを合わせると処理時間を確認できます。",
  "zh-Hans": "延迟播放时可并行处理语音，减少字幕缺失。修复了准备期间暂停的问题。将鼠标悬停在 TL 上可查看处理时间。",
  "zh-Hant": "延遲播放時可同步處理不同語音片段，減少字幕遺漏。修正了準備期間暫停的問題。游標停在 TL 上可查看處理時間。",
  "de": "Bei verzögerter Wiedergabe fehlen bei langsamer Spracherkennung seltener Untertitel. Pausen beim Start werden unterstützt. Für die Verarbeitungszeit mit der Maus auf TL zeigen.",
  "it": "Meno sottotitoli mancanti durante la riproduzione ritardata. Puoi mettere in pausa durante la preparazione e vedere i tempi passando il mouse su TL.",
  "ru": "При отложенном воспроизведении стало меньше пропусков субтитров. Во время подготовки можно ставить видео на паузу. Наведите курсор на TL, чтобы увидеть время обработки.",
  "es": "Menos subtítulos perdidos al reproducir con retardo. Puedes pausar durante la preparación y ver los tiempos al pasar el cursor sobre TL.",
  "fr": "Moins de sous-titres manquants en lecture différée. Vous pouvez mettre en pause pendant la préparation et survoler TL pour voir les temps de traitement.",
  "pt": "Menos falhas nas legendas com reprodução atrasada. É possível pausar durante a preparação e ver os tempos ao passar o mouse sobre TL.",
  "tr": "Gecikmeli oynatmada altyazı kayıpları azaltıldı. Hazırlıkta duraklatabilir ve işlem süreleri için TL üzerine gelebilirsiniz.",
  "ar": "تحسّن عرض الترجمة عند تأخير التشغيل، ويمكن الإيقاف المؤقت أثناء التحضير. مرّر المؤشر فوق TL لعرض وقت المعالجة.",
  "hi": "विलंबित प्लेबैक में उपशीर्षक कम छूटते हैं। तैयारी के दौरान रोक सकते हैं। प्रोसेसिंग समय देखने के लिए TL पर माउस ले जाएँ।",
  "id": "Lebih sedikit takarir terlewat saat pemutaran ditunda. Anda dapat menjeda saat persiapan dan mengarahkan kursor ke TL untuk melihat waktu pemrosesan.",
  "vi": "Giảm tình trạng thiếu phụ đề khi phát trễ. Có thể tạm dừng trong lúc chuẩn bị. Di chuột lên TL để xem thời gian xử lý.",
  "th": "ลดปัญหาคำบรรยายขาดหายเมื่อเล่นแบบหน่วงเวลา หยุดชั่วคราวระหว่างเตรียมได้ และชี้ที่ TL เพื่อดูเวลาประมวลผล"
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
    for (const note of [speechNotes[lang], ...notes]) {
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
