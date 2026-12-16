// SPDX-License-Identifier: GPL-3.0-only
package kr.tubelens.player;

import android.app.AlertDialog;
import android.graphics.Typeface;
import android.util.TypedValue;
import android.view.View;
import android.view.ViewGroup;
import android.widget.*;
import java.io.IOException;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;
import java.util.ArrayList;
import java.util.TreeMap;
import java.util.function.Consumer;
import org.json.*;

final class ReleaseCheck {
    // UI thread only. A manual tap can join the startup check already in flight.
    private static final ArrayList<Consumer<String>> callbacks = new ArrayList<>();
    private static final String ASSET_CACHE = "releaseAsset";
    private static String source(MainActivity host) { return host.getString(R.string.dist_repository); }

    private static final String NOTES = "releaseNotes";
    private static final String RECENT_NOTES = "pendingReleaseHistory";
    private static final String INSTALLED = "releaseInstalled";
    private static final String PREVIOUS = "releasePreviousInstalled";
    private static String installedTag() { return "android-v" + BuildConfig.VERSION_NAME; }
    private static final String SEEN = "releaseNoticeSeen";
    private static long lastForegroundCheck = -1;

    static void onOpen(MainActivity host) {
        Preferences prefs = host.app.prefs;
        rememberInstalled(prefs);
        AutoUpdate update = AutoUpdate.supported(host) ? AutoUpdate.get(host.app) : null;
        if (update != null) update.started(host);
        if (source(host).isEmpty()) return;
        boolean notify = prefs.flag("releaseDaily", true);
        if (!notify && (update == null || !update.enabled())) return;
        // Debounce immediate returns from permission dialogs, not a whole day.
        long now = android.os.SystemClock.elapsedRealtime();
        long age = System.currentTimeMillis() - prefs.store.getLong("releaseLast", 0);
        if (notify ? lastForegroundCheck >= 0 && now - lastForegroundCheck < 60_000L
                   : age >= 0 && age < 86_400_000L) {
            if (update != null) update.discovered(cachedAsset(prefs), false);
            if (notify && callbacks.isEmpty()) offer(host);
            return;
        }
        lastForegroundCheck = now;
        check(host, tag -> offer(host));
    }

    private static void offer(MainActivity host) {
        Preferences prefs = host.app.prefs;
        if (!prefs.flag("releaseDaily", true) || !host.canShowRelease()) return;
        String tag = prefs.text("releaseTag", "");
        boolean fresh = ReleaseVersion.newer(tag, BuildConfig.VERSION_NAME);
        boolean upgraded = false;
        if (!fresh) {
            // A device may already have been upgraded externally or in the background.
            tag = "android-v" + BuildConfig.VERSION_NAME;
            if (tag.equals(prefs.text(SEEN, ""))) return;
            try {
                var installed = host.getPackageManager().getPackageInfo(host.getPackageName(), 0);
                upgraded = installed.lastUpdateTime > installed.firstInstallTime;
            } catch (android.content.pm.PackageManager.NameNotFoundException ignored) { return; }
        }
        if (!ReleaseNotes.unseen(tag, prefs.text(SEEN, ""), BuildConfig.VERSION_NAME, upgraded)) return;
        String title = fresh ? host.getString(R.string.dist_update_available) : host.getString(R.string.app_name);
        var dialog = releaseDialog(host, host.getString(R.string.dist_version, title, ReleaseNotes.version(tag)), fresh);
        if (fresh && AutoUpdate.supported(host) && cachedAsset(prefs) != null) {
            dialog.setNegativeButton(R.string.dist_update_later, null)
                  .setPositiveButton(R.string.dist_update_now, (d, i) -> host.openUpdate());
        } else if (fresh) {
            dialog.setNegativeButton(R.string.dist_update_later, null)
                  .setPositiveButton(R.string.dist_available, (d, i) -> host.openSettings());
        } else dialog.setPositiveButton(R.string.lens_close, null);
        dialog.show();
        prefs.putText(SEEN, tag);
    }

    private static void rememberInstalled(Preferences prefs) {
        String current = installedTag();
        String installed = prefs.text(INSTALLED, "");
        if (current.equals(installed)) return;
        String previous = ReleaseNotes.previousInstalled(current, installed, prefs.text(PREVIOUS, ""), prefs.text(SEEN, ""));
        prefs.store.edit().putString(INSTALLED, current).putString(PREVIOUS, previous).apply();
    }

    private static JSONObject readNotes(MainActivity host, int resource, int limit) {
        try (var stream = host.getResources().openRawResource(resource)) {
            return new JSONObject(Net.read(stream, limit));
        } catch (Exception invalid) {
            return new JSONObject();
        }
    }

