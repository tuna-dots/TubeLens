// SPDX-License-Identifier: GPL-3.0-only
package kr.tubelens.player;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.widget.Toast;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.net.URI;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.concurrent.atomic.AtomicInteger;
import javax.net.ssl.HttpsURLConnection;

final class AutoUpdate {
    static final String OPT_IN = "releaseAuto";
    private static final String SESSION = "releaseInstallSession";
    private static final String NEEDS_CONFIRMATION = "releaseInstallConfirmation";
    private static final String STAGED_FILE = "releaseStagedFile";
    private static final String STAGED_DIGEST = "releaseStagedDigest";
    private static final String TEMP_PREFIX = "community-update-";
    private static final long INSTALL_TIMEOUT = 6 * 60 * 60 * 1000L;
    private static AutoUpdate instance;

    static AutoUpdate get(LensApplication app) {
        if (instance == null) instance = new AutoUpdate(app);
        return instance;
    }

    static boolean supported(Context context) {
        return ReleaseAsset.PACKAGE.equals(context.getPackageName())
                && ReleaseAsset.REPOSITORY.equals(context.getString(R.string.dist_repository))
                && Build.SUPPORTED_ABIS.length > 0 && ReleaseAsset.ABI.equals(Build.SUPPORTED_ABIS[0]);
    }

    private record Download(ReleaseAsset asset, File file) {}
    private final LensApplication app;
    private final PackageManager packages;
    private final PackageInstaller installer;
    private final ConnectivityManager connectivity;
    private final AtomicInteger generation = new AtomicInteger();
    private WeakReference<MainActivity> activity = new WeakReference<>(null);
    private ReleaseAsset asset;
    private Download download;
    private Intent confirmation;
    private boolean busy, failed, cleaning = true, watching, recoverConfirmation;
    private final Runnable tryInstall = this::installWhenIdle;
    private final ConnectivityManager.NetworkCallback networkChanges = new ConnectivityManager.NetworkCallback() {
        @Override public void onCapabilitiesChanged(Network network, NetworkCapabilities caps) {
            app.main.post(AutoUpdate.this::prepare);
        }
    };

    private AutoUpdate(LensApplication app) {
        this.app = app;
        packages = app.getPackageManager();
        installer = packages.getPackageInstaller();
        connectivity = app.getSystemService(ConnectivityManager.class);
        String saved = app.prefs.text(STAGED_FILE, "");
        app.io.execute(() -> {
            File[] files = app.getCacheDir().listFiles((directory, name) ->
                    name.startsWith(TEMP_PREFIX) && name.endsWith(".apk") && !name.equals(saved));
            if (files != null) for (File file : files) file.delete();
            if (supported(app)) {
                for (PackageInstaller.SessionInfo session : installer.getMySessions())
                    if (session.getSessionId() != sessionId() && app.getPackageName().equals(session.getAppPackageName()))
                        abandon(session.getSessionId());
            }
            app.main.post(() -> {
                cleaning = false;
                prepare();
            });
        });
    }

    boolean enabled() { return supported(app) && app.prefs.flag(OPT_IN, false); }

    void started(MainActivity host) {
        activity = new WeakReference<>(host);
        app.main.removeCallbacks(tryInstall);
        int id = sessionId();
        recoverConfirmation = enabled() && app.prefs.flag(NEEDS_CONFIRMATION, false) && confirmation == null;
        if (id >= 0 && (!enabled() || installer.getSessionInfo(id) == null
                || recoverConfirmation)) {
            clearSession(id, true);
            if (recoverConfirmation) app.prefs.putFlag(NEEDS_CONFIRMATION, true);
        }
        watchWifi();
        prepare();
    }

    void stopped() { scheduleInstall(); }

    void setEnabled(boolean enabled) {
        app.prefs.putFlag(OPT_IN, enabled && supported(app));
        if (!enabled) {
            generation.incrementAndGet();
            app.main.removeCallbacks(tryInstall);
            dropDownload();
            clearSession(sessionId(), true);
            recoverConfirmation = false;
        }
        watchWifi();
        failed = false;
        app.changed();
    }

    void discovered(ReleaseAsset next, boolean retry) {
        if (!enabled()) return;
        if (!java.util.Objects.equals(asset, next)) {
            generation.incrementAndGet();
            String stagedDigest = app.prefs.text(STAGED_DIGEST, "");
            if (asset != null || !stagedDigest.isEmpty() && (next == null || !stagedDigest.equals(next.digest()))) {
                dropDownload();
                clearSession(sessionId(), true);
                recoverConfirmation = false;
            }
            failed = false;
            asset = next;
        } else if (retry) failed = false;
        if (next == null && sessionId() < 0 && !app.prefs.text(STAGED_FILE, "").isEmpty()) dropDownload();
        prepare();
        app.changed();
    }

