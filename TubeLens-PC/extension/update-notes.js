// SPDX-License-Identifier: GPL-3.0-only
'use strict';

globalThis.TubeLensUpdateNotes = (() => {
  const version = '0.1.38';
  const translations = {
    "ko": ["업데이트 안내", "닫기", "이전에 사용한 버전", "업데이트 안내와 설정에서 아래로 스크롤하면 이전 버전의 변경 사항도 볼 수 있어요.", "지연 재생 중 짧게 앞뒤로 이동할 때 자막을 다시 준비하는 경우를 줄였어요."],
    "en": ["What’s new", "Dismiss", "Previous installation", "Scroll through this notice or the update section in Settings to see earlier changes.", "Short jumps back and forth during delayed playback restart subtitle preparation less often."],
    "ja": ["更新内容", "閉じる", "更新前のバージョン", "このお知らせや設定の更新欄を下にスクロールすると、過去の変更点も確認できます。", "遅延再生中に少し前後に移動したとき、字幕の準備がやり直しになることを減らしました。"],
    "zh-Hans": ["更新内容", "关闭", "更新前的版本", "向下滚动本通知或设置中的更新区域，即可查看以前版本的更新内容。", "延迟播放时，短距离前后跳转更少需要重新准备字幕。"],
    "zh-Hant": ["更新內容", "關閉", "更新前的版本", "向下捲動此通知或設定中的更新區域，即可查看舊版的更新內容。", "延遲播放時，短距離快轉或倒轉較少需要重新準備字幕。"],
    "es": ["Novedades", "Cerrar", "Versión anterior instalada", "Desplázate por este aviso o por la sección de actualizaciones en Ajustes para ver los cambios anteriores.", "Los saltos cortos al reproducir con retardo reinician la preparación de subtítulos con menos frecuencia."],
    "pt": ["Novidades", "Fechar", "Versão instalada anteriormente", "Role este aviso ou a seção de atualizações nas configurações para ver as alterações anteriores.", "Pequenos saltos na reprodução com atraso reiniciam o preparo das legendas com menos frequência."],
    "de": ["Neuerungen", "Schließen", "Zuvor installiert", "Scrolle in diesem Hinweis oder im Update-Bereich der Einstellungen nach unten, um ältere Änderungen zu sehen.", "Bei kurzen Sprüngen in der verzögerten Wiedergabe werden Untertitel seltener neu vorbereitet."],
    "fr": ["Nouveautés", "Fermer", "Version précédente installée", "Faites défiler cet avis ou la section des mises à jour des paramètres pour consulter les changements précédents.", "Les petits sauts en lecture différée relancent moins souvent la préparation des sous-titres."],
    "ru": ["Что нового", "Закрыть", "Предыдущая установленная версия", "Прокрутите это уведомление или раздел обновлений в настройках, чтобы увидеть изменения в прошлых версиях.", "При короткой перемотке в режиме задержки субтитры реже готовятся заново."],
    "it": ["Novità", "Chiudi", "Versione installata in precedenza", "Scorri questo avviso o la sezione aggiornamenti nelle impostazioni per vedere le modifiche precedenti.", "I brevi salti durante la riproduzione ritardata riavviano meno spesso la preparazione dei sottotitoli."],
    "tr": ["Yenilikler", "Kapat", "Önceki yüklü sürüm", "Önceki değişiklikleri görmek için bu bildirimi veya ayarlardaki güncellemeler bölümünü aşağı kaydırın.", "Gecikmeli oynatmada kısa ileri ve geri atlamalar altyazı hazırlığını daha az sıfırlar."],
    "ar": ["ما الجديد", "إغلاق", "الإصدار المثبّت سابقًا", "مرّر لأسفل في هذا الإشعار أو في قسم التحديثات بالإعدادات للاطّلاع على التغييرات السابقة.", "عند التقديم أو الترجيع قليلًا أثناء التشغيل المؤخّر، تقل الحاجة إلى إعادة تحضير الترجمة."],
    "vi": ["Tính năng mới", "Đóng", "Phiên bản đã cài trước đó", "Cuộn xuống trong thông báo này hoặc mục cập nhật trong phần cài đặt để xem những thay đổi trước đây.", "Khi phát có độ trễ, tua tới hoặc lui một đoạn ngắn ít khiến phụ đề phải chuẩn bị lại hơn."],
    "id": ["Yang baru", "Tutup", "Versi yang terpasang sebelumnya", "Gulir pemberitahuan ini atau bagian pembaruan di setelan untuk melihat perubahan sebelumnya.", "Saat pemutaran ditunda, melompat sedikit maju atau mundur lebih jarang memulai ulang penyiapan subtitel."],
    "hi": ["नया क्या है", "बंद करें", "पहले इंस्टॉल किया गया संस्करण", "पुराने बदलाव देखने के लिए इस सूचना या सेटिंग के अपडेट अनुभाग में नीचे स्क्रॉल करें।", "विलंबित प्लेबैक में थोड़ा आगे या पीछे जाने पर सबटाइटल दोबारा तैयार करने की ज़रूरत कम होती है।"],
    "th": ["มีอะไรใหม่", "ปิด", "เวอร์ชันที่ติดตั้งก่อนหน้านี้", "เลื่อนลงในประกาศนี้หรือส่วนอัปเดตในการตั้งค่าเพื่อดูการเปลี่ยนแปลงก่อนหน้า", "เมื่อเล่นแบบหน่วงเวลา การเลื่อนไปข้างหน้าหรือย้อนกลับเล็กน้อยจะทำให้ต้องเตรียมคำบรรยายใหม่น้อยลง"],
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
