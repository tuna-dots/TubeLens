// SPDX-License-Identifier: GPL-3.0-only
'use strict';
const extApi=globalThis.browser??globalThis.chrome;
const targets={"ko":"한국어","en":"English","ja":"日本語","zh-Hans":"简体中文","zh-Hant":"繁體中文","es":"Español","pt":"Português","fr":"Français","de":"Deutsch","it":"Italiano","ru":"Русский","tr":"Türkçe","ar":"العربية","hi":"हिन्दी","id":"Bahasa Indonesia","vi":"Tiếng Việt","th":"ไทย"};
const language=clientLanguage(clientStrings),ui=clientStrings[language];
const isWindows=/\bWindows NT\b/i.test(globalThis.navigator?.userAgent??'');
document.documentElement.lang=language;
document.documentElement.dir=language==='ar'?'rtl':'ltr';
const el=id=>document.getElementById(id);
el('version').textContent='Desktop · '+extApi.runtime.getManifest().version;
for(const node of document.querySelectorAll('[data-key]'))node.textContent=ui[node.dataset.key];
const delayStrings={
 "en":[
   "Delay video for translation",
   "When playback starts or you seek, wait once for upcoming captions to be translated to keep playback smooth. Late translations do not cause further pauses. TL speech recognition buffers video, including live streams without rewind.",
   "Delay chat with video",
   "When TubeLens delays video, show chat, including chat replay, with the same delay. Requires video delay.",
 ],
 "ko":[
   "번역에 맞춰 동영상 지연",
   "재생을 시작하거나 위치를 옮기면 재생이 끊기지 않도록 다음 자막 번역을 한 번 기다립니다. 이후 번역이 늦어져도 다시 멈추지 않습니다. TL 음성 인식은 되감기할 수 없는 라이브에서도 영상을 버퍼링합니다.",
   "동영상에 맞춰 채팅 지연",
   "TubeLens가 동영상을 지연하면 채팅 다시보기를 포함한 채팅도 실제 동영상 지연 시간만큼 늦게 표시합니다. 동영상 지연을 켜야 사용할 수 있습니다.",
 ],
 "ja":[
   "翻訳に合わせて動画を遅らせる",
   "再生開始時や再生位置を変更したときに、スムーズに再生できるよう、少し先の字幕の翻訳を一度だけ待ちます。その後に翻訳が遅れても再生を止めません。TL の音声認識では、巻き戻せないライブ配信でも動画をバッファリングします。",
   "動画に合わせてチャットを遅らせる",
   "TubeLens が動画を遅らせると、チャットのリプレイも含めて、実際の動画の遅延と同じだけチャットを遅らせます。動画の遅延を有効にする必要があります。",
 ],
 "es":[
   "Retrasar el vídeo para la traducción",
   "Al iniciar la reproducción o saltar a otro punto, espera una sola vez a que se traduzcan los próximos subtítulos para mantener la fluidez. Las traducciones que lleguen tarde después no vuelven a pausar el vídeo. El reconocimiento de voz de TL almacena vídeo en búfer, incluso en directos sin opción de retroceso.",
   "Retrasar el chat junto con el vídeo",
   "Si TubeLens retrasa el vídeo, muestra el chat, incluida su repetición, con el mismo retraso real. Requiere activar el retraso de vídeo.",
 ],
 "zh-Hans":[
   "延迟视频以等待翻译",
   "开始播放或跳转进度时，等待一次后续字幕的翻译，让播放更流畅。之后即使译文迟到也不会再次暂停。TL 语音识别也会缓冲无法回看的直播视频。",
   "让聊天随视频延迟",
   "TubeLens 延迟视频时，将聊天（包括聊天回放）延迟与视频实际延迟相同的时间。需开启视频延迟。",
 ],
 "zh-Hant":[
   "延遲影片以等待翻譯",
   "開始播放或跳轉進度時，等待一次後續字幕的翻譯，讓播放更流暢。之後即使譯文較晚到達，也不會再次暫停。TL 語音辨識也會緩衝無法倒轉的直播影片。",
   "讓聊天室隨影片延遲",
   "TubeLens 延遲影片時，聊天室（含聊天室重播）會依照影片的實際延遲時間顯示。須開啟影片延遲。",
 ],
 "pt":[
   "Atrasar o vídeo para tradução",
   "Ao iniciar a reprodução ou mudar de ponto, aguarda uma única vez a tradução das próximas legendas para manter a reprodução fluida. Traduções atrasadas não causam novas pausas. O reconhecimento de fala do TL coloca o vídeo em buffer, inclusive em transmissões ao vivo sem retrocesso.",
   "Atrasar o chat junto com o vídeo",
   "Quando o TubeLens atrasa o vídeo, exibe o chat, inclusive durante a reprise, com o mesmo atraso real. É preciso ativar o atraso do vídeo.",
 ],
 "fr":[
   "Retarder la vidéo pour la traduction",
   "Au démarrage ou après un saut dans la vidéo, attendez une seule fois la traduction des prochains sous-titres pour garder une lecture fluide. Les traductions tardives ne provoquent ensuite aucune pause. La reconnaissance vocale TL met la vidéo en mémoire tampon, même pour les directs sans retour en arrière.",
   "Retarder le chat avec la vidéo",
   "Lorsque TubeLens retarde la vidéo, le chat, y compris sa rediffusion, s’affiche avec le même délai réel. Le retard vidéo doit être activé.",
 ],
 "de":[
   "Video für die Übersetzung verzögern",
   "Beim Start oder nach einem Sprung wartet das Video einmal auf die Übersetzung der nächsten Untertitel, damit es flüssig weiterläuft. Späte Übersetzungen lösen danach keine weiteren Pausen aus. Die TL-Spracherkennung puffert das Video auch bei Livestreams ohne Rückspulfunktion.",
   "Chat zusammen mit dem Video verzögern",
   "Wenn TubeLens das Video verzögert, erscheinen Chat und Chatwiedergabe mit der gleichen tatsächlichen Verzögerung. Die Videoverzögerung muss aktiviert sein.",
 ],
 "it":[
   "Ritarda il video per la traduzione",
   "All’inizio della riproduzione o dopo un salto, attendi una sola volta la traduzione dei prossimi sottotitoli per mantenere la riproduzione fluida. Le traduzioni in ritardo non causano altre pause. Il riconoscimento vocale TL memorizza il video nel buffer, anche per le dirette senza riavvolgimento.",
   "Ritarda la chat insieme al video",
   "Quando TubeLens ritarda il video, mostra la chat, inclusa la riproduzione della chat, con lo stesso ritardo effettivo. Richiede il ritardo del video.",
 ],
 "ru":[
   "Задерживать видео для перевода",
   "В начале воспроизведения или после перемотки видео один раз ждёт перевода ближайших субтитров, чтобы затем воспроизводиться плавно. Поздние переводы больше не останавливают видео. Распознавание речи TL буферизует видео и в прямых эфирах без перемотки.",
   "Задерживать чат вместе с видео",
   "Если TubeLens задерживает видео, чат, включая его повтор, показывается с той же фактической задержкой. Требуется включить задержку видео.",
 ],
 "hi":[
   "अनुवाद के लिए वीडियो में देरी करें",
   "वीडियो शुरू करने या उसकी स्थिति बदलने पर, सुचारु प्लेबैक के लिए आने वाले कैप्शन का अनुवाद होने तक एक बार इंतज़ार करें। उसके बाद देर से आए अनुवाद वीडियो को दोबारा नहीं रोकते। TL की वाक् पहचान उन लाइव स्ट्रीम के वीडियो को भी बफ़र करती है जिन्हें पीछे नहीं ले जा सकते।",
   "चैट को वीडियो के साथ देर से दिखाएँ",
   "जब TubeLens वीडियो में देरी करता है, तब चैट और उसका रीप्ले भी उतनी ही वास्तविक देरी से दिखते हैं। इसके लिए वीडियो में देरी चालू होनी चाहिए।",
 ],
 "id":[
   "Tunda video untuk terjemahan",
   "Saat pemutaran dimulai atau posisi video diubah, tunggu sekali hingga subtitel berikutnya diterjemahkan agar pemutaran tetap lancar. Terjemahan yang terlambat tidak akan menjeda video lagi. Pengenalan ucapan TL menyangga video, termasuk siaran langsung yang tidak bisa diputar mundur.",
   "Tunda chat mengikuti video",
   "Saat TubeLens menunda video, chat, termasuk tayangan ulang chat, ditampilkan dengan durasi penundaan yang sama. Penundaan video harus diaktifkan.",
 ],
 "vi":[
   "Trì hoãn video để chờ bản dịch",
   "Khi bắt đầu phát hoặc chuyển đến vị trí khác, video chờ một lần để dịch các phụ đề sắp tới, giúp phát mượt hơn. Bản dịch đến muộn sau đó sẽ không làm video tạm dừng thêm. Tính năng nhận dạng giọng nói TL lưu đệm video, kể cả khi phát trực tiếp không thể tua lại.",
   "Trì hoãn cuộc trò chuyện theo video",
   "Khi TubeLens trì hoãn video, cuộc trò chuyện, kể cả phần phát lại, được hiển thị với độ trễ thực tế của video. Cần bật chế độ trì hoãn video.",
 ],
 "th":[
   "หน่วงวิดีโอเพื่อรอคำแปล",
   "เมื่อเริ่มเล่นหรือเลื่อนไปตำแหน่งอื่น วิดีโอจะรอแปลคำบรรยายที่จะมาถึงหนึ่งครั้งเพื่อให้เล่นได้ราบรื่น หลังจากนั้นคำแปลที่มาช้าจะไม่ทำให้วิดีโอหยุดอีก ระบบรู้จำเสียงพูด TL จะบัฟเฟอร์วิดีโอ รวมถึงสตรีมสดที่ย้อนกลับไม่ได้",
   "หน่วงแชทตามวิดีโอ",
   "เมื่อ TubeLens หน่วงวิดีโอ แชทและแชทย้อนหลังจะแสดงช้าลงตามเวลาที่วิดีโอถูกหน่วงจริง ต้องเปิดการหน่วงวิดีโอก่อน",
 ],
 "ar":[
   "تأخير الفيديو بانتظار الترجمة",
   "عند بدء التشغيل أو الانتقال إلى موضع آخر، ينتظر الفيديو ترجمة المقاطع النصية القادمة مرة واحدة ليظل التشغيل سلسًا. الترجمات المتأخرة بعدها لا توقف التشغيل مجددًا. يخزّن التعرّف على الكلام في TL الفيديو مؤقتًا، حتى في البث المباشر الذي لا يمكن إرجاعه.",
   "تأخير الدردشة مع الفيديو",
   "عندما يؤخر TubeLens الفيديو، تظهر الدردشة وإعادتها بعد مدة التأخير الفعلية نفسها. يتطلب ذلك تفعيل تأخير الفيديو.",
 ],
 "tr":[
   "Çeviri için videoyu geciktir",
   "Oynatma başladığında veya başka bir konuma geçildiğinde, akıcı oynatma için sonraki altyazıların çevrilmesini bir kez bekler. Geç gelen çeviriler daha sonra videoyu duraklatmaz. TL konuşma tanıma, geri sarılamayan canlı yayınlarda bile videoyu arabelleğe alır.",
   "Sohbeti videoyla birlikte geciktir",
   "TubeLens videoyu geciktirdiğinde, sohbet ve sohbet tekrarı videonun gerçek gecikmesi kadar geç gösterilir. Video gecikmesi açık olmalıdır.",
 ],
};
for(const [index,id] of ['delayVideoLabel','delayVideoHint','delayChatLabel','delayChatHint'].entries())
 el(id).textContent=(delayStrings[language]??delayStrings.en)[index];
