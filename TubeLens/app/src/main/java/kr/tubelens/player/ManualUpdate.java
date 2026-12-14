// SPDX-License-Identifier: GPL-3.0-only
package kr.tubelens.player;

// This grant belongs to one verified release. Never persist network consent or
// reuse it for a replacement APK, even when the version string is unchanged.
final class ManualUpdate {
    private ReleaseAsset requested;
    private boolean metered;
    private boolean prompt;

    void begin(ReleaseAsset asset, boolean metered) {
        this.metered = metered;
        prompt = true;
        requested = java.util.Objects.requireNonNull(asset);
    }

    boolean matches(ReleaseAsset asset) { return asset != null && asset.equals(requested); }
    boolean active() { return requested != null; }
    boolean allowsMetered() { return active() && metered; }

    void clear() {
        requested = null;
        metered = false;
        prompt = false;
    }

    boolean takePermissionPrompt() {
        if (!active() || !prompt) return false;
        prompt = false;
        return true;
    }
}
