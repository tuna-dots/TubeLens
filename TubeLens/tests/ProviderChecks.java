package kr.tubelens.player;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.json.JSONArray;
import org.json.JSONObject;

/** Full gateway requests against an in-process HTTPS handler. */
final class ProviderChecks {
    private static final Map<ApiProvider,String> MODELS = Map.of(
        ApiProvider.OPENAI, "gpt-5-mini",
        ApiProvider.ANTHROPIC, "claude-sonnet-5-5",
        ApiProvider.GEMINI, "gemini-3.8-flash",
        ApiProvider.XAI, "grok-4.3-latest",
        ApiProvider.OPENROUTER, "google/gemma-4-31b-it");
    private static final Map<ApiProvider,String> ENDPOINTS = Map.of(
        ApiProvider.OPENAI, "https://api.openai.com/v1/",
        ApiProvider.ANTHROPIC, "https://api.anthropic.com/v1/",
        ApiProvider.GEMINI, "https://generativelanguage.googleapis.com/v1beta/",
        ApiProvider.XAI, "https://api.x.ai/v1/",
        ApiProvider.OPENROUTER, "https://openrouter.ai/api/v1/");
    private static final Map<ApiProvider,String> KEY_PAGES = Map.of(
        ApiProvider.OPENAI, "https://platform.openai.com/api-keys",
        ApiProvider.ANTHROPIC, "https://platform.claude.com/keys/api-keys",
        ApiProvider.GEMINI, "https://aistudio.google.com/api-keys",
        ApiProvider.XAI, "https://console.x.ai/team/default/api-keys",
        ApiProvider.OPENROUTER, "https://openrouter.ai/settings/keys");
    private static final Map<ApiProvider,String> CATALOG = Map.of(
        ApiProvider.OPENAI, "models", ApiProvider.ANTHROPIC, "models",
        ApiProvider.GEMINI, "models", ApiProvider.XAI, "language-models",
        ApiProvider.OPENROUTER, "models?input_modalities=text&output_modalities=text");
    private static ApiProvider provider;
    private static int opened;
    private static int status = 200;

    static void run() throws Exception {
        LensApplication app = new LensApplication();
        app.onCreate();
        try {
            app.prefs.putFlag(TranslationConsent.LEGACY_KEY, true);
            app.credentials.provider = ApiProvider.OPENAI;
            assert app.hasConsent(ApiProvider.OPENAI) && !app.chatGptConsent();
            for (ApiProvider selected : ApiProvider.values()) {
                URI keyPage = URI.create(selected.keyPageUrl);
                assert KEY_PAGES.get(selected).equals(keyPage.toString());
                assert "https".equals(keyPage.getScheme()) && keyPage.getRawUserInfo() == null &&
                    keyPage.getRawQuery() == null && keyPage.getRawFragment() == null;
                ApiProvider previous = provider;
                provider = selected;
                int epoch = app.revision.get();
                app.prefs.setEnabled(true);
                app.prefs.putText("model","old");
                app.changeConnection(selected, credential(selected));
                assert app.revision.get() != epoch && !app.prefs.enabled() && app.prefs.model().isEmpty();
                assert !app.chatGptConsent() && app.hasConsent(provider);
                int before = opened;
                if (previous != null) {
                    try { app.api.models(previous, () -> true); throw new AssertionError("Wrong provider accepted"); }
                    catch (TranslationCancelled expected) {}
                }
                try { app.api.models(provider, () -> false); throw new AssertionError("Stale request accepted"); }
                catch (TranslationCancelled expected) {}
                assert opened == before;
                String model = MODELS.get(provider);
                List<ModelGateway.Model> choices = app.api.models(provider, () -> true);
                assert choices.size() == 1 && choices.get(0).slug().equals(model) : choices;
                JSONObject request = new JSONObject().put("model", model).put("store", false).put("stream", true)
                    .put("instructions", "Return translation JSON only.")
                    .put("input", new JSONArray().put(new JSONObject().put("content", "source-only")));
                String result = app.api.complete(provider,request,()->true);
                assert result.equals("fixture output") : result;
                status = 302;
                before = opened;
                try { app.api.complete(provider,request,()->true); throw new AssertionError("Redirect followed"); }
                catch (Net.ApiException expected) { assert expected.status == 302; }
                assert opened == before + 1;
                status = 200;
            }
            app.changeConnection(null,null);
            assert app.credentials.apiProvider()==null && !app.hasConsent() && !app.manualReady();
            expectRefusal(ApiProvider.ANTHROPIC, new JSONObject().put("stop_reason","refusal"));
            expectRefusal(ApiProvider.GEMINI, new JSONObject()
                .put("promptFeedback",new JSONObject().put("blockReason","SAFETY")));
            expectRefusal(ApiProvider.OPENROUTER, chatReply("content_filter", "text"));
            try {
                ProviderProtocol.output(ApiProvider.XAI,chatReply("length","unfinished"));
                throw new AssertionError("Truncated output accepted");
            } catch (Net.ApiException expected) { assert expected.code.equals("translation_format"); }
            assert !ApiProvider.GEMINI.acceptsModel("gemini-test?key=fake");
            assert !ApiProvider.OPENAI.acceptsKey("sk-or-mismatched-fixture");
            assert !ApiProvider.OPENROUTER.acceptsModel("openrouter/auto");
        } finally {
            app.io.shutdownNow();
        }
    }

    private static void expectRefusal(ApiProvider provider,JSONObject response) throws Exception {
        try { ProviderProtocol.output(provider,response); throw new AssertionError("Refusal accepted"); }
        catch (Net.ApiException expected) { assert expected.refusal(); }
    }