    private static void addNote(TreeMap<String, String> notes, JSONObject entry, String language) {
        if (entry == null) return;
        String tag = entry.optString("tag");
        JSONObject values = entry.optJSONObject("notes");
        if (!ReleaseNotes.validTag(tag) || values == null) return;
        String body = localized(values.toString(), language);
        if (!body.isEmpty()) notes.putIfAbsent(tag, body);
    }

    private static void addHistory(TreeMap<String, String> notes, JSONArray history, String language) {
        for (int i = 0; i < Math.min(80, history.length()); i++)
            addNote(notes, history.optJSONObject(i), language);
    }

    private static String localized(String json, String language) {
        String text = ReleaseNotes.localized(json, language);
        return text.isEmpty() ? ReleaseNotes.localized(json, "en") : text;
    }

    private static AlertDialog.Builder releaseDialog(MainActivity host, String title, boolean fresh) {
        var dialog = new AlertDialog.Builder(host, host.dark()
                ? android.R.style.Theme_Material_Dialog_Alert : android.R.style.Theme_Material_Light_Dialog_Alert);
        Preferences prefs = host.app.prefs;
        String language = prefs.uiLanguage();
        String current = installedTag();
        String previous = prefs.text(PREVIOUS, "");
        TreeMap<String, String> notes = new TreeMap<>(ReleaseNotes::newestFirst);
        // Prefer the built-in copies for installed releases. The server can
        // supply intervening changes when several newer releases are available.
        addNote(notes, readNotes(host, R.raw.release_notes, 24000), language);
        try (var stream = host.getResources().openRawResource(R.raw.release_history)) {
            addHistory(notes, new JSONArray(Net.read(stream, 512000)), language);
        } catch (Exception invalid) { /* Keep the current release even if history cannot be read. */ }
        if (fresh) {
            try {
                addHistory(notes, new JSONArray(prefs.text(RECENT_NOTES, "[]")), language);
            } catch (JSONException invalid) { /* Old settings have no history yet. */ }
            String latest = prefs.text("releaseTag", "");
            if (ReleaseNotes.validTag(latest)) {
                String body = localized(prefs.text(NOTES, ""), language);
                notes.putIfAbsent(latest, body.isEmpty() ? host.getString(R.string.dist_update_summary) : body);
            }
        }
        notes.putIfAbsent(current, host.getString(R.string.dist_update_summary));

        ScrollView scroll = new ScrollView(dialog.getContext());
        scroll.setFocusable(true);
        LinearLayout rows = new LinearLayout(dialog.getContext());
        rows.setOrientation(LinearLayout.VERTICAL);
        rows.setPaddingRelative(dp(host, 24), dp(host, 12), dp(host, 24), dp(host, 20));
        scroll.addView(rows, new ScrollView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        if (notes.size() > 1) addText(rows, host.getString(R.string.dist_update_scroll), 14, false);
        for (var item : notes.entrySet()) {
            String tag = item.getKey();
            String version = ReleaseNotes.version(tag);
            if (tag.equals(fresh ? current : previous))
                version = host.getString(R.string.dist_version, version, host.getString(R.string.dist_update_previous));
            TextView heading = addText(rows, version, 17, true);
            heading.setPaddingRelative(0, dp(host, 18), 0, dp(host, 5));
            addText(rows, item.getValue(), 15, false);
        }
        return dialog.setTitle(title).setView(scroll);
    }

    private static TextView addText(LinearLayout rows, String value, int size, boolean heading) {
        TextView text = new TextView(rows.getContext());
        text.setTextSize(TypedValue.COMPLEX_UNIT_SP, size);
        text.setText(value);
        if (heading) {
            text.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
            text.setAccessibilityHeading(true);
        }
        rows.addView(text);
        return text;
    }

    private static int dp(MainActivity host, int value) {
        return Math.round(value * host.getResources().getDisplayMetrics().density);
    }

    static void resumed(MainActivity host) {
        if (AutoUpdate.supported(host)) AutoUpdate.get(host.app).resumed();
    }

    private static void updateNow(AppSettings d, AutoUpdate update, TextView status) {
        if (update.actionText() == R.string.dist_auto_confirm) {
            update.act(d.host);
            return;
        }
        if (update.manualBusy()) return;
        status.setText(d.text(R.string.dist_update_checking));
        check(d.host, tag -> {
            if (!d.isShowing() || !d.host.updateScreenVisible()) return;
            status.setText("");
            if (tag == null || tag.isEmpty()) {
                status.setText(d.text(tag == null ? R.string.dist_failed : R.string.dist_latest));
                return;
            }
            ReleaseAsset next = cachedAsset(d.prefs);
            if (next == null || !tag.equals(next.tag())) {
                status.setText(d.text(R.string.dist_update_failed));
                return;
            }
            if (!update.needsMeteredConsent(next)) {
                update.updateNow(next, false);
                return;
            }
            d.dialog().setMessage(d.text(R.string.dist_update_metered))
                    .setNegativeButton(d.text(R.string.dist_cancel), null)
                    .setPositiveButton(d.text(R.string.dist_update_download), (dialog, which) -> {
                        if (d.isShowing() && d.host.updateScreenVisible() && next.equals(cachedAsset(d.prefs)))
                            update.updateNow(next, true);
                    }).show();
        });
        d.updateRelease();
    }

    static void stopped(MainActivity host) {
        if (AutoUpdate.supported(host)) AutoUpdate.get(host.app).stopped();
    }

    static void controls(AppSettings d, LinearLayout parent) {
        boolean enabled = !source(d.host).isEmpty();
        TextView status = d.label(parent, enabled ? "" : d.text(R.string.dist_notready), 14, d.muted);
        AutoUpdate updater = AutoUpdate.supported(d.host) ? AutoUpdate.get(d.host.app) : null;
        Button now = updater == null ? null : d.button(parent, d.text(R.string.dist_update_now), true,
                () -> updateNow(d, updater, status));
        d.runUpdate = now == null ? null : () -> {
            d.scrollToUpdate(now);
            updateNow(d, updater, status);
        };
        Button link = d.button(parent, d.text(R.string.dist_available), false, () -> {
            String tag = d.prefs.text("releaseTag", "");
            if (enabled && ReleaseVersion.newer(tag, BuildConfig.VERSION_NAME))
                d.openWeb("https://github.com/" + source(d.host) + "/releases/tag/" + tag);
        });
        Consumer<String> show = tag -> {
            boolean fresh = enabled && tag != null && ReleaseVersion.newer(tag, BuildConfig.VERSION_NAME);
            link.setVisibility(fresh ? View.VISIBLE : View.GONE);
            if (fresh) link.setText(d.text(R.string.dist_version, d.text(R.string.dist_available), tag));
        };
        show.accept(d.prefs.text("releaseTag", ""));
        d.button(parent, d.text(R.string.dist_update), false, () -> {
            status.setText("…");
            check(d.host, tag -> {
                status.setText(tag == null ? d.text(R.string.dist_failed) : tag.isEmpty() ? d.text(R.string.dist_latest) : "");
                if (tag != null) show.accept(tag);
            });
        }).setEnabled(enabled);
        CheckBox daily = new CheckBox(d.host);
        daily.setText(d.text(R.string.dist_update_startup));
        daily.setTextColor(d.muted);
        daily.setEnabled(enabled);
        daily.setChecked(enabled && d.prefs.flag("releaseDaily", true));
        daily.setOnCheckedChangeListener((view, value) -> d.prefs.putFlag("releaseDaily", value));
        parent.addView(daily);

        d.button(parent, d.text(R.string.dist_update_history), false, () -> {
            rememberInstalled(d.prefs);
            releaseDialog(d.host, d.text(R.string.dist_update_history),
                    ReleaseVersion.newer(d.prefs.text("releaseTag", ""), BuildConfig.VERSION_NAME))
                    .setPositiveButton(R.string.lens_close, null).show();
        });
        if (updater == null) return;
        AutoUpdate automatic = updater;
        CheckBox auto = new CheckBox(d.host);
        auto.setText(d.text(R.string.dist_auto));
        auto.setTextColor(d.muted);
        auto.setChecked(automatic.enabled());
        auto.setOnCheckedChangeListener((view, value) -> {
            automatic.setEnabled(value);
            if (value) check(d.host, tag -> { if (tag == null) status.setText(d.text(R.string.dist_failed)); });
        });
        parent.addView(auto);
        TextView autoStatus = d.label(parent, "", 14, d.muted);
        Button action = d.button(parent, "", false, () -> automatic.act(d.host));
        d.releaseAutoUi = () -> {
            boolean available = callbacks.isEmpty() && !automatic.manualBusy();
            now.setEnabled(available);
            now.setAlpha(available ? 1f : 0.55f);
            int state = automatic.statusText();
            int actionLabel = automatic.actionText();
            autoStatus.setVisibility(state == 0 ? View.GONE : View.VISIBLE);
            if (state != 0) autoStatus.setText(d.text(state));
            action.setVisibility(actionLabel == 0 ? View.GONE : View.VISIBLE);
            if (actionLabel != 0) action.setText(d.text(actionLabel));
            show.accept(d.prefs.text("releaseTag", ""));
        };
        d.releaseAutoUi.run();
    }

    private static void check(MainActivity host, Consumer<String> done) {
        String repo = source(host);
        if (repo.isEmpty()) { done.accept(null); return; }
        callbacks.add(tag -> {
            if (!host.isFinishing() && !host.isDestroyed()) done.accept(tag);
        });
        if (callbacks.size() > 1) return;
        Preferences prefs = host.app.prefs;
        prefs.store.edit().putLong("releaseLast", System.currentTimeMillis()).apply();
        host.app.io.execute(() -> {
            String result = null;
            try {
                Release release = query(repo);
                prefs.store.edit().putString("releaseTag", release.tag()).putString(NOTES, release.notes())
                        .putString(RECENT_NOTES, release.history())
                        .putString(ASSET_CACHE, release.json() == null ? "" : release.json().toString()).apply();
                result = release.tag();
            } catch (Exception ignored) { }
            String tag = result;
            host.runOnUiThread(() -> {
                if (AutoUpdate.supported(host) && tag != null)
                    AutoUpdate.get(host.app).discovered(cachedAsset(prefs), true);
                var pending = new ArrayList<>(callbacks);
                callbacks.clear();
                for (Consumer<String> callback : pending) callback.accept(tag);
                host.app.changed();
            });
        });
    }

    private record Release(String tag, JSONObject json, String notes, String history) {}

    private static Release query(String repo) throws Exception {
        HttpsURLConnection connection = (HttpsURLConnection) new URL("https://api.github.com/repos/" + repo + "/releases?per_page=30").openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(8000);
        connection.setReadTimeout(10000);
        connection.setUseCaches(false);
        connection.setRequestProperty("Accept", "application/vnd.github+json");
        try {
            if (connection.getResponseCode() != 200) throw new IOException();
            JSONArray list = new JSONArray(Net.read(connection.getInputStream(), 2_000_000));
            String best = BuildConfig.VERSION_NAME, tag = "";
            JSONObject found = null;
            JSONArray history = new JSONArray();
            for (int i = 0; i < list.length(); i++) {
                JSONObject release = list.getJSONObject(i);
                String candidate = release.optString("tag_name", "");
                if (Boolean.FALSE.equals(release.opt("draft")) && Boolean.FALSE.equals(release.opt("prerelease"))
                        && ReleaseVersion.newer(candidate, BuildConfig.VERSION_NAME)) {
                    if (ReleaseVersion.newer(candidate, best)) {
                        found = release;
                        tag = candidate;
                        best = ReleaseNotes.version(tag);
                    }
                    String embedded = ReleaseNotes.extract(release.optString("body", ""));
                    if (!embedded.isEmpty()) {
                        try {
                            history.put(new JSONObject().put("tag", candidate).put("notes", new JSONObject(embedded)));
                        } catch (JSONException invalid) { /* Ignore an invalid changelog without losing the update. */ }
                    }
                }
            }
            return new Release(tag, ReleaseAsset.REPOSITORY.equals(repo) ? assetJson(found, tag) : null,
                    found == null ? "" : ReleaseNotes.extract(found.optString("body", "")), history.toString());
        } finally {
            connection.disconnect();
        }
    }

    private static JSONObject assetJson(JSONObject release, String tag) throws JSONException {
        if (release == null) return null;
        JSONArray assets = release.optJSONArray("assets");
        if (assets == null) return null;
        String filename = "TubeLens-" + tag.substring("android-v".length()) + "-" + ReleaseAsset.ABI + ".apk";
        JSONObject match = null;
        for (int i = 0; i < assets.length(); i++) {
            JSONObject entry = assets.optJSONObject(i);
            if (entry == null || !filename.equals(entry.optString("name", ""))) continue;
            if (match != null || !"uploaded".equals(entry.optString("state", ""))) return null;
            match = new JSONObject();
            match.put("tag", tag);
            for (String key : new String[]{"name", "size", "digest", "browser_download_url"}) match.put(key, entry.opt(key));
        }
        return match;
    }

    private static ReleaseAsset cachedAsset(Preferences prefs) {
        try {
            JSONObject asset = new JSONObject(prefs.text(ASSET_CACHE, ""));
            String tag = asset.optString("tag", "");
            if (!ReleaseVersion.newer(tag, BuildConfig.VERSION_NAME)) return null;
            return ReleaseAsset.parse(tag, asset.optString("name", ""), asset.opt("size"),
                    asset.optString("digest", ""), asset.optString("browser_download_url", ""));
        } catch (JSONException invalid) {
            return null;
        }
    }
}
