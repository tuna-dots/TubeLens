// SPDX-License-Identifier: GPL-3.0-only
package org.mozilla.geckoview;

import org.mozilla.gecko.util.GeckoBundle;

/**
 * Small adapter for the pinned GeckoView build. GeckoRuntime.setDefaultPrefs
 * is package-private, so keep this scoped to one runtime-only integer.
 * Do not create another cookie jar or change any isolation settings.
 */
public final class PlaylistProcessLimit {
    private PlaylistProcessLimit() {}
    public static void overlap(GeckoRuntime runtime,boolean enabled){
        GeckoBundle values=new GeckoBundle(1);
        values.putInt("dom.ipc.processCount.webIsolated",enabled?2:1);
        runtime.setDefaultPrefs(values);
    }
}
