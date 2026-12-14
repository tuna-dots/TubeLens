// SPDX-License-Identifier: GPL-3.0-only
'use strict';

globalThis.TubeLensUpdateNotes = (() => {
  const version = '0.1.22';
  const translations = {
    en: ['What’s new', 'Dismiss',
      "Gemini speech transcription models have been removed. If your selection is missing, choose a text model.",
      "Invalid requests are no longer retried automatically. Repeated failures pause automatic translation.",
      "Check the error in Settings and test the connection with a short sample. API charges may apply.",
      "Settings shows API requests and tokens reported by the provider. Check your provider for billing details.",
    ],
    ko: ['업데이트 안내', '닫기',
      "Gemini 음성 인식 모델을 번역 목록에서 제외했습니다. 기존 선택이 사라졌다면 텍스트 모델을 선택하세요.",
      "잘못된 요청은 자동으로 반복하지 않습니다. 연속 실패 시 자동 번역을 일시 중지합니다.",
      "설정에서 오류 원인을 확인하고 짧은 문장으로 연결을 시험할 수 있습니다. 테스트에도 API 사용료가 발생할 수 있습니다.",
      "설정에 API 요청 수와 제공자가 알려 준 토큰 수를 표시합니다. 실제 청구 내역은 제공자에게 확인하세요.",
    ],
    ja: ['更新内容', '閉じる',
      "Gemini の音声文字起こしモデルを除外しました。選択が解除された場合はテキストモデルを選んでください。",
      "無効なリクエストは自動で再送しません。失敗が続くと自動翻訳を一時停止します。",
      "設定でエラーを確認し、短い例文で接続をテストできます。API 料金が発生する場合があります。",
      "設定に API リクエスト数と提供元が報告したトークン数を表示します。請求額は提供元でご確認ください。",
    ],
    es: ['Novedades', 'Cerrar',
      "Se han retirado los modelos de transcripción de Gemini. Si tu selección desaparece, elige un modelo de texto.",
      "Las solicitudes no válidas ya no se reintentan automáticamente. Los fallos seguidos pausan la traducción automática.",
      "Consulta el error en Ajustes y prueba la conexión con una frase breve. La API puede generar cargos.",
      "En Ajustes verás las solicitudes y los tokens que comunica el proveedor. Consulta la factura con tu proveedor.",
    ],
    'zh-Hans': ['更新内容', '关闭',
      "已移除 Gemini 语音转写模型。如果原来的选择已清空，请选择文本模型。",
      "不再自动重试无效请求。连续失败时将暂停自动翻译。",
      "可在设置中查看错误并用短句测试连接。测试可能产生 API 费用。",
      "设置中显示 API 请求数和服务商返回的令牌数。实际账单请向服务商查询。",
    ],
    'zh-Hant': ['更新內容', '關閉',
      "已移除 Gemini 語音轉錄模型。若原本的選項已清除，請選擇文字模型。",
      "無效的請求不再自動重送。連續失敗時會暫停自動翻譯。",
      "可在設定中查看錯誤並用短句測試連線。測試可能產生 API 費用。",
      "設定中會顯示 API 請求數和服務商回報的權杖數。實際帳單請向服務商查詢。",
    ],
    pt: ['Novidades', 'Fechar',
      "Removemos os modelos de transcrição do Gemini. Se a seleção sumiu, escolha um modelo de texto.",
      "Pedidos inválidos não são repetidos automaticamente. Falhas seguidas pausam a tradução automática.",
      "Veja o erro nas configurações e teste a conexão com uma frase curta. A API pode gerar cobranças.",
      "As configurações mostram as solicitações e os tokens informados pelo provedor. Consulte a fatura com o provedor.",
    ],
    fr: ['Nouveautés', 'Fermer',
      "Les modèles de transcription Gemini ont été retirés. Si la sélection est vide, choisissez un modèle de texte.",
      "Les requêtes invalides ne sont plus renvoyées automatiquement. Après plusieurs échecs, la traduction automatique est suspendue.",
      "Consultez les erreurs et testez la connexion avec une courte phrase dans les paramètres. Des frais API peuvent s’appliquer.",
      "Les paramètres affichent les requêtes et les jetons signalés par le fournisseur. Consultez sa facture pour connaître les frais.",
    ],
    de: ['Neuerungen', 'Schließen',
      "Gemini-Transkriptionsmodelle wurden entfernt. Falls die Auswahl leer ist, wähle ein Textmodell.",
      "Ungültige Anfragen werden nicht automatisch wiederholt. Nach mehreren Fehlern pausiert die automatische Übersetzung.",
      "In den Einstellungen kannst du Fehler prüfen und die Verbindung mit einem kurzen Satz testen. Dabei können API-Kosten entstehen.",
      "Die Einstellungen zeigen Anfragen und vom Anbieter gemeldete Token an. Abrechnungsdetails findest du beim Anbieter.",
    ],
    it: ['Novità', 'Chiudi',
      "I modelli di trascrizione Gemini sono stati rimossi. Se la selezione è vuota, scegli un modello di testo.",
      "Le richieste non valide non vengono ripetute automaticamente. Più errori consecutivi sospendono la traduzione automatica.",
      "Controlla gli errori e prova la connessione con una breve frase nelle impostazioni. La prova può comportare costi API.",
      "Le impostazioni mostrano le richieste e i token comunicati dal fornitore. Consulta il fornitore per la fatturazione.",
    ],
    ru: ['Что нового', 'Закрыть',
      "Модели распознавания речи Gemini удалены. Если выбор сброшен, выберите текстовую модель.",
      "Некорректные запросы не повторяются автоматически. После нескольких ошибок автоперевод приостанавливается.",
      "В настройках можно посмотреть ошибку и проверить подключение на короткой фразе. За тест может взиматься плата.",
      "В настройках показаны запросы API и токены по данным поставщика. Стоимость уточняйте у поставщика.",
    ],
    hi: ['नया क्या है', 'बंद करें',
      "Gemini के आवाज़ से टेक्स्ट बनाने वाले मॉडल हटा दिए गए हैं। अगर चयन खाली है तो टेक्स्ट मॉडल चुनें।",
      "अमान्य अनुरोध दोबारा अपने आप नहीं भेजे जाते। लगातार विफलता पर अपने आप होने वाला अनुवाद रुक जाता है।",
      "सेटिंग में त्रुटि देखें और छोटे वाक्य से कनेक्शन जाँचें। API का शुल्क लग सकता है।",
      "सेटिंग में अनुरोधों और प्रदाता द्वारा बताए गए टोकन की संख्या दिखती है। बिल प्रदाता से जाँचें।",
    ],
    id: ['Yang baru', 'Tutup',
      "Model transkripsi Gemini telah dihapus. Jika pilihan kosong, pilih model teks.",
      "Permintaan yang tidak valid tidak otomatis diulang. Terjemahan otomatis dijeda jika gagal berturut-turut.",
      "Periksa kesalahan dan uji koneksi dengan kalimat pendek di pengaturan. Biaya API mungkin berlaku.",
      "Pengaturan menampilkan jumlah permintaan dan token yang dilaporkan penyedia. Periksa tagihan di penyedia.",
    ],
    vi: ['Tính năng mới', 'Đóng',
      "Đã bỏ các mô hình chép lời Gemini. Nếu lựa chọn bị xóa, hãy chọn mô hình văn bản.",
      "Không tự động gửi lại yêu cầu không hợp lệ. Dịch tự động sẽ tạm dừng khi lỗi liên tiếp.",
      "Xem lỗi và thử kết nối bằng một câu ngắn trong phần cài đặt. Phép thử có thể phát sinh phí API.",
      "Cài đặt hiển thị số yêu cầu và số token do nhà cung cấp báo cáo. Xem hóa đơn tại nhà cung cấp.",
    ],
    th: ['มีอะไรใหม่', 'ปิด',
      "นำโมเดลถอดเสียง Gemini ออกแล้ว หากตัวเลือกว่าง ให้เลือกโมเดลข้อความ",
      "ไม่ส่งคำขอที่ไม่ถูกต้องซ้ำโดยอัตโนมัติ ระบบจะพักการแปลอัตโนมัติเมื่อเกิดข้อผิดพลาดต่อเนื่อง",
      "ตรวจสอบข้อผิดพลาดและทดสอบการเชื่อมต่อด้วยประโยคสั้น ๆ ในการตั้งค่า อาจมีค่าใช้จ่าย API",
      "การตั้งค่าแสดงจำนวนคำขอและโทเค็นที่ผู้ให้บริการรายงาน โปรดตรวจสอบยอดเรียกเก็บกับผู้ให้บริการ",
    ],
    ar: ['ما الجديد', 'إغلاق',
      "أزلنا نماذج Gemini المخصصة لتحويل الصوت إلى نص. إذا كان الاختيار فارغًا فاختر نموذجًا نصيًا.",
      "لا تُعاد الطلبات غير الصالحة تلقائيًا. تتوقف الترجمة التلقائية مؤقتًا عند تكرار الفشل.",
      "راجع الخطأ في الإعدادات واختبر الاتصال بجملة قصيرة. قد تُطبّق رسوم استخدام الواجهة.",
      "تعرض الإعدادات عدد الطلبات والرموز التي أبلغ عنها المزوّد. راجع المزوّد لتفاصيل الفاتورة.",
    ],
    tr: ['Yenilikler', 'Kapat',
      "Gemini ses dökümü modelleri kaldırıldı. Seçim boşsa bir metin modeli seçin.",
      "Geçersiz istekler otomatik olarak tekrarlanmaz. Art arda hatalarda otomatik çeviri duraklatılır.",
      "Ayarlarda hatayı inceleyip kısa bir cümleyle bağlantıyı sınayabilirsiniz. API ücreti alınabilir.",
      "Ayarlarda istek sayısı ve sağlayıcının bildirdiği token sayısı gösterilir. Fatura için sağlayıcınıza başvurun.",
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
