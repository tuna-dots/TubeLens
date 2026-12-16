// SPDX-License-Identifier: GPL-3.0-only
'use strict';

globalThis.TubeLensUpdateNotes = (() => {
  const version = '0.1.39';
  const translations = {
    "ko": ["업데이트 안내", "닫기", "이전에 사용한 버전", "번역 테스트에 성공하면 자동으로 중지됐던 모델을 ‘역할별 모델’에서 다시 선택할 수 있어요.", "이전 PC 연결 프로그램이 남아 있다면 최신 설치 프로그램에서 사용하는 브라우저를 선택하고 ‘등록 또는 업데이트’를 누르세요. 브라우저를 완전히 닫았다가 다시 여세요."],
    "en": ["What’s new", "Dismiss", "Previous installation", "After a successful translation test, you can select an automatically paused model again under Models by role.", "If the desktop helper is out of date, select your browser in the latest installer and choose Register or update. Then close the browser completely and reopen it."],
    "ja": ["更新内容", "閉じる", "更新前のバージョン", "翻訳テストに成功すると、自動停止したモデルを「役割別モデル」で再び選べます。", "PC用ヘルパーが古い場合は、最新のインストーラーで使用中のブラウザーを選んで登録・更新し、ブラウザーを完全に終了してから開き直してください。"],
    "zh-Hans": ["更新内容", "关闭", "更新前的版本", "翻译测试成功后，可在“按角色选择模型”中重新选择被自动暂停的模型。", "如果桌面辅助程序版本过旧，请在最新的安装程序中选择正在使用的浏览器，再选择注册或更新。完全退出浏览器后重新打开。"],
    "zh-Hant": ["更新內容", "關閉", "更新前的版本", "翻譯測試成功後，可在「依角色選擇模型」重新選取遭自動暫停的模型。", "如果桌面輔助程式版本過舊，請在最新版安裝程式中選取正在使用的瀏覽器，再選擇註冊或更新。完全關閉瀏覽器後再重新開啟。"],
    "es": ["Novedades", "Cerrar", "Versión anterior instalada", "Si la prueba de traducción funciona, puedes volver a elegir un modelo que se pausó automáticamente en Modelos por función.", "Si el programa auxiliar está desactualizado, selecciona tu navegador en el instalador más reciente y elige Registrar o actualizar. Cierra por completo el navegador y vuelve a abrirlo."],
    "pt": ["Novidades", "Fechar", "Versão instalada anteriormente", "Depois de um teste de tradução bem-sucedido, você pode voltar a selecionar um modelo pausado automaticamente em Modelos por função.", "Se o programa auxiliar estiver desatualizado, selecione seu navegador no instalador mais recente e escolha Registrar ou atualizar. Feche completamente o navegador e abra-o novamente."],
    "de": ["Neuerungen", "Schließen", "Zuvor installiert", "Nach einem erfolgreichen Übersetzungstest kannst du ein automatisch pausiertes Modell unter Modelle nach Aufgabe erneut auswählen.", "Wenn das Desktop-Hilfsprogramm veraltet ist, wähle deinen Browser im aktuellen Installationsprogramm aus und klicke auf Registrieren oder aktualisieren. Beende den Browser anschließend vollständig und öffne ihn erneut."],
    "fr": ["Nouveautés", "Fermer", "Version précédente installée", "Après un test de traduction réussi, tu peux de nouveau choisir un modèle mis en pause automatiquement dans Modèles par rôle.", "Si le programme d’assistance est obsolète, sélectionne ton navigateur dans le dernier programme d’installation et choisis Enregistrer ou mettre à jour. Ferme complètement le navigateur, puis rouvre-le."],
    "ru": ["Что нового", "Закрыть", "Предыдущая установленная версия", "После успешной проверки перевода можно снова выбрать автоматически приостановленную модель в разделе моделей по ролям.", "Если вспомогательная программа устарела, выберите свой браузер в последней версии установщика и нажмите «Зарегистрировать или обновить». Полностью закройте браузер и откройте его снова."],
    "it": ["Novità", "Chiudi", "Versione installata in precedenza", "Dopo un test di traduzione riuscito, puoi selezionare di nuovo un modello messo in pausa automaticamente nella sezione Modelli per ruolo.", "Se il programma di supporto è obsoleto, seleziona il tuo browser nella versione più recente del programma di installazione e scegli Registra o aggiorna. Chiudi completamente il browser e riaprilo."],
    "tr": ["Yenilikler", "Kapat", "Önceki yüklü sürüm", "Çeviri testi başarılı olursa otomatik olarak duraklatılan modeli Role göre modeller bölümünde tekrar seçebilirsiniz.", "Masaüstü yardımcısı eskiyse en güncel yükleyicide tarayıcınızı seçin ve Kaydet veya güncelle seçeneğine tıklayın. Tarayıcıyı tamamen kapatıp yeniden açın."],
    "ar": ["ما الجديد", "إغلاق", "الإصدار المثبّت سابقًا", "بعد نجاح اختبار الترجمة، يمكنك إعادة اختيار النموذج الذي أُوقف تلقائيًا من قسم النماذج حسب الدور.", "إذا كان البرنامج المساعد لسطح المكتب قديمًا، فاختر متصفحك في أحدث برنامج تثبيت ثم اختر «تسجيل أو تحديث». أغلق المتصفح تمامًا وافتحه مجددًا."],
    "vi": ["Tính năng mới", "Đóng", "Phiên bản đã cài trước đó", "Sau khi thử dịch thành công, bạn có thể chọn lại mô hình từng bị tự động tạm dừng trong mục Mô hình theo vai trò.", "Nếu chương trình hỗ trợ trên máy tính đã cũ, hãy chọn trình duyệt của bạn trong trình cài đặt mới nhất, rồi chọn Đăng ký hoặc cập nhật. Thoát hẳn trình duyệt và mở lại."],
    "id": ["Yang baru", "Tutup", "Versi yang terpasang sebelumnya", "Setelah uji terjemahan berhasil, Anda dapat memilih lagi model yang dijeda otomatis di bagian Model berdasarkan peran.", "Jika program pendamping desktop sudah kedaluwarsa, pilih peramban yang Anda gunakan di penginstal terbaru, lalu pilih Daftarkan atau perbarui. Tutup peramban sepenuhnya dan buka kembali."],
    "hi": ["नया क्या है", "बंद करें", "पहले इंस्टॉल किया गया संस्करण", "अनुवाद की जाँच सफल होने पर, अपने आप रोके गए मॉडल को भूमिका के अनुसार मॉडल वाले अनुभाग में फिर से चुन सकते हैं।", "अगर डेस्कटॉप सहायक प्रोग्राम पुराना है, तो नए इंस्टॉलर में अपना ब्राउज़र चुनें और रजिस्टर या अपडेट करें। ब्राउज़र पूरी तरह बंद करके फिर से खोलें।"],
    "th": ["มีอะไรใหม่", "ปิด", "เวอร์ชันที่ติดตั้งก่อนหน้านี้", "เมื่อทดสอบการแปลสำเร็จ คุณจะเลือกโมเดลที่ถูกพักโดยอัตโนมัติได้อีกครั้งในส่วนโมเดลตามบทบาท", "หากโปรแกรมช่วยบนเดสก์ท็อปล้าสมัย ให้เลือกเบราว์เซอร์ที่ใช้อยู่ในตัวติดตั้งล่าสุด แล้วเลือกลงทะเบียนหรืออัปเดต จากนั้นปิดเบราว์เซอร์ให้สนิทแล้วเปิดใหม่"],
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
