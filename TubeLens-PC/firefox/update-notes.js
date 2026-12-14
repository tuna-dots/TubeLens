// SPDX-License-Identifier: GPL-3.0-only
'use strict';

globalThis.TubeLensUpdateNotes = (() => {
  const version = '0.1.17';
  const presets = 'DeepSeek, Qwen, Kimi, GLM, MiniMax, Groq';
  const translations = {
    en: ['What’s new', 'Dismiss',
      'OpenAI-compatible API presets (%s) and support for a custom server.',
      'Better detection of the subtitle track selected in YouTube.',
      'Translated long comments stay folded until expanded.'],
    ko: ['업데이트 안내', '닫기',
      'OpenAI 호환 API 프리셋(%s)과 사용자 지정 서버를 지원해요.',
      'YouTube에서 선택한 자막 트랙을 더 정확하게 감지해요.',
      '긴 댓글의 번역은 펼치기 전까지 접힌 상태로 표시돼요.'],
    ja: ['更新内容', '閉じる',
      'OpenAI互換APIのプリセット（%s）とカスタムサーバーに対応しました。',
      'YouTubeで選択した字幕トラックの検出精度が向上しました。',
      '長いコメントの翻訳は展開するまで折りたたまれます。'],
    es: ['Novedades', 'Cerrar',
      'Perfiles de API compatibles con OpenAI (%s) y opción de servidor personalizado.',
      'Mejor detección de la pista de subtítulos seleccionada en YouTube.',
      'Las traducciones de comentarios largos quedan contraídas hasta que las expandas.'],
    'zh-Hans': ['更新内容', '关闭',
      '添加 OpenAI 兼容 API 预设（%s），并支持自定义服务器。',
      '改进了对 YouTube 当前所选字幕轨道的检测。',
      '长评论的译文保持折叠，展开后即可查看。'],
    'zh-Hant': ['更新內容', '關閉',
      '新增 OpenAI 相容 API 預設（%s），並支援自訂伺服器。',
      '改善對 YouTube 目前所選字幕軌的偵測。',
      '長留言的譯文保留摺疊狀態，展開後即可查看。'],
    pt: ['Novidades', 'Fechar',
      'Opções de API compatíveis com a OpenAI (%s) e suporte a um servidor personalizado.',
      'Melhor detecção da faixa de legendas selecionada no YouTube.',
      'As traduções de comentários longos ficam recolhidas até você expandi-las.'],
    fr: ['Nouveautés', 'Fermer',
      'Préréglages d’API compatibles avec OpenAI (%s) et prise en charge d’un serveur personnalisé.',
      'Meilleure détection de la piste de sous-titres sélectionnée sur YouTube.',
      'La traduction des commentaires longs reste repliée jusqu’à ce que vous la développiez.'],
    de: ['Neuerungen', 'Schließen',
      'Voreinstellungen für OpenAI-kompatible APIs (%s) und Unterstützung für eigene Server.',
      'Die in YouTube ausgewählte Untertitelspur wird besser erkannt.',
      'Übersetzungen langer Kommentare bleiben bis zum Aufklappen eingeklappt.'],
    it: ['Novità', 'Chiudi',
      'Configurazioni API compatibili con OpenAI (%s) e supporto per un server personalizzato.',
      'Rilevamento più preciso della traccia dei sottotitoli selezionata su YouTube.',
      'Le traduzioni dei commenti lunghi restano compresse finché non le espandi.'],
    ru: ['Что нового', 'Закрыть',
      'Готовые настройки API, совместимых с OpenAI (%s), и поддержка своего сервера.',
      'Улучшено определение выбранной дорожки субтитров на YouTube.',
      'Переводы длинных комментариев остаются свёрнутыми, пока их не раскроют.'],
    hi: ['नया क्या है', 'बंद करें',
      'OpenAI-संगत API के प्रीसेट (%s) और कस्टम सर्वर का समर्थन।',
      'YouTube में चुने गए सबटाइटल ट्रैक की बेहतर पहचान।',
      'लंबी टिप्पणियों के अनुवाद खोलने तक संक्षिप्त रूप में दिखते हैं।'],
    id: ['Yang baru', 'Tutup',
      'Preset API yang kompatibel dengan OpenAI (%s) dan dukungan untuk server khusus.',
      'Deteksi trek subtitel yang dipilih di YouTube lebih akurat.',
      'Terjemahan komentar panjang tetap terlipat hingga dibuka.'],
    vi: ['Tính năng mới', 'Đóng',
      'Cấu hình sẵn cho API tương thích với OpenAI (%s) và hỗ trợ máy chủ tùy chỉnh.',
      'Nhận diện chính xác hơn bản phụ đề đã chọn trên YouTube.',
      'Bản dịch của bình luận dài được thu gọn cho đến khi bạn mở rộng.'],
    th: ['มีอะไรใหม่', 'ปิด',
      'เพิ่มค่าที่ตั้งไว้ล่วงหน้าสำหรับ API ที่เข้ากันได้กับ OpenAI (%s) และรองรับเซิร์ฟเวอร์แบบกำหนดเอง',
      'ตรวจจับแทร็กคำบรรยายที่เลือกใน YouTube ได้แม่นยำขึ้น',
      'คำแปลของความคิดเห็นยาวจะแสดงแบบย่อจนกว่าจะกดขยาย'],
    ar: ['ما الجديد', 'إغلاق',
      'إعدادات مسبقة لواجهات API المتوافقة مع OpenAI ‏(%s) ودعم خادم مخصص.',
      'تحسين اكتشاف مسار الترجمة النصية المحدد في YouTube.',
      'تظل ترجمة التعليقات الطويلة مطوية حتى توسّعها.'],
    tr: ['Yenilikler', 'Kapat',
      'OpenAI uyumlu API ön ayarları (%s) ve özel sunucu desteği.',
      'YouTube’da seçilen altyazı parçası daha iyi algılanır.',
      'Uzun yorumların çevirileri genişletilene kadar kapalı kalır.'],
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
      const [before, after] = note.split('%s');
      item.textContent = before;
      if (after !== undefined) {
        const providers = document.createElement('bdi');
        providers.textContent = presets;
        item.append(providers, after);
      }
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
