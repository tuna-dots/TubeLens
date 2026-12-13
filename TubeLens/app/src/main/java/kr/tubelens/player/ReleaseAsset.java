// SPDX-License-Identifier: GPL-3.0-only
package kr.tubelens.player;

import java.net.URI;

record ReleaseAsset(String tag, long size, String digest, URI url) {
    static final String REPOSITORY = "tuna-dots/TubeLens";
    static final String PACKAGE = "kr.tubelens.community";
    static final String ABI = "arm64-v8a";
    static final long MAX_BYTES = 512L * 1024 * 1024;
    private static final String TAG = "android-v(0|[1-9][0-9]{0,5})\\.(0|[1-9][0-9]{0,5})\\.(0|[1-9][0-9]{0,5})";

    static ReleaseAsset parse(String tag, String name, Object size, String digest, String download) {
        if (!tag.matches(TAG)) return null;
        String expectedName = "TubeLens-" + tag.substring("android-v".length()) + "-" + ABI + ".apk";
        String expectedUrl = "https://github.com/" + REPOSITORY + "/releases/download/" + tag + "/" + expectedName;
        if (!expectedName.equals(name) || !expectedUrl.equals(download)
                || !(size instanceof Long || size instanceof Integer)
                || !digest.matches("sha256:[a-f0-9]{64}")) return null;
        long bytes = ((Number) size).longValue();
        return bytes > 0 && bytes <= MAX_BYTES ? new ReleaseAsset(tag, bytes, digest, URI.create(expectedUrl)) : null;
    }

    String version() { return tag.substring("android-v".length()); }

    static boolean cdn(URI url) {
        return "https".equals(url.getScheme())
                && ("release-assets.githubusercontent.com".equals(url.getRawAuthority())
                    || "objects.githubusercontent.com".equals(url.getRawAuthority()))
                && url.getRawFragment() == null
                && (url.getRawPath().startsWith("/github-production-release-asset/")
                    || url.getRawPath().startsWith("/github-production-release-asset-2e65be/"));
    }
}