const creatorCaptionStrings={
 en:['Prefer creator captions','When creator captions are available, skip TL speech recognition. YouTube’s auto-generated captions do not count.'],
 ko:['제작자 자막 우선','제작자 자막이 있는 영상에서는 TL 음성 인식을 사용하지 않습니다. YouTube 자동 생성 자막은 제외합니다.'],
 ja:['投稿者の字幕を優先','投稿者の字幕がある動画では TL の音声認識を使いません。YouTube の自動生成字幕は対象外です。'],
 es:['Dar prioridad a los subtítulos del creador','Si el creador ha añadido subtítulos, omite el reconocimiento de voz de TL. Los subtítulos automáticos de YouTube no cuentan.'],
 'zh-Hans':['优先使用创作者字幕','有创作者字幕时，不使用 TL 语音识别。YouTube 自动生成的字幕不计入。'],
 'zh-Hant':['優先使用創作者字幕','有創作者字幕時，不使用 TL 語音辨識。YouTube 自動產生的字幕不計入。'],
 pt:['Priorizar legendas do criador','Quando houver legendas do criador, não use o reconhecimento de fala do TL. Legendas automáticas do YouTube não contam.'],
 fr:['Privilégier les sous-titres du créateur','Lorsque le créateur a fourni des sous-titres, la reconnaissance vocale TL est désactivée. Les sous-titres générés automatiquement par YouTube ne comptent pas.'],
 de:['Untertitel des Videoerstellers bevorzugen','Sind Untertitel des Videoerstellers verfügbar, wird die TL-Spracherkennung übersprungen. Automatisch erzeugte YouTube-Untertitel zählen dabei nicht.'],
 it:['Dai priorità ai sottotitoli del creator','Se sono disponibili sottotitoli del creator, salta il riconoscimento vocale di TL. I sottotitoli automatici di YouTube non contano.'],
 ru:['Предпочитать субтитры автора','Если есть субтитры автора, распознавание речи TL не используется. Автоматические субтитры YouTube не учитываются.'],
 hi:['क्रिएटर के कैप्शन को प्राथमिकता दें','जब क्रिएटर के कैप्शन उपलब्ध हों, तो TL की वाक् पहचान का इस्तेमाल न करें। YouTube के अपने-आप बने कैप्शन इसमें शामिल नहीं हैं।'],
 id:['Utamakan subtitel kreator','Jika ada subtitel dari kreator, lewati pengenalan ucapan TL. Subtitel otomatis YouTube tidak dihitung.'],
 vi:['Ưu tiên phụ đề của nhà sáng tạo','Bỏ qua tính năng nhận dạng giọng nói TL khi có phụ đề của nhà sáng tạo. Phụ đề do YouTube tạo tự động không được tính.'],
 th:['ให้ความสำคัญกับคำบรรยายของครีเอเตอร์','เมื่อมีคำบรรยายของครีเอเตอร์ ให้ข้ามการรู้จำเสียงพูดของ TL โดยไม่นับคำบรรยายที่ YouTube สร้างขึ้นอัตโนมัติ'],
 ar:['تفضيل الترجمة النصية التي يضيفها منشئ الفيديو','عند توفّر ترجمة نصية من منشئ الفيديو، يتخطّى TL التعرّف على الكلام. لا تُحتسب الترجمة النصية التي ينشئها YouTube تلقائيًا.'],
 tr:['İçerik üreticisinin altyazılarını tercih et','İçerik üreticisi altyazı eklediyse TL konuşma tanımayı atla. YouTube’un otomatik oluşturduğu altyazılar bu kapsama girmez.'],
};
const [creatorCaptionLabel,creatorCaptionHint]=creatorCaptionStrings[language]??creatorCaptionStrings.en;
el('preferCreatorCaptionsLabel').textContent=creatorCaptionLabel;
el('preferCreatorCaptionsHint').textContent=creatorCaptionHint;
const settingsTabs=['settingsTab','promptTab'].map(el);
function selectSettingsTab(selected){
 for(const tab of settingsTabs){
   const active=tab===selected;
   tab.setAttribute('aria-selected',String(active));
   tab.tabIndex=active?0:-1;
   el(tab===settingsTabs[0]?'settingsPanel':'promptPanel').hidden=!active;
 }
}
for(const [index,tab] of settingsTabs.entries()){
 tab.onclick=()=>selectSettingsTab(tab);
 tab.onkeydown=event=>{
   let next;
   if(event.key==='Home')next=settingsTabs[0];
   if(event.key==='End')next=settingsTabs.at(-1);
   if(event.key==='ArrowLeft'||event.key==='ArrowRight')next=settingsTabs[1-index];
   if(!next)return;
   event.preventDefault();
   selectSettingsTab(next);
   next.focus();
 };
}
if(typeof ui.sponsorUrl==='string'&&/^https:\/\/github\.com\/sponsors\/[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(ui.sponsorUrl)&&typeof ui.support==='string'&&ui.support.trim()){
 const sponsor=el('sponsor');
 sponsor.href=ui.sponsorUrl;
 sponsor.textContent=ui.support;
 sponsor.hidden=false;
}
for(const [code,name] of Object.entries(targets))el('target').add(new Option(name,code));
const checks=['enabled','captions','comments','commentAhead','chat','delayVideo','delayChat','preferCreatorCaptions','dual','consent','allowAutoCaptions'];
const providers=new Map([['chatgpt','OpenAI'],['api','OpenAI'],['anthropic','Anthropic'],
 ['gemini','Google'],['xai','xAI'],['openrouter','OpenRouter'],['local','Ollama']]);
const apiKeyPages=new Map([
 ['api','https://platform.openai.com/api-keys'],
 ['anthropic','https://platform.claude.com/keys/api-keys'],
 ['gemini','https://aistudio.google.com/api-keys'],
 ['xai','https://console.x.ai/team/default/api-keys'],
 ['openrouter','https://openrouter.ai/settings/keys'],
]);
for(const [id,[name,,keys]] of compatibleServices){
 providers.set(id,name);
 if(keys)apiKeyPages.set(id,keys);
}
const report=message=>{
 el('apiReport').textContent=message||'';
 el('apiReport').hidden=!message;
};
const testNotice=(base,model,target,compatible=true)=>
 ui[compatible?'compat_test_notice':'apiTitleNotice'].replace('%1$s',()=>base).replace('%2$s',()=>model)+
 ' '+ui.target+' · '+targets[target];
let apiUsage={};
const numberFormat=new Intl.NumberFormat(language);
// Heading, protection states, block categories, and actions in UI language order.
const protectionStrings={
 en:['Account protection','Normal','Caution','Paused by TubeLens','Emergency protection','Model declined this translation','Content safety filter blocked this request','Provider policy blocked this request','Provider sent an account warning','Provider reported an account suspension','Review the request and the provider’s guidance before resuming.','I’ve checked · Resume','Delete diagnostic records','Diagnostic records deleted.','Account protection status is unavailable.'],
 ko:['계정 보호','정상','주의','TubeLens 보호 모드','긴급 보호','모델이 이 번역을 거부했습니다','콘텐츠 안전 필터가 요청을 차단했습니다','제공업체 정책에 따라 요청이 차단됐습니다','제공업체에서 계정 경고를 보냈습니다','제공업체에서 계정 정지를 알렸습니다','재개하기 전에 요청과 제공업체의 안내를 확인하세요.','확인했어요 · 재개','진단 기록 삭제','진단 기록을 삭제했습니다.','계정 보호 상태를 확인할 수 없습니다.'],
 ja:['アカウント保護','正常','注意','TubeLens による一時停止','緊急保護','モデルがこの翻訳を拒否しました','コンテンツの安全フィルターがリクエストを遮断しました','提供元のポリシーでリクエストが遮断されました','提供元からアカウント警告が届きました','提供元からアカウント停止の通知が届きました','再開する前にリクエストと提供元の案内を確認してください。','確認しました · 再開','診断履歴を削除','診断履歴を削除しました。','アカウント保護の状態を確認できません。'],
 'zh-Hans':['账号保护','正常','注意','TubeLens 已暂停','紧急保护','模型拒绝了此次翻译','内容安全过滤器拦截了此请求','服务商政策拦截了此请求','服务商发出了账号警告','服务商报告账号已停用','恢复前请检查请求并查看服务商的指引。','已检查 · 恢复','删除诊断记录','已删除诊断记录。','无法查看账号保护状态。'],
 'zh-Hant':['帳號保護','正常','注意','TubeLens 已暫停','緊急保護','模型拒絕了這次翻譯','內容安全篩選器封鎖了此請求','服務商政策封鎖了此請求','服務商發出了帳號警告','服務商回報帳號已停用','恢復前請檢查請求並查閱服務商指引。','已確認 · 恢復','刪除診斷記錄','已刪除診斷記錄。','無法查看帳號保護狀態。'],
 es:['Protección de la cuenta','Normal','Precaución','Pausado por TubeLens','Protección de emergencia','El modelo rechazó esta traducción','El filtro de seguridad bloqueó esta solicitud','La política del proveedor bloqueó esta solicitud','El proveedor envió un aviso sobre la cuenta','El proveedor informó de la suspensión de la cuenta','Revisa la solicitud y las indicaciones del proveedor antes de reanudar.','Ya revisé · Reanudar','Borrar registros de diagnóstico','Registros de diagnóstico borrados.','El estado de protección de la cuenta no está disponible.'],
 pt:['Proteção da conta','Normal','Atenção','Pausada pelo TubeLens','Proteção de emergência','O modelo recusou esta tradução','O filtro de segurança bloqueou esta solicitação','A política do provedor bloqueou esta solicitação','O provedor enviou um aviso sobre a conta','O provedor informou que a conta foi suspensa','Confira a solicitação e as orientações do provedor antes de retomar.','Já conferi · Retomar','Apagar registros de diagnóstico','Registros de diagnóstico apagados.','O status de proteção da conta está indisponível.'],
 fr:['Protection du compte','Normal','Vigilance','En pause par TubeLens','Protection d’urgence','Le modèle a refusé cette traduction','Le filtre de sécurité a bloqué cette demande','Les règles du fournisseur ont bloqué cette demande','Le fournisseur a envoyé un avertissement concernant le compte','Le fournisseur a signalé la suspension du compte','Consultez la demande et les consignes du fournisseur avant de reprendre.','J’ai vérifié · Reprendre','Supprimer les journaux de diagnostic','Journaux de diagnostic supprimés.','L’état de la protection du compte est indisponible.'],
 de:['Kontoschutz','Normal','Vorsicht','Von TubeLens pausiert','Notfallschutz','Das Modell hat diese Übersetzung abgelehnt','Der Sicherheitsfilter hat diese Anfrage blockiert','Die Richtlinie des Anbieters hat diese Anfrage blockiert','Der Anbieter hat eine Kontowarnung gesendet','Der Anbieter hat eine Kontosperre gemeldet','Prüfe die Anfrage und die Hinweise des Anbieters, bevor du fortfährst.','Geprüft · Fortsetzen','Diagnosedaten löschen','Diagnosedaten gelöscht.','Der Kontoschutzstatus ist nicht verfügbar.'],
 it:['Protezione dell’account','Normale','Attenzione','In pausa per intervento di TubeLens','Protezione di emergenza','Il modello ha rifiutato questa traduzione','Il filtro di sicurezza ha bloccato questa richiesta','Le norme del fornitore hanno bloccato questa richiesta','Il fornitore ha inviato un avviso sull’account','Il fornitore ha segnalato la sospensione dell’account','Controlla la richiesta e le istruzioni del fornitore prima di riprendere.','Ho verificato · Riprendi','Elimina registri diagnostici','Registri diagnostici eliminati.','Lo stato della protezione dell’account non è disponibile.'],
 ru:['Защита аккаунта','В норме','Внимание','Приостановлено TubeLens','Экстренная защита','Модель отказалась переводить этот текст','Фильтр безопасности заблокировал запрос','Запрос заблокирован правилами сервиса','Сервис прислал предупреждение об аккаунте','Сервис сообщил о приостановке аккаунта','Перед возобновлением проверьте запрос и рекомендации сервиса.','Проверено · Возобновить','Удалить журнал диагностики','Журнал диагностики удалён.','Состояние защиты аккаунта недоступно.'],
 tr:['Hesap koruması','Normal','Dikkat','TubeLens duraklattı','Acil koruma','Model bu çeviriyi reddetti','İçerik güvenlik filtresi bu isteği engelledi','Sağlayıcı politikası bu isteği engelledi','Sağlayıcı bir hesap uyarısı gönderdi','Sağlayıcı hesabın askıya alındığını bildirdi','Devam etmeden önce isteği ve sağlayıcının yönergelerini inceleyin.','Kontrol ettim · Devam et','Tanılama kayıtlarını sil','Tanılama kayıtları silindi.','Hesap koruması durumu kullanılamıyor.'],
 ar:['حماية الحساب','طبيعي','تنبيه','أوقف TubeLens الترجمة مؤقتًا','حماية طارئة','رفض النموذج هذه الترجمة','حظر فلتر أمان المحتوى هذا الطلب','حظرت سياسة المزوّد هذا الطلب','أرسل المزوّد تحذيرًا بشأن الحساب','أبلغ المزوّد بتعليق الحساب','راجع الطلب وإرشادات المزوّد قبل الاستئناف.','راجعت الإرشادات · استئناف','حذف سجلات التشخيص','حُذفت سجلات التشخيص.','حالة حماية الحساب غير متاحة.'],
 hi:['खाता सुरक्षा','सामान्य','सावधानी','TubeLens ने रोका','आपातकालीन सुरक्षा','मॉडल ने यह अनुवाद अस्वीकार किया','सामग्री सुरक्षा फ़िल्टर ने यह अनुरोध रोका','सेवा प्रदाता की नीति ने यह अनुरोध रोका','सेवा प्रदाता ने खाते के बारे में चेतावनी भेजी','सेवा प्रदाता ने खाते के निलंबन की सूचना दी','फिर से शुरू करने से पहले अनुरोध और सेवा प्रदाता के निर्देश देखें।','जाँच पूरी · फिर शुरू करें','निदान रिकॉर्ड मिटाएँ','निदान रिकॉर्ड मिटा दिए गए।','खाता सुरक्षा की स्थिति उपलब्ध नहीं है।'],
 id:['Perlindungan akun','Normal','Waspada','Dijeda oleh TubeLens','Perlindungan darurat','Model menolak terjemahan ini','Filter keamanan konten memblokir permintaan ini','Kebijakan penyedia memblokir permintaan ini','Penyedia mengirim peringatan akun','Penyedia melaporkan penangguhan akun','Periksa permintaan dan panduan penyedia sebelum melanjutkan.','Sudah diperiksa · Lanjutkan','Hapus catatan diagnostik','Catatan diagnostik dihapus.','Status perlindungan akun tidak tersedia.'],
 vi:['Bảo vệ tài khoản','Bình thường','Cần lưu ý','TubeLens đã tạm dừng','Bảo vệ khẩn cấp','Mô hình từ chối bản dịch này','Bộ lọc an toàn nội dung đã chặn yêu cầu','Chính sách của nhà cung cấp đã chặn yêu cầu','Nhà cung cấp đã gửi cảnh báo về tài khoản','Nhà cung cấp thông báo tài khoản bị đình chỉ','Hãy kiểm tra yêu cầu và hướng dẫn của nhà cung cấp trước khi tiếp tục.','Đã kiểm tra · Tiếp tục','Xóa nhật ký chẩn đoán','Đã xóa nhật ký chẩn đoán.','Không thể xem trạng thái bảo vệ tài khoản.'],
 th:['การปกป้องบัญชี','ปกติ','โปรดระวัง','TubeLens หยุดชั่วคราว','การปกป้องฉุกเฉิน','โมเดลปฏิเสธการแปลนี้','ตัวกรองความปลอดภัยของเนื้อหาบล็อกคำขอนี้','นโยบายของผู้ให้บริการบล็อกคำขอนี้','ผู้ให้บริการส่งคำเตือนเกี่ยวกับบัญชี','ผู้ให้บริการแจ้งว่าบัญชีถูกระงับ','ตรวจสอบคำขอและคำแนะนำของผู้ให้บริการก่อนดำเนินการต่อ','ตรวจสอบแล้ว · ดำเนินการต่อ','ลบบันทึกการวินิจฉัย','ลบบันทึกการวินิจฉัยแล้ว','ไม่สามารถดูสถานะการปกป้องบัญชีได้'],
};
const [protectionHeading,normalProtection,cautionProtection,pausedProtection,emergencyProtection,
 refusalError,safetyError,policyError,warningError,suspendedError,reviewProtection,resumeProtection,
 clearProtection,clearedProtection,unavailableProtection]=protectionStrings[language]??protectionStrings.en;
const protectionLevels=new Map([
 ['normal',normalProtection],['caution',cautionProtection],['paused',pausedProtection],['emergency',emergencyProtection],
]);
const protectionErrors=new Map([
 ['refusal',refusalError],['safety',safetyError],['policy',policyError],['account_warning',warningError],
 ['account_suspended',suspendedError],['protection_unavailable',unavailableProtection],['quota_exhausted',ui.quota],
 ['rate',ui.quota],['key_rejected',ui.key_rejected],['signed_out',ui.autoPaused],
]);
const protectionDate=new Intl.DateTimeFormat(language,{dateStyle:'short',timeStyle:'short'});
let protections=[],protectionBusy=false,protectionAvailable=true,protectionQuery=0;
function protectionBlocked(level){
 return level==='paused'||level==='emergency';
}
function renderProtection(){
 const rows=[];
 let hasEvents=false;
 for(const {scope,provider,level,reason,events=[]} of protections){
   if(!protectionLevels.has(level))continue;
   const row=document.createElement('div');
   row.className='protection-account';
   row.dataset.level=level;
   const heading=document.createElement('strong');
   const providerName=provider==='chatgpt'?'ChatGPT':provider==='api'?'OpenAI API':
     provider==='custom'?ui.compat_custom:providers.get(provider)??ui.provider;
   heading.textContent=providerName+' · '+protectionLevels.get(level);
   row.append(heading);
   const last=events.reduce((latest,event)=>!latest||event.at>latest.at?event:latest,null);
   hasEvents||=!!last;
   const reasonLabel=protectionErrors.get(reason);
   if(level!=='normal'&&reasonLabel&&reason!==last?.error){
     const detail=document.createElement('p');
     detail.textContent=reasonLabel;
     row.append(detail);
   }
   if(last){
     const details=[];
     if(Number.isSafeInteger(last.at)&&last.at>0&&last.at<=Date.now()){
       details.push(protectionDate.format(last.at));
     }
     details.push(protectionErrors.get(last.error)??ui.failed);
     if(last.model)details.push(last.model);
     const detail=document.createElement('p');
     detail.textContent=details.join(' · ');
     row.append(detail);
   }
   if(protectionBlocked(level)){
     const hint=document.createElement('p');
     hint.textContent=reviewProtection;
     const button=document.createElement('button');
     button.type='button';
     button.className='secondary';
     button.textContent=resumeProtection;
     button.disabled=protectionBusy||!protectionAvailable||typeof scope!=='string'||!scope;
     button.onclick=()=>changeProtection('protectionResume',scope);
     row.append(hint,button);
   }
   rows.push(row);
 }
 if(!rows.length&&protectionAvailable){
   const normal=document.createElement('p');
   normal.textContent=normalProtection;
   rows.push(normal);
 }
 el('protectionRows').replaceChildren(...rows);
 el('protectionClear').hidden=!hasEvents;
 el('protectionClear').disabled=protectionBusy||!protectionAvailable;
}
const helperHelp={
  "ko": "PC 연결 프로그램이 이 요청을 지원하지 않는 것 같아요. 최신 TubeLens PC 설치 프로그램에서 사용하는 브라우저를 다시 등록한 뒤 브라우저를 완전히 종료하고 다시 열어 주세요.",
  "en": "The desktop helper may not support this request. Register your browser again with the latest TubeLens desktop installer, then fully quit and reopen the browser.",
  "ja": "PC 連携プログラムがこの操作に対応していない可能性があります。最新版の TubeLens PC インストーラーでブラウザを再登録し、ブラウザを完全に終了して開き直してください。",
  "zh-Hans": "桌面助手可能不支持此请求。请用最新版 TubeLens 桌面安装程序重新注册浏览器，然后完全退出并重新打开浏览器。",
  "zh-Hant": "桌面輔助程式可能不支援這項要求。請使用最新版 TubeLens 桌面安裝程式重新註冊瀏覽器，再完全結束並重新開啟瀏覽器。",
  "es": "Es posible que el asistente no admita esta solicitud. Vuelve a registrar tu navegador con el instalador de escritorio más reciente de TubeLens, ciérralo por completo y ábrelo de nuevo.",
  "pt": "O auxiliar pode não aceitar esta solicitação. Registre o navegador novamente com o instalador mais recente do TubeLens para computador, feche o navegador por completo e abra-o novamente.",
  "de": "Die Desktop-Hilfe unterstützt diese Anfrage möglicherweise nicht. Registriere deinen Browser erneut mit dem aktuellen TubeLens-Installationsprogramm, beende den Browser vollständig und öffne ihn wieder.",
  "fr": "Le programme compagnon ne prend peut-être pas cette demande en charge. Réenregistrez votre navigateur avec le dernier programme d’installation de TubeLens pour ordinateur, puis quittez complètement le navigateur et relancez-le.",
  "ru": "Возможно, приложение-помощник не поддерживает этот запрос. Заново зарегистрируйте браузер в последней версии установщика TubeLens для ПК, полностью закройте браузер и откройте его снова.",
  "it": "L’assistente desktop potrebbe non supportare questa richiesta. Registra nuovamente il browser con l’ultimo programma di installazione di TubeLens per desktop, chiudi del tutto il browser e riaprilo.",
  "tr": "Masaüstü yardımcısı bu isteği desteklemiyor olabilir. En son TubeLens masaüstü yükleyicisiyle tarayıcınızı yeniden kaydedin, ardından tarayıcıyı tamamen kapatıp tekrar açın.",
  "ar": "قد لا يدعم مساعد سطح المكتب هذا الطلب. أعد تسجيل متصفحك باستخدام أحدث برنامج تثبيت لسطح المكتب من TubeLens، ثم أغلق المتصفح بالكامل وافتحه مجددًا.",
  "vi": "Trình trợ giúp có thể không hỗ trợ yêu cầu này. Hãy đăng ký lại trình duyệt bằng bộ cài TubeLens cho máy tính mới nhất, thoát hoàn toàn trình duyệt rồi mở lại.",
  "id": "Aplikasi pendamping mungkin tidak mendukung permintaan ini. Daftarkan ulang browser dengan penginstal desktop TubeLens terbaru, lalu tutup sepenuhnya dan buka kembali browser.",
  "hi": "हो सकता है कि डेस्कटॉप सहायक इस अनुरोध का समर्थन न करता हो। नए TubeLens डेस्कटॉप इंस्टॉलर में ब्राउज़र को फिर से रजिस्टर करें, फिर ब्राउज़र पूरी तरह बंद करके दोबारा खोलें।",
  "th": "โปรแกรมช่วยบนเดสก์ท็อปอาจไม่รองรับคำขอนี้ โปรดลงทะเบียนเบราว์เซอร์อีกครั้งด้วยตัวติดตั้ง TubeLens สำหรับคอมพิวเตอร์รุ่นล่าสุด แล้วปิดเบราว์เซอร์ให้สนิทและเปิดใหม่"
};
const helperMessage=helperHelp[language]??helperHelp.en;
let unsupportedProtection=false;
async function refreshProtection(){
 const generation=++protectionQuery;
 const result=await extApi.runtime.sendMessage({type:'protectionStatus'}).catch(()=>null);
 if(generation!==protectionQuery)return;
 protectionAvailable=result?.ok===true&&Array.isArray(result.protections);
 if(protectionAvailable)protections=result.protections;
 const feedback=el('protectionFeedback');
 unsupportedProtection=result?.error==='invalid';
 if(!protectionAvailable)feedback.textContent=unsupportedProtection?helperMessage:unavailableProtection;
 else if([unavailableProtection,helperMessage].includes(feedback.textContent))feedback.textContent='';
 renderProtection();
}
async function changeProtection(type,scope){
 if(protectionBusy||!protectionAvailable)return;
 protectionBusy=true;
 el('protectionFeedback').textContent='';
 renderProtection();
 const result=await extApi.runtime.sendMessage({type,...(scope?{scope}:{})}).catch(()=>null);
 await refreshProtection();
 protectionBusy=false;
 if(result?.ok!==true)el('protectionFeedback').textContent=protectionErrors.get(result?.error)??ui.failed;
 else if(type==='protectionClear'&&protectionAvailable)el('protectionFeedback').textContent=clearedProtection;
 renderProtection();
}
function renderUsage(){
 const items=[];
 for(const [id,name] of providers){
   if(id==='chatgpt'||id==='local'||id!==state.provider&&!apiUsage[id])continue;
   const data=apiUsage[id]||{};
   const count=Number.isSafeInteger(data.requests)?data.requests:0;
   const token=(key)=>{
     const reported=data[key+'Reported'];
     if(!reported)return ui.usageUnknown;
     const value=numberFormat.format(data[key]);
     return reported<count?ui.usagePartial.replace('%s',()=>value):value;
   };
   const item=document.createElement('li');
   const service=id==='custom'?ui.compat_custom:id==='gemini'?'Google Gemini':name+(id==='api'?' API':'');
   item.textContent=[service,
     ui.usageRequests.replace('%s',()=>numberFormat.format(count)),
     ui.usageInput.replace('%s',()=>token('inputTokens')),ui.usageOutput.replace('%s',()=>token('outputTokens')),
     ui.usageTotal.replace('%s',()=>token('totalTokens'))].join(' · ');
   items.push(item);
 }
 el('apiUsage').hidden=!items.length;
 el('apiUsageRows').replaceChildren(...items);
}
let state,connected=false,auth='',models=[],attempt=0,working=false,switching=false,selectionWrites=0;
let status='signed_out';
const modelBlocked=()=>state?.blockedModels.includes(state.model);
function renderStatus(){
 const key=state?.rolePlan?status:connected&&modelBlocked()?'permission':state?.autoStop||status;
 el('status').textContent=key==='signed_out'?'':protectionErrors.get(key)??ui[key]??ui.failed;
}
const show=key=>{status=key;renderStatus();};
const scope=()=>({provider:state.provider,binding:state.binding});
const sameScope=value=>value.provider===state.provider&&value.binding===state.binding;
const rolePanel=globalThis.TLRecommend&&globalThis.TLRoleSettings?.create({
 el,language,
 providerName:id=>Array.from(el('provider').options).find(option=>option.value===id)?.textContent||providers.get(id)||id,
 read:origin=>extApi.runtime.sendMessage({type:'roleInfo',...origin}),
 importKey:origin=>extApi.runtime.sendMessage({type:'roleImport',...origin}),
 onReadinessChange:()=>renderAutomatic(),
 async save(origin,plan){
   const before=state;
   const result=await extApi.runtime.sendMessage({type:'roleSave',...origin,plan});
   if(result?.ok&&result.settings&&state===before){
     state=readSettings(result.settings);
     render();
   }
   return result;
 },
});
async function save(patch,expectedModel){
 const previous=state;
 const result=await extApi.runtime.sendMessage({type:'saveSettings',...scope(),patch,
   ...(expectedModel===undefined?{}:{expectedModel})});
 // The acknowledgement can arrive before storage.onChanged. Never roll
 // back an intervening change from a second settings page.
 if(result.ok&&state===previous)state={...previous,...patch};
 return result;
}
const readCaptionPriority=value=>Array.isArray(value)
  ? [...new Set(value.filter(code=>typeof code==='string'&&Object.hasOwn(targets,code)))] : [];
const promptLimit=1000;
const cleanPrompt=value=>value.replace(/\r\n?/g,'\n').trim();
function readSettings(settings={}){
 const provider=providers.has(settings.provider)?settings.provider:'chatgpt';
 const binding=Number.isSafeInteger(settings.binding)?settings.binding:0;
 const autoReason=Object.hasOwn(settings.autoFailures||{},settings.model)?settings.autoFailures[settings.model]?.reason:'';
 const consent=settings.consent===true&&(settings.consentProvider===provider||
   (!settings.consentProvider&&!binding&&['chatgpt','api'].includes(provider)));
 return {provider,binding,consent,baseUrl:provider==='custom'&&consent?customBase(settings.baseUrl):'',rpm:Number.isInteger(settings.rpm)&&settings.rpm>=1&&settings.rpm<=60?settings.rpm:12,enabled:consent&&settings.enabled===true,
   model:consent&&typeof settings.model==='string'?settings.model:'',
   blockedModels:consent&&Array.isArray(settings.blockedModels)?settings.blockedModels:[],
   autoStop:consent&&['bad_request','paused','unsupported_model'].includes(autoReason)?autoReason:'',
   captions:settings.captions!==false,comments:settings.comments===true,commentAhead:settings.commentAhead===true,chat:settings.chat===true,dual:settings.dual!==false,
   delayVideo:settings.delayVideo===true,delayChat:settings.delayChat===true,
   preferCreatorCaptions:settings.preferCreatorCaptions!==false,
   displayOrder:settings.displayOrder==='original-first'?'original-first':'translation-first',
   target:Object.hasOwn(targets,settings.target)?settings.target:language,
   translationPrompt:typeof settings.translationPrompt==='string'&&settings.translationPrompt.length<=promptLimit
     ?cleanPrompt(settings.translationPrompt):'',
   captionPriority:readCaptionPriority(settings.captionPriority),allowAutoCaptions:settings.allowAutoCaptions===true,
   rolePlan:settings.rolePlan&&typeof settings.rolePlan==='object'?settings.rolePlan:null,
   roleRevision:JSON.stringify([settings.rolePlan,settings.roleRevision,settings.blockedModels,settings.consent,settings.model,
     // Only eligibility changes require a new role inventory, not each failed attempt.
     Object.keys(settings.autoFailures||{}).filter(id=>['bad_request','paused','unsupported_model'].includes(settings.autoFailures[id]?.reason))])};
}
let displayedPrompt='',promptSaving=false;
function renderTranslationPrompt(){
 const field=el('translationPrompt');
 if(field.value===displayedPrompt&&displayedPrompt!==state.translationPrompt)field.value=state.translationPrompt;
 displayedPrompt=state.translationPrompt;
 field.disabled=false;
 field.readOnly=promptSaving;
 el('promptCount').textContent=field.value.length+' / '+promptLimit;
 el('savePrompt').disabled=promptSaving||field.value.length>promptLimit||cleanPrompt(field.value)===displayedPrompt;
 el('resetPrompt').disabled=promptSaving||(!field.value&&!displayedPrompt);
}
async function saveTranslationPrompt(reset){
 const button=el(reset?'resetPrompt':'savePrompt');
 if(button.disabled)return;
 const field=el('translationPrompt');
 const value=reset?'':cleanPrompt(field.value);
 const focused=document.activeElement===button;
 const status=el('promptStatus');
 promptSaving=true;
 status.textContent='';
 renderTranslationPrompt();
 const result=value===state.translationPrompt?{ok:true}
   :await save({translationPrompt:value}).catch(()=>({ok:false}));
 promptSaving=false;
 if(result.ok)field.value=state.translationPrompt;
 status.textContent=ui[result.ok?(value?'promptSaved':'promptOff'):'promptFailed'];
 renderTranslationPrompt();
 if(focused&&(document.activeElement===button||document.activeElement===document.body))field.focus();
}
let renderedPriority,prioritySaving=false;
async function saveCaptionPriority(captionPriority,origin,focusAfter){
 if(prioritySaving||working)return;
 const focused=document.activeElement===origin;
 const before=scope();
 prioritySaving=true;
 const result=await save({captionPriority}).catch(()=>({error:'host'}));
 prioritySaving=false;
 if(!result.ok&&sameScope(before))show(result.error);
 renderCaptionPriority();
 if(focused&&(document.activeElement===origin||document.activeElement===document.body)){
   const next=focusAfter();
   if(next&&!next.disabled)next.focus();
 }
}
function renderCaptionPriority(){
 const priority=state.captionPriority;
 const key=priority.join(',');
 if(renderedPriority===key)return;
 renderedPriority=key;
 const list=el('captionPriority');
 const add=el('captionAdd'),picker=el('captionLanguage');
 const pick=picker.value;
 const rows=priority.map((code,index)=>{
   const row=document.createElement('li');
   const wrapper=document.createElement('div');
   wrapper.className='caption-row';
   const name=document.createElement('bdi');
   name.textContent=targets[code];
   name.lang=code;
   const actions=document.createElement('div');
   actions.className='caption-actions';
   for(const [action,symbol,delta] of [['captionUp','↑',-1],['captionDown','↓',1],['captionRemove','×',0]]){
     const button=document.createElement('button');
     button.type='button';
     button.className='secondary';
     button.textContent=symbol;
     button.setAttribute('aria-label',ui[action].replace('{language}',targets[code]));
     const destination=index+delta;
     button.disabled=destination<0||destination>=priority.length;
     button.onclick=()=>{
       const next=priority.filter((_,i)=>i!==index);
       if(delta)next.splice(destination,0,code);
       return saveCaptionPriority(next,button,()=>{
         const row=list.children[Math.min(destination,list.children.length-1)];
         const buttons=row?.querySelectorAll('button');
         if(!buttons)return picker;
         const nextButton=buttons[delta===0?2:delta<0?0:1];
         return nextButton.disabled?buttons[delta<0?1:0]:nextButton;
       });
     };
     actions.append(button);
   }
   wrapper.append(name,actions);
   row.append(wrapper);
   return row;
 });
 list.replaceChildren(...rows);
 list.hidden=!priority.length;
 el('captionAutomatic').hidden=!!priority.length;
 el('captionReset').hidden=!priority.length;
 const available=Object.entries(targets).filter(([code])=>!priority.includes(code));
 picker.replaceChildren(...available.map(([code,name])=>new Option(name,code)));
 if(available.some(([code])=>code===pick))picker.value=pick;
 picker.disabled=add.disabled=!available.length;
}
function addCaptionLanguage(){
 const code=el('captionLanguage').value;
 if(!Object.hasOwn(targets,code)||state.captionPriority.includes(code))return;
 return saveCaptionPriority([...state.captionPriority,code],el('captionAdd'),()=>
   el('captionLanguage').disabled?el('captionPriority').lastElementChild?.querySelector('button:not(:disabled)'):el('captionLanguage'));
}
let localInfo,download,poll,localAttempt=0,installChoice;
function resetLocal(){
 if(poll)clearTimeout(poll);
 localAttempt++;
 localInfo=download=installChoice=poll=undefined;
}
function renderLocal(){
 const local=state.provider==='local';
 el('localPanel').hidden=!local;
 if(!local)return;
 const running=download?.state==='running';
 el('download').hidden=!running;
 if(running){
   el('downloadStatus').textContent=ui.localPending+' · '+download.slug+' · '+download.progress+'%';
   el('downloadProgress').value=download.progress;
 }
 const info=localInfo;
 el('localIssue').textContent=info?.issue?ui[info.issue]||ui.host:
   download?.state==='failed'?ui.localFailedInstall:info&&!info.models.length&&!running?ui.local_missing:'';
 el('getOllama').hidden=!['local_offline','local_failed'].includes(info?.issue);
 const hw=info?.hardware;
 el('hardware').hidden=!hw;
 if(!hw){el('localModels').replaceChildren();return;}
 const number=value=>Number(value.toFixed(1)).toLocaleString(language);
 const choice=info.catalog.find(model=>model.slug===hw.recommended);
 const path={cpu:'CPU',gpu:'GPU',unified:ui.localUnified};
 el('recommendation').textContent=choice?
   [ui.localRecommended,choice.name,path[hw.reason]].join(' · '):hw.reason==='disk'?ui.localDisk:ui.localMemory;
 el('resources').textContent=[
   hw.cores&&ui.localCores+' '+hw.cores,
   Number.isFinite(hw.ramGb)&&(hw.unified?ui.localUnified:'RAM')+' '+number(hw.ramGb)+' GiB',
   Number.isFinite(hw.vramGb)&&!hw.unified&&'VRAM '+number(hw.vramGb)+' GiB',
   Number.isFinite(hw.freeDiskGb)&&ui.localFree+' '+number(hw.freeDiskGb)+' GiB'
 ].filter(Boolean).join(' · ');
 el('localModels').replaceChildren(...info.catalog.map(model=>{
   const row=document.createElement('div'),label=document.createElement('div');
   const name=document.createElement('strong'),meta=document.createElement('p');
   const button=document.createElement('button');
   const installed=info.models.some(m=>m.slug===model.slug);
   const selected=installed&&state.model===model.slug;
   const lowDisk=!installed&&Number.isFinite(hw.freeDiskGb)&&hw.freeDiskGb<model.sizeGb*1e9/2**30+2;
   row.className='local-row';
   row.dataset.recommended=String(choice===model);
   name.textContent=model.name;
   meta.textContent=[number(model.sizeGb)+' GB',installed&&ui.localInstalled,lowDisk&&ui.localDisk].filter(Boolean).join(' · ');
   label.append(name,meta);
   button.type='button';
   if(choice!==model||installed)button.className='secondary';
   button.disabled=working||!state.consent||!!info.issue||selected||running||lowDisk;
   button.textContent=selected?ui.localActive:installed?ui.localUse:ui.localInstall;
   button.setAttribute('aria-label',button.textContent+' '+model.name);
   button.onclick=()=>{
     if(installed){el('model').value=model.slug;return el('model').onchange();}
     return localRequest('localInstall',model.slug);
   };
   row.append(label,button);
   return row;
 }));
}
async function localRequest(type='localInfo',slug){
 if(state.provider!=='local')return;
 if(poll)clearTimeout(poll);
 const token=++localAttempt;
 const message={type,...scope(),...(slug?{slug}:{})};
 if(type==='localInstall')installChoice=slug;
 if(type==='localCancel')installChoice=undefined;
 if(type!=='localStatus'){working=true;render();}
 const result=await extApi.runtime.sendMessage(message).catch(()=>({error:'host'}));
 if(token!==localAttempt||!sameScope(message))return;
 working=false;
 if(!result.ok){
   connected=false;
   resetLocal();
   show(result.error==='invalid'?'host':result.error);
   render();
   return;
 }
 download=result.download;
 if(type==='localInfo'){
   localInfo=result;
   models=result.models;
   connected=!!models.length&&!result.issue&&state.consent;
   if(connected){
     const preferred=installChoice||state.model;
     const suggested=models.find(m=>m.slug===result.hardware.recommended);
     const next=models.some(m=>m.slug===preferred)?preferred:preferred?'':suggested?.slug||(models.length===1?models[0].slug:'');
     if(next!==state.model){
       const saved=await save({model:next},state.model).catch(()=>({error:'host'}));
       if(token!==localAttempt||!sameScope(message))return;
       if(!saved.ok&&saved.error!=='sample_changed'){connected=false;show(saved.error);}
     }
   }
   if(download?.state!=='running')installChoice=undefined;
   if(connected||!state.consent||result.issue||!models.length)show(connected&&state.model?'ready':'signed_out');
 }else if(download?.state!=='running'){
   if(download?.state!=='done')installChoice=undefined;
   return localRequest();
 }
 if(download?.state==='running')poll=setTimeout(()=>localRequest('localStatus'),900);
 if(type==='localStatus'){
   el('downloadStatus').textContent=ui.localPending+' · '+download.slug+' · '+download.progress+'%';
   el('downloadProgress').value=download.progress;
 }else render();
}
let renderedModels,renderedExtra;
function renderModels(){
 const textModel=slug=>!globalThis.TLRecommend?.isSpeechOnlyModel?.(state.provider,slug);
 const extra=state.provider!=='gemini'&&state.model&&textModel(state.model)&&!models.some(model=>model.slug===state.model)?state.model:'';
 if(models!==renderedModels||extra!==renderedExtra){
   const options=models.filter(m=>textModel(m.slug)).map(m=>new Option(m.name,m.slug));
   if(extra)options.push(new Option(extra,extra));
   el('model').replaceChildren(new Option('—',''),...options);
   renderedModels=models;
   renderedExtra=extra;
 }
 el('model').value=state.model;
}
function clearConnection(){
 connected=false;
 auth='';
 models=[];
}
function renderAutomatic(){
 const available=state.consent&&(state.rolePlan?rolePanel?.ready(state.rolePlan):
   connected&&models.some(model=>model.slug===state.model)&&!modelBlocked()&&!state.autoStop);
 const autoStatus=el('autoStatus');
 const autoState=!state.enabled?'off':available?'on':'paused';
 const autoLabel=ui[{off:'autoOff',on:'autoOn',paused:'autoPaused'}[autoState]];
 if(autoStatus.textContent!==autoLabel)autoStatus.textContent=autoLabel;
 autoStatus.dataset.state=autoState;
 el('autoConnect').hidden=available||state.enabled;
 el('enabled').disabled=working||(!available&&!state.enabled);
}
function render(){
 const local=state.provider==='local',api=!local&&state.provider!=='chatgpt';
 const service=compatibleServices.get(state.provider),custom=state.provider==='custom';
 const base=service?.[1]||state.baseUrl||customBase(el('baseUrl').value);
 const destination=custom?base||ui.compat_custom:providers.get(state.provider);
 const recipient=destination;
 el('compatibleEndpoint').hidden=!service;
 if(!custom||state.consent)el('baseUrl').value=service?.[1]||state.baseUrl||'';
 el('baseUrl').disabled=!custom||state.consent||working;
 el('baseWarning').hidden=!custom;
 el('endpointIssue').hidden=!custom||!!base||!el('baseUrl').value;
 const manual=el('manualModel').value.trim();
 el('manualPanel').hidden=!service||connected;
 el('manualModel').disabled=working||connected;
 el('manualHelp').textContent=manual?(compatibleModel(manual)?testNotice(base,manual,state.target):ui.compat_model_invalid):ui.modelsAuto;
 el('apiProbe').hidden=!api||!connected;
 const selected=models.some(model=>model.slug===state.model);
 el('testCost').textContent=selected?testNotice(base||recipient,state.model,state.target,!!service):'';
 el('apiTest').disabled=working||selectionWrites>0||!connected||!selected;
 el('useKey').textContent=service&&manual?ui.compat_test:ui.connect;
 renderStatus();
 for(const k of checks)el(k).checked=state[k]===true;
 el('delayVideo').disabled=working;
 el('delayChat').disabled=working||!state.delayVideo;
 el('preferCreatorCaptions').disabled=working;
 el('provider').value=state.provider;
 renderUsage();
 el('provider').disabled=working;
 el('cloudRate').hidden=local;
 el('rpm').disabled=working||local;
 el('rpm').value=String(state.rpm);
 el('target').value=state.target;
 el('displayOrder').value=state.displayOrder;
 el('displayOrder').disabled=working||!state.dual;
 el('captionSource').disabled=working;
 renderCaptionPriority();
 renderTranslationPrompt();
 renderModels();
 el('notice').textContent=local?ui.localNotice:ui.notice.replace('OpenAI',recipient);
 el('consentText').textContent=local?ui.localConsent:ui.consent.replace('OpenAI',recipient);
 renderLocal();
 el('keyLabel').textContent=ui.apiKey.replace('OpenAI',recipient);
 el('cost').textContent=state.provider==='api'?ui.cost:ui.providerCost;
 el('keyStorage').textContent=isWindows?ui.encrypted:ui.memory;
 el('routing').hidden=state.provider!=='openrouter';
 el('login').hidden=api||local;
 el('remember').hidden=api||local||!isWindows;
 el('api').hidden=!api;
 el('useKey').hidden=!api||connected;
 el('key').hidden=connected;
 el('keyLabel').hidden=connected;
 const link=el('getKey');
 const keyPage=!connected&&apiKeyPages.get(state.provider);
 if(keyPage)link.href=keyPage;
 else link.removeAttribute('href');
 link.hidden=!keyPage;
 el('key').disabled=working||!api||connected;
 el('login').disabled=api||local||!state.consent||working||connected;
 el('useKey').disabled=!!(service&&manual&&!compatibleModel(manual))||!api||!state.consent||working||
   selectionWrites>0||connected||!el('key').value.trim();
 el('logout').disabled=!state.consent||local&&working;
 el('logout').textContent=local?ui.localDisconnect:api?ui.erase:ui.logout;
 el('consent').disabled=working||custom&&!base;
 el('reload').disabled=working||!local&&!state.consent;
 el('model').disabled=!connected||working;
 el('commentAhead').disabled=working||!state.comments;
 for(const k of ['target','dual','comments','captions','chat'])el(k).disabled=working;
 rolePanel?.sync({scope:scope(),busy:working||selectionWrites>0,catalog:models,revision:state.roleRevision+connected,
   unavailableReason:unsupportedProtection?helperMessage:connected&&(modelBlocked()?ui.permission:ui[state.autoStop])});
 renderAutomatic();
}
async function request(type,choice){
 if(type==='models'&&state.provider==='local')return localRequest();
 if((type==='apiTest'||type==='apiConnect')&&(working||selectionWrites))return;
 if(type==='switchProvider'||type==='logout')resetLocal();
 const msg={type,...scope()};
 report('');
 if(state.provider==='custom'&&(type==='apiConnect'||type==='apiTest'))msg.baseUrl=state.baseUrl;
 if(type==='apiTest'){
   if(el('apiTest').disabled)return;
   Object.assign(msg,{model:state.model,target:state.target});
 }
 if(type==='apiConnect'){
   if(state.provider==='chatgpt'||!state.consent)return;
   msg.key=el('key').value.trim();
   const model=el('manualModel').value.trim();
   if(compatibleServices.has(state.provider)&&model){
     if(!compatibleModel(model))return;
     Object.assign(msg,{model,target:state.target,selectedModel:state.model});
   }
 }
 if(type==='switchProvider')msg.choice=choice;
 const n=++attempt;
 const transition=type==='logout'||type==='switchProvider';
 switching=transition;
 if(transition){el('baseUrl').value='';el('manualModel').value='';}
 el('key').value='';
 working=true;
 render();
 if(type==='login'||type==='apiConnect')el('status').textContent='…';
 if(type==='apiTest'||msg.model)report(ui.compat_test_wait);
 const operation=extApi.runtime.sendMessage(msg);
 delete msg.key;
 const result=await operation.catch(()=>({error:'host'}));
 if(n!==attempt)return;
 working=switching=false;
 if(!transition&&!sameScope(msg)){render();return;}
 if(type==='apiTest'){
   const sample=result.translations?.[0];
   const success=result.ok&&typeof sample==='string'&&sample.trim();
   if(result.error==='key_rejected'||result.error==='signed_out'){
     connected=false;
     auth=result.error;
     show(auth==='key_rejected'?auth:'failed');
     report('');
   }else if(msg.model===state.model&&msg.target===state.target&&(success||result.error==='permission')){
     if(success){auth='verified';show('ready');}
     if(!success)report('');
   }
   if(result.error==='sample_changed'||msg.model===state.model&&msg.target===state.target&&
      !['key_rejected','signed_out','permission'].includes(result.error)){
     const unsupported=result.error==='invalid'&&unsupportedProtection;
     report(success?ui.compat_test_passed+' '+sample.slice(0,300):
       unsupported?helperMessage:protectionErrors.get(result.error)??ui[result.error]??ui.compat_test_failed);
   }
   render();return;
 }
 if(transition){
   if(result.settings){
     const next=readSettings(result.settings);
     if(!sameScope(msg)&&!sameScope(next)){
       if(state.consent||state.provider==='local')return request('models');
       render();
       return;
     }
     if(!sameScope(next))state=next;
     clearConnection();
   }
   show(result.ok?'signed_out':result.error);
   if(result.settings&&state.provider==='local')return localRequest();
   if(result.ok&&type==='switchProvider'&&state.consent)return request('models');
 }else if(result.ok&&result.models?.length){
   connected=true;
   models=result.models;
   auth=result.auth||'';
   const legacy=['chatgpt','api'].includes(state.provider);
   const manual=msg.model&&msg.selectedModel===state.model&&msg.target===state.target;
   const unavailable=!models.some(item=>item.slug===state.model);
   const staleGemini=state.provider==='gemini'&&!!state.model&&unavailable;
   const model=manual?msg.model:staleGemini?'':legacy&&unavailable?models[0].slug:state.model;
   el('manualModel').value='';
   let saved;
   if(model!==state.model&&(staleGemini||models.some(item=>item.slug===model))){
     saved=await save({model},state.model).catch(()=>({error:'host'}));
     if(n!==attempt||!sameScope(msg))return;
   }
   if(manual&&(!saved||saved.ok))report(ui.compat_test_passed);
   if(staleGemini&&saved?.ok)report(ui.modelUnavailable);
   show(auth==='unverified'?'models_unverified':'ready');
 }else{
   connected=false;
   if(result.error==='key_rejected')auth=result.error;
   if(compatibleServices.has(state.provider)&&type==='apiConnect'&&!['key_rejected','permission'].includes(result.error)){
     report(result.error==='models_unavailable'?ui.compat_models_unavailable:ui[result.error]||ui.compat_test_failed);
   }
   show(type==='apiConnect'&&result.error==='signed_out'?'failed':result.error);
 }
 render();
}
const trustedReleases='https://github.com/tuna-dots/TubeLens/releases';
let updateState,updateLoading=false,preferenceLoading=false;
function renderUpdate(){
 const result=updateState;
 const runningVersion=extApi.runtime.getManifest().version;
 const knownVersion=typeof result?.latestVersion==='string'&&/^\d+\.\d+\.\d+$/.test(result.latestVersion);
 const link=el('newVersion');
 const expected=knownVersion?trustedReleases+'/tag/desktop-v'+result.latestVersion:trustedReleases;
 link.href=result?.manualUrl===expected?expected:trustedReleases;
 link.hidden=result?.state==='unconfigured'||!result;
 el('check').disabled=updateLoading||!result||result.state==='unconfigured';
 el('apply').hidden=result?.state!=='available'||result.managed!==true;
 el('apply').disabled=updateLoading;
 el('daily').checked=result?.daily===true;
 el('daily').disabled=preferenceLoading||!result||result.state==='unconfigured';
 el('autoInstall').checked=result?.enabled===true;
 el('autoInstall').disabled=preferenceLoading||!result||(!result.managed&&!result.enabled);
 const messages={idle:'updateIdle',current:'latest',available:'updateAvailable',applied:'updateRestart',
   restart:'updateRestart',manual:'updateManual',busy:'updateBusy',unavailable:'updateFailure',
   host:'host',unconfigured:'notReady'};
 const status=ui[messages[result?.state]]??'';
 const displayVersion=knownVersion&&result.latestVersion!==runningVersion?' · '+result.latestVersion:'';
 el('updateStatus').textContent=updateLoading?'…':status+displayVersion;
 const last=el('updateLastChecked');
 last.hidden=!Number.isSafeInteger(result?.checkedAt)||result.checkedAt<=0||result.checkedAt>Date.now();
 if(!last.hidden){
  const date=new Intl.DateTimeFormat(language,{dateStyle:'medium',timeStyle:'short'}).format(result.checkedAt);
  last.textContent=ui.updateLastChecked.replace('{date}',date);
 }
}
async function refreshUpdate(type='updateInfo'){
 if(updateLoading)return;
 updateLoading=true;
 renderUpdate();
 const result=await extApi.runtime.sendMessage({type}).catch(()=>null);
 updateLoading=false;
 updateState=result?.ok?result:{...updateState,state:'unavailable'};
 renderUpdate();
}
async function changeUpdatePreference(id,preference){
 const enabled=el(id).checked;
 preferenceLoading=true;
 el('daily').disabled=el('autoInstall').disabled=true;
 const result=await extApi.runtime.sendMessage({type:'updatePreference',preference,enabled}).catch(()=>null);
 preferenceLoading=false;
 if(!result?.ok)updateState={...updateState,state:'unavailable'};
 else if(preference==='daily')updateState={...updateState,daily:result.daily};
 else updateState={...updateState,enabled:result.enabled};
 renderUpdate();
}
async function captionReport(){
 const data=await extApi.runtime.sendMessage({type:'captionStatus'}).catch(()=>null);
 const report=el('commentReport');
 const ko=language==='ko';
 report.textContent=data?.ok?
  [ui.captions,data.source,(ko?'구간 ':'CC ')+data.rows,(ko?'요청 ':'→ ')+data.sent,(ko?'표시 ':'✓ ')+data.shown,ui[data.state]||data.state].join(' · '):
  (ko?'영상 탭을 새로고침하고 그 탭에서 튜브렌즈 아이콘을 눌러 주세요.':'Reload the video and click the TubeLens icon in that tab.');
 report.hidden=false;
}
async function commentReport(){
 const data=await extApi.runtime.sendMessage({type:'commentStatus'}).catch(()=>null);
 const report=el('commentReport');
 const ko=language==='ko';
 report.textContent=data?.ok?
  (ko?'댓글 · 발견 '+data.found+' · 미번역 노출 '+data.visible+' · 요청 '+data.sent+' · 표시 '+data.shown:
   ui.comments+' · DOM '+data.found+' · visible untranslated '+data.visible+' · sent '+data.sent+' · shown '+data.shown)+' · '+(ui[data.state]||data.state):
  (ko?'영상 탭을 새로고침하고 댓글을 연 뒤 그 탭에서 튜브렌즈 아이콘을 눌러 주세요.':'Reload the video, open comments and click the TubeLens icon in that tab.');
 report.hidden=false;
}
async function start(){
 for(let n=1;n<=60;n++)el('rpm').add(new Option(String(n),String(n)));
 el('commentCheck').textContent=language==='ko'?'댓글 진단':ui.comments+' · Diagnostics';
 el('commentCheck').onclick=commentReport;
 el('captionCheck').textContent=language==='ko'?'자막 진단':ui.captions+' · Diagnostics';
 el('captionCheck').onclick=captionReport;
 const {settings={},apiUsage:storedUsage={},updateNotesState}=await extApi.storage.local.get(['settings','apiUsage','updateNotesState']);
 if(globalThis.TubeLensUpdateNotes)el('releaseHistory').replaceChildren(globalThis.TubeLensUpdateNotes.render(document,language,{
   history:globalThis.TubeLensHistory(language),from:updateNotesState?.from
 }));
 state=readSettings(settings);
 apiUsage=storedUsage;
 el('protectionHeading').textContent=protectionHeading;
 el('protectionClear').textContent=clearProtection;
 el('protectionClear').onclick=()=>changeProtection('protectionClear');
 globalThis.addEventListener?.('focus',()=>void refreshProtection());
 extApi.storage.onChanged?.addListener((changes,area)=>{
   if(area!=='local')return;
   if(changes.protectionChanged)void refreshProtection();
   if(changes.apiUsage){
     apiUsage=changes.apiUsage.newValue||{};
     renderUsage();
   }
   if(changes.updateCache||!preferenceLoading&&(changes.autoUpdateEnabled||changes.daily))void refreshUpdate();
   if((changes.connections||changes.sessionProfile||changes.roleCustom)&&!changes.settings)void rolePanel?.refresh();
   if(!changes.settings)return;
   const next=readSettings(changes.settings.newValue);
   if(sameScope(next)){
     const modelChanged=state.model!==next.model;
     if(modelChanged||state.target!==next.target)report('');
     state=next;
     if(modelChanged&&state.model&&state.consent&&!working&&!models.some(model=>model.slug===state.model)){
       void request('models');
       return;
     }
     render();
     return;
   }
   resetLocal();
   state=next;
   el('baseUrl').value=el('manualModel').value='';
   report('');
   el('key').value='';
   clearConnection();
   show('signed_out');
   if(!switching){
     attempt++;
     working=false;
     if(state.consent||state.provider==='local'){
       void request('models');
       return;
     }
   }
   render();
 });
 for(const k of [...checks,'model','target','displayOrder','rpm'])el(k).onchange=async()=>{
   if(k==='delayChat'&&!state.delayVideo){render();return;}
   if(k==='consent'&&!el(k).checked){await request('logout');return;}
   const value=checks.includes(k)?el(k).checked:k==='rpm'?Number(el(k).value):el(k).value;
   const before=scope();
   const selection=k==='model'||k==='target';
   if(selection||k==='consent')report('');
   const base=k==='consent'&&state.provider==='custom'?customBase(el('baseUrl').value):'';
   if(k==='consent'&&state.provider==='custom'&&!base){render();return;}
   if(k==='consent'){el('baseUrl').disabled=true;el('consent').disabled=true;}
   if(selection){selectionWrites++;render();}
   const result=await save(k==='consent'?{consent:true,target:state.target,...(base?{baseUrl:base}:{})}:{[k]:value}).catch(()=>({error:'host'}));
   if(selection)selectionWrites--;
   if(result.ok&&sameScope(before)){
     if(k==='consent'&&state.provider==='local')return localRequest();
   }
   else if(!result.ok&&sameScope(before))show(result.error);
   render();
 };
 el('provider').onchange=()=>request('switchProvider',el('provider').value);
 el('cancelDownload').onclick=()=>localRequest('localCancel');
 el('captionAdd').onclick=addCaptionLanguage;
 el('captionReset').onclick=()=>saveCaptionPriority([],el('captionReset'),()=>el('captionLanguage'));
 el('translationPrompt').oninput=()=>{
   el('promptStatus').textContent='';
   renderTranslationPrompt();
 };
 el('savePrompt').onclick=()=>saveTranslationPrompt(false);
 el('resetPrompt').onclick=()=>saveTranslationPrompt(true);
 el('key').oninput=render;
 el('baseUrl').oninput=()=>{el('key').value='';report('');render();};
 el('manualModel').oninput=()=>{report('');render();};
 el('apiTest').onclick=()=>request('apiTest');
 for(const [id,type] of [['login','login'],['logout','logout'],['reload','models'],['useKey','apiConnect']])
   el(id).onclick=()=>request(type);
 el('daily').onchange=()=>changeUpdatePreference('daily','daily');
 el('autoInstall').onchange=()=>changeUpdatePreference('autoInstall','autoUpdateEnabled');
 el('check').onclick=()=>refreshUpdate('updateCheck');
 el('apply').onclick=()=>refreshUpdate('updateApply');
 void refreshUpdate();
 void refreshProtection();
 if(state.consent||state.provider==='local')await request('models');
 else render();
}
start().catch(()=>show('failed'));
