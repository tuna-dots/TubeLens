package kr.tubelens.player;

import android.app.ActivityManager;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InterruptedIOException;
import java.net.CookieHandler;
import java.net.Proxy;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Locale;
import java.util.Set;
import java.util.function.BooleanSupplier;
import java.util.function.IntConsumer;
import javax.net.ssl.HttpsURLConnection;

final class LocalModels {
    static final record Model(String id, String name, long bytes, String sha256, String url) {}

    static final Model SMALL = new Model("qwen06", "Qwen3 0.6B", 343_490_560L,
        "bf1aba9ce8d963124407353c6aa4cbf72eba78db21ae133de983eac672ce83e0",
        "https://huggingface.co/litert-community/Qwen3-0.6B/resolve/8d42ab5f1db14cad987fac57aeb17d070f9e180d/"
            + "Qwen3-0.6B_dynamic_wi4b32_afp32.litertlm");
    static final Model LARGE = new Model("qwen17", "Qwen3 1.7B", 977_184_032L,
        "2a72330b504a6596d53a2c00923c57173b10f1b83e6a541213ffec08d1fc5de8",
        "https://huggingface.co/litert-community/Qwen3-1.7B/resolve/3e71fdc616e563401dead2e0992fbf39c79390f6/"
            + "Qwen3-1.7B_dynamic_wi4b32_afp32.litertlm");

    private static final String SELECTED = "localModel";
    private static final Set<String> DOWNLOAD_HOSTS = Set.of(
        "huggingface.co", "cas-bridge.xethub.hf.co", "cas-bridge.xethub-eu.hf.co",
        "cdn-lfs.huggingface.co", "cdn-lfs.hf.co", "cdn-lfs-us-1.hf.co", "cdn-lfs-eu-1.hf.co",
        "us.aws.cdn.hf.co", "us.gcp.cdn.hf.co");
    private static final Object DOWNLOAD_LOCK = new Object();
    private final LensApplication app;

    LocalModels(LensApplication app) {
        this.app = app;
    }

    File file(Model model) {
        return new File(app.getFilesDir(), model.id() + ".litertlm");
    }

    boolean installed(Model model) {
        File file = file(model);
        return file.isFile() && file.length() == model.bytes();
    }

    Model selected() {
        String id = app.prefs.text(SELECTED, "");
        if (SMALL.id().equals(id) && installed(SMALL)) return SMALL;
        if (LARGE.id().equals(id) && installed(LARGE)) return LARGE;
        return null;
    }

    void select(Model model) {
        app.prefs.putText(SELECTED, model==null?"":model.id());
    }

    boolean supported(Model model) {
        if (model == SMALL) return true;
        ActivityManager manager = app.getSystemService(ActivityManager.class);
        if (manager == null || manager.isLowRamDevice()) return false;
        ActivityManager.MemoryInfo info = new ActivityManager.MemoryInfo();
        manager.getMemoryInfo(info);
        return model == LARGE && info.totalMem >= (5L << 30);
    }

    Model recommended() {
        ActivityManager manager = app.getSystemService(ActivityManager.class);
        if (manager == null || manager.isLowRamDevice()) return SMALL;
        ActivityManager.MemoryInfo memory = new ActivityManager.MemoryInfo();
        manager.getMemoryInfo(memory);
        // Android reports usable physical RAM, which can be below the advertised capacity.
        return memory.totalMem >= (7L << 30) && (installed(LARGE) ||
            app.getFilesDir().getUsableSpace() >= LARGE.bytes()+(256L << 20)) ? LARGE : SMALL;
    }

