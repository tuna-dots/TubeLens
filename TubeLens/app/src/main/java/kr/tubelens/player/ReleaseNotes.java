// SPDX-License-Identifier: GPL-3.0-only
package kr.tubelens.player;

import org.json.JSONArray;
import org.json.JSONObject;

final class ReleaseNotes {
    private static final String MARKER = "<!-- tubelens-notes-v1\n";

    static String extract(String body) {
        String normalized = body.replace("\r\n", "\n");
        int start = normalized.indexOf(MARKER);
        if (start < 0) return "";
        start += MARKER.length();
        int end = normalized.indexOf("\n-->", start);
        return end > start && end - start <= 24000 ? normalized.substring(start, end) : "";
    }

    // Only render short plain-text bullets in the app language. Release Markdown
    // and links are never loaded into the player or interpreted as markup.
    static String localized(String json, String language) {
        try {
            JSONArray rows = new JSONObject(json).optJSONArray(language);
            if (rows == null || rows.length() > 6) return "";
            StringBuilder out = new StringBuilder();
            for (int i = 0; i < rows.length(); i++) {
                if (!(rows.opt(i) instanceof String line)) return "";
                String text = line.trim();
                if (text.isEmpty() || text.length() > 320 || text.matches("(?s).*[\\p{Cc}\\u202a-\\u202e\\u2066-\\u2069].*")) return "";
                if (i != 0) out.append("\n\n");
                out.append("• ").append(text);
            }
            return out.toString();
        } catch (org.json.JSONException invalid) {
            return "";
        }
    }

    static boolean unseen(String tag, String seen, String current, boolean upgraded) {
        if (tag.isEmpty() || tag.equals(seen)) return false;
        if (seen.startsWith("android-v") && ReleaseVersion.newer(seen, current)
                && !ReleaseVersion.newer(tag, seen.substring(9))) return false;
        return ReleaseVersion.newer(tag, current) || (upgraded && tag.equals("android-v" + current));
    }
}
