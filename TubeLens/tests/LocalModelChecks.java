package kr.tubelens.player;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.lang.reflect.InvocationTargetException;
import java.net.CookieHandler;
import java.net.Proxy;
import java.net.URI;
import java.net.URL;
import java.net.URLConnection;
import java.net.URLStreamHandler;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.cert.Certificate;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.function.BooleanSupplier;
import java.util.function.IntConsumer;
import javax.net.ssl.HttpsURLConnection;

final class LocalModelChecks {
    public static void main(String[] args) throws Exception {
        verifyBytesAndHash();
        rejectInterruptedDownloads();
    }

    private static void verifyBytesAndHash() throws Exception {
        byte[] contents = "fixture model".getBytes(StandardCharsets.UTF_8);
        String hash = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(contents));
        var model = new LocalModels.Model("fixture", "Fixture", contents.length, hash,
            "https://huggingface.co/fixture");
        var copy = LocalModels.class.getDeclaredMethod("copyVerified", InputStream.class,
            LocalModels.Model.class, java.io.File.class, IntConsumer.class, BooleanSupplier.class);
        copy.setAccessible(true);
        Path staging = Path.of("test-model.part");
        List<Integer> progress = new ArrayList<>();
        copy.invoke(null, new ByteArrayInputStream(contents), model, staging.toFile(),
            (IntConsumer) progress::add, (BooleanSupplier) () -> false);
        assert MessageDigest.isEqual(contents, Files.readAllBytes(staging));
        assert progress.equals(List.of(99)) : progress;

        byte[] corrupted = contents.clone();
        corrupted[0] ^= 1;
        var fixtures = List.of(corrupted, new byte[contents.length - 1], new byte[contents.length + 1]);
        var errors = List.of("SHA-256 mismatch", "Incomplete local model", "Unexpected model download size");
        for (int i = 0; i < fixtures.size(); i++) {
            try {
                copy.invoke(null, new ByteArrayInputStream(fixtures.get(i)), model, staging.toFile(),
                    (IntConsumer) value -> { assert value < 100; }, (BooleanSupplier) () -> false);
                throw new AssertionError("Invalid model passed verification");
            } catch (InvocationTargetException failure) {
                assert failure.getCause() instanceof IOException;
                assert failure.getCause().getMessage().contains(errors.get(i)) : failure.getCause();
            }
        }
    }

    private static void rejectInterruptedDownloads() throws Exception {
        LensApplication app = new LensApplication();
        var models = new LocalModels(app);
        var small = LocalModels.SMALL;
        for (var model : List.of(small, LocalModels.LARGE)) {
            URI uri = URI.create(model.url());
            assert "https".equals(uri.getScheme()) && "huggingface.co".equals(uri.getHost());
            assert uri.getPath().matches("/[^/]+/[^/]+/resolve/[0-9a-f]{40}/[^/]+\\.litertlm");
            assert model.bytes() > 0 && model.sha256().matches("[0-9a-f]{64}");
        }
        Files.createDirectory(app.getFilesDir().toPath());
        Path target = models.file(small).toPath();
        Path staging = target.resolveSibling(target.getFileName() + ".part");
        Path leftover = staging.resolveSibling(models.file(LocalModels.LARGE).getName() + ".part");
        Files.writeString(leftover, "earlier interrupted download");

        List<URL> opened = new ArrayList<>();
        int[] runs = {0};
        CookieHandler.setDefault(null);
        URL.setURLStreamHandlerFactory(protocol -> "https".equals(protocol) ? new URLStreamHandler() {
            @Override protected URLConnection openConnection(URL url) {
                throw new AssertionError("Model download did not explicitly bypass proxies");
            }

            @Override protected URLConnection openConnection(URL url, Proxy proxy) {
                assert proxy == Proxy.NO_PROXY;
                opened.add(url);
                return new HttpsURLConnection(url) {
                    @Override public int getResponseCode() {
                        assert !getInstanceFollowRedirects();
                        assert getRequestProperty("Authorization") == null;
                        assert getRequestProperty("Cookie") == null;
                        return runs[0] == 0 ? 302 : 200;
                    }
                    @Override public String getHeaderField(String name) {
                        assert name.equals("Location");
                        return "https://untrusted.invalid/model";
                    }
                    @Override public InputStream getInputStream() {
                        return new ByteArrayInputStream(new byte[] {1, 2, 3});
                    }
                    @Override public long getContentLengthLong() { return -1; }
                    @Override public void connect() {}
                    @Override public void disconnect() {}
                    @Override public boolean usingProxy() { return false; }
                    @Override public String getCipherSuite() { return "fixture"; }
                    @Override public Certificate[] getLocalCertificates() { return null; }
                    @Override public Certificate[] getServerCertificates() { return null; }
                };
            }
        } : null);
        List<String> failures = List.of("Untrusted model download address", "Incomplete local model",
            "Model download cancelled");
        for (String error : failures) {
            List<Integer> progress = new ArrayList<>();
            try {
                models.download(small, progress::add, () -> runs[0] == 2 && !progress.isEmpty());
                throw new AssertionError("Invalid download completed");
            } catch (IOException failure) {
                assert error.equals(failure.getMessage()) : failure;
            }
            assert progress.equals(List.of(0)) : progress;
            assert !models.installed(small) && Files.notExists(target);
            assert Files.notExists(staging) && Files.notExists(leftover);
            runs[0]++;
        }
        assert opened.size() == 2 : opened;
        assert opened.stream().allMatch(url -> small.url().equals(url.toString()));
    }
}