    void download(Model model, IntConsumer percent, BooleanSupplier cancelled) throws IOException {
        if (!SMALL.equals(model) && !LARGE.equals(model)) throw new IOException("Unknown local model");
        synchronized (DOWNLOAD_LOCK) {
            checkCancelled(cancelled);
            File target = file(model);
            File staging = stagingFile(model);
            // A process stopped during a download may have left either staging file behind.
            Files.deleteIfExists(stagingFile(SMALL).toPath());
            Files.deleteIfExists(stagingFile(LARGE).toPath());
            if (installed(model)) {
                percent.accept(100);
                return;
            }
            if (target.getParentFile().getUsableSpace() < model.bytes()) {
                throw new IOException("Insufficient storage for local model");
            }
            try {
                percent.accept(0);
                fetch(model, staging, percent, cancelled);
                checkCancelled(cancelled);
                Files.move(staging.toPath(), target.toPath(),
                    StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (IOException | RuntimeException failure) {
                try {
                    Files.deleteIfExists(staging.toPath());
                } catch (IOException cleanup) {
                    failure.addSuppressed(cleanup);
                }
                throw failure;
            }
            percent.accept(100);
        }
    }

    private File stagingFile(Model model) {
        File target = file(model);
        return new File(target.getParentFile(), target.getName() + ".part");
    }

    private static void fetch(Model model, File staging, IntConsumer percent,
                              BooleanSupplier cancelled) throws IOException {
        URI uri = URI.create(model.url());
        for (int redirects = 0; redirects <= 5; redirects++) {
            checkCancelled(cancelled);
            HttpsURLConnection request = open(uri);
            try {
                int status;
                try {
                    status = request.getResponseCode();
                } catch (IOException failure) {
                    // The signed CDN URL can appear in platform exceptions.
                    throw new IOException("Could not connect to the model download server");
                }
                if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                    String location = request.getHeaderField("Location");
                    if (location == null) throw new IOException("Missing model download redirect");
                    try {
                        uri = uri.resolve(location);
                    } catch (IllegalArgumentException malformed) {
                        throw new IOException("Invalid model download redirect");
                    }
                    continue;
                }
                if (status != 200) throw new IOException("Model download returned HTTP " + status);
                long declaredBytes = request.getContentLengthLong();
                if (declaredBytes >= 0 && declaredBytes != model.bytes()) {
                    throw new IOException("Unexpected model download size");
                }
                try (InputStream input = request.getInputStream()) {
                    copyVerified(input, model, staging, percent, cancelled);
                } catch (ModelVerificationException | DownloadCancelled failure) {
                    throw failure;
                } catch (IOException failure) {
                    throw new IOException("Could not read or save the local model");
                }
                return;
            } finally {
                request.disconnect();
            }
        }
        throw new IOException("Too many model download redirects");
    }

    private static HttpsURLConnection open(URI uri) throws IOException {
        String host = uri.getHost();
        int port = uri.getPort();
        if (!"https".equalsIgnoreCase(uri.getScheme()) || host == null || uri.getRawUserInfo() != null
                || (port != -1 && port != 443) || uri.getRawFragment() != null
                || !DOWNLOAD_HOSTS.contains(host.toLowerCase(Locale.ROOT))) {
            throw new IOException("Untrusted model download address");
        }
        // WebView/Gecko cookies and app credentials are separate from java.net. Refuse
        // a process-wide cookie handler so these requests also stay clear of its cookies.
        if (CookieHandler.getDefault() != null) throw new IOException("Anonymous model download unavailable");
        HttpsURLConnection request;
        try {
            request = (HttpsURLConnection) uri.toURL().openConnection(Proxy.NO_PROXY);
        } catch (IOException failure) {
            throw new IOException("Could not open the model download connection");
        }
        request.setConnectTimeout(15_000);
        request.setReadTimeout(20_000);
        request.setInstanceFollowRedirects(false);
        request.setUseCaches(false);
        request.setRequestProperty("Accept-Encoding", "identity");
        return request;
    }

    private static void copyVerified(InputStream input, Model model, File staging, IntConsumer percent,
                                     BooleanSupplier cancelled) throws IOException {
        MessageDigest digest;
        try {
            digest = MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException unsupported) {
            throw new IllegalStateException(unsupported);
        }
        long written = 0;
        int reported = 0;
        byte[] buffer = new byte[128 * 1024];
        try (FileOutputStream output = new FileOutputStream(staging)) {
            for (;;) {
                checkCancelled(cancelled);
                int size = input.read(buffer);
                checkCancelled(cancelled);
                if (size == -1) break;
                written += size;
                if (written > model.bytes()) throw new ModelVerificationException("Unexpected model download size");
                digest.update(buffer, 0, size);
                output.write(buffer, 0, size);
                int value = (int) Math.min(99, written * 100 / model.bytes());
                if (value > reported) {
                    reported = value;
                    percent.accept(value);
                }
            }
            if (written != model.bytes()) throw new ModelVerificationException("Incomplete local model");
            if (!MessageDigest.isEqual(digest.digest(), decodeHash(model.sha256()))) {
                throw new ModelVerificationException("Local model SHA-256 mismatch");
            }
            output.getFD().sync();
        }
    }

    private static byte[] decodeHash(String hash) {
        byte[] bytes = new byte[hash.length() / 2];
        for (int i = 0; i < bytes.length; i++) {
            bytes[i] = (byte) Integer.parseInt(hash.substring(2 * i, 2 * i + 2), 16);
        }
        return bytes;
    }

    private static void checkCancelled(BooleanSupplier cancelled) throws DownloadCancelled {
        if (cancelled.getAsBoolean() || Thread.currentThread().isInterrupted()) {
            throw new DownloadCancelled();
        }
    }

    private static final class DownloadCancelled extends InterruptedIOException {
        DownloadCancelled() {
            super("Model download cancelled");
        }
    }

    private static final class ModelVerificationException extends IOException {
        ModelVerificationException(String message) {
            super(message);
        }
    }
}