    private void watchWifi() {
        if (enabled() && !watching) {
            connectivity.registerDefaultNetworkCallback(networkChanges);
            watching = true;
        } else if (!enabled() && watching) {
            connectivity.unregisterNetworkCallback(networkChanges);
            watching = false;
        }
    }

    private Network wifi() {
        Network network = connectivity.getActiveNetwork();
        return network != null && usableWifi(network) ? network : null;
    }

    private boolean usableWifi(Network network) {
        NetworkCapabilities caps = connectivity.getNetworkCapabilities(network);
        return network.equals(connectivity.getActiveNetwork()) && caps != null
                && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                && !caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
                && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
                && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }

    private void prepare() {
        if (cleaning || !enabled() || asset == null || busy || failed || download != null || sessionId() >= 0) return;
        File staged = stagedFile(asset);
        Network network = wifi();
        if (network == null && staged == null) return;
        ReleaseAsset release = asset;
        int token = generation.get();
        busy = true;
        app.io.execute(() -> {
            File file = staged;
            Download verified = null;
            try {
                if (file == null) {
                    file = File.createTempFile(TEMP_PREFIX, ".apk", app.getCacheDir());
                    fetch(network, release, token, file);
                } else verifyFile(release, file);
                verifyApk(release, file);
                verified = new Download(release, file);
            } catch (Exception invalid) {
                if (file != null) file.delete();
            }
            Download result = verified;
            app.main.post(() -> {
                busy = false;
                if (generation.get() == token && enabled()) {
                    download = result;
                    failed = result == null && (staged != null || network != null && usableWifi(network));
                    if (result != null)
                        app.prefs.store.edit().putString(STAGED_FILE, result.file().getName())
                                .putString(STAGED_DIGEST, result.asset().digest()).apply();
                    scheduleInstall();
                    if (result == null && !failed) prepare();
                } else {
                    if (result != null) result.file().delete();
                    prepare();
                }
                app.changed();
            });
        });
        app.changed();
    }

    private File stagedFile(ReleaseAsset release) {
        String name = app.prefs.text(STAGED_FILE, "");
        if (!name.matches("community-update-[0-9]+\\.apk") || !release.digest().equals(app.prefs.text(STAGED_DIGEST, ""))) return null;
        File file = new File(app.getCacheDir(), name);
        return file.isFile() ? file : null;
    }