    static HttpURLConnection connect(URL url) {
        String address = url.toString();
        String base = ENDPOINTS.get(provider);
        String catalog = base + CATALOG.get(provider);
        boolean models = address.equals(catalog) ||
            provider == ApiProvider.ANTHROPIC && address.equals(catalog+"?after_id=next%2Fpage");
        String inference = switch (provider) {
            case OPENAI -> "responses";
            case ANTHROPIC -> "messages";
            case GEMINI -> "models/"+MODELS.get(provider)+":generateContent";
            case XAI, OPENROUTER -> "chat/completions";
        };
        assert models || address.equals(base + inference) : address;
        opened++;
        return new HttpURLConnection(url) {
            final ByteArrayOutputStream body = new ByteArrayOutputStream();

            public OutputStream getOutputStream(){return body;}
            public int getResponseCode(){
                assert !getInstanceFollowRedirects();
                String key = credential(provider);
                String header = switch (provider) {
                    case ANTHROPIC -> "x-api-key";
                    case GEMINI -> "x-goog-api-key";
                    default -> "Authorization";
                };
                String expected = header.equals("Authorization") ? "Bearer " + key : key;
                assert expected.equals(getRequestProperty(header));
                if (provider == ApiProvider.ANTHROPIC)
                    assert "2026-10-21".equals(getRequestProperty("anthropic-version"));
                assert !url.toString().contains(key);
                assert (models?"GET":"POST").equals(getRequestMethod());
                if (!models) checkPayload(new JSONObject(body.toString(StandardCharsets.UTF_8)));
                return status;
            }
            public InputStream getInputStream(){
                String response = models ? modelResponse(address.contains("after_id")).toString() : translation();
                return new ByteArrayInputStream(response.getBytes(StandardCharsets.UTF_8));
            }
            public void connect(){}
            public boolean usingProxy(){return false;}
            public void disconnect(){}
        };
    }

    private static JSONObject modelResponse(boolean nextPage) {
        String id = MODELS.get(provider);
        JSONObject model = new JSONObject().put("id",id);
        String key = "data";
        if (provider == ApiProvider.ANTHROPIC && !nextPage)
            return new JSONObject().put("data",new JSONArray()).put("has_more",true).put("last_id","next/page");
        if (provider == ApiProvider.GEMINI) {
            key = "models";
            model.put("name","models/"+id).put("supportedGenerationMethods",array("generateContent"));
        }
        if (provider == ApiProvider.XAI) {
            key = "models";
            model = modalities().put("id","latest").put("aliases",array(id));
        }
        JSONArray rows = array(model);
        if (provider == ApiProvider.OPENROUTER) {
            model.put("architecture",modalities());
            rows.put(new JSONObject().put("id",id+":batch").put("architecture",modalities()));
        }
        return new JSONObject().put(key,rows);
    }

    private static void checkPayload(JSONObject body) {
        switch (provider) {
            case OPENAI -> {
                assert Boolean.FALSE.equals(body.opt("store")) && body.optBoolean("stream");
                assert body.getJSONArray("input").getJSONObject(0).getString("content").equals("source-only");
            }
            case ANTHROPIC -> {
                assert body.getString("system").equals("Return translation JSON only.");
                assert body.getJSONArray("messages").getJSONObject(0).getString("content").equals("source-only");
            }
            case GEMINI -> {
                assert body.getJSONObject("systemInstruction").getJSONArray("parts").getJSONObject(0)
                    .getString("text").equals("Return translation JSON only.");
                assert body.getJSONArray("contents").getJSONObject(0).getJSONArray("parts").getJSONObject(0)
                    .getString("text").equals("source-only");
            }
            case XAI, OPENROUTER -> {
                JSONArray messages = body.getJSONArray("messages");
                assert messages.getJSONObject(0).getString("role").equals("system");
                assert messages.getJSONObject(1).getString("content").equals("source-only");
                if (provider == ApiProvider.OPENROUTER)
                    assert Boolean.FALSE.equals(body.getJSONObject("provider").opt("allow_fallbacks"));
            }
        }
        assert !body.containsKey("apiKey");
        if (provider != ApiProvider.GEMINI) assert body.getString("model").equals(MODELS.get(provider));
    }

    private static String translation() {
        String text = "fixture output";
        return switch (provider) {
            case OPENAI -> "data: "+new JSONObject().put("type","response.output_text.delta").put("delta",text)
                +"\n\ndata: "+new JSONObject().put("type","response.completed")+"\n\n";
            case ANTHROPIC -> new JSONObject().put("stop_reason","end_turn")
                .put("content",array(new JSONObject().put("type","thinking").put("text","hidden"),
                    new JSONObject().put("type","text").put("text",text))).toString();
            case GEMINI -> new JSONObject().put("candidates",array(new JSONObject().put("finishReason","STOP")
                .put("content",new JSONObject().put("parts",array(new JSONObject().put("thought",true)
                    .put("text","hidden"),new JSONObject().put("text",text)))))).toString();
            case XAI, OPENROUTER -> chatReply("stop",text).toString();
        };
    }

    private static JSONObject chatReply(String finish,String text) {
        return new JSONObject().put("choices",array(new JSONObject().put("finish_reason",finish)
            .put("message",new JSONObject().put("content",text))));
    }

    private static JSONObject modalities() {
        return new JSONObject().put("input_modalities",array("text")).put("output_modalities",array("text"));
    }

    private static JSONArray array(Object... values) {
        JSONArray out = new JSONArray();
        for (Object value : values) out.put(value);
        return out;
    }

    private static String credential(ApiProvider provider) {
        return "mock-credential-"+provider.name();
    }
}
