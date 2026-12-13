// SPDX-License-Identifier: GPL-3.0-only
import Foundation

struct TranslationStream {
    private let dataField = Data("data:".utf8)
    private var bytesReceived = 0
    private var line = Data()
    private var event = Data()
    private var firstLine = true
    private var previousWasCR = false
    private var completed = false
    private var output = String()
    private var outputLength = 0

    // The byte limit covers all fields as well as partial lines held before a delimiter arrives.
    mutating func append(_ byte: UInt8) throws -> Bool {
        bytesReceived += 1
        guard bytesReceived <= 4 * 1024 * 1024 else { throw EngineError.response }
        if byte == 0x0a && previousWasCR {
            previousWasCR = false
            return false
        }
        previousWasCR = byte == 0x0d
        if byte == 0x0a || previousWasCR {
            return try finishLine()
        }
        line.append(byte)
        return false
    }

    // Accept a complete terminal event before a clean EOF even when the final delimiter is absent.
    mutating func finish() throws {
        if !line.isEmpty { _ = try finishLine() }
        _ = try finishEvent()
    }

    private mutating func finishLine() throws -> Bool {
        defer { line.removeAll(keepingCapacity: true) }
        if firstLine {
            firstLine = false
            if line.starts(with: [0xef, 0xbb, 0xbf]) { line.removeFirst(3) }
        }
        if line.isEmpty { return try finishEvent() }
        guard line.starts(with: dataField) else { return false }
        let value = line.dropFirst(dataField.count)
        event.append(contentsOf: value.first == 0x20 ? value.dropFirst() : value)
        event.append(0x0a)
        return false
    }

    private mutating func finishEvent() throws -> Bool {
        guard !event.isEmpty else { return false }
        defer { event.removeAll(keepingCapacity: true) }
        event.removeLast()
        if event.isEmpty || event.elementsEqual("[DONE]".utf8) { return false }
        guard let payload = try? JSONSerialization.jsonObject(with: event) as? [String: Any],
              let type = payload["type"] as? String else { throw EngineError.response }

        switch type {
        case "response.output_text.delta":
            guard let delta = payload["delta"] as? String else { throw EngineError.response }
            outputLength += delta.utf16.count
            guard outputLength <= 100_000 else { throw EngineError.response }
            output.append(delta)
        case "response.completed":
            let response = payload["response"] as? [String: Any]
            if let status = response?["status"] as? String, status != "completed" {
                throw EngineError.response
            }
            completed = true
        case "response.failed", "response.incomplete", "error":
            let response = payload["response"] as? [String: Any]
            let error = (response?["error"] ?? payload["error"]) as? [String: Any]
            throw Self.failure(code: (error?["code"] ?? payload["code"]) as? String)
        case "response.refusal.delta", "response.refusal.done":
            throw EngineError.response
        default:
            break
        }
        return completed
    }

    func translations(count: Int) throws -> [String] {
        guard completed else { throw EngineError.response }
        return try Self.decodeTranslations(output, count: count)
    }

    static func decodeTranslations(_ output: String, count: Int) throws -> [String] {
        guard output.utf16.count <= 100_000, (1...12).contains(count),
              let result = try? JSONDecoder().decode(Result.self, from: Data(output.utf8)),
              result.translations.count == count else { throw EngineError.response }

        var values = [String?](repeating: nil, count: count)
        for item in result.translations {
            guard values.indices.contains(item.id), values[item.id] == nil,
                  item.text.utf16.count <= 24_000 else { throw EngineError.response }
            let text = item.text.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !text.isEmpty else { throw EngineError.response }
            values[item.id] = text
        }
        return values.compactMap { $0 }
    }

    private static func failure(code: String?) -> EngineError {
        switch code {
        case "subscription_sharing_usage_limit_exceeded": return .quota
        case "subscription_sharing_usage_unavailable", "subscription_sharing_user_unavailable": return .busy
        case "subscription_sharing_invalid_user": return .signed_out
        case "subscription_sharing_user_not_eligible", "subscription_sharing_route_not_supported",
             "chatpass_v2_scope_not_authorized", "chatpass_v2_invalid_authorization_context": return .permission
        default: return .response
        }
    }

    private struct Result: Decodable {
        let translations: [Item]
    }

    private struct Item: Decodable {
        let id: Int
        let text: String
    }
}
