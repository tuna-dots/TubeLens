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
        print("Stream and offline API request checks passed")
    }
}
