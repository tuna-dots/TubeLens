package kr.tubelens.player;

import org.json.JSONArray;
import org.json.JSONObject;

final class ProviderProtocol {
    static JSONArray entries(ApiProvider provider, JSONObject response) throws Exception {
        return response.getJSONArray((provider == ApiProvider.GEMINI || provider == ApiProvider.XAI) ? "models" : "data");
    }

    static ModelGateway.Model model(ApiProvider provider, JSONObject item) {
        String id = item.optString(provider == ApiProvider.GEMINI ? "name" : "id");
        String name = id;
        if (provider == ApiProvider.GEMINI) {
            if (!id.startsWith("models/") ||
                !contains(item.optJSONArray("supportedGenerationMethods"), "generateContent")) return null;
            id = id.substring("models/".length());
            name = item.optString("displayName", id);
        } else if (provider == ApiProvider.ANTHROPIC) {
            name = item.optString("display_name", id);
        } else if (provider == ApiProvider.XAI) {
            if (!contains(item.optJSONArray("input_modalities"), "text") ||
                !contains(item.optJSONArray("output_modalities"), "text")) return null;
            if (!provider.acceptsModel(id)) {
                JSONArray aliases = item.optJSONArray("aliases");
                if (aliases != null) for (int i = 0; i < aliases.length(); i++) {
                    String alias = aliases.optString(i);
                    if (provider.acceptsModel(alias)) { id = name = alias; break; }
                }
            }
        } else if (provider == ApiProvider.OPENROUTER) {
            JSONArray endpoints = item.optJSONArray("endpoints");
            if (id.endsWith(":batch") || (endpoints != null && !contains(endpoints, "/api/v1/chat/completions"))) return null;
            JSONObject architecture = item.optJSONObject("architecture");
            if (architecture == null || !contains(architecture.optJSONArray("input_modalities"), "text") ||
                !contains(architecture.optJSONArray("output_modalities"), "text")) return null;
            name = item.optString("name", id);
        } else if (provider.compatible) {
            JSONArray inputs = item.optJSONArray("input_modalities");
            JSONArray outputs = item.optJSONArray("output_modalities");
            if (!item.optBoolean("active", true)
                || (inputs != null && !contains(inputs, "text"))
                || (outputs != null && !contains(outputs, "text"))) return null;
        }
        return provider.acceptsModel(id) ? new ModelGateway.Model(id, name) : null;
    }

    static String nextPage(ApiProvider provider, JSONObject response) {
        if (provider == ApiProvider.ANTHROPIC && response.optBoolean("has_more"))
            return response.optString("last_id");
        return provider == ApiProvider.GEMINI ? response.optString("nextPageToken") : "";
    }

    static long reportedTokens(ApiProvider provider, JSONObject response) {
        JSONObject usage = response.optJSONObject(provider == ApiProvider.GEMINI ? "usageMetadata" : "usage");
        if (usage == null) return -1;
        if (provider == ApiProvider.ANTHROPIC) {
            long input = tokenCount(usage, "input_tokens");
            long output = tokenCount(usage, "output_tokens");
            if (input < 0 || output < 0) return -1;
            return input + output + Math.max(0, tokenCount(usage, "cache_creation_input_tokens"))
                + Math.max(0, tokenCount(usage, "cache_read_input_tokens"));
        }
        return tokenCount(usage, provider == ApiProvider.GEMINI ? "totalTokenCount" : "total_tokens");
    }

    private static long tokenCount(JSONObject usage, String field) {
        if (!(usage.opt(field) instanceof Number number)) return -1;
        long count = number.longValue();
        return count >= 0 && count <= Integer.MAX_VALUE && number.doubleValue() == count ? count : -1;
    }

    private static boolean contains(JSONArray values, String expected) {
        if (values != null) for (int i = 0; i < values.length(); i++)
            if (expected.equals(values.optString(i))) return true;
        return false;
    }

