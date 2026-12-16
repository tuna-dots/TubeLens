// SPDX-License-Identifier: GPL-3.0-only
'use strict';

globalThis.TLSpeechText=(()=>{
  const keys=['start','stop','waiting','creator','fallback','audio','failed','rate','seek','silent'];
  const catalogs={
    ko:[
      '음성 번역 시작','음성 번역 중지','자막 준비 중',
      '제작자 자막이 있어 음성 번역을 건너뜁니다.','영상 지연을 사용할 수 없어 바로 번역합니다.',
      '영상 소리를 읽을 수 없습니다.','음성 번역 연결과 모델을 확인해 주세요.',
      '요청 한도에 도달해 음성 번역을 중지했습니다.','재생 위치가 바뀌었습니다. TL을 다시 눌러 주세요.','말소리를 기다리는 중',
    ],
    en:[
      'Start speech translation','Stop speech translation','Preparing captions',
      'Creator captions are available. Skipping speech translation.','Video delay is unavailable. Translating without delay.',
      'Could not read the video audio.','Check your speech translation connection and models.',
      'Request limit reached. Speech translation stopped.','Playback position changed. Tap TL again.','Waiting for speech',
    ],
    ja:[
      '音声翻訳を開始','音声翻訳を停止','字幕を準備中',
      '投稿者の字幕があるため、音声翻訳をスキップします。','映像を遅延できないため、そのまま翻訳します。',
      '動画の音声を取得できません。','音声翻訳の接続とモデルを確認してください。',
      'リクエスト上限に達したため、音声翻訳を停止しました。','再生位置が変わりました。もう一度 TL をタップしてください。','発話を待機中',
    ],
    'zh-Hans':[
      '开启语音翻译','停止语音翻译','正在准备字幕',
      '已有创作者字幕，跳过语音翻译。','无法延迟视频，将直接翻译。',
      '无法读取视频音频。','请检查语音翻译的服务连接和模型。',
      '已达到请求上限，语音翻译已停止。','播放位置已改变，请再次点击 TL。','正在等待人声',
    ],
    'zh-Hant':[
      '開始語音翻譯','停止語音翻譯','正在準備字幕',
      '已有創作者字幕，略過語音翻譯。','無法延遲影片，將直接翻譯。',
      '無法讀取影片音訊。','請檢查語音翻譯的服務連線和模型。',
      '已達到請求上限，語音翻譯已停止。','播放位置已變更，請再點一下 TL。','正在等待人聲',
    ],
    es:[
      'Iniciar traducción de voz','Detener traducción de voz','Preparando subtítulos',
      'Hay subtítulos del creador. Se omite la traducción de voz.','No se puede retrasar el video. Se traducirá sin retraso.',
      'No se pudo leer el audio del video.','Comprueba la conexión y los modelos de traducción de voz.',
      'Se alcanzó el límite de solicitudes. La traducción de voz se detuvo.','Cambió la posición de reproducción. Toca TL otra vez.','Esperando que alguien hable',
    ],
    pt:[
      'Iniciar tradução de fala','Parar tradução de fala','Preparando legendas',
      'Há legendas do criador. A tradução de fala será ignorada.','Não é possível atrasar o vídeo. A tradução será feita sem atraso.',
      'Não foi possível ler o áudio do vídeo.','Confira a conexão e os modelos de tradução de fala.',
      'O limite de solicitações foi atingido. A tradução de fala foi interrompida.','A posição de reprodução mudou. Toque em TL de novo.','Aguardando fala',
    ],
    de:[
      'Sprachübersetzung starten','Sprachübersetzung stoppen','Untertitel werden vorbereitet',
      'Untertitel der Creator sind verfügbar. Die Sprachübersetzung wird übersprungen.','Das Video lässt sich nicht verzögern. Die Übersetzung läuft ohne Verzögerung.',
      'Der Videoton konnte nicht gelesen werden.','Prüfe die Verbindung und die Modelle für die Sprachübersetzung.',
      'Anfragelimit erreicht. Die Sprachübersetzung wurde gestoppt.','Wiedergabeposition geändert. Tippe erneut auf TL.','Warten auf gesprochene Inhalte',
    ],
    fr:[
      'Lancer la traduction de la parole','Arrêter la traduction de la parole','Préparation des sous-titres',
      'Les sous-titres du créateur sont disponibles. La traduction de la parole est ignorée.','Impossible de différer la vidéo. La traduction se fait sans décalage.',
      'Impossible de lire le son de la vidéo.','Vérifiez la connexion et les modèles de traduction de la parole.',
      'Limite de requêtes atteinte. La traduction de la parole est arrêtée.','La position de lecture a changé. Touchez à nouveau TL.','En attente de paroles',
    ],
    ru:[
      'Начать перевод речи','Остановить перевод речи','Подготовка субтитров',
      'Доступны субтитры автора. Перевод речи пропущен.','Задержка видео недоступна. Перевод будет идти без задержки.',
      'Не удалось прочитать звук видео.','Проверьте подключение и модели для перевода речи.',
      'Достигнут лимит запросов. Перевод речи остановлен.','Позиция воспроизведения изменилась. Нажмите TL ещё раз.','Ожидание речи',
    ],
    it:[
      'Avvia la traduzione del parlato','Ferma la traduzione del parlato','Preparazione dei sottotitoli',
      'Sono disponibili i sottotitoli del creator. La traduzione del parlato verrà saltata.','Impossibile ritardare il video. La traduzione procederà senza ritardo.',
      'Impossibile leggere l’audio del video.','Controlla la connessione e i modelli per la traduzione del parlato.',
      'Limite di richieste raggiunto. Traduzione del parlato interrotta.','La posizione di riproduzione è cambiata. Tocca di nuovo TL.','In attesa di parlato',
    ],
    tr:[
      'Konuşma çevirisini başlat','Konuşma çevirisini durdur','Altyazılar hazırlanıyor',
      'İçerik üreticisinin altyazıları var. Konuşma çevirisi atlanıyor.','Video geciktirilemiyor. Çeviri gecikme olmadan yapılacak.',
      'Videonun sesi okunamadı.','Konuşma çevirisi bağlantısını ve modellerini kontrol edin.',
      'İstek sınırına ulaşıldı. Konuşma çevirisi durduruldu.','Oynatma konumu değişti. TL’ye tekrar dokunun.','Konuşma bekleniyor',
    ],
    ar:[
      'بدء ترجمة الكلام','إيقاف ترجمة الكلام','جارٍ تجهيز الترجمة النصية',
      'تتوفر ترجمة نصية من المنشئ. سيتم تخطي ترجمة الكلام.','يتعذّر تأخير الفيديو. ستتم الترجمة دون تأخير.',
      'تعذّرت قراءة صوت الفيديو.','تحقّق من الاتصال بخدمة ترجمة الكلام ومن النماذج.',
      'تم بلوغ حد الطلبات. توقفت ترجمة الكلام.','تغيّر موضع التشغيل. اضغط على TL مجددًا.','في انتظار الكلام',
    ],
    vi:[
      'Bắt đầu dịch lời nói','Dừng dịch lời nói','Đang chuẩn bị phụ đề',
      'Đã có phụ đề của nhà sáng tạo. Bỏ qua dịch lời nói.','Không thể phát trễ video. Sẽ dịch trực tiếp.',
      'Không thể đọc âm thanh video.','Hãy kiểm tra kết nối và mô hình dịch lời nói.',
      'Đã đạt giới hạn yêu cầu. Đã dừng dịch lời nói.','Vị trí phát đã thay đổi. Hãy chạm lại vào TL.','Đang chờ lời nói',
    ],
    id:[
      'Mulai terjemahan ucapan','Hentikan terjemahan ucapan','Menyiapkan takarir',
      'Takarir kreator tersedia. Terjemahan ucapan dilewati.','Video tidak dapat ditunda. Terjemahan berjalan tanpa penundaan.',
      'Audio video tidak dapat dibaca.','Periksa koneksi dan model terjemahan ucapan.',
      'Batas permintaan tercapai. Terjemahan ucapan dihentikan.','Posisi pemutaran berubah. Ketuk TL lagi.','Menunggu ucapan',
    ],
    hi:[
      'बोली का अनुवाद शुरू करें','बोली का अनुवाद रोकें','कैप्शन तैयार हो रहे हैं',
      'क्रिएटर के कैप्शन उपलब्ध हैं। बोली का अनुवाद छोड़ दिया जाएगा।','वीडियो में देरी नहीं की जा सकती। अनुवाद बिना देरी के होगा।',
      'वीडियो का ऑडियो नहीं पढ़ा जा सका।','बोली के अनुवाद का कनेक्शन और मॉडल जाँचें।',
      'अनुरोधों की सीमा पूरी हो गई। बोली का अनुवाद रोक दिया गया।','प्लेबैक की जगह बदल गई। TL पर फिर टैप करें।','बोली शुरू होने का इंतज़ार है',
    ],
    th:[
      'เริ่มแปลคำพูด','หยุดแปลคำพูด','กำลังเตรียมคำบรรยาย',
      'มีคำบรรยายจากครีเอเตอร์ จึงข้ามการแปลคำพูด','หน่วงวิดีโอไม่ได้ จะแปลโดยไม่หน่วงวิดีโอ',
      'อ่านเสียงจากวิดีโอไม่ได้','ตรวจสอบการเชื่อมต่อและโมเดลที่ใช้แปลคำพูด',
      'ถึงขีดจำกัดคำขอแล้ว จึงหยุดแปลคำพูด','ตำแหน่งการเล่นเปลี่ยนไป แตะ TL อีกครั้ง','กำลังรอเสียงพูด',
    ],
  };
  const messages=Object.fromEntries(Object.entries(catalogs).map(([language,labels])=>[
    language,Object.freeze(Object.fromEntries(keys.map((key,index)=>[key,labels[index]]))),
  ]));
  return ()=>messages[TubeLensPlayerText.language()]||messages.en;
})();
