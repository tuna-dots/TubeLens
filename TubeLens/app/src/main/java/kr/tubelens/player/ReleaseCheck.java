// SPDX-License-Identifier: GPL-3.0-only
package kr.tubelens.player;

import android.view.View;
import android.widget.*;
import java.io.IOException;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;
import org.json.*;

final class ReleaseCheck {
    private static final AtomicBoolean running = new AtomicBoolean();
    private static final String ASSET_CACHE = "releaseAsset";
    private static String source(MainActivity host) { return host.getString(R.string.dist_repository); }

    static void daily(MainActivity host) {
        Preferences prefs = host.app.prefs;
        AutoUpdate update = AutoUpdate.supported(host) ? AutoUpdate.get(host.app) : null;
        if (update != null) update.started(host);
        if (source(host).isEmpty() || !(prefs.flag("releaseDaily", false) || (update != null && update.enabled()))) return;
        long delta = System.currentTimeMillis() - prefs.store.getLong("releaseLast", 0);
        if (delta >= 0 && delta < 86_400_000L) {
            if (update != null) update.discovered(cachedAsset(prefs), false);
            return;
        }
        check(host, tag -> {
            if (tag != null && !tag.isEmpty() && prefs.flag("releaseDaily", false))
                Toast.makeText(host, host.getString(R.string.dist_available) + " · " + tag, Toast.LENGTH_LONG).show();
        });
    }

    static void stopped(MainActivity host) {
        if (AutoUpdate.supported(host)) AutoUpdate.get(host.app).stopped();
    }

    static void controls(AppSettings d, LinearLayout parent) {
        boolean enabled = !source(d.host).isEmpty();
        TextView status = d.label(parent, enabled ? "" : d.text(R.string.dist_notready), 14, d.muted);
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
        daily.setText(d.text(R.string.dist_daily));
        daily.setTextColor(d.muted);
        daily.setEnabled(enabled);
        daily.setChecked(enabled && d.prefs.flag("releaseDaily", false));
        daily.setOnCheckedChangeListener((view, value) -> d.prefs.putFlag("releaseDaily", value));
        parent.addView(daily);

        if (!AutoUpdate.supported(d.host)) return;
        AutoUpdate automatic = AutoUpdate.get(d.host.app);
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
        if (repo.isEmpty() || !running.compareAndSet(false, true)) { done.accept(null); return; }
        Preferences prefs = host.app.prefs;
        prefs.store.edit().putLong("releaseLast", System.currentTimeMillis()).apply();
        host.app.io.execute(() -> {
            String result = null;
            try {
                Release release = query(repo);
                prefs.store.edit().putString("releaseTag", release.tag())
                        .putString(ASSET_CACHE, release.json() == null ? "" : release.json().toString()).apply();
                result = release.tag();
            } catch (Exception ignored) { }
            finally { running.set(false); }
            String tag = result;
            host.runOnUiThread(() -> {
                if (AutoUpdate.supported(host) && tag != null)
                    AutoUpdate.get(host.app).discovered(cachedAsset(prefs), true);
                if (!host.isFinishing() && !host.isDestroyed()) done.accept(tag);
            });
        });
    }

    private record Release(String tag, JSONObject json) {}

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
            for (int i = 0; i < list.length(); i++) {
                JSONObject release = list.getJSONObject(i);
                String candidate = release.optString("tag_name", "");
                if (Boolean.FALSE.equals(release.opt("draft")) && Boolean.FALSE.equals(release.opt("prerelease"))
                        && ReleaseVersion.newer(candidate, best)) {
                    found = release;
                    tag = candidate;
                    best = tag.substring("android-v".length());
                }
            }
            return new Release(tag, ReleaseAsset.REPOSITORY.equals(repo) ? assetJson(found, tag) : null);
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
