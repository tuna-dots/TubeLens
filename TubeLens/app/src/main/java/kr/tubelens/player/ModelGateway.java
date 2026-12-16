package kr.tubelens.player;

import android.os.SystemClock;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

/** Only this native transport sends authenticated inference requests. */
class ModelGateway {
    // All I/O workers may be waiting on the very connections we need to close.
    private static final ThreadPoolExecutor DISCONNECT = new ThreadPoolExecutor(
        2, 2, 15, TimeUnit.SECONDS, new LinkedBlockingQueue<>(), task -> {
            Thread thread = new Thread(task, "TubeLens-disconnect");
            thread.setDaemon(true);
            return thread;
        });
    static { DISCONNECT.allowCoreThreadTimeOut(true); }
    record Model(String slug,String label){}
    record Usage(long requests,long tokens,long reports){}
    private static final String API="https://api.openai.com/v1/";
    private final LensApplication app;
    private final ConcurrentHashMap<HttpURLConnection,BooleanSupplier> active=new ConcurrentHashMap<>();
    private final ConcurrentHashMap<ApiEndpoint,Usage> usage=new ConcurrentHashMap<>();
    private final ConcurrentHashMap<ApiEndpoint,Long> retryAt=new ConcurrentHashMap<>();

    ModelGateway(LensApplication app){this.app=app;}

    Usage usage(ApiEndpoint endpoint){
        return usage.getOrDefault(endpoint,new Usage(0,0,0));
    }

    long rateLimitRemaining(ApiEndpoint endpoint){
        return endpoint==null?0:Math.max(0,retryAt.getOrDefault(endpoint,0L)-SystemClock.elapsedRealtime());
    }

    void reportUsage(ApiEndpoint endpoint,long tokens){
        if(endpoint==null||tokens<0)return;
        usage.computeIfPresent(endpoint,(key,current)->
            new Usage(current.requests(),current.tokens()+tokens,current.reports()+1));
        if(app.observer!=null)app.changed();
    }

    List<Model> models(ApiProvider provider, BooleanSupplier valid) throws Exception {
        ApiEndpoint endpoint = endpoint(provider);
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
            JSONObject result = apiJson(endpoint, null, cursor, null, valid);
            JSONArray entries = ProviderProtocol.entries(provider, result);
            for (int i = 0; i < entries.length(); i++) {
                JSONObject entry = entries.optJSONObject(i);
                if (entry == null) continue;
                Model model = ProviderProtocol.model(provider, entry);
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
        ApiEndpoint endpoint = endpoint(provider);
        String model=body.getString("model");
        if(provider==ApiProvider.GEMINI&&!provider.acceptsModel(model))
            throw new Net.ApiException("unsupported_model",400,"");
        if (provider != null && provider != ApiProvider.OPENAI) {
            JSONObject response = apiJson(endpoint, model, "",
                ProviderProtocol.request(provider, body).toString(), valid);
            reportUsage(endpoint,ProviderProtocol.reportedTokens(provider,response));
            return ProviderProtocol.output(provider, response);
        }
        String payload = body.toString();
        HttpURLConnection connection = connection(endpoint, model, "", payload, valid);
        try {
            send(endpoint, connection, payload, valid);
            try (InputStreamReader reader = new InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8)) {
                String contentType=connection.getContentType();
                return contentType!=null&&contentType.toLowerCase(java.util.Locale.ROOT).contains("json")
                    ?ResponseCodec.readJson(reader,tokens->reportUsage(endpoint,tokens))
                    :ResponseCodec.read(reader,partial,tokens->reportUsage(endpoint,tokens));
            }
        } finally { close(connection); }
    }

    private ApiEndpoint endpoint(ApiProvider provider) throws Exception {
        ApiEndpoint endpoint = app.credentials.apiEndpoint();
        if (provider != (endpoint == null ? null : endpoint.provider())) throw new TranslationCancelled();
        return endpoint;
    }

    private JSONObject apiJson(ApiEndpoint endpoint, String model, String cursor,
                               String body, BooleanSupplier valid) throws Exception {
        HttpURLConnection connection = connection(endpoint, model, cursor, body, valid);
        try {
            send(endpoint, connection, body, valid);
            try (InputStream stream = connection.getInputStream()) {
                return new JSONObject(Net.read(stream, body == null ? 8000000 : 1000000));
            }
        } finally { close(connection); }
    }

    private HttpURLConnection connection(ApiEndpoint endpoint, String model, String cursor,
                                         String body, BooleanSupplier valid) throws Exception {
        if (!valid.getAsBoolean() || !app.hasEndpointConsent(endpoint)) throw new TranslationCancelled();
        checkRateLimit(endpoint);
        String token = endpoint == null ? app.auth.token() : app.credentials.apiKey(endpoint);
        if (!valid.getAsBoolean() || !app.hasEndpointConsent(endpoint)) throw new TranslationCancelled();
        HttpURLConnection connection = endpoint == null
            ? Net.open(API + (body == null ? "models" : "responses"), token, null, null)
            : Net.apiConnection(endpoint, model, cursor, token, body);
        if (endpoint == null && body != null) {
            connection.setRequestMethod("POST");
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
        }
        active.put(connection,valid);
        return connection;
    }

    void checkRateLimit(ApiEndpoint endpoint) throws Net.ApiException {
        long wait=rateLimitRemaining(endpoint);
        if(wait<=0)return;
        Net.ApiException limited=new Net.ApiException("http_429",429,"");
        limited.retryAfterMs=wait;
        throw limited;
    }

    private void send(ApiEndpoint endpoint, HttpURLConnection connection, String body, BooleanSupplier valid) throws Exception {
        if (!valid.getAsBoolean()) throw new TranslationCancelled();
        checkRateLimit(endpoint);
        if(endpoint!=null&&body!=null)recordRequest(endpoint);
        Net.writeBody(connection, body);
        try{Net.check(connection,endpoint==null?ApiProvider.OPENAI:endpoint.provider());}
        catch(Net.ApiException error){
            recordRateLimit(endpoint, error);
            throw error;
        }finally{
            if(endpoint!=null&&body!=null&&app.observer!=null)app.changed();
        }
    }

    void recordRequest(ApiEndpoint endpoint) {
        usage.compute(endpoint,(key,current)->
            current==null?new Usage(1,0,0):new Usage(current.requests()+1,current.tokens(),current.reports()));
    }

    void recordRateLimit(ApiEndpoint endpoint, Net.ApiException error) {
        if(endpoint!=null&&error.protectionCode().equals("rate")){
            long now=SystemClock.elapsedRealtime();
            long wait=error.retryAfterMs>0?error.retryAfterMs:60_000;
            retryAt.merge(endpoint,now+Math.min(wait,Long.MAX_VALUE-now),Math::max);
        }
    }

    private void close(HttpURLConnection connection) {
        active.remove(connection);
        connection.disconnect();
    }

    private void disconnectAsync(HttpURLConnection connection, BooleanSupplier owner) {
        if (active.remove(connection, owner)) DISCONNECT.execute(connection::disconnect);
    }

    void cancelRequest(BooleanSupplier check) {
        active.forEach((connection, owner) -> {
            if (owner == check) disconnectAsync(connection, owner);
        });
    }
    void cancel() {
        active.forEach(this::disconnectAsync);
    }
}
