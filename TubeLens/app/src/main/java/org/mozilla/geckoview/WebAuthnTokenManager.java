/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.geckoview;

// TubeLens community 2026-12-13. Retain the Gecko JNI ABI and Android 14+
// Credential Manager. Never substitute an app identity for a web origin.
import android.os.Build;
import java.nio.ByteBuffer;
import org.mozilla.gecko.WebAuthnCredentialManager;
import org.mozilla.gecko.annotation.WrapForJNI;
import org.mozilla.gecko.util.GeckoBundle;
import org.mozilla.gecko.util.ThreadUtils;
import org.mozilla.gecko.util.WebAuthnUtils;

class WebAuthnTokenManager {
  private static WebAuthnUtils.Exception unavailable() {
    return new WebAuthnUtils.Exception("NOT_SUPPORTED_ERR");
  }

  private static void run(final GeckoResult<?> result, final Runnable action) {
    ThreadUtils.runOnUiThread(() -> {
      try {
        action.run();
      } catch (final RuntimeException error) {
        result.completeExceptionally(unavailable());
      }
    });
  }

  @WrapForJNI(calledFrom = "gecko")
  private static GeckoResult<WebAuthnUtils.MakeCredentialResponse> webAuthnMakeCredential(
      final GeckoBundle credentialBundle,
      final ByteBuffer userId,
      final ByteBuffer challenge,
      final Object[] idList,
      final ByteBuffer transportList,
      final GeckoBundle authenticatorSelection,
      final GeckoBundle extensions,
      final int[] algs,
      final ByteBuffer clientDataHash,
      final String requestJSON) {
    if (Build.VERSION.SDK_INT < 34) return GeckoResult.fromException(unavailable());
    final byte[] hash = new byte[clientDataHash.remaining()];
    clientDataHash.get(hash);
    final GeckoResult<WebAuthnUtils.MakeCredentialResponse> result = new GeckoResult<>();
    run(result, () -> WebAuthnCredentialManager.makeCredential(
        credentialBundle.getString("origin"), hash, requestJSON)
        .accept(result::complete, result::completeExceptionally));
    return result;
  }

  @WrapForJNI(calledFrom = "gecko")
  private static GeckoResult<WebAuthnUtils.GetAssertionResponse> webAuthnGetAssertion(
      final ByteBuffer challenge,
      final Object[] idList,
      final ByteBuffer transportList,
      final GeckoBundle assertionBundle,
      final GeckoBundle extensions,
      final ByteBuffer clientDataHash,
      final String requestJSON) {
    if (Build.VERSION.SDK_INT < 34) return GeckoResult.fromException(unavailable());
    final byte[] hash = new byte[clientDataHash.remaining()];
    clientDataHash.get(hash);
    final GeckoResult<WebAuthnUtils.GetAssertionResponse> result = new GeckoResult<>();
    run(result, () -> Platform.assertion(assertionBundle.getString("origin"), hash, requestJSON, result));
    return result;
  }

  // Keep references to API 34 framework types out of the JNI entry class.
  @androidx.annotation.RequiresApi(34)
  private static class Platform {
    static void assertion(final String origin, final byte[] hash, final String json,
        final GeckoResult<WebAuthnUtils.GetAssertionResponse> result) {
      WebAuthnCredentialManager.prepareGetAssertion(origin, hash, json).accept(handle -> {
        if (handle == null) {
          result.completeExceptionally(unavailable());
          return;
        }
        run(result, () -> WebAuthnCredentialManager.getAssertion(handle)
            .accept(result::complete, result::completeExceptionally));
      }, result::completeExceptionally);
    }
  }

  @WrapForJNI(calledFrom = "gecko")
  private static GeckoResult<Boolean> webAuthnIsUserVerifyingPlatformAuthenticatorAvailable() {
    // Device support alone does not prove a provider accepts this browser.
    return GeckoResult.fromValue(false);
  }
}