    private static void verifyFile(ReleaseAsset release, File file) throws Exception {
        if (file.length() != release.size()) throw new IOException();
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new java.io.FileInputStream(file)) {
            byte[] buffer = new byte[128 * 1024];
            for (int count; (count = in.read(buffer)) != -1; ) digest.update(buffer, 0, count);
        }
        if (!MessageDigest.isEqual(digest.digest(), hash(release.digest()))) throw new IOException();
    }

    private void fetch(Network network, ReleaseAsset release, int token, File file) throws Exception {
        URI url = release.url();
        for (int redirects = 0; redirects <= 3; redirects++) {
            checkDownload(network, token);
            HttpsURLConnection connection = (HttpsURLConnection) network.openConnection(url.toURL());
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(10_000);
            connection.setReadTimeout(20_000);
            connection.setUseCaches(false);
            connection.setRequestProperty("Accept-Encoding", "identity");
            try {
                int status = connection.getResponseCode();
                if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                    String redirect = connection.getHeaderField("Location");
                    if (redirect == null) throw new IOException();
                    url = URI.create(redirect);
                    if (!ReleaseAsset.cdn(url)) throw new IOException();
                    continue;
                }
                if (status != 200) throw new IOException();
                long declared = connection.getContentLengthLong();
                if (declared >= 0 && declared != release.size()) throw new IOException();
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                long size = 0;
                try (InputStream in = connection.getInputStream(); OutputStream out = new FileOutputStream(file)) {
                    byte[] buffer = new byte[128 * 1024];
                    for (int length; (length = in.read(buffer)) != -1; ) {
                        checkDownload(network, token);
                        size += length;
                        if (size > release.size()) throw new IOException();
                        digest.update(buffer, 0, length);
                        out.write(buffer, 0, length);
                    }
                }
                if (size != release.size() || !MessageDigest.isEqual(digest.digest(), hash(release.digest())))
                    throw new IOException();
                return;
            } finally {
                connection.disconnect();
            }
        }
        throw new IOException();
    }

    private void checkDownload(Network network, int token) throws IOException {
        if (generation.get() != token || !enabled() || !usableWifi(network)) throw new IOException();
    }

    private static byte[] hash(String digest) {
        byte[] bytes = new byte[32];
        for (int i = 0; i < bytes.length; i++) bytes[i] = (byte) Integer.parseInt(digest.substring(7 + 2*i, 9 + 2*i), 16);
        return bytes;
    }

    private void verifyApk(ReleaseAsset release, File file) throws PackageManager.NameNotFoundException, IOException {
        int flags = PackageManager.GET_SIGNING_CERTIFICATES;
        PackageInfo current = packages.getPackageInfo(app.getPackageName(), flags);
        PackageInfo update = packages.getPackageArchiveInfo(file.getAbsolutePath(), flags);
        if (update == null || !current.packageName.equals(update.packageName)
                || !release.version().equals(update.versionName)
                || !ReleaseVersion.newer(release.tag(), current.versionName)
                || update.getLongVersionCode() <= current.getLongVersionCode()
                || update.signingInfo == null || current.signingInfo == null) throw new IOException();
        Signature[] installed = current.signingInfo.getApkContentsSigners();
        Signature[] incoming = update.signingInfo.getApkContentsSigners();
        if (installed == null || incoming == null || installed.length == 0 || installed.length != incoming.length
                || !new HashSet<>(Arrays.asList(installed)).equals(new HashSet<>(Arrays.asList(incoming)))) throw new IOException();
    }

    private void scheduleInstall() {
        app.main.removeCallbacks(tryInstall);
        MainActivity host = activity.get();
        if (host != null && !host.visible && download != null && !busy && !failed && enabled())
            app.main.postDelayed(tryInstall, 1200);
    }

    private boolean idle() {
        MainActivity host = activity.get();
        return host != null && !host.visible && host.updatePlaybackIdle();
    }

    private void installWhenIdle() {
        if (recoverConfirmation || !idle()) return;
        stageInstall(false);
    }

    private void stageInstall(boolean explicit) {
        if (download == null || busy || failed || !enabled() || !packages.canRequestPackageInstalls() || sessionId() >= 0) return;
        Download ready = download;
        int token = generation.get();
        busy = true;
        app.io.execute(() -> {
            int id = -1;
            try {
                verifyApk(ready.asset(), ready.file());
                PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                params.setAppPackageName(app.getPackageName());
                params.setSize(ready.asset().size());
                if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(explicit
                        ? PackageInstaller.SessionParams.USER_ACTION_REQUIRED : PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
                id = installer.createSession(params);
                try (PackageInstaller.Session session = installer.openSession(id);
                     OutputStream out = session.openWrite("base.apk", 0, ready.asset().size())) {
                    if (ready.file().length() != ready.asset().size()) throw new IOException();
                    try (InputStream in = new java.io.FileInputStream(ready.file())) {
                        byte[] buffer = new byte[128 * 1024];
                        for (int length; (length = in.read(buffer)) != -1; ) {
                            if (generation.get() != token) throw new IOException();
                            out.write(buffer, 0, length);
                        }
                    }
                    session.fsync(out);
                }
            } catch (Exception e) {
                abandon(id);
                id = -1;
            }
            int prepared = id;
            app.main.post(() -> commit(prepared, token, explicit));
        });
    }

    private void commit(int id, int token, boolean explicit) {
        busy = false;
        MainActivity host = activity.get();
        boolean canProceed = explicit ? host != null && host.visible && host.updatePlaybackIdle() : idle();
        if (!enabled() || generation.get() != token || !canProceed || !packages.canRequestPackageInstalls()) {
            abandon(id);
            prepare();
            scheduleInstall();
        } else if (id < 0) {
            failed = true;
            dropDownload();
        } else {
            try {
                if (!app.prefs.store.edit().putInt(SESSION, id).commit()) throw new IOException();
                PendingIntent callback = PendingIntent.getBroadcast(app, id, statusIntent(id), statusFlags());
                boolean isWaitingForConstraints = false;
                if (Build.VERSION.SDK_INT >= 34 && !explicit) {
                    PackageInstaller.InstallConstraints constraints = new PackageInstaller.InstallConstraints.Builder()
                            .setAppNotInteractingRequired().build();
                    try {
                        installer.commitSessionAfterInstallConstraintsAreMet(id, callback.getIntentSender(), constraints, INSTALL_TIMEOUT);
                        isWaitingForConstraints = true;
                    } catch (SecurityException installerOfRecordRequired) {
                        // Older Android releases only grant this constraints API to the installer of record.
                        // The normal self-update session still follows Android's own authorization rules.
                        if (!idle()) throw installerOfRecordRequired;
                    }
                }
                if (!isWaitingForConstraints) {
                    try (PackageInstaller.Session session = installer.openSession(id)) { session.commit(callback.getIntentSender()); }
                }
            } catch (Exception e) {
                failed = true;
                dropDownload();
                clearSession(id, true);
            }
        }
        app.changed();
    }

    private int sessionId() { return app.prefs.number(SESSION, -1); }

    private Intent statusIntent(int id) {
        return new Intent(app, UpdateInstallReceiver.class).setData(Uri.parse("tubelens-install:" + id));
    }

    private static int statusFlags() { return Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0; }

    private void clearSession(int id, boolean cancel) {
        if (cancel) abandon(id);
        if (id >= 0) {
            PendingIntent callback = PendingIntent.getBroadcast(app, id, statusIntent(id), statusFlags() | PendingIntent.FLAG_NO_CREATE);
            if (callback != null) callback.cancel();
        }
        app.prefs.store.edit().remove(SESSION).remove(NEEDS_CONFIRMATION).apply();
        confirmation = null;
    }

    private void abandon(int id) {
        if (id < 0) return;
        try { installer.abandonSession(id); }
        catch (RuntimeException ignored) { /* The session may have already finished. */ }
    }

    private void dropDownload() {
        if (download != null) download.file().delete();
        else {
            String name = app.prefs.text(STAGED_FILE, "");
            if (name.matches("community-update-[0-9]+\\.apk")) new File(app.getCacheDir(), name).delete();
        }
        download = null;
        app.prefs.store.edit().remove(STAGED_FILE).remove(STAGED_DIGEST).apply();
    }

    @SuppressWarnings("deprecation")
    void installerResult(Intent result) {
        int id = sessionId();
        if (id < 0 || result.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, id) != id
                || !("tubelens-install:" + id).equals(result.getDataString())) return;
        int status = result.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (enabled() && status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            confirmation = Build.VERSION.SDK_INT >= 33 ? result.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class)
                    : result.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirmation != null) {
                app.prefs.putFlag(NEEDS_CONFIRMATION, true);
                if (recoverConfirmation) {
                    recoverConfirmation = false;
                    MainActivity host = activity.get();
                    if (host != null && host.visible && host.updatePlaybackIdle()) act(host);
                }
            }
            else {
                failed = true;
                clearSession(id, true);
            }
        } else if (enabled() && Build.VERSION.SDK_INT >= 34 && status == PackageInstaller.STATUS_FAILURE_TIMEOUT) {
            clearSession(id, true);
            scheduleInstall();
        } else {
            failed = status != PackageInstaller.STATUS_SUCCESS;
            clearSession(id, failed);
            dropDownload();
        }
        app.changed();
    }

    int statusText() {
        if (!enabled()) return 0;
        if (failed || asset == null && ReleaseVersion.newer(app.prefs.text("releaseTag", ""), BuildConfig.VERSION_NAME))
            return R.string.dist_auto_failed;
        if (actionText() != 0 || asset == null) return 0;
        if (download != null || sessionId() >= 0 || busy) return R.string.dist_auto_wait;
        return R.string.dist_auto_wifi;
    }

    int actionText() {
        if (!enabled() || failed) return 0;
        if (confirmation != null) return R.string.dist_auto_confirm;
        if (download != null && !packages.canRequestPackageInstalls()) return R.string.dist_auto_permission;
        if (download != null && recoverConfirmation && !busy && sessionId() < 0) return R.string.dist_auto_confirm;
        return 0;
    }

    void act(MainActivity host) {
        if (actionText() == 0) return;
        try {
            if (!packages.canRequestPackageInstalls()) {
                host.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + app.getPackageName())));
            } else if (host.updatePlaybackIdle()) {
                if (confirmation != null) host.startActivity(confirmation);
                else if (recoverConfirmation) stageInstall(true);
            } else {
                Toast.makeText(host, R.string.dist_auto_wait, Toast.LENGTH_LONG).show();
            }
        } catch (RuntimeException unavailable) {
            Toast.makeText(host, R.string.dist_auto_failed, Toast.LENGTH_LONG).show();
        }
    }
}
