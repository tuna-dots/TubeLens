// SPDX-License-Identifier: GPL-3.0-only
'use strict';

globalThis.TubeLensUpdateNotes = (() => {
  const version = '0.1.44';
  const translations = {
    "ko": ["업데이트 안내", "닫기", "이전에 사용한 버전", "PC 도우미 버전을 확인하고 API 번역 테스트의 실패 원인을 표시해요. 응답 형식 오류나 시간 초과 후에는 잠시 뒤 예문을 다시 시험할 수 있어요."],
    "en": ["What’s new", "Dismiss", "Previous installation", "Settings check the desktop helper version and explain API translation test failures. Retry the sample after a short wait if the response is unreadable or times out."],
    "ja": ["更新内容", "閉じる", "更新前のバージョン", "PC ヘルパーのバージョンを確認し、API 翻訳テストの失敗理由を表示します。応答形式のエラーやタイムアウトの後は、少し待ってから例文を再テストできます。"],
    "zh-Hans": ["更新内容", "关闭", "更新前的版本", "检查桌面助手版本并说明 API 翻译测试失败的原因。响应格式错误或超时后，稍等片刻即可重试示例。"],
    "zh-Hant": ["更新內容", "關閉", "更新前的版本", "檢查桌面助手版本並說明 API 翻譯測試失敗的原因。回應格式錯誤或逾時後，稍等片刻即可重試範例。"],
    "es": ["Novedades", "Cerrar", "Versión anterior instalada", "Se comprueba la versión del asistente y se explica por qué falla la prueba de traducción de la API. Si la respuesta no es válida o tarda demasiado, puedes repetir la prueba tras una breve espera."],
    "pt": ["Novidades", "Fechar", "Versão instalada anteriormente", "Verificamos a versão do assistente e explicamos as falhas no teste de tradução da API. Se a resposta for inválida ou demorar demais, aguarde um pouco e repita o teste."],
    "de": ["Neuerungen", "Schließen", "Zuvor installiert", "Die Einstellungen prüfen die Version des PC-Helfers und erklären Fehler beim API-Übersetzungstest. Bei ungültigem Antwortformat oder Zeitüberschreitung kannst du das Beispiel nach kurzer Zeit erneut testen."],
    "fr": ["Nouveautés", "Fermer", "Version précédente installée", "La version de l’assistant est vérifiée et les échecs du test de traduction de l’API sont expliqués. En cas de format incorrect ou de délai dépassé, réessayez après une courte attente."],
    "ru": ["Что нового", "Закрыть", "Предыдущая установленная версия", "Проверяем версию помощника и показываем причину ошибки тестового перевода через API. При неверном формате ответа или тайм-ауте вскоре можно повторить тест."],
    "it": ["Novità", "Chiudi", "Versione installata in precedenza", "Le impostazioni verificano la versione dell’assistente e spiegano gli errori del test di traduzione API. Se la risposta non è valida o scade il tempo, puoi riprovare dopo una breve attesa."],
    "tr": ["Yenilikler", "Kapat", "Önceki yüklü sürüm", "Masaüstü yardımcısının sürümü kontrol edilir ve API çeviri testinin neden başarısız olduğu gösterilir. Yanıt biçimi hatalıysa veya zaman aşımı olursa kısa süre sonra tekrar deneyebilirsiniz."],
    "ar": ["ما الجديد", "إغلاق", "الإصدار المثبّت سابقًا", "تتحقق الإعدادات من إصدار مساعد سطح المكتب وتوضح سبب فشل اختبار الترجمة عبر API. يمكنك إعادة اختبار المثال بعد قليل إذا كانت صيغة الرد غير صالحة أو انتهت المهلة."],
    "vi": ["Tính năng mới", "Đóng", "Phiên bản đã cài trước đó", "Kiểm tra phiên bản trợ giúp trên máy tính và giải thích lỗi thử dịch qua API. Nếu phản hồi sai định dạng hoặc hết thời gian chờ, bạn có thể thử lại sau giây lát."],
    "id": ["Yang baru", "Tutup", "Versi yang terpasang sebelumnya", "Setelan memeriksa versi aplikasi pendamping dan menjelaskan penyebab kegagalan uji terjemahan API. Jika format respons salah atau waktu habis, coba lagi setelah menunggu sebentar."],
    "hi": ["नया क्या है", "बंद करें", "पहले इंस्टॉल किया गया संस्करण", "सेटिंग्स में डेस्कटॉप सहायक के संस्करण की जाँच होती है और API अनुवाद परीक्षण की विफलता का कारण दिखता है। जवाब का प्रारूप गलत होने या समय समाप्त होने पर थोड़ी देर बाद फिर से परीक्षण करें।"],
    "th": ["มีอะไรใหม่", "ปิด", "เวอร์ชันที่ติดตั้งก่อนหน้านี้", "ตรวจสอบเวอร์ชันตัวช่วยบนคอมพิวเตอร์และแจ้งสาเหตุที่ทดสอบการแปลผ่าน API ไม่สำเร็จ หากรูปแบบคำตอบไม่ถูกต้องหรือหมดเวลา ให้รอสักครู่แล้วทดสอบอีกครั้ง"],
  };
  function render(document, locale, {dismiss, history = [], from} = {}) {
    const lang = Object.hasOwn(translations, locale) ? locale : 'en';
    const [title, close, previous, ...notes] = translations[lang];
    const section = document.createElement('section');
    section.className = 'tubelens-pc-update-notes';
    section.lang = lang;
    section.dir = lang === 'ar' ? 'rtl' : 'ltr';
    const header = document.createElement('div');
    header.className = 'tl-notes-header';
    const heading = document.createElement('h3');
    heading.textContent = title;
    header.append(heading);
    if (dismiss) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = close;
      button.addEventListener('click', dismiss);
      header.append(button);
    }
    const scroll = document.createElement('div');
    scroll.className = 'tl-notes-scroll';
    scroll.tabIndex = 0;
    scroll.setAttribute('role', 'region');
    scroll.setAttribute('aria-label', title);
    for (const [tag, lines] of [[version, notes], ...history]) {
      const entry = document.createElement('div');
      entry.className = 'tl-release';
      const label = document.createElement('h4');
      const number = document.createElement('bdi');
      number.dir = 'ltr';
      number.textContent = tag === version ? 'TubeLens ' + version : tag;
      label.append(number);
      if (from && tag !== version && tag.split(' – ').includes(from)) {
        const marker = document.createElement('span');
        marker.textContent = previous;
        label.append(marker);
      }
      const list = document.createElement('ul');
      for (const line of lines) {
        const item = document.createElement('li');
        item.textContent = line;
        list.append(item);
      }
      entry.append(label, list);
      scroll.append(entry);
    }
    section.append(header, scroll);
    return section;
  }

  return {version, render};
})();
