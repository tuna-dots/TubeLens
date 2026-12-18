// SPDX-License-Identifier: GPL-3.0-only
'use strict';

globalThis.TubeLensUpdateNotes = (() => {
  const version = '0.1.46';
  const translations = {
    "ko": ["업데이트 안내", "닫기", "이전에 사용한 버전", "일반 영상에서 제목·설명 번역 버튼이 가려지는 문제를 고치고 첫 화면이 뜨기 전의 처리량을 줄였어요."],
    "en": ["What’s new", "Dismiss", "Previous installation", "Fixed hidden title and description translation buttons on watch pages and reduced work before the first video frame."],
    "ja": ["更新内容", "閉じる", "更新前のバージョン", "通常の動画でタイトルと説明の翻訳ボタンが隠れる問題を修正し、最初のフレームを表示する前の処理を軽くしました。"],
    "zh-Hans": ["更新内容", "关闭", "更新前的版本", "修复了普通视频中标题和说明翻译按钮被遮挡的问题，并减少了首帧显示前的处理量。"],
    "zh-Hant": ["更新內容", "關閉", "更新前的版本", "修正一般影片中標題與說明翻譯按鈕被遮住的問題，並減少第一幀顯示前的處理量。"],
    "es": ["Novedades", "Cerrar", "Versión anterior instalada", "Corregimos los botones de traducción ocultos del título y la descripción y redujimos el trabajo previo al primer fotograma."],
    "pt": ["Novidades", "Fechar", "Versão instalada anteriormente", "Corrigimos os botões ocultos de tradução do título e da descrição e reduzimos o processamento antes do primeiro quadro."],
    "de": ["Neuerungen", "Schließen", "Zuvor installiert", "Die Schaltflächen zum Übersetzen von Titel und Beschreibung sind wieder sichtbar. Vor dem ersten Videobild wird weniger verarbeitet."],
    "fr": ["Nouveautés", "Fermer", "Version précédente installée", "Les boutons de traduction du titre et de la description sont de nouveau visibles. Le traitement avant la première image est allégé."],
    "ru": ["Что нового", "Закрыть", "Предыдущая установленная версия", "Исправлено исчезновение кнопок перевода заголовка и описания. Снижена нагрузка до появления первого кадра."],
    "it": ["Novità", "Chiudi", "Versione installata in precedenza", "Ripristinati i pulsanti di traduzione del titolo e della descrizione e ridotto il lavoro prima del primo fotogramma."],
    "tr": ["Yenilikler", "Kapat", "Önceki yüklü sürüm", "Başlık ve açıklama çeviri düğmelerinin gizlenmesi düzeltildi ve ilk kareden önceki işlem yükü azaltıldı."],
    "ar": ["ما الجديد", "إغلاق", "الإصدار المثبّت سابقًا", "أصلحنا اختفاء زرّي ترجمة العنوان والوصف وخفّضنا عبء المعالجة قبل ظهور أول إطار للفيديو."],
    "vi": ["Tính năng mới", "Đóng", "Phiên bản đã cài trước đó", "Đã sửa lỗi ẩn nút dịch tiêu đề và mô tả, đồng thời giảm tải xử lý trước khi hiện khung hình đầu tiên."],
    "id": ["Yang baru", "Tutup", "Versi yang terpasang sebelumnya", "Tombol terjemahan judul dan deskripsi yang tersembunyi sudah diperbaiki. Beban pemrosesan sebelum bingkai pertama dikurangi."],
    "hi": ["नया क्या है", "बंद करें", "पहले इंस्टॉल किया गया संस्करण", "शीर्षक और विवरण के अनुवाद बटन छिपने की समस्या ठीक की गई और पहला फ़्रेम दिखने से पहले का प्रोसेसिंग लोड घटाया गया।"],
    "th": ["มีอะไรใหม่", "ปิด", "เวอร์ชันที่ติดตั้งก่อนหน้านี้", "แก้ปัญหาปุ่มแปลชื่อและคำอธิบายวิดีโอหายไป และลดภาระการประมวลผลก่อนแสดงเฟรมแรก"],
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
