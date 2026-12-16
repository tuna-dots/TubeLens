// SPDX-License-Identifier: GPL-3.0-only
'use strict';

globalThis.TubeLensUpdateNotes = (() => {
  const version = '0.1.40';
  const translations = {
    "ko": ["업데이트 안내", "닫기", "이전에 사용한 버전", "Gemini API 키 하나로 영상 음성을 인식하고 자막을 번역할 수 있어요.", "음성 인식과 자막 번역에 Gemini를 선택한 뒤 영상에서 TL을 누르세요. API 사용료가 발생할 수 있어요."],
    "en": ["What’s new", "Dismiss", "Previous installation", "Use one Gemini API key for speech recognition and subtitle translation.", "Choose Gemini for speech and captions, then press TL on the video. API charges may apply."],
    "ja": ["更新内容", "閉じる", "更新前のバージョン", "Gemini API キー1つで動画の音声認識と字幕翻訳ができます。", "音声認識と字幕翻訳に Gemini を選び、動画で TL を押してください。API 利用料が発生する場合があります。"],
    "zh-Hans": ["更新内容", "关闭", "更新前的版本", "只需一个 Gemini API 密钥，即可识别视频语音并翻译字幕。", "将语音识别和字幕翻译都设为 Gemini，然后在视频中点击 TL。使用 API 可能会产生费用。"],
    "zh-Hant": ["更新內容", "關閉", "更新前的版本", "只需一組 Gemini API 金鑰，即可辨識影片語音並翻譯字幕。", "將語音辨識和字幕翻譯都設為 Gemini，然後在影片中點選 TL。使用 API 可能會產生費用。"],
    "es": ["Novedades", "Cerrar", "Versión anterior instalada", "Usa una sola clave de la API de Gemini para reconocer la voz y traducir los subtítulos.", "Elige Gemini para voz y subtítulos y pulsa TL en el vídeo. El uso de la API puede tener coste."],
    "pt": ["Novidades", "Fechar", "Versão instalada anteriormente", "Use uma única chave da API do Gemini para reconhecer a fala e traduzir as legendas.", "Escolha o Gemini para fala e legendas e toque em TL no vídeo. O uso da API pode gerar cobranças."],
    "de": ["Neuerungen", "Schließen", "Zuvor installiert", "Ein Gemini-API-Schlüssel reicht für Spracherkennung und Untertitelübersetzung.", "Wähle für Sprache und Untertitel Gemini aus und drücke im Video auf TL. Für die API können Kosten anfallen."],
    "fr": ["Nouveautés", "Fermer", "Version précédente installée", "Une seule clé API Gemini suffit pour reconnaître la parole et traduire les sous-titres.", "Choisissez Gemini pour la voix et les sous-titres, puis appuyez sur TL dans la vidéo. Des frais d’API peuvent s’appliquer."],
    "ru": ["Что нового", "Закрыть", "Предыдущая установленная версия", "Для распознавания речи и перевода субтитров достаточно одного ключа API Gemini.", "Выберите Gemini для речи и субтитров, затем нажмите TL в видео. За использование API может взиматься плата."],
    "it": ["Novità", "Chiudi", "Versione installata in precedenza", "Usa una sola chiave API Gemini per riconoscere il parlato e tradurre i sottotitoli.", "Seleziona Gemini per voce e sottotitoli, poi premi TL nel video. L’uso dell’API può comportare costi."],
    "tr": ["Yenilikler", "Kapat", "Önceki yüklü sürüm", "Konuşmayı tanımak ve altyazıları çevirmek için tek bir Gemini API anahtarı yeterli.", "Konuşma ve altyazılar için Gemini’yi seçip videoda TL’ye basın. API ücreti uygulanabilir."],
    "ar": ["ما الجديد", "إغلاق", "الإصدار المثبّت سابقًا", "يمكنك التعرّف على الكلام وترجمة الترجمة النصية باستخدام مفتاح Gemini API واحد.", "اختر Gemini للكلام والترجمة النصية، ثم اضغط على TL في الفيديو. قد تُطبَّق رسوم لاستخدام واجهة API."],
    "vi": ["Tính năng mới", "Đóng", "Phiên bản đã cài trước đó", "Dùng một khóa API Gemini để nhận dạng giọng nói và dịch phụ đề.", "Chọn Gemini cho giọng nói và phụ đề, sau đó nhấn TL trên video. Bạn có thể phải trả phí API."],
    "id": ["Yang baru", "Tutup", "Versi yang terpasang sebelumnya", "Gunakan satu kunci API Gemini untuk pengenalan ucapan dan terjemahan subtitel.", "Pilih Gemini untuk ucapan dan subtitel, lalu tekan TL pada video. Penggunaan API mungkin dikenai biaya."],
    "hi": ["नया क्या है", "बंद करें", "पहले इंस्टॉल किया गया संस्करण", "एक ही Gemini API कुंजी से आवाज़ पहचानें और सबटाइटल का अनुवाद करें।", "आवाज़ और सबटाइटल के लिए Gemini चुनें, फिर वीडियो पर TL दबाएँ। API शुल्क लग सकता है।"],
    "th": ["มีอะไรใหม่", "ปิด", "เวอร์ชันที่ติดตั้งก่อนหน้านี้", "ใช้คีย์ Gemini API เพียงคีย์เดียวเพื่อรู้จำเสียงพูดและแปลคำบรรยาย", "เลือก Gemini สำหรับเสียงพูดและคำบรรยาย แล้วกด TL ในวิดีโอ อาจมีค่าบริการ API"],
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
