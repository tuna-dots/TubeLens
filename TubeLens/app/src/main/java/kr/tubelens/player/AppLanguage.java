package kr.tubelens.player;

import android.app.LocaleManager;
import android.content.Context;
import android.content.res.Configuration;
import android.content.res.Resources;
import android.os.Build;
import android.os.LocaleList;
import java.util.Locale;

final class AppLanguage {
    private static final String APPLICATION_LANGUAGE = "applicationLanguage";

    private AppLanguage() {}

    static String selection(Context context, Preferences preferences) {
        if (Build.VERSION.SDK_INT >= 33) {
            LocaleList locales = context.getSystemService(LocaleManager.class).getApplicationLocales();
            return locales.isEmpty() ? "" : supported(locales.get(0));
        }
        return LanguageRules.supported(preferences.text(APPLICATION_LANGUAGE, ""));
    }

    static void select(Context context, Preferences preferences, String tag) {
        if (Build.VERSION.SDK_INT >= 33) {
            context.getSystemService(LocaleManager.class).setApplicationLocales(LocaleList.forLanguageTags(tag));
        } else {
            preferences.putText(APPLICATION_LANGUAGE, tag);
        }
    }

    static void migrateLegacySelection(Context context, Preferences preferences) {
        if (Build.VERSION.SDK_INT < 33 || !preferences.store.contains(APPLICATION_LANGUAGE)) return;
        String previous = LanguageRules.supported(preferences.text(APPLICATION_LANGUAGE, ""));
        LocaleManager manager = context.getSystemService(LocaleManager.class);
        if (!previous.isEmpty() && manager.getApplicationLocales().isEmpty()) {
            manager.setApplicationLocales(LocaleList.forLanguageTags(previous));
        }
        preferences.store.edit().remove(APPLICATION_LANGUAGE).apply();
    }

    static String effective(Context context, Preferences preferences) {
        String selected = selection(context, preferences);
        if (!selected.isEmpty()) return selected;
        LocaleList locales = Resources.getSystem().getConfiguration().getLocales();
        for (int i = 0; i < locales.size(); i++) {
            String tag = supported(locales.get(i));
            if (!tag.isEmpty()) return tag;
        }
        return "en";
    }

    private static String supported(Locale locale) {
        String tag = LanguageRules.supported(locale.toLanguageTag());
        return tag.isEmpty() && locale.getLanguage().equals("zh") ? "zh-Hans" : tag;
    }

    /** Android 11 and 12 keep the override in a dedicated resource context. */
    static final class LegacyResources {
        private String tag = "";
        private Resources resources;

        synchronized Resources get(Context base, Preferences preferences, Resources original) {
            if (Build.VERSION.SDK_INT >= 33 || base == null || preferences == null) return original;
            String selected = selection(base, preferences);
            if (!selected.equals(tag)) {
                tag = selected;
                if (tag.isEmpty()) resources = null;
                else {
                    Configuration override = new Configuration();
                    override.setLocales(LocaleList.forLanguageTags(tag));
                    resources = base.createConfigurationContext(override).getResources();
                }
            }
            return resources == null ? original : resources;
        }
    }
}
