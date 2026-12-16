// SPDX-License-Identifier: GPL-3.0-only
'use strict';

globalThis.TLRoleSettings = (() => {
  const textRoles = ['caption', 'chat', 'comment', 'metadata', 'draft'];
  const roles = [...textRoles, 'speech'];
  const modes = ['realtime', 'balanced', 'quality', 'custom'];
  const copy = {
    en: {
      heading: 'Models by role', intro: 'Choose a preset or assign a connected text model to each role.',
      realtime: 'Realtime', realtimeHint: 'Prioritize speed', balanced: 'Balanced', balancedHint: 'Mix speed and quality',
      quality: 'Quality', qualityHint: 'Prioritize translation quality', custom: 'Custom', customHint: 'Edit each role',
      caption: 'Captions', chat: 'Live chat', comment: 'Comments', metadata: 'Title and description', draft: 'Reply drafts',
      default: 'Single default model', active: 'Applied · ', unknown: 'Unavailable · ',
      missing: 'Choose a model', loading: 'Checking connected models…', none: 'Connect a model in Provider to assign roles.',
      invalid: "Review unavailable model assignments before applying.",
      approval: 'I agree to send each role’s text to its selected provider. API usage may incur charges.',
      apply: 'Apply', reset: 'Use single default', applied: 'Applied.', failed: 'Could not update role settings.',
      loadFailed: 'Could not load role settings.', retry: 'Reload models in Provider to retry.',
      import: 'Connect prepared OpenAI key to this browser',
      importConfirm: 'Save the prepared OpenAI API key for use in this browser? This action does not send any translation text.',
      importSuccess: 'OpenAI API connected.', importFailed: 'Could not connect the prepared OpenAI key.',
    },
    ko: {
      heading: '역할별 모델', intro: '프리셋을 고르거나 역할마다 연결된 텍스트 모델을 지정하세요.',
      realtime: '실시간', realtimeHint: '응답 속도 우선', balanced: '균형', balancedHint: '속도와 품질의 균형',
      quality: '고품질', qualityHint: '번역 품질 우선', custom: '커스텀', customHint: '역할별로 직접 선택',
      caption: '자막', chat: '실시간 채팅', comment: '댓글', metadata: '제목 및 설명', draft: '답글 초안',
      default: '기본 모델 하나', active: '적용됨 · ', unknown: '사용 불가 · ',
      missing: '모델 선택', loading: '연결된 모델 확인 중…', none: '제공자 설정에서 모델을 연결하면 역할에 할당할 수 있습니다.',
      invalid: "적용하기 전에 사용할 수 없는 모델이 있는지 확인하세요.",
      approval: '역할별 텍스트를 선택한 제공자에게 보내는 데 동의합니다. API 사용 시 요금이 발생할 수 있습니다.',
      apply: '적용', reset: '기본 모델 하나 사용', applied: '적용했습니다.', failed: '역할별 모델 설정을 적용하지 못했습니다.',
      loadFailed: '역할별 모델 설정을 불러오지 못했습니다.', retry: '제공자 설정에서 모델 목록을 새로고침하세요.',
      import: '준비된 OpenAI 키 연결',
      importConfirm: '준비된 OpenAI API 키를 이 브라우저에서 사용하도록 저장할까요? 이 단계에서 번역할 텍스트는 전송하지 않습니다.',
      importSuccess: 'OpenAI API를 연결했습니다.', importFailed: '준비된 OpenAI 키를 연결하지 못했습니다.',
    },
    ja: {
      heading: '役割別モデル', intro: 'プリセットを選ぶか、役割ごとに接続済みのテキストモデルを指定します。',
      realtime: 'リアルタイム', realtimeHint: '応答速度を優先', balanced: 'バランス', balancedHint: '速度と品質のバランス',
      quality: '高品質', qualityHint: '翻訳品質を優先', custom: 'カスタム', customHint: '役割ごとに選択',
      caption: '字幕', chat: 'ライブチャット', comment: 'コメント', metadata: 'タイトルと説明', draft: '返信の下書き',
      default: '既定の単一モデル', active: '適用済み · ', unknown: '利用不可 · ',
      missing: 'モデルを選択', loading: '接続済みモデルを確認中…', none: 'プロバイダー設定でモデルを接続すると役割に割り当てられます。',
      invalid: "適用する前に、利用できないモデルの割り当てを確認してください。",
      approval: '役割ごとのテキストを選択したプロバイダーに送信することに同意します。API の利用料金が発生する場合があります。',
      apply: '適用', reset: '既定の単一モデルを使う', applied: '適用しました。', failed: '役割別設定を適用できませんでした。',
      loadFailed: '役割別設定を読み込めませんでした。', retry: 'プロバイダー設定でモデル一覧を更新してください。',
      import: '用意された OpenAI キーをこの Chrome / Whale に接続',
      importConfirm: '用意された OpenAI API キーをこの Chrome / Whale に保存しますか？ この操作では翻訳するテキストは送信されません。',
      importSuccess: 'OpenAI API に接続しました。', importFailed: '用意された OpenAI キーに接続できませんでした。',
    },
    "zh-Hans": {
      heading: "按用途选择模型", intro: "选择预设，或为每种用途指定已连接的文本模型。",
      realtime: "实时", realtimeHint: "优先响应速度", balanced: "均衡", balancedHint: "兼顾速度和质量",
      quality: "高质量", qualityHint: "优先翻译质量", custom: "自定义", customHint: "逐项选择模型",
      caption: "字幕", chat: "直播聊天", comment: "评论", metadata: "标题和说明", draft: "回复草稿",
      default: "单一默认模型", active: "已应用 · ", unknown: "不可用 · ",
      missing: "选择模型", loading: "正在检查已连接的模型…", none: "请先在服务商设置中连接模型。",
      invalid: "应用前请检查不可用的模型分配。",
      approval: "我同意将文本发送至各用途所选的服务商。使用 API 可能产生费用。",
      apply: "应用", reset: "使用单一默认模型", applied: "已应用。", failed: "无法应用模型设置。",
      loadFailed: "无法加载模型设置。", retry: "请在服务商设置中刷新模型列表。",
      import: "为此 Chrome / Whale 连接已准备的 OpenAI 密钥",
      importConfirm: "将已准备的 OpenAI API 密钥保存到此 Chrome / Whale 吗？此操作不会发送待翻译文本。",
      importSuccess: "已连接 OpenAI API。", importFailed: "无法连接已准备的 OpenAI 密钥。",
    },
    "zh-Hant": {
      heading: "依用途選擇模型", intro: "選擇預設組合，或為各項用途指定已連線的文字模型。",
      realtime: "即時", realtimeHint: "優先考量回應速度", balanced: "平衡", balancedHint: "兼顧速度與品質",
      quality: "高品質", qualityHint: "優先考量翻譯品質", custom: "自訂", customHint: "逐項選擇模型",
      caption: "字幕", chat: "直播聊天室", comment: "留言", metadata: "標題與說明", draft: "回覆草稿",
      default: "單一預設模型", active: "已套用 · ", unknown: "無法使用 · ",
      missing: "選擇模型", loading: "正在檢查已連線的模型…", none: "請先在服務供應商設定中連線模型。",
      invalid: "套用前請檢查無法使用的模型設定。",
      approval: "我同意將文字傳送至各用途所選的服務供應商。使用 API 可能產生費用。",
      apply: "套用", reset: "使用單一預設模型", applied: "已套用。", failed: "無法套用模型設定。",
      loadFailed: "無法載入模型設定。", retry: "請在服務供應商設定中重新整理模型清單。",
      import: "在這個 Chrome / Whale 連結已備妥的 OpenAI 金鑰",
      importConfirm: "要將已備妥的 OpenAI API 金鑰儲存在這個 Chrome / Whale 嗎？此操作不會傳送待翻譯文字。",
      importSuccess: "已連線 OpenAI API。", importFailed: "無法連結已備妥的 OpenAI 金鑰。",
    },
    es: {
      heading: "Modelos por función", intro: "Elige un perfil o asigna un modelo de texto conectado a cada función.",
      realtime: "Tiempo real", realtimeHint: "Prioriza la velocidad", balanced: "Equilibrado", balancedHint: "Combina velocidad y calidad",
      quality: "Alta calidad", qualityHint: "Prioriza la calidad de traducción", custom: "Personalizado", customHint: "Configura cada función",
      caption: "Subtítulos", chat: "Chat en directo", comment: "Comentarios", metadata: "Título y descripción", draft: "Borradores de respuestas",
      default: "Un solo modelo predeterminado", active: "Aplicado · ", unknown: "No disponible · ",
      missing: "Elige un modelo", loading: "Buscando modelos conectados…", none: "Conecta un modelo en la sección Proveedor.",
      invalid: "Revisa las asignaciones de modelos no disponibles antes de aplicar.",
      approval: "Acepto enviar el texto de cada función al proveedor seleccionado. El uso de la API puede generar cargos.",
      apply: "Aplicar", reset: "Usar un solo modelo predeterminado", applied: "Cambios aplicados.", failed: "No se pudieron aplicar los ajustes.",
      loadFailed: "No se pudieron cargar los ajustes.", retry: "Actualiza la lista de modelos en Proveedor.",
      import: "Conectar la clave de OpenAI preparada a este Chrome / Whale",
      importConfirm: "¿Guardar la clave API de OpenAI preparada en este Chrome / Whale? Esta acción no envía texto a traducir.",
      importSuccess: "API de OpenAI conectada.", importFailed: "No se pudo conectar la clave de OpenAI preparada.",
    },
    pt: {
      heading: "Modelos por função", intro: "Escolha um perfil ou atribua um modelo de texto conectado a cada função.",
      realtime: "Tempo real", realtimeHint: "Prioriza a velocidade", balanced: "Equilibrado", balancedHint: "Combina velocidade e qualidade",
      quality: "Alta qualidade", qualityHint: "Prioriza a qualidade da tradução", custom: "Personalizado", customHint: "Ajuste cada função",
      caption: "Legendas", chat: "Chat ao vivo", comment: "Comentários", metadata: "Título e descrição", draft: "Rascunhos de respostas",
      default: "Um único modelo padrão", active: "Aplicado · ", unknown: "Indisponível · ",
      missing: "Escolha um modelo", loading: "Verificando modelos conectados…", none: "Conecte um modelo na seção Provedor.",
      invalid: "Revise as atribuições de modelos indisponíveis antes de aplicar.",
      approval: "Concordo em enviar o texto de cada função ao provedor selecionado. O uso da API pode gerar cobranças.",
      apply: "Aplicar", reset: "Usar um único modelo padrão", applied: "Alterações aplicadas.", failed: "Não foi possível aplicar as configurações.",
      loadFailed: "Não foi possível carregar as configurações.", retry: "Atualize a lista de modelos em Provedor.",
      import: "Conectar a chave da OpenAI preparada a este Chrome / Whale",
      importConfirm: "Salvar a chave de API da OpenAI preparada neste Chrome / Whale? Esta ação não envia texto para tradução.",
      importSuccess: "API da OpenAI conectada.", importFailed: "Não foi possível conectar a chave da OpenAI preparada.",
    },
    fr: {
      heading: "Modèles par fonction", intro: "Choisissez un profil ou attribuez un modèle de texte connecté à chaque fonction.",
      realtime: "Temps réel", realtimeHint: "Privilégie la rapidité", balanced: "Équilibré", balancedHint: "Allie rapidité et qualité",
      quality: "Haute qualité", qualityHint: "Privilégie la qualité de traduction", custom: "Personnalisé", customHint: "Réglez chaque fonction",
      caption: "Sous-titres", chat: "Chat en direct", comment: "Commentaires", metadata: "Titre et description", draft: "Brouillons de réponse",
      default: "Un seul modèle par défaut", active: "Appliqué · ", unknown: "Indisponible · ",
      missing: "Choisissez un modèle", loading: "Recherche de modèles connectés…", none: "Connectez un modèle dans la section Fournisseur.",
      invalid: "Vérifiez les modèles indisponibles avant d’appliquer les réglages.",
      approval: "J’accepte que le texte de chaque fonction soit envoyé au fournisseur sélectionné. L’utilisation de l’API peut entraîner des frais.",
      apply: "Appliquer", reset: "Utiliser un seul modèle par défaut", applied: "Changements appliqués.", failed: "Impossible d’appliquer les paramètres.",
      loadFailed: "Impossible de charger les paramètres.", retry: "Actualisez la liste des modèles dans Fournisseur.",
      import: "Connecter la clé OpenAI préparée à ce Chrome / Whale",
      importConfirm: "Enregistrer la clé API OpenAI préparée dans ce Chrome / Whale ? Cette action n’envoie aucun texte à traduire.",
      importSuccess: "API OpenAI connectée.", importFailed: "Impossible de connecter la clé OpenAI préparée.",
    },
    de: {
      heading: "Modelle nach Funktion", intro: "Wähle ein Profil oder weise jeder Funktion ein verbundenes Textmodell zu.",
      realtime: "Echtzeit", realtimeHint: "Priorisiert Geschwindigkeit", balanced: "Ausgewogen", balancedHint: "Verbindet Tempo und Qualität",
      quality: "Hohe Qualität", qualityHint: "Priorisiert Übersetzungsqualität", custom: "Benutzerdefiniert", customHint: "Jede Funktion einzeln einstellen",
      caption: "Untertitel", chat: "Livechat", comment: "Kommentare", metadata: "Titel und Beschreibung", draft: "Antwortentwürfe",
      default: "Ein einziges Standardmodell", active: "Angewendet · ", unknown: "Nicht verfügbar · ",
      missing: "Modell auswählen", loading: "Verbundene Modelle werden geprüft…", none: "Verbinde im Bereich Anbieter ein Modell.",
      invalid: "Prüfe vor dem Anwenden die Zuordnungen nicht verfügbarer Modelle.",
      approval: "Ich stimme zu, dass der Text jeder Funktion an den gewählten Anbieter gesendet wird. Für die API-Nutzung können Kosten anfallen.",
      apply: "Anwenden", reset: "Ein einziges Standardmodell verwenden", applied: "Angewendet.", failed: "Die Einstellungen konnten nicht angewendet werden.",
      loadFailed: "Die Einstellungen konnten nicht geladen werden.", retry: "Aktualisiere die Modellliste im Bereich Anbieter.",
      import: "Vorbereiteten OpenAI-Schlüssel mit diesem Chrome / Whale verbinden",
      importConfirm: "Den vorbereiteten OpenAI-API-Schlüssel in diesem Chrome / Whale speichern? Dabei wird kein Text zur Übersetzung gesendet.",
      importSuccess: "OpenAI-API verbunden.", importFailed: "Der vorbereitete OpenAI-Schlüssel konnte nicht verbunden werden.",
    },
    it: {
      heading: "Modelli per funzione", intro: "Scegli un profilo o assegna un modello di testo connesso a ogni funzione.",
      realtime: "Tempo reale", realtimeHint: "Privilegia la velocità", balanced: "Bilanciato", balancedHint: "Combina velocità e qualità",
      quality: "Alta qualità", qualityHint: "Privilegia la qualità della traduzione", custom: "Personalizzato", customHint: "Configura ogni funzione",
      caption: "Sottotitoli", chat: "Chat dal vivo", comment: "Commenti", metadata: "Titolo e descrizione", draft: "Bozze di risposta",
      default: "Un solo modello predefinito", active: "Applicato · ", unknown: "Non disponibile · ",
      missing: "Scegli un modello", loading: "Ricerca dei modelli connessi…", none: "Connetti un modello nella sezione Fornitore.",
      invalid: "Controlla le assegnazioni dei modelli non disponibili prima di applicare.",
      approval: "Accetto di inviare il testo di ogni funzione al fornitore selezionato. L’uso dell’API può comportare costi.",
      apply: "Applica", reset: "Usa un solo modello predefinito", applied: "Modifiche applicate.", failed: "Impossibile applicare le impostazioni.",
      loadFailed: "Impossibile caricare le impostazioni.", retry: "Aggiorna l’elenco dei modelli nella sezione Fornitore.",
      import: "Connetti la chiave OpenAI predisposta a questo Chrome / Whale",
      importConfirm: "Salvare la chiave API OpenAI predisposta in questo Chrome / Whale? Questa azione non invia testo da tradurre.",
      importSuccess: "API di OpenAI connessa.", importFailed: "Impossibile connettere la chiave OpenAI predisposta.",
    },
    ru: {
      heading: "Модели по задачам", intro: "Выберите профиль или назначьте подключённую текстовую модель каждой задаче.",
      realtime: "В реальном времени", realtimeHint: "Приоритет скорости", balanced: "Баланс", balancedHint: "Сочетание скорости и качества",
      quality: "Высокое качество", qualityHint: "Приоритет качества перевода", custom: "Свои настройки", customHint: "Выбор для каждой задачи",
      caption: "Субтитры", chat: "Чат трансляции", comment: "Комментарии", metadata: "Название и описание", draft: "Черновики ответов",
      default: "Одна модель по умолчанию", active: "Применено · ", unknown: "Недоступно · ",
      missing: "Выберите модель", loading: "Проверка подключённых моделей…", none: "Подключите модель в разделе поставщика.",
      invalid: "Перед применением проверьте назначения недоступных моделей.",
      approval: "Я согласен на отправку текста каждой задачи выбранному поставщику. За использование API может взиматься плата.",
      apply: "Применить", reset: "Использовать одну модель по умолчанию", applied: "Изменения применены.", failed: "Не удалось применить настройки.",
      loadFailed: "Не удалось загрузить настройки.", retry: "Обновите список моделей в разделе поставщика.",
      import: "Подключить подготовленный ключ OpenAI к этому Chrome / Whale",
      importConfirm: "Сохранить подготовленный ключ API OpenAI в этом Chrome / Whale? Текст для перевода при этом не отправляется.",
      importSuccess: "API OpenAI подключён.", importFailed: "Не удалось подключить подготовленный ключ OpenAI.",
    },
    hi: {
      heading: "भूमिका के अनुसार मॉडल", intro: "प्रीसेट चुनें या हर भूमिका के लिए जुड़ा हुआ टेक्स्ट मॉडल चुनें।",
      realtime: "रीयल टाइम", realtimeHint: "गति को प्राथमिकता", balanced: "संतुलित", balancedHint: "गति और गुणवत्ता का मेल",
      quality: "उच्च गुणवत्ता", qualityHint: "अनुवाद की गुणवत्ता को प्राथमिकता", custom: "कस्टम", customHint: "हर भूमिका के लिए चुनें",
      caption: "कैप्शन", chat: "लाइव चैट", comment: "टिप्पणियाँ", metadata: "शीर्षक और विवरण", draft: "जवाब के मसौदे",
      default: "एक डिफ़ॉल्ट मॉडल", active: "लागू · ", unknown: "उपलब्ध नहीं · ",
      missing: "मॉडल चुनें", loading: "जुड़े हुए मॉडल जाँचे जा रहे हैं…", none: "प्रदाता सेक्शन में कोई मॉडल कनेक्ट करें।",
      invalid: "लागू करने से पहले अनुपलब्ध मॉडल की जाँच करें।",
      approval: "मैं हर भूमिका का टेक्स्ट चुने गए प्रदाता को भेजने की अनुमति देता हूँ। API के इस्तेमाल पर शुल्क लग सकता है।",
      apply: "लागू करें", reset: "एक डिफ़ॉल्ट मॉडल इस्तेमाल करें", applied: "बदलाव लागू हैं।", failed: "सेटिंग लागू नहीं हो पाई।",
      loadFailed: "सेटिंग लोड नहीं हो पाई।", retry: "प्रदाता सेक्शन में मॉडल सूची रीफ़्रेश करें।",
      import: "तैयार OpenAI कुंजी इस Chrome / Whale से जोड़ें",
      importConfirm: "क्या तैयार OpenAI API कुंजी इस Chrome / Whale में सहेजनी है? इससे अनुवाद के लिए कोई टेक्स्ट नहीं भेजा जाता।",
      importSuccess: "OpenAI API कनेक्ट हो गया।", importFailed: "तैयार OpenAI कुंजी कनेक्ट नहीं हो पाई।",
    },
    id: {
      heading: "Model menurut fungsi", intro: "Pilih preset atau tetapkan model teks yang terhubung untuk setiap fungsi.",
      realtime: "Waktu nyata", realtimeHint: "Utamakan kecepatan", balanced: "Seimbang", balancedHint: "Padukan kecepatan dan kualitas",
      quality: "Kualitas tinggi", qualityHint: "Utamakan kualitas terjemahan", custom: "Kustom", customHint: "Atur setiap fungsi",
      caption: "Subtitel", chat: "Chat langsung", comment: "Komentar", metadata: "Judul dan deskripsi", draft: "Draf balasan",
      default: "Satu model bawaan", active: "Diterapkan · ", unknown: "Tidak tersedia · ",
      missing: "Pilih model", loading: "Memeriksa model yang terhubung…", none: "Hubungkan model di bagian Penyedia.",
      invalid: "Periksa penetapan model yang tidak tersedia sebelum menerapkan.",
      approval: "Saya setuju teks setiap fungsi dikirim ke penyedia yang dipilih. Penggunaan API dapat dikenai biaya.",
      apply: "Terapkan", reset: "Gunakan satu model bawaan", applied: "Perubahan diterapkan.", failed: "Setelan tidak dapat diterapkan.",
      loadFailed: "Setelan tidak dapat dimuat.", retry: "Muat ulang daftar model di bagian Penyedia.",
      import: "Hubungkan kunci OpenAI yang disiapkan ke Chrome / Whale ini",
      importConfirm: "Simpan kunci API OpenAI yang disiapkan di Chrome / Whale ini? Tindakan ini tidak mengirim teks untuk diterjemahkan.",
      importSuccess: "API OpenAI terhubung.", importFailed: "Kunci OpenAI yang disiapkan tidak dapat dihubungkan.",
    },
    vi: {
      heading: "Mô hình theo tác vụ", intro: "Chọn cấu hình sẵn có hoặc gán một mô hình văn bản đã kết nối cho từng tác vụ.",
      realtime: "Thời gian thực", realtimeHint: "Ưu tiên tốc độ", balanced: "Cân bằng", balancedHint: "Cân bằng tốc độ và chất lượng",
      quality: "Chất lượng cao", qualityHint: "Ưu tiên chất lượng bản dịch", custom: "Tùy chỉnh", customHint: "Chọn riêng từng tác vụ",
      caption: "Phụ đề", chat: "Trò chuyện trực tiếp", comment: "Bình luận", metadata: "Tiêu đề và mô tả", draft: "Bản nháp trả lời",
      default: "Một mô hình mặc định", active: "Đã áp dụng · ", unknown: "Không khả dụng · ",
      missing: "Chọn mô hình", loading: "Đang kiểm tra các mô hình đã kết nối…", none: "Hãy kết nối một mô hình trong mục Nhà cung cấp.",
      invalid: "Kiểm tra các mô hình không khả dụng trước khi áp dụng.",
      approval: "Tôi đồng ý gửi văn bản của từng tác vụ đến nhà cung cấp đã chọn. Việc sử dụng API có thể phát sinh phí.",
      apply: "Áp dụng", reset: "Dùng một mô hình mặc định", applied: "Đã áp dụng thay đổi.", failed: "Không thể áp dụng cài đặt.",
      loadFailed: "Không thể tải cài đặt.", retry: "Tải lại danh sách mô hình trong mục Nhà cung cấp.",
      import: "Kết nối khóa OpenAI đã chuẩn bị với Chrome / Whale này",
      importConfirm: "Lưu khóa API OpenAI đã chuẩn bị vào Chrome / Whale này? Thao tác này không gửi văn bản cần dịch.",
      importSuccess: "Đã kết nối API OpenAI.", importFailed: "Không thể kết nối khóa OpenAI đã chuẩn bị.",
    },
    th: {
      heading: "โมเดลตามหน้าที่", intro: "เลือกค่าที่ตั้งไว้ล่วงหน้าหรือกำหนดโมเดลข้อความที่เชื่อมต่อให้แต่ละหน้าที่",
      realtime: "เรียลไทม์", realtimeHint: "เน้นความเร็ว", balanced: "สมดุล", balancedHint: "สมดุลระหว่างความเร็วกับคุณภาพ",
      quality: "คุณภาพสูง", qualityHint: "เน้นคุณภาพการแปล", custom: "กำหนดเอง", customHint: "เลือกโมเดลทีละหน้าที่",
      caption: "คำบรรยาย", chat: "แชทสด", comment: "ความคิดเห็น", metadata: "ชื่อและคำอธิบาย", draft: "ร่างคำตอบ",
      default: "โมเดลเริ่มต้นเพียงตัวเดียว", active: "ใช้งานอยู่ · ", unknown: "ไม่พร้อมใช้งาน · ",
      missing: "เลือกโมเดล", loading: "กำลังตรวจสอบโมเดลที่เชื่อมต่อ…", none: "เชื่อมต่อโมเดลในส่วนผู้ให้บริการ",
      invalid: "ตรวจสอบโมเดลที่ไม่พร้อมใช้งานก่อนนำไปใช้",
      approval: "ฉันยินยอมให้ส่งข้อความของแต่ละหน้าที่ไปยังผู้ให้บริการที่เลือก การใช้ API อาจมีค่าใช้จ่าย",
      apply: "นำไปใช้", reset: "ใช้โมเดลเริ่มต้นเพียงตัวเดียว", applied: "นำการเปลี่ยนแปลงไปใช้แล้ว", failed: "ไม่สามารถใช้การตั้งค่าได้",
      loadFailed: "ไม่สามารถโหลดการตั้งค่าได้", retry: "โหลดรายการโมเดลใหม่ในส่วนผู้ให้บริการ",
      import: "เชื่อมต่อคีย์ OpenAI ที่เตรียมไว้กับ Chrome / Whale นี้",
      importConfirm: "บันทึกคีย์ API ของ OpenAI ที่เตรียมไว้ใน Chrome / Whale นี้ไหม การดำเนินการนี้จะไม่ส่งข้อความไปแปล",
      importSuccess: "เชื่อมต่อ OpenAI API แล้ว", importFailed: "ไม่สามารถเชื่อมต่อคีย์ OpenAI ที่เตรียมไว้ได้",
    },
    ar: {
      heading: "النماذج حسب المهمة", intro: "اختر إعدادًا مسبقًا أو عيّن نموذجًا نصيًا متصلًا لكل مهمة.",
      realtime: "الوقت الفعلي", realtimeHint: "أولوية للسرعة", balanced: "متوازن", balancedHint: "توازن بين السرعة والجودة",
      quality: "جودة عالية", qualityHint: "أولوية لجودة الترجمة", custom: "مخصص", customHint: "اختيار مستقل لكل مهمة",
      caption: "الترجمة النصية للفيديو", chat: "المحادثة المباشرة", comment: "التعليقات", metadata: "العنوان والوصف", draft: "مسودات الردود",
      default: "نموذج افتراضي واحد", active: "مطبّق · ", unknown: "غير متاح · ",
      missing: "اختر نموذجًا", loading: "جارٍ التحقق من النماذج المتصلة…", none: "صِل نموذجًا في قسم المزوّد.",
      invalid: "تحقّق من تعيينات النماذج غير المتاحة قبل التطبيق.",
      approval: "أوافق على إرسال نص كل مهمة إلى المزوّد المحدد. قد تترتب رسوم على استخدام API.",
      apply: "تطبيق", reset: "استخدام نموذج افتراضي واحد", applied: "تم التطبيق.", failed: "تعذّر تطبيق الإعدادات.",
      loadFailed: "تعذّر تحميل الإعدادات.", retry: "أعد تحميل قائمة النماذج في قسم المزوّد.",
      import: "ربط مفتاح OpenAI المُعدّ بمتصفح Chrome / Whale هذا",
      importConfirm: "هل تريد حفظ مفتاح API المُعدّ لـ OpenAI في متصفح Chrome / Whale هذا؟ لن يُرسل أي نص للترجمة في هذه الخطوة.",
      importSuccess: "تم الاتصال بواجهة OpenAI API.", importFailed: "تعذّر ربط مفتاح OpenAI المُعدّ.",
    },
    tr: {
      heading: "Göreve göre modeller", intro: "Bir hazır ayar seçin veya her göreve bağlı bir metin modeli atayın.",
      realtime: "Gerçek zamanlı", realtimeHint: "Hız öncelikli", balanced: "Dengeli", balancedHint: "Hız ve kalite dengesi",
      quality: "Yüksek kalite", qualityHint: "Çeviri kalitesi öncelikli", custom: "Özel", customHint: "Her görev için ayrı seçim",
      caption: "Altyazılar", chat: "Canlı sohbet", comment: "Yorumlar", metadata: "Başlık ve açıklama", draft: "Yanıt taslakları",
      default: "Tek varsayılan model", active: "Uygulandı · ", unknown: "Kullanılamıyor · ",
      missing: "Model seçin", loading: "Bağlı modeller kontrol ediliyor…", none: "Sağlayıcı bölümünde bir model bağlayın.",
      invalid: "Uygulamadan önce kullanılamayan model atamalarını kontrol edin.",
      approval: "Her görevin metninin seçilen sağlayıcıya gönderilmesini kabul ediyorum. API kullanımı ücrete tabi olabilir.",
      apply: "Uygula", reset: "Tek varsayılan modeli kullan", applied: "Değişiklikler uygulandı.", failed: "Ayarlar uygulanamadı.",
      loadFailed: "Ayarlar yüklenemedi.", retry: "Sağlayıcı bölümündeki model listesini yenileyin.",
      import: "Hazırlanan OpenAI anahtarını bu Chrome / Whale’a bağla",
      importConfirm: "Hazırlanan OpenAI API anahtarı bu Chrome / Whale’a kaydedilsin mi? Bu işlem çeviri için metin göndermez.",
      importSuccess: "OpenAI API bağlandı.", importFailed: "Hazırlanan OpenAI anahtarı bağlanamadı.",
    },
  };

  const speechCopy = {
    en: ['Speech recognition (optional)', 'Off', 'On this device', 'Use the TL button in the video player to start speech recognition for that video. Audio is captured only after you start and goes to the selected provider. OpenAI / Gemini API usage is billed separately.'],
    ko: ['음성 인식(선택 사항)', '사용 안 함', '이 기기', '영상 플레이어의 TL 버튼을 누르면 그 영상의 음성 인식이 시작됩니다. 시작한 뒤에만 오디오를 캡처해 선택한 제공자로 보냅니다. OpenAI / Gemini API 사용 요금은 별도로 청구됩니다.'],
    ja: ['音声認識（任意）', 'オフ', 'このデバイス', '動画プレーヤーの TL ボタンで、その動画の音声認識を開始します。音声は開始後にのみ取得し、選択した提供元に送信します。OpenAI / Gemini API の利用料金は別途請求されます。'],
    'zh-Hans': ['语音识别（可选）', '关闭', '此设备', '点击视频播放器中的 TL 按钮可为该视频启动语音识别。音频仅在启动后采集，并发送给所选服务商。OpenAI / Gemini API 用量单独计费。'],
    'zh-Hant': ['語音辨識（選用）', '關閉', '這部裝置', '按下影片播放器中的 TL 按鈕，即可啟動該影片的語音辨識。音訊只會在啟動後擷取，並傳送給所選服務供應商。OpenAI / Gemini API 用量另行計費。'],
    es: ['Reconocimiento de voz (opcional)', 'Desactivado', 'En este dispositivo', 'Usa el botón TL del reproductor para iniciar el reconocimiento de voz de ese vídeo. El audio se captura solo al iniciarlo y se envía al proveedor elegido. El uso de la API de OpenAI / Gemini se factura por separado.'],
    pt: ['Reconhecimento de fala (opcional)', 'Desativado', 'Neste dispositivo', 'Use o botão TL do reprodutor para iniciar o reconhecimento de fala daquele vídeo. O áudio só é capturado após o início e enviado ao provedor escolhido. O uso da API da OpenAI / Gemini é cobrado separadamente.'],
    fr: ['Reconnaissance vocale (facultatif)', 'Désactivée', 'Sur cet appareil', 'Utilisez le bouton TL du lecteur pour lancer la reconnaissance vocale de cette vidéo. L’audio est capturé uniquement après le démarrage et envoyé au fournisseur choisi. L’utilisation de l’API OpenAI / Gemini est facturée séparément.'],
    de: ['Spracherkennung (optional)', 'Aus', 'Auf diesem Gerät', 'Starte die Spracherkennung für das jeweilige Video über die TL-Schaltfläche im Player. Audio wird erst nach dem Start erfasst und an den gewählten Anbieter gesendet. Die Nutzung der OpenAI / Gemini-API wird separat abgerechnet.'],
    it: ['Riconoscimento vocale (facoltativo)', 'Disattivato', 'Su questo dispositivo', 'Premi il pulsante TL nel lettore per avviare il riconoscimento vocale per quel video. L’audio viene acquisito solo dopo l’avvio e inviato al fornitore scelto. L’uso dell’API di OpenAI / Gemini è fatturato separatamente.'],
    ru: ['Распознавание речи (необязательно)', 'Выключено', 'На этом устройстве', 'Нажмите кнопку TL в плеере, чтобы начать распознавание речи в этом видео. Звук захватывается только после запуска и передаётся выбранному поставщику. Использование API OpenAI / Gemini оплачивается отдельно.'],
    hi: ['वाक् पहचान (वैकल्पिक)', 'बंद', 'इस डिवाइस पर', 'उस वीडियो के लिए वाक् पहचान शुरू करने के लिए प्लेयर में TL बटन दबाएँ। शुरू करने के बाद ही ऑडियो कैप्चर होकर चुने हुए प्रदाता को भेजा जाता है। OpenAI / Gemini API का शुल्क अलग से लिया जाता है।'],
    id: ['Pengenalan ucapan (opsional)', 'Nonaktif', 'Di perangkat ini', 'Gunakan tombol TL di pemutar untuk memulai pengenalan ucapan pada video tersebut. Audio hanya direkam setelah Anda memulai dan dikirim ke penyedia pilihan Anda. Penggunaan API OpenAI / Gemini ditagih secara terpisah.'],
    vi: ['Nhận dạng giọng nói (tuỳ chọn)', 'Tắt', 'Trên thiết bị này', 'Dùng nút TL trên trình phát để bắt đầu nhận dạng giọng nói cho video đó. Âm thanh chỉ được thu sau khi bạn bắt đầu và được gửi đến nhà cung cấp đã chọn. Phí sử dụng API OpenAI / Gemini được tính riêng.'],
    th: ['การรู้จำเสียงพูด (ไม่บังคับ)', 'ปิด', 'ในอุปกรณ์นี้', 'กดปุ่ม TL ในโปรแกรมเล่นเพื่อเริ่มรู้จำเสียงพูดของวิดีโอนั้น ระบบจะจับเสียงหลังจากที่คุณกดเริ่มเท่านั้นและส่งไปยังผู้ให้บริการที่เลือก การใช้ OpenAI / Gemini API คิดค่าบริการแยกต่างหาก'],
    ar: ['التعرّف على الكلام (اختياري)', 'إيقاف', 'على هذا الجهاز', 'استخدم زر TL في مشغّل الفيديو لبدء التعرّف على الكلام في ذلك الفيديو. يُلتقط الصوت بعد البدء فقط ويُرسل إلى المزوّد المحدد. تُحتسب رسوم استخدام واجهة OpenAI / Gemini API بشكل منفصل.'],
    tr: ['Konuşma tanıma (isteğe bağlı)', 'Kapalı', 'Bu cihazda', 'O videoda konuşma tanımayı başlatmak için oynatıcıdaki TL düğmesini kullanın. Ses yalnızca başlattıktan sonra yakalanır ve seçilen sağlayıcıya gönderilir. OpenAI / Gemini API kullanımı ayrıca ücretlendirilir.'],
  };

  const sameModel = (a, b) => a?.provider === b?.provider && a?.model === b?.model;
  const revoked = (plan, model) => plan?.revoked?.includes(model?.provider) === true;
  const samePlan = (a, b) => a?.mode === b?.mode && roles.every(role =>
    sameModel(a?.roles?.[role], b?.roles?.[role]) && revoked(a, a?.roles?.[role]) === revoked(b, b?.roles?.[role]));
  const emptyCandidates = [];
  const speechStatusCopy = {
    en: {
      windows: 'Speech recognition is available on Windows.',
      helper: 'Could not check speech recognition. Update the TubeLens desktop helper, then refresh models in Provider.',
      connect: 'Connect an OpenAI or Gemini API key in Provider to use cloud speech recognition.',
      credential: 'The helper could not read the saved speech recognition key. Reconnect your chosen API in Provider.',
    },
    ko: {
      windows: '음성 인식은 Windows에서 사용할 수 있습니다.',
      helper: '음성 인식 상태를 확인하지 못했습니다. TubeLens PC 연결 프로그램을 업데이트한 뒤, 번역 연결 방식에서 모델을 새로고침하세요.',
      connect: '음성 인식을 사용하려면 번역 연결 방식에서 OpenAI 또는 Gemini API 키를 연결하세요.',
      credential: '저장된 음성 인식용 API 키를 읽지 못했습니다. 번역 연결 방식에서 선택한 서비스를 다시 연결하세요.',
    },
    ja: {
      windows: '音声認識は Windows で利用できます。',
      helper: '音声認識の状態を確認できませんでした。TubeLens のデスクトップヘルパーを更新し、翻訳サービスでモデルを再読み込みしてください。',
      connect: 'OpenAI または Gemini の音声認識を使うには、翻訳サービスで OpenAI または Gemini API キーを接続してください。',
      credential: 'ヘルパーが音声認識用の保存済み OpenAI または Gemini API キーを読み取れませんでした。翻訳サービスで OpenAI または Gemini API を再接続してください。',
    },
    'zh-Hans': {
      windows: '语音识别可在 Windows 上使用。',
      helper: '无法检查语音识别状态。请更新 TubeLens 桌面助手，然后在翻译服务中刷新模型。',
      connect: '要使用 OpenAI 或 Gemini 语音识别，请在翻译服务中连接 OpenAI 或 Gemini API 密钥。',
      credential: '桌面助手无法读取用于语音识别的已保存 OpenAI 或 Gemini API 密钥。请在翻译服务中重新连接 OpenAI 或 Gemini API。',
    },
    'zh-Hant': {
      windows: '語音辨識可在 Windows 上使用。',
      helper: '無法檢查語音辨識狀態。請更新 TubeLens 桌面輔助程式，然後在翻譯服務中重新整理模型。',
      connect: '若要使用 OpenAI 或 Gemini 語音辨識，請在翻譯服務中連結 OpenAI 或 Gemini API 金鑰。',
      credential: '桌面輔助程式無法讀取語音辨識所需的 OpenAI 或 Gemini API 金鑰。請在翻譯服務中重新連結 OpenAI 或 Gemini API。',
    },
    es: {
      windows: 'El reconocimiento de voz está disponible en Windows.',
      helper: 'No se pudo comprobar el reconocimiento de voz. Actualiza el asistente de escritorio de TubeLens y recarga los modelos en Servicio de traducción.',
      connect: 'Conecta una clave API de OpenAI o Gemini en Servicio de traducción para usar su reconocimiento de voz.',
      credential: 'El asistente no pudo leer la clave API de OpenAI o Gemini guardada para el reconocimiento de voz. Vuelve a conectar OpenAI o Gemini API en Servicio de traducción.',
    },
    pt: {
      windows: 'O reconhecimento de fala está disponível no Windows.',
      helper: 'Não foi possível verificar o reconhecimento de fala. Atualize o assistente de desktop do TubeLens e recarregue os modelos em Serviço de tradução.',
      connect: 'Conecte uma chave de API da OpenAI ou Gemini em Serviço de tradução para usar o reconhecimento de fala da OpenAI ou Gemini.',
      credential: 'O assistente não conseguiu ler a chave de API da OpenAI ou Gemini salva para reconhecimento de fala. Reconecte a API da OpenAI ou Gemini em Serviço de tradução.',
    },
    fr: {
      windows: 'La reconnaissance vocale est disponible sous Windows.',
      helper: 'Impossible de vérifier la reconnaissance vocale. Mettez à jour l’assistant de bureau TubeLens, puis actualisez les modèles dans Service de traduction.',
      connect: 'Connectez une clé API OpenAI ou Gemini dans Service de traduction pour utiliser la reconnaissance vocale d’OpenAI ou Gemini.',
      credential: 'L’assistant n’a pas pu lire la clé API OpenAI ou Gemini enregistrée pour la reconnaissance vocale. Reconnectez l’API OpenAI ou Gemini dans Service de traduction.',
    },
    de: {
      windows: 'Die Spracherkennung ist unter Windows verfügbar.',
      helper: 'Die Spracherkennung konnte nicht geprüft werden. Aktualisiere das TubeLens-Hilfsprogramm und lade die Modelle unter Übersetzungsdienst neu.',
      connect: 'Verbinde unter Übersetzungsdienst einen OpenAI- oder Gemini-API-Schlüssel, um die OpenAI oder Gemini-Spracherkennung zu nutzen.',
      credential: 'Das Hilfsprogramm konnte den gespeicherten OpenAI- oder Gemini-API-Schlüssel für die Spracherkennung nicht lesen. Verbinde die OpenAI- oder Gemini-API unter Übersetzungsdienst erneut.',
    },
    it: {
      windows: 'Il riconoscimento vocale è disponibile su Windows.',
      helper: 'Impossibile verificare il riconoscimento vocale. Aggiorna l’assistente desktop di TubeLens, poi ricarica i modelli in Servizio di traduzione.',
      connect: 'Collega una chiave API OpenAI o Gemini in Servizio di traduzione per usare il riconoscimento vocale di OpenAI o Gemini.',
      credential: 'L’assistente non ha potuto leggere la chiave API OpenAI o Gemini salvata per il riconoscimento vocale. Ricollega l’API OpenAI o Gemini in Servizio di traduzione.',
    },
    ru: {
      windows: 'Распознавание речи доступно в Windows.',
      helper: 'Не удалось проверить распознавание речи. Обновите приложение TubeLens для компьютера, затем обновите модели в разделе «Сервис перевода».',
      connect: 'Чтобы использовать распознавание речи OpenAI или Gemini, подключите ключ API OpenAI или Gemini в разделе «Сервис перевода».',
      credential: 'Приложение не смогло прочитать сохранённый ключ API OpenAI или Gemini для распознавания речи. Подключите API OpenAI или Gemini заново в разделе «Сервис перевода».',
    },
    hi: {
      windows: 'वाक् पहचान Windows पर उपलब्ध है।',
      helper: 'वाक् पहचान की स्थिति जाँची नहीं जा सकी। TubeLens डेस्कटॉप हेल्पर अपडेट करें, फिर अनुवाद सेवा में मॉडल रीफ़्रेश करें।',
      connect: 'OpenAI या Gemini की वाक् पहचान इस्तेमाल करने के लिए अनुवाद सेवा में OpenAI या Gemini API कुंजी कनेक्ट करें।',
      credential: 'डेस्कटॉप हेल्पर वाक् पहचान के लिए सहेजी गई OpenAI या Gemini API कुंजी नहीं पढ़ सका। अनुवाद सेवा में OpenAI या Gemini API को फिर से कनेक्ट करें।',
    },
    id: {
      windows: 'Pengenalan ucapan tersedia di Windows.',
      helper: 'Status pengenalan ucapan tidak dapat diperiksa. Perbarui aplikasi pendamping TubeLens, lalu muat ulang model di Layanan terjemahan.',
      connect: 'Hubungkan kunci API OpenAI atau Gemini di Layanan terjemahan untuk menggunakan pengenalan ucapan OpenAI atau Gemini.',
      credential: 'Aplikasi pendamping tidak dapat membaca kunci API OpenAI atau Gemini yang tersimpan untuk pengenalan ucapan. Hubungkan kembali OpenAI atau Gemini API di Layanan terjemahan.',
    },
    vi: {
      windows: 'Tính năng nhận dạng giọng nói có trên Windows.',
      helper: 'Không thể kiểm tra trạng thái nhận dạng giọng nói. Hãy cập nhật ứng dụng hỗ trợ TubeLens trên máy tính rồi tải lại mô hình trong Dịch vụ dịch.',
      connect: 'Kết nối khóa API OpenAI hoặc Gemini trong Dịch vụ dịch để dùng tính năng nhận dạng giọng nói của OpenAI hoặc Gemini.',
      credential: 'Ứng dụng hỗ trợ không đọc được khóa API OpenAI hoặc Gemini đã lưu để nhận dạng giọng nói. Hãy kết nối lại OpenAI hoặc Gemini API trong Dịch vụ dịch.',
    },
    th: {
      windows: 'การรู้จำเสียงพูดใช้งานได้บน Windows',
      helper: 'ตรวจสอบสถานะการรู้จำเสียงพูดไม่ได้ ให้อัปเดตโปรแกรมช่วย TubeLens แล้วโหลดโมเดลใหม่ในบริการแปล',
      connect: 'เชื่อมต่อคีย์ OpenAI หรือ Gemini API ในบริการแปลเพื่อใช้การรู้จำเสียงพูดของ OpenAI หรือ Gemini',
      credential: 'โปรแกรมช่วยอ่านคีย์ OpenAI หรือ Gemini API ที่บันทึกไว้สำหรับการรู้จำเสียงพูดไม่ได้ ให้เชื่อมต่อ OpenAI หรือ Gemini API อีกครั้งในบริการแปล',
    },
    ar: {
      windows: 'ميزة التعرّف على الكلام متاحة على Windows.',
      helper: 'تعذّر التحقق من حالة التعرّف على الكلام. حدّث تطبيق TubeLens المساعد لسطح المكتب، ثم أعد تحميل النماذج في خدمة الترجمة.',
      connect: 'صِل مفتاح OpenAI أو Gemini API في خدمة الترجمة لاستخدام ميزة التعرّف على الكلام من OpenAI أو Gemini.',
      credential: 'تعذّرت قراءة مفتاح OpenAI أو Gemini API المحفوظ للتعرّف على الكلام. أعد ربط OpenAI أو Gemini API في خدمة الترجمة.',
    },
    tr: {
      windows: 'Konuşma tanıma Windows’ta kullanılabilir.',
      helper: 'Konuşma tanıma durumu denetlenemedi. TubeLens masaüstü yardımcısını güncelleyin ve Çeviri hizmeti bölümünde modelleri yenileyin.',
      connect: 'OpenAI veya Gemini konuşma tanımayı kullanmak için Çeviri hizmeti bölümünde bir OpenAI veya Gemini API anahtarı bağlayın.',
      credential: 'Masaüstü yardımcısı konuşma tanıma için kaydedilen OpenAI veya Gemini API anahtarını okuyamadı. Çeviri hizmeti bölümünde OpenAI veya Gemini API’yi yeniden bağlayın.',
    },
  };

  function create({el, language, providerName, read, save, importKey, onReadinessChange}) {
    const strings = copy[language] || copy.en;
    const [speechLabel, speechOff, onDevice, speechNote] = speechCopy[language] || speechCopy.en;
    const speechStatuses = speechStatusCopy[language] || speechStatusCopy.en;
    const recommend = globalThis.TLRecommend;
    const rows = new Map(), cards = new Map();
    let context, info, draft, customDraft, problem = '', notice = '', saving = false, refreshing = false;
    let generation = 0, refreshNeeded = false;
    const checked = el('roleConsent');
    for (const [id, key] of Object.entries({
      roleHeading: 'heading', roleIntro: 'intro', roleConsentText: 'approval',
      roleApply: 'apply', roleReset: 'reset', roleImport: 'import',
    })) el(id).textContent = strings[key];
    el('roleSpeechNote').textContent = speechNote;

    function label(role, model) {
      const name = role !== 'speech' ? providerName(model.provider) :
        model.provider === 'local' ? onDevice : model.provider === 'gemini' ? 'Google Gemini API' : 'OpenAI API';
      return name + ' · ' + model.model;
    }
    const current = () => draft === undefined ? info?.plan ?? null : draft;
    const editable = () => !!info && !context.busy && !refreshing && !saving;
    const valid = (role, model) => !!model && recommend.valid(info.candidates, role, model);
    const assigned = (plan, role) => !revoked(plan, plan.roles?.[role]) && valid(role, plan.roles?.[role]);
    const textComplete = plan => !plan || textRoles.every(role => assigned(plan, role));
    const complete = plan => textComplete(plan) && (!plan?.roles?.speech || assigned(plan, 'speech'));
    const recommended = mode => recommend.recommend(info.candidates, mode, roles) || {};

    function preview(plan) {
      draft = plan;
      notice = '';
      checked.checked = false;
      render();
    }

    function render() {
      const plan = current();
      const ready = editable();
      const dirty = !!info && !samePlan(plan, info.plan);
      const candidates = info?.candidates || emptyCandidates;
      el('roleActive').textContent = info ? strings.active + strings[info.plan?.mode || 'default'] : '';
      el('roleActive').hidden = !info;
      for (const [mode, card] of cards) {
        card.setAttribute('aria-pressed', String(plan?.mode === mode));
        card.disabled = !ready || !candidates.length;
      }
      for (const [role, row] of rows) {
        const {select} = row;
        const optional = role === 'speech';
        const selection = plan?.roles?.[role];
        const changed = row.candidates !== candidates;
        if (changed) {
          row.candidates = candidates;
          row.options = candidates.filter(model => recommend.valid([model], role, model));
        }
        const {options} = row;
        const index = revoked(plan, selection) ? -1 : options.findIndex(model => sameModel(model, selection));
        const unavailable = selection && index < 0;
        const placeholder = unavailable ? strings.unknown + label(role, selection) : strings[plan ? 'missing' : 'default'];
        if (changed) {
          row.placeholder = new Option(placeholder, optional ? 'unavailable' : '');
          row.placeholder.disabled = true;
          const leading = optional ? [new Option(speechOff, ''), row.placeholder] : [row.placeholder];
          select.replaceChildren(...leading, ...options.map((model, i) => new Option(label(role, model), String(i))));
        } else if (row.placeholder.text !== placeholder) {
          row.placeholder.text = placeholder;
        }
        if (optional) row.placeholder.hidden = !unavailable;
        select.value = index >= 0 ? String(index) : optional && unavailable ? 'unavailable' : '';
        select.disabled = !ready || !options.length && !(optional && selection);
        select.onchange = () => {
          if (!editable()) return;
          const defaults = plan?.roles || recommended('balanced');
          if (optional && !select.value) {
            customDraft = {...defaults};
            delete customDraft.speech;
            preview({mode: 'custom', roles: customDraft});
            return;
          }
          const model = options[Number(select.value)];
          if (!select.value || !model) return;
          customDraft = {...defaults, [role]: model};
          preview({mode: 'custom', roles: customDraft});
        };
      }
      el('roleDisclosure').hidden = !dirty;
      checked.disabled = !ready;
      el('roleApply').disabled = !ready || !dirty || !checked.checked || !complete(plan);
      el('roleReset').disabled = !ready || !plan;
      el('roleImport').hidden = info?.importReady !== true;
      el('roleImport').disabled = !ready;
      const speechStatus = speechStatuses[info?.speechStatus];
      el('roleSpeechNote').textContent = speechStatus ? `${speechStatus} ${speechNote}` : speechNote;
      const message = notice || problem || (refreshing ? strings.loading : !candidates.length ? context?.unavailableReason || strings.none :
        plan && !complete(plan) ? strings.invalid : '');
      if (el('roleStatus').textContent !== message) el('roleStatus').textContent = message;
      onReadinessChange();
    }

    for (const mode of modes) {
      const button = document.createElement('button');
      const title = document.createElement('strong');
      const hint = document.createElement('span');
      button.type = 'button';
      title.textContent = strings[mode];
      hint.textContent = strings[mode + 'Hint'];
      button.append(title, hint);
      button.onclick = () => {
        if (!editable()) return;
        const next = mode === 'custom'
          ? customDraft || info.custom || current()?.roles || recommended('balanced')
          : recommended(mode);
        preview({mode, roles: next});
      };
      el('roleModes').append(button);
      cards.set(mode, button);
    }
    for (const role of roles) {
      const row = document.createElement('div');
      const title = document.createElement('label');
      const select = document.createElement('select');
      row.className = 'role-row';
      select.id = 'roleModel-' + role;
      title.htmlFor = select.id;
      title.textContent = role === 'speech' ? speechLabel : strings[role];
      if (role === 'speech') select.setAttribute('aria-describedby', 'roleSpeechNote');
      row.append(title, select);
      el('roleAssignments').append(row);
      rows.set(role, {select});
    }
    el('roleReset').onclick = () => { if (editable()) preview(null); };
    checked.onchange = render;
    el('roleApply').onclick = async () => {
      const plan = current();
      if (!editable() || !checked.checked || samePlan(plan, info.plan) || !complete(plan)) return;
      const origin = context.scope;
      saving = true;
      render();
      const result = await save(origin, plan).catch(() => null);
      saving = false;
      if (!sameScope(origin, context.scope)) { void refresh(); return; }
      if (result?.ok) {
        info = {...info, plan, custom: plan?.mode === 'custom' ? plan.roles : info.custom};
        draft = undefined;
        if (plan?.mode === 'custom') customDraft = undefined;
        checked.checked = false;
        notice = strings.applied;
      } else {
        notice = strings.failed;
      }
      render();
      void refresh();
    };
    el('roleImport').onclick = async () => {
      if (!editable() || info.importReady !== true || !globalThis.confirm(strings.importConfirm)) return;
      const origin = context.scope;
      saving = true;
      render();
      const result = await importKey(origin).catch(() => null);
      saving = false;
      if (result?.ok && origin.provider === 'api' && context.scope.provider === 'api') {
        globalThis.location.reload();
        return;
      }
      if (sameScope(origin, context.scope)) {
        notice = result?.ok ? strings.importSuccess : strings.importFailed;
      }
      void refresh();
    };

    const sameScope = (a, b) => a?.provider === b?.provider && a?.binding === b?.binding;

    async function refresh() {
      refreshNeeded = true;
      if (!context || context.busy || saving) { if (context) render(); return; }
      refreshNeeded = false;
      const request = ++generation;
      refreshing = true;
      problem = '';
      render();
      const result = await read(context.scope).catch(() => null);
      if (request !== generation) return;
      refreshing = false;
      if (result?.ok && Array.isArray(result.candidates)) {
        if (info && !samePlan(info.plan, result.plan)) {
          checked.checked = false;
          notice = '';
        }
        info = result;
      } else {
        info = undefined;
        problem = strings.loadFailed + ' ' + strings.retry;
      }
      render();
    }

    function sync(next) {
      const scopeChanged = !sameScope(context?.scope, next.scope);
      const catalogChanged = context?.catalog !== next.catalog || context?.revision !== next.revision;
      const busyChanged = context?.busy !== next.busy;
      context = next;
      if (scopeChanged) {
        generation++;
        refreshing = false;
        info = draft = customDraft = undefined;
        notice = problem = '';
        checked.checked = false;
      }
      if (scopeChanged || catalogChanged) refreshNeeded = true;
      if (next.busy && refreshing) {
        generation++;
        refreshing = false;
        refreshNeeded = true;
      }
      if (refreshNeeded && !next.busy && !saving) void refresh();
      else if (scopeChanged || busyChanged) render();
    }
    el('roleSettings').hidden = false;
    return {sync, refresh, ready: plan => !!info && !saving && !!plan && samePlan(plan, info.plan) && textComplete(plan)};
  }
  return {create};
})();
