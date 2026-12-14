package kr.tubelens.player;

import org.json.JSONArray;
import org.json.JSONObject;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.BooleanSupplier;

/** Only this native transport sends authenticated inference requests. */
class ModelGateway {
    record Model(String slug,String label){}
    private static final String API="https://api.openai.com/v1/";
    private final LensApplication app;
    private final Set<HttpURLConnection> active=ConcurrentHashMap.newKeySet();

    ModelGateway(LensApplication app){this.app=app;}

    List<Model> models(ApiProvider provider, BooleanSupplier valid) throws Exception {
        if (provider == null) {
            JSONObject result = apiJson(null, null, "", null, valid);
            JSONArray entries = result.getJSONArray("models");
            List<Model> available = new ArrayList<>();
            for (int i = 0; i < entries.length(); i++) {
                JSONObject item = entries.getJSONObject(i);
                String slug = item.optString("slug");
                if ("list".equals(item.optString("visibility")) && slug.matches("[A-Za-z0-9_:.\\-/]{1,128}"))
                    available.add(new Model(slug, item.optString("display_name", slug)));
            }
            return available;
        }
        LinkedHashMap<String, Model> available = new LinkedHashMap<>();
        String cursor = "";
        for (int page = 0; page < 20; page++) {
            JSONObject result = apiJson(provider, null, cursor, null, valid);
            JSONArray entries = ProviderProtocol.entries(provider, result);
            for (int i = 0; i < entries.length(); i++) {
                Model model = ProviderProtocol.model(provider, entries.getJSONObject(i));
                if (model != null) available.putIfAbsent(model.slug(), model);
            }
            String next = ProviderProtocol.nextPage(provider, result);
            if (next.isEmpty() || next.equals(cursor) || next.length() > 2048) break;
            cursor = next;
        }
        return new ArrayList<>(available.values());
    }

    String complete(ApiProvider provider, JSONObject body, BooleanSupplier valid) throws Exception {
        return complete(provider, body, valid,null);
    }
    String complete(ApiProvider provider, JSONObject body, BooleanSupplier valid, ResponseCodec.PartialRows partial) throws Exception {
        if (provider != null && provider != ApiProvider.OPENAI) {
            JSONObject response = apiJson(provider, body.getString("model"), "",
                ProviderProtocol.request(provider, body).toString(), valid);
            return ProviderProtocol.output(provider, response);
        }
        String payload = body.toString();
        HttpURLConnection connection = connection(provider, body.getString("model"), "", payload, valid);
        try {
            send(connection, payload, valid);
            try (InputStreamReader reader = new InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8)) {
                return ResponseCodec.read(reader,partial);
            }
        } finally { close(connection); }
    }

    private JSONObject apiJson(ApiProvider provider, String model, String cursor,
                               String body, BooleanSupplier valid) throws Exception {
        HttpURLConnection connection = connection(provider, model, cursor, body, valid);
        try {
            send(connection, body, valid);
            try (InputStream stream = connection.getInputStream()) {
                return new JSONObject(Net.read(stream, body == null ? 8000000 : 1000000));
            }
        } finally { close(connection); }
    }

    private HttpURLConnection connection(ApiProvider provider, String model, String cursor,
                                         String body, BooleanSupplier valid) throws Exception {
        if (!valid.getAsBoolean() || !app.hasConsent(provider)) throw new TranslationCancelled();
        String token = provider == null ? app.auth.token() : app.credentials.apiKey(provider);
        if (!valid.getAsBoolean() || !app.hasConsent(provider)) throw new TranslationCancelled();
        HttpURLConnection connection = provider == null
            ? Net.open(API + (body == null ? "models" : "responses"), token, null, null)
            : Net.apiConnection(provider, model, cursor, token, body);
        if (provider == null && body != null) {
            connection.setRequestMethod("POST");
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
        }
        active.add(connection);
        return connection;
    }

    private void send(HttpURLConnection connection, String body, BooleanSupplier valid) throws Exception {
        if (!valid.getAsBoolean()) throw new TranslationCancelled();
        Net.writeBody(connection, body);
        Net.check(connection);
    }

    private void close(HttpURLConnection connection) {
        active.remove(connection);
        connection.disconnect();
    }

    void cancel(){
        for(HttpURLConnection c:active)app.io.execute(c::disconnect);
    }
}
