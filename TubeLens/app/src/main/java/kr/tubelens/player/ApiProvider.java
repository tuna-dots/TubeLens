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
        "https://openrouter.ai/privacy", "https://openrouter.ai/settings/keys");

    final String label, base, modelPath, keyHeader, privacyUrl, keyPageUrl;

    ApiProvider(String label, String base, String modelPath, String keyHeader, String privacyUrl, String keyPageUrl) {
        this.label = label;
        this.base = base;
        this.modelPath = modelPath;
        this.keyHeader = keyHeader;
        this.privacyUrl = privacyUrl;
        this.keyPageUrl = keyPageUrl;
    }

    String modelUrl(String cursor) {
        if (this == OPENROUTER) return base + modelPath + "?input_modalities=text&output_modalities=text";
        String parameter = this == ANTHROPIC ? "after_id" : "pageToken";
        return base + modelPath + (cursor.isEmpty() ? "" : "?" + parameter + "=" +
            Uri.encode(cursor));
    }

    String inferenceUrl(String model) {
        if (!acceptsModel(model)) throw new IllegalArgumentException("Invalid model identifier");
        return base + switch (this) {
            case OPENAI -> "responses";
            case ANTHROPIC -> "messages";
            case GEMINI -> "models/" + model + ":generateContent";
            case XAI, OPENROUTER -> "chat/completions";
        };
    }

    boolean acceptsModel(String id) {
        return switch (this) {
            case OPENAI -> id.matches("gpt-[0-9][a-zA-Z0-9._-]{0,110}") &&
                !id.matches(".*(audio|realtime|transcribe|tts|image|search|codex|deep-research).*");
            case ANTHROPIC -> id.matches("claude-[A-Za-z0-9._-]{1,120}");
            case GEMINI -> id.matches("gemini-[A-Za-z0-9._-]{1,120}");
            case XAI -> id.matches("grok-[A-Za-z0-9._-]{1,120}");
            case OPENROUTER -> id.matches("[A-Za-z0-9_-]+/[A-Za-z0-9][A-Za-z0-9._:-]{0,180}") &&
                !id.startsWith("openrouter/");
        };
    }

    boolean acceptsKey(String key) {
        if (!key.matches("[!-~]{16,1024}")) return false;
        if (key.startsWith("sk-ant-")) return this == ANTHROPIC;
        if (key.startsWith("sk-or-")) return this == OPENROUTER;
        if (key.startsWith("xai-")) return this == XAI;
        if (key.startsWith("sk-")) return this == OPENAI;
        return this == GEMINI;
    }
}