    static JSONObject request(ApiProvider provider, JSONObject responses) throws Exception {
        if (provider == ApiProvider.OPENAI) return responses;
        String model = responses.getString("model");
        String instructions = responses.getString("instructions");
        String source = responses.getJSONArray("input").getJSONObject(0).getString("content");
        return switch (provider) {
            case ANTHROPIC -> new JSONObject().put("model", model).put("max_tokens", 16384)
                .put("system", instructions).put("messages", new JSONArray().put(message("user", source)));
            case GEMINI -> new JSONObject().put("systemInstruction", parts(instructions))
                .put("contents", new JSONArray().put(parts(source).put("role", "user")));
            default -> {
                JSONObject chat = new JSONObject().put("model", model).put("stream", false)
                    .put("messages", new JSONArray().put(message("system", instructions)).put(message("user", source)));
                if (provider == ApiProvider.OPENROUTER)
                    chat.put("provider", new JSONObject().put("allow_fallbacks", false));
                if (provider == ApiProvider.DEEPSEEK)
                    chat.put("thinking", new JSONObject().put("type", "disabled"));
                yield chat;
            }
        };
    }

    private static JSONObject message(String role, String text) throws Exception {
        return new JSONObject().put("role", role).put("content", text);
    }

    private static JSONObject parts(String text) throws Exception {
        return new JSONObject().put("parts", new JSONArray().put(new JSONObject().put("text", text)));
    }

    static String output(ApiProvider provider, JSONObject response) throws Exception {
        JSONObject providerStatus = response.optJSONObject("base_resp");
        if (response.has("error") || (providerStatus != null && providerStatus.optInt("status_code", 0) != 0))
            throw new Net.ApiException("response_failed", 0, "");
        String output = switch (provider) {
            case ANTHROPIC -> {
                finish(response.optString("stop_reason"), "end_turn");
                yield textParts(response.getJSONArray("content"), true);
            }
            case GEMINI -> {
                JSONObject feedback = response.optJSONObject("promptFeedback");
                if (feedback != null && !feedback.optString("blockReason").isEmpty())
                    throw new Net.ApiException("model_refused", 0, "");
                JSONObject candidate = response.getJSONArray("candidates").getJSONObject(0);
                finish(candidate.optString("finishReason"), "STOP");
                yield textParts(candidate.getJSONObject("content").getJSONArray("parts"), false);
            }
            default -> {
                JSONObject choice = response.getJSONArray("choices").getJSONObject(0);
                JSONObject message = choice.getJSONObject("message");
                if (choice.has("error")) throw new Net.ApiException("response_failed", 0, "");
                if (message.opt("refusal") instanceof String refusal && !refusal.isEmpty())
                    throw new Net.ApiException("model_refused", 0, "");
                String reason = choice.optString("finish_reason");
                if (!provider.compatible || !reason.isEmpty()) finish(reason, "stop");
                String content = message.opt("content") instanceof String text ? text : "";
                if (provider.compatible && content.trim().startsWith("<think>")) {
                    int end = content.indexOf("</think>");
                    if (end >= 0) content = content.substring(end + "</think>".length());
                }
                yield content;
            }
        };
        if (output.trim().isEmpty() || output.length() > 120000)
            throw new Net.ApiException("translation_format", 0, "");
        return output;
    }

    private static void finish(String reason, String success) throws Net.ApiException {
        switch (reason) {
            case "refusal", "content_filter", "SAFETY", "RECITATION", "BLOCKLIST",
                 "PROHIBITED_CONTENT", "SPII", "MODEL_ARMOR" ->
                throw new Net.ApiException("model_refused", 0, "");
            default -> {
                if (!success.equals(reason)) throw new Net.ApiException("translation_format", 0, "");
            }
        }
    }

    private static String textParts(JSONArray parts, boolean anthropic) throws Exception {
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < parts.length(); i++) {
            JSONObject part = parts.getJSONObject(i);
            if (anthropic ? !"text".equals(part.optString("type")) : part.optBoolean("thought")) continue;
            if (part.opt("text") instanceof String text) out.append(text);
        }
        return out.toString();
    }
}
