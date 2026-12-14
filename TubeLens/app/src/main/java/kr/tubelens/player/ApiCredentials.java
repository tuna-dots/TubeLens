package kr.tubelens.player;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import org.json.JSONObject;

/** API credentials are scoped to the exact provider and base URL in the encrypted account store. */
final class ApiCredentials {
    private static final String CONNECTIONS = "apiConnections";
    private static final String ACTIVE = "activeApiConnection";

    private ApiCredentials() {}

    static ApiEndpoint active(JSONObject data) {
        if (data.optJSONObject(CONNECTIONS) == null) {
            if (data.optString("apiKey").isEmpty()) return null;
            return ApiEndpoint.preset(ApiProvider.valueOf(data.optString("apiProvider", ApiProvider.OPENAI.name())));
        }
        String scope = data.optString(ACTIVE);
        if (scope.isEmpty()) return null;
        ApiEndpoint endpoint = ApiEndpoint.fromScope(scope);
        if (key(data, endpoint).isEmpty()) throw new IllegalStateException("Missing API credential");
        return endpoint;
    }

    static String key(JSONObject data, ApiEndpoint endpoint) {
        JSONObject connections = data.optJSONObject(CONNECTIONS);
        if (connections != null) return connections.optString(endpoint.scope());
        return endpoint.equals(active(data)) ? data.optString("apiKey") : "";
    }

    static List<ApiEndpoint> saved(JSONObject data) {
        JSONObject connections = data.optJSONObject(CONNECTIONS);
        if (connections == null) {
            ApiEndpoint legacy = active(data);
            return legacy == null ? List.of() : List.of(legacy);
        }
        List<ApiEndpoint> saved = new ArrayList<>();
        Iterator<String> scopes = connections.keys();
        while (scopes.hasNext()) {
            String scope = scopes.next();
            if (!connections.optString(scope).isEmpty()) saved.add(ApiEndpoint.fromScope(scope));
        }
        return saved;
    }

    static JSONObject change(JSONObject old, ApiEndpoint next, String key, boolean erase) throws Exception {
        JSONObject data = new JSONObject();
        Iterator<String> fields = old.keys();
        while (fields.hasNext()) {
            String field = fields.next();
            data.put(field, old.opt(field));
        }
        JSONObject previous = old.optJSONObject(CONNECTIONS);
        JSONObject connections = previous == null ? new JSONObject() : new JSONObject(previous.toString());
        ApiEndpoint active = active(old);
        if (previous == null && active != null) connections.put(active.scope(), old.getString("apiKey"));
        if (erase && active != null) connections.remove(active.scope());
        if (next != null) {
            if (key != null) {
                if (!next.provider().acceptsKey(key)) throw new IllegalArgumentException("Invalid API key");
                connections.put(next.scope(), key);
            }
            if (connections.optString(next.scope()).isEmpty()) throw new TranslationCancelled();
        }
        data.put(CONNECTIONS, connections);
        data.put(ACTIVE, next == null ? "" : next.scope());
        data.remove("apiKey");
        data.remove("apiProvider");
        return data;
    }
}
