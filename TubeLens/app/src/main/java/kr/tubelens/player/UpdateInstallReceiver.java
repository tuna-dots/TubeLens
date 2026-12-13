// SPDX-License-Identifier: GPL-3.0-only
package kr.tubelens.player;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public final class UpdateInstallReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent result) {
        AutoUpdate.get((LensApplication) context.getApplicationContext()).installerResult(result);
    }
}
