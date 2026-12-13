package kr.tubelens.player;

final class TranslationConsent {
    private static final String KEY = "translation_consent_v1";

    private TranslationConsent() {}

    static boolean accepted(Preferences prefs) {
        return prefs.flag(KEY, false);
    }

    static void setAccepted(Preferences prefs, boolean accepted) {
        prefs.putFlag(KEY, accepted);
    }
}
