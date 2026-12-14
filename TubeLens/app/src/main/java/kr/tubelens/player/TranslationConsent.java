package kr.tubelens.player;

final class TranslationConsent {
    static final String LEGACY_KEY = "translation_consent_v1";
    static final String SCOPE_KEY = "translation_consent_provider";

    private TranslationConsent() {}

    static boolean accepted(Preferences prefs, ApiEndpoint endpoint) {
        String scope = prefs.text(SCOPE_KEY, "");
        if (!scope.isEmpty()) return scope.equals(scope(endpoint));
        // The legacy setting only covered the installed ChatGPT or OpenAI API mode.
        return (endpoint == null || endpoint.provider() == ApiProvider.OPENAI) && prefs.flag(LEGACY_KEY, false);
    }

    static void setAccepted(Preferences prefs, ApiEndpoint endpoint) {
        prefs.putText(SCOPE_KEY, scope(endpoint));
    }

    private static String scope(ApiEndpoint endpoint) {
        if (endpoint == null) return "CHATGPT";
        return endpoint.provider() == ApiProvider.CUSTOM ? endpoint.scope() : endpoint.provider().name();
    }
}
