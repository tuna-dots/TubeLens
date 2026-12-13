// SPDX-License-Identifier: GPL-3.0-only
import Foundation
import SafariServices

final class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
    func beginRequest(with context: NSExtensionContext) {
        let input = context.inputItems.first as? NSExtensionItem
        let message = input?.userInfo?[SFExtensionMessageKey] as? [String: Any] ?? [:]
        Task {
            let answer = await TranslationSession.shared.handle(message)
            let item = NSExtensionItem()
            item.userInfo = [SFExtensionMessageKey: answer]
            context.completeRequest(returningItems: [item], completionHandler: nil)
        }
    }
}

private actor TranslationSession {
    static let shared = TranslationSession()
    private var refresh: (id: String, task: Task<ChatGrant, Error>)?
    private var lists: [TranslationProvider: (id: String, expires: Date, models: [[String: String]])] = [:]

    private func token(for item: Connection) async throws -> String {
        if item.grant.expires.timeIntervalSinceNow > 75 { return item.grant.access }
        if let pending = refresh, pending.id == item.id { return try await pending.task.value.access }
        let task = Task<ChatGrant, Error> {
            let grant: ChatGrant
            do { grant = try await ChatEngine.refresh(item.grant) }
            catch EngineError.signed_out {
                try? Vault.remove(item)
                throw EngineError.signed_out
            }
            do { try Vault.rotate(Connection(id: item.id, grant: grant)) }
            catch {
                try? await ChatEngine.revoke(grant)
                throw EngineError.signed_out
            }
            return grant
        }
        refresh = (item.id, task)
        defer { if refresh?.id == item.id { refresh = nil } }
        return try await task.value.access
    }

    func handle(_ message: [String: Any]) async -> [String: Any] {
        do {
            guard let op = message["type"] as? String, op == "models" || op == "translate" else {
                throw EngineError.invalid
            }
            guard let name = message["provider"] as? String,
                  let provider = TranslationProvider(rawValue: name) else {
                throw EngineError.invalid
            }
            let expected = message["connection"] as? String
            let id: String
            let token: String
            switch provider {
            case .chatgpt:
                guard let item = try Vault.read() else { throw EngineError.signed_out }
                id = item.id
                try Self.checkExpected(expected, id: id, required: op == "translate")
                token = try await self.token(for: item)
            default:
                guard let item = try Vault.readAPI(), item.provider == provider else { throw EngineError.signed_out }
                id = item.id
                try Self.checkExpected(expected, id: id, required: op == "translate")
                token = item.key
            }
            try Self.requireConnection(id, provider: provider)
            let models: [[String:String]]
            if op == "translate", let known = lists[provider], known.id == id, known.expires > Date() {
                models = known.models
            } else {
                try Self.requireConnection(id, provider: provider)
                models = try await ChatEngine.models(token: token, provider: provider)
                try Self.requireConnection(id, provider: provider)
                lists[provider] = (id, Date().addingTimeInterval(900), models)
            }
            if op == "models" { return ["ok": true, "models": models, "connection": id, "provider": provider.rawValue] }
            guard let model = message["model"] as? String, models.contains(where: { $0["slug"] == model }),
                  let kind = message["kind"] as? String, let target = message["target"] as? String,
                  let texts = message["texts"] as? [String] else { throw EngineError.invalid }
            let values = try await ChatEngine.translate(token: token, model: model, kind: kind,
                                                        target: target, texts: texts, provider: provider) {
                try Self.requireConnection(id, provider: provider)
            }
            try Self.requireConnection(id, provider: provider)
            return ["ok": true, "translations": values]
        } catch let error as EngineError {
            return ["ok": false, "error": error.rawValue]
        } catch {
            return ["ok": false, "error": "host"]
        }
    }

    private static func checkExpected(_ expected: String?, id: String, required: Bool) throws {
        if (required || expected != nil) && expected != id { throw EngineError.signed_out }
    }

    private static func requireConnection(_ id: String, provider: TranslationProvider) throws {
        let current: String?
        switch provider {
        case .chatgpt: current = try Vault.read()?.id
        default:
            let item = try Vault.readAPI()
            current = item?.provider == provider ? item?.id : nil
        }
        guard current == id else { throw EngineError.signed_out }
    }
}
