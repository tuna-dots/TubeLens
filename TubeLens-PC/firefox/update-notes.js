// SPDX-License-Identifier: GPL-3.0-only
'use strict';

globalThis.TubeLensUpdateNotes = (() => {
  const version = '0.1.41';
  const translations = {
    "ko": ["업데이트 안내", "닫기", "이전에 사용한 버전", "음성 인식에 xAI, Groq, DeepSeek, OpenRouter, Qwen, Z.ai GLM, MiniMax를 추가했어요.", "고품질은 사용 가능한 GPT-6.3 Astra를 우선해요. 직접 선택한 모델은 커스텀에 유지돼요."],
    "en": ["What’s new", "Dismiss", "Previous installation", "Speech recognition now supports xAI, Groq, DeepSeek, OpenRouter, Qwen, Z.ai GLM, MiniMax.", "High quality prefers GPT-6.3 Astra when available. Custom keeps your own selections."],
    "ja": ["更新内容", "閉じる", "更新前のバージョン", "音声認識に xAI, Groq, DeepSeek, OpenRouter, Qwen, Z.ai GLM, MiniMax を追加しました。", "高品質では利用可能な場合に GPT-6.3 Astra を優先します。手動で選んだモデルはカスタムに保持されます。"],
    "zh-Hans": ["更新内容", "关闭", "更新前的版本", "语音识别新增支持 xAI, Groq, DeepSeek, OpenRouter, Qwen, Z.ai GLM, MiniMax。", "高质量模式优先使用可用的 GPT-6.3 Astra。自定义模式保留您手动选择的模型。"],
    "zh-Hant": ["更新內容", "關閉", "更新前的版本", "語音辨識新增支援 xAI, Groq, DeepSeek, OpenRouter, Qwen, Z.ai GLM, MiniMax。", "高品質模式優先使用可用的 GPT-6.3 Astra。自訂模式會保留手動選擇的模型。"],
    "es": ["Novedades", "Cerrar", "Versión anterior instalada", "El reconocimiento de voz ahora admite xAI, Groq, DeepSeek, OpenRouter, Qwen, Z.ai GLM, MiniMax.", "Alta calidad prioriza GPT-6.3 Astra si está disponible. El modo personalizado conserva tus elecciones."],
    "pt": ["Novidades", "Fechar", "Versão instalada anteriormente", "O reconhecimento de fala agora aceita xAI, Groq, DeepSeek, OpenRouter, Qwen, Z.ai GLM, MiniMax.", "Alta qualidade prioriza o GPT-6.3 Astra quando disponível. O modo personalizado mantém suas escolhas."],
    "de": ["Neuerungen", "Schließen", "Zuvor installiert", "Die Spracherkennung unterstützt jetzt xAI, Groq, DeepSeek, OpenRouter, Qwen, Z.ai GLM, MiniMax.", "Hohe Qualität bevorzugt GPT-6.3 Astra, wenn verfügbar. Deine eigene Auswahl bleibt im benutzerdefinierten Modus erhalten."],
    "fr": ["Nouveautés", "Fermer", "Version précédente installée", "La reconnaissance vocale prend désormais en charge xAI, Groq, DeepSeek, OpenRouter, Qwen, Z.ai GLM, MiniMax.", "Le mode haute qualité privilégie GPT-6.3 Astra si disponible. Le mode personnalisé conserve vos choix."],
    "ru": ["Что нового", "Закрыть", "Предыдущая установленная версия", "Распознавание речи теперь поддерживает xAI, Groq, DeepSeek, OpenRouter, Qwen, Z.ai GLM, MiniMax.", "В режиме высокого качества приоритет у GPT-6.3 Astra, если модель доступна. В ручном режиме сохраняется ваш выбор."],
    "it": ["Novità", "Chiudi", "Versione installata in precedenza", "Il riconoscimento vocale ora supporta xAI, Groq, DeepSeek, OpenRouter, Qwen, Z.ai GLM, MiniMax.", "Alta qualità preferisce GPT-6.3 Astra quando disponibile. La modalità personalizzata conserva le tue scelte."],
    "tr": ["Yenilikler", "Kapat", "Önceki yüklü sürüm", "Konuşma tanıma artık şu hizmetleri destekliyor: xAI, Groq, DeepSeek, OpenRouter, Qwen, Z.ai GLM, MiniMax.", "Yüksek kalite, varsa GPT-6.3 Astra modeline öncelik verir. Özel mod seçimlerinizi korur."],
    "ar": ["ما الجديد", "إغلاق", "الإصدار المثبّت سابقًا", "يدعم التعرّف على الكلام الآن xAI, Groq, DeepSeek, OpenRouter, Qwen, Z.ai GLM, MiniMax.", "يفضّل وضع الجودة العالية GPT-6.3 Astra عند توفّره. يحتفظ الوضع المخصّص باختياراتك."],
    "vi": ["Tính năng mới", "Đóng", "Phiên bản đã cài trước đó", "Nhận dạng giọng nói hiện hỗ trợ xAI, Groq, DeepSeek, OpenRouter, Qwen, Z.ai GLM, MiniMax.", "Chế độ chất lượng cao ưu tiên GPT-6.3 Astra khi có sẵn. Chế độ tùy chỉnh giữ nguyên lựa chọn của bạn."],
    "id": ["Yang baru", "Tutup", "Versi yang terpasang sebelumnya", "Pengenalan ucapan kini mendukung xAI, Groq, DeepSeek, OpenRouter, Qwen, Z.ai GLM, MiniMax.", "Kualitas tinggi mengutamakan GPT-6.3 Astra jika tersedia. Mode khusus menyimpan pilihan Anda."],
    "hi": ["नया क्या है", "बंद करें", "पहले इंस्टॉल किया गया संस्करण", "अब बोली पहचानने के लिए xAI, Groq, DeepSeek, OpenRouter, Qwen, Z.ai GLM, MiniMax उपलब्ध हैं।", "उच्च गुणवत्ता में उपलब्ध होने पर GPT-6.3 Astra को प्राथमिकता मिलती है। कस्टम मोड में आपके चयन बने रहते हैं।"],
    "th": ["มีอะไรใหม่", "ปิด", "เวอร์ชันที่ติดตั้งก่อนหน้านี้", "การรู้จำเสียงพูดรองรับ xAI, Groq, DeepSeek, OpenRouter, Qwen, Z.ai GLM, MiniMax แล้ว", "โหมดคุณภาพสูงจะเลือก GPT-6.3 Astra ก่อนหากใช้ได้ โหมดกำหนดเองจะเก็บโมเดลที่คุณเลือกไว้"],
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
