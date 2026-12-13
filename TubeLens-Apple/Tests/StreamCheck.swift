// SPDX-License-Identifier: GPL-3.0-only
import Foundation

@main struct StreamCheck {
    static func main() throws {
        let valid = #"{"translations":[{"id":1,"text":"두 번째"},{"id":0,"text":"こんにちは"}]}"#
        let duplicate = #"{"translations":[{"id":0,"text":"a"},{"id":0,"text":"b"}]}"#
        func decode(_ json: String, end: Bool) throws -> [String] {
            let encoded = try JSONSerialization.data(withJSONObject:["type":"response.output_text.delta","delta":json])
            var data = "data: \(String(decoding:encoded,as:UTF8.self))\r\n\r\n"
            if end { data += "data: {\"type\":\"response.completed\"}" }
            var s = TranslationStream()
            for byte in data.utf8 { _ = try s.append(byte) }
            try s.finish()
            return try s.translations(count:2)
        }
        let rows = try decode(valid, end:true)
        precondition(rows == ["こんにちは","두 번째"])
        for (json,done) in [(valid,false),(duplicate,true),("{}",true)] {
            do { _ = try decode(json, end:done); fatalError("Accepted a malformed response") }
            catch EngineError.response {}
        }
        let key = try APIConnection.normalizedKey(" sk-fake-test-key ")
        precondition(key == "sk-fake-test-key")
        do { _ = try APIConnection.normalizedKey("sk-fake\nkey-invalid"); fatalError("Accepted an unsafe key") }
        catch EngineError.invalid {}
        let models = try ChatEngine.modelsRequest(token: key)
        precondition(models.url?.absoluteString == "https://api.openai.com/v1/models")
        precondition(models.value(forHTTPHeaderField: "Authorization") == "Bearer " + key)
        let listed = Data(#"{"data":[{"id":"gpt-4.1"},{"id":"gpt-4o-realtime-preview"},{"id":"gpt-5-mini"},{"id":"gpt-4.1"},{"id":"text-embedding-3-large"}]}"#.utf8)
        let filtered = try ChatEngine.apiModels(from: listed).compactMap { $0["slug"] }
        precondition(filtered == ["gpt-5-mini", "gpt-4.1"])
        let request = try ChatEngine.translationRequest(token: key, model: "gpt-5-mini",
                                                        kind: "title", target: "ko", texts: ["Example"], provider: .api)
        precondition(request.url?.absoluteString == "https://api.openai.com/v1/responses")
        precondition(request.httpMethod == "POST")
        precondition(request.value(forHTTPHeaderField: "Authorization") == "Bearer " + key)
        let body = request.httpBody!
        precondition(!String(decoding: body, as: UTF8.self).contains(key))
        let payload = try JSONSerialization.jsonObject(with: body) as! [String: Any]
        precondition(payload["store"] as? Bool == false && payload["stream"] as? Bool == true)
        let oldKey = Data(#"{"id":"legacy","key":"sk-fake-test-key"}"#.utf8)
        let migrated = try JSONDecoder().decode(APIConnection.self, from: oldKey)
        precondition(migrated.provider == .api && migrated.id == "legacy" && migrated.key == key)
        checkKeyLinks()
        try providers()
        print("Stream and offline API request checks passed")
    }

    private static func checkKeyLinks() {
        let officialPages: [TranslationProvider: String] = [
            .api: "https://platform.openai.com/api-keys",
            .anthropic: "https://platform.claude.com/keys/api-keys",
            .gemini: "https://aistudio.google.com/api-keys",
            .xai: "https://console.x.ai/team/default/api-keys",
            .openrouter: "https://openrouter.ai/settings/keys"
        ]
        precondition(TranslationProvider.chatgpt.keyManagementURL == nil)
        precondition(Set(officialPages.keys) == Set(TranslationProvider.allCases.filter(\.isPersonalAPI)))
        for (provider, official) in officialPages {
            precondition(provider.keyManagementURL?.absoluteString == official)
        }
    }

    private static func providers() throws {
        let rows = #"[{"id":0,"text":"First"},{"id":1,"text":"Second"}]"#
        let output = "{\"translations\":\(rows)}"
        let cases: [(TranslationProvider, String, String, String, String, String, [String: Any])] = [
            (.anthropic, "sk-ant-fixture-only", "x-api-key", "https://api.anthropic.com",
             "/v1/models", "claude-fixture",
             ["stop_reason": "end_turn", "content": [["type": "thinking", "text": "hidden"], ["type": "text", "text": output]]]),
            (.gemini, "AIza-fixture-only", "x-goog-api-key", "https://generativelanguage.googleapis.com",
             "/v1beta/models", "gemini-fixture",
             ["candidates": [["finishReason": "STOP", "content": ["parts": [["thought": true, "text": "hidden"], ["text": output]]]]]]),
            (.xai, "xai-fixture-only", "Authorization", "https://api.x.ai",
             "/v1/language-models", "grok-fixture",
             ["choices": [["finish_reason": "stop", "message": ["content": output]]]]),
            (.openrouter, "sk-or-fixture-only", "Authorization", "https://openrouter.ai",
             "/api/v1/models/user", "fixture/model:free",
             ["choices": [["finish_reason": "stop", "message": ["content": "```json\n\(output)\n```"]]]])
        ]
        let paths = ["/v1/messages", "/v1beta/models/gemini-fixture:generateContent",
                     "/v1/chat/completions", "/api/v1/chat/completions"]
        for (index, fixture) in cases.enumerated() {
            let (provider, key, header, host, listPath, model, reply) = fixture
            let auth = header == "Authorization" ? "Bearer " + key : key
            let list = try ChatEngine.modelsRequest(token: key, provider: provider)
            precondition(list.url!.absoluteString.hasPrefix(host + listPath))
            precondition(list.value(forHTTPHeaderField: header) == auth && !list.url!.absoluteString.contains(key))
            let request = try ChatEngine.translationRequest(token: key, model: model, kind: "captions",
                                                            target: "ko", texts: ["A", "B"], provider: provider)
            precondition(request.url?.absoluteString == host + paths[index] && request.httpMethod == "POST")
            precondition(request.value(forHTTPHeaderField: header) == auth && !request.url!.absoluteString.contains(key))
            precondition(!String(decoding: request.httpBody!, as: UTF8.self).contains(key))
            if provider == .openrouter {
                let payload = try JSONSerialization.jsonObject(with: request.httpBody!) as! [String: Any]
                let options = payload["provider"] as? [String: Bool]
                precondition(options?["allow_fallbacks"] == false)
                precondition(payload["models"] == nil)
            }
            let data = try JSONSerialization.data(withJSONObject: reply)
            let values = try ChatEngine.personalTranslations(from: data, provider: provider, count: 2)
            precondition(values == ["First", "Second"])
            do {
                _ = try ChatEngine.personalTranslations(from: data, provider: provider, count: 1)
                fatalError("Accepted an incomplete translation")
            } catch EngineError.response {}
            do {
                _ = try ChatEngine.modelsRequest(token: key, provider: provider == .xai ? .anthropic : .xai)
                fatalError("Accepted a key from a different provider")
            } catch EngineError.signed_out {}
        }

        let catalogs: [(TranslationProvider, String, String)] = [
            (.anthropic, #"{"data":[{"id":"claude-fixture","display_name":"Fixture"}]}"#, "claude-fixture"),
            (.gemini, #"{"models":[{"name":"models/gemini-fixture","supportedGenerationMethods":["generateContent"]},{"name":"models/gemini-fixture-image","supportedGenerationMethods":["generateContent"]},{"name":"models/gemini-embedding","supportedGenerationMethods":["embedContent"]}]}"#, "gemini-fixture"),
            (.xai, #"{"models":[{"id":"grok-fixture","input_modalities":["text"],"output_modalities":["text"]},{"id":"image-fixture","input_modalities":["text"],"output_modalities":["image"]}]}"#, "grok-fixture"),
            (.openrouter, #"{"data":[{"id":"fixture/model","architecture":{"input_modalities":["text"],"output_modalities":["text"]},"supported_parameters":["max_tokens"]},{"id":"openrouter/auto","architecture":{"input_modalities":["text"],"output_modalities":["text"]},"supported_parameters":["max_tokens"]}]}"#, "fixture/model")
        ]
        for (provider, body, model) in catalogs {
            let found = try ChatEngine.personalModels(from: Data(body.utf8), provider: provider)
            precondition(found.compactMap { $0["slug"] } == [model])
        }
        do {
            _ = try ChatEngine.translationRequest(token: "AIza-fixture-only", model: "gemini-fixture/../../bad",
                                                  kind: "title", target: "ko", texts: ["A"], provider: .gemini)
            fatalError("Accepted a model ID with an unsafe URL path")
        } catch EngineError.invalid {}
    }
}
