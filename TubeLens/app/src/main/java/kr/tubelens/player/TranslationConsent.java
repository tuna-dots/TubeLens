package kr.tubelens.player;

final class TranslationConsent {
    static final String LEGACY_KEY = "translation_consent_v1";
    static final String SCOPE_KEY = "translation_consent_provider";

    private TranslationConsent() {}

    static boolean accepted(Preferences prefs, ApiProvider provider) {
        String scope = prefs.text(SCOPE_KEY, "");
        if (!scope.isEmpty()) return scope.equals(scope(provider));
        // The legacy setting only covered the installed ChatGPT or OpenAI API mode.
        return (provider == null || provider == ApiProvider.OPENAI) && prefs.flag(LEGACY_KEY, false);
    }

    static void setAccepted(Preferences prefs, ApiProvider provider) {
        prefs.putText(SCOPE_KEY, scope(provider));
    }

    private static String scope(ApiProvider provider) {
        return provider == null ? "CHATGPT" : provider.name();
    }
}
