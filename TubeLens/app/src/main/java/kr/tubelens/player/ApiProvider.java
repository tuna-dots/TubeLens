package kr.tubelens.player;

import android.net.Uri;

enum ApiProvider {
    OPENAI("OpenAI API", "https://api.openai.com/v1/", "models", "Authorization",
        "https://openai.com/policies/privacy-policy/", "https://platform.openai.com/api-keys"),
    ANTHROPIC("Anthropic Claude", "https://api.anthropic.com/v1/", "models", "x-api-key",
        "https://www.anthropic.com/legal/privacy", "https://platform.claude.com/keys/api-keys"),
    GEMINI("Google Gemini", "https://generativelanguage.googleapis.com/v1beta/", "models", "x-goog-api-key",
        "https://ai.google.dev/gemini-api/terms", "https://aistudio.google.com/api-keys"),
    XAI("xAI Grok", "https://api.x.ai/v1/", "language-models", "Authorization",
        "https://x.ai/legal/privacy-policy", "https://console.x.ai/team/default/api-keys"),
    OPENROUTER("OpenRouter", "https://openrouter.ai/api/v1/", "models", "Authorization",
        "https://openrouter.ai/privacy", "https://openrouter.ai/settings/keys"),
    DEEPSEEK("DeepSeek", "https://api.deepseek.com/",
        "https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html", "https://platform.deepseek.com/api_keys"),
    QWEN("Qwen (International)", "https://dashscope-intl.aliyuncs.com/compatible-mode/v1/",
        "https://www.alibabacloud.com/help/en/legal/latest/alibaba-cloud-privacy-policy",
        "https://www.alibabacloud.com/help/en/model-studio/get-api-key"),
    KIMI("Kimi (Moonshot AI)", "https://api.moonshot.ai/v1/",
        "https://platform.kimi.ai/docs/agreement/userprivacy", "https://platform.kimi.ai/docs/get-your-api-key"),
    GLM("GLM (Z.ai)", "https://api.z.ai/api/paas/v4/",
        "https://docs.z.ai/legal-agreement/privacy-policy", "https://z.ai/manage-apikey/apikey-list"),
    MINIMAX("MiniMax", "https://api.minimax.io/v1/",
        "https://platform.minimax.io/protocol/privacy-policy", "https://platform.minimax.io/user-center/basic-information/interface-key"),
    GROQ("Groq", "https://api.groq.com/openai/v1/",
        "https://groq.com/privacy-policy/", "https://console.groq.com/keys"),
    CUSTOM("", "", "", "");

    final String label, base, modelPath, keyHeader, privacyUrl, keyPageUrl;
    final boolean compatible;

    ApiProvider(String label, String base, String modelPath, String keyHeader, String privacyUrl, String keyPageUrl) {
        this(label, base, modelPath, keyHeader, privacyUrl, keyPageUrl, false);
    }

    ApiProvider(String label, String base, String privacyUrl, String keyPageUrl) {
        this(label, base, "models", "Authorization", privacyUrl, keyPageUrl, true);
    }

    ApiProvider(String label, String base, String modelPath, String keyHeader, String privacyUrl, String keyPageUrl, boolean compatible) {
        this.label = label;
        this.base = base;
        this.modelPath = modelPath;
        this.keyHeader = keyHeader;
        this.privacyUrl = privacyUrl;
        this.keyPageUrl = keyPageUrl;
        this.compatible = compatible;
    }

    String modelPath(String cursor) {
        if (this == OPENROUTER) return modelPath + "?input_modalities=text&output_modalities=text";
        String parameter = this == ANTHROPIC ? "after_id" : "pageToken";
        return modelPath + (cursor.isEmpty() ? "" : "?" + parameter + "=" +
            Uri.encode(cursor));
    }

    String inferencePath(String model) {
        if (!acceptsModel(model)) throw new IllegalArgumentException("Invalid model identifier");
        return switch (this) {
            case OPENAI -> "responses";
            case ANTHROPIC -> "messages";
            case GEMINI -> "models/" + model + ":generateContent";
            default -> "chat/completions";
        };
    }

    private static final java.util.regex.Pattern SPEECH_ONLY = java.util.regex.Pattern.compile(
        "(?:^|[-_./:@])(?:asr|stt|whisper|transcrib[a-z0-9]*|transcription)(?:$|[-_./:@])",
        java.util.regex.Pattern.CASE_INSENSITIVE);

    boolean acceptsModel(String id) {
        // This is the text catalog and chat route. STT models have separate request formats.
        if (id == null || SPEECH_ONLY.matcher(id).find()) return false;
        return switch (this) {
            case OPENAI -> id.matches("gpt-[0-9][a-zA-Z0-9._-]{0,110}") &&
                !id.matches(".*(audio|realtime|transcribe|tts|image|search|codex|deep-research).*");
            case ANTHROPIC -> id.matches("claude-[A-Za-z0-9._-]{1,120}");
            case GEMINI -> id.matches("gemini-[A-Za-z0-9._-]{1,120}") &&
                !id.toLowerCase(java.util.Locale.ROOT)
                    .matches(".*(transcrib|transcript|image|audio|speech|voice|tts|live|music|video-gen|robotics|computer-use|embedding).*");
            case XAI -> id.matches("grok-[A-Za-z0-9._-]{1,120}");
            case OPENROUTER -> id.matches("[A-Za-z0-9_-]+/[A-Za-z0-9][A-Za-z0-9._:-]{0,180}") &&
                !id.startsWith("openrouter/");
            default -> id.matches("[A-Za-z0-9][A-Za-z0-9._:/@+\\[\\]-]{0,199}");
        };
    }

    boolean acceptsKey(String key) {
        if (compatible) return key.matches("[!-~]{1,4096}");
        if (!key.matches("[!-~]{16,1024}")) return false;
        if (key.startsWith("sk-ant-")) return this == ANTHROPIC;
        if (key.startsWith("sk-or-")) return this == OPENROUTER;
        if (key.startsWith("xai-")) return this == XAI;
        if (key.startsWith("sk-")) return this == OPENAI;
        return this == GEMINI;
    }
}
