// SPDX-License-Identifier: GPL-3.0-only
import Foundation
import Security

struct ChatGrant: Codable, Sendable {
    let clientID: String
    let subject: String
    let access: String
    let refresh: String
    let expires: Date
}

struct Connection: Codable {
    let id: String
    var grant: ChatGrant
}

enum TranslationProvider: String, Codable, CaseIterable, Sendable {
    case chatgpt, api, anthropic, gemini, xai, openrouter

    var isPersonalAPI: Bool { self != .chatgpt }

    var displayName: String {
        switch self {
        case .chatgpt: return "ChatGPT"
        case .api: return "OpenAI API"
        case .anthropic: return "Anthropic Claude"
        case .gemini: return "Google Gemini"
        case .xai: return "xAI Grok"
        case .openrouter: return "OpenRouter"
        }
    }

    var keyManagementURL: URL? {
        switch self {
        case .chatgpt: return nil
        case .api: return URL(string: "https://platform.openai.com/api-keys")
        case .anthropic: return URL(string: "https://platform.claude.com/keys/api-keys")
        case .gemini: return URL(string: "https://aistudio.google.com/api-keys")
        case .xai: return URL(string: "https://console.x.ai/team/default/api-keys")
        case .openrouter: return URL(string: "https://openrouter.ai/settings/keys")
        }
    }
}

struct APIConnection: Codable {
    let id: String
    let key: String
    let provider: TranslationProvider

    private enum CodingKeys: String, CodingKey { case id, key, provider }

    init(id: String, key: String, provider: TranslationProvider) {
        self.id = id
        self.key = key
        self.provider = provider
    }

    init(from decoder: Decoder) throws {
        let fields = try decoder.container(keyedBy: CodingKeys.self)
        id = try fields.decode(String.self, forKey: .id)
        key = try fields.decode(String.self, forKey: .key)
        provider = fields.contains(.provider) ? try fields.decode(TranslationProvider.self, forKey: .provider) : .api
        guard provider.isPersonalAPI else { throw EngineError.invalid }
    }

    static func normalizedKey(_ input: String, provider: TranslationProvider = .api) throws -> String {
        let key = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard (12...4096).contains(key.utf8.count),
              key.utf8.allSatisfy({
                  (48...57).contains($0) || (65...90).contains($0) || (97...122).contains($0) || $0 == 45 || $0 == 95
              }) else { throw EngineError.invalid }
        let matchesProvider: Bool
        switch provider {
        case .chatgpt: matchesProvider = false
        case .api: matchesProvider = key.hasPrefix("sk-") && !key.hasPrefix("sk-ant-") && !key.hasPrefix("sk-or-")
        case .anthropic: matchesProvider = key.hasPrefix("sk-ant-")
        case .gemini: matchesProvider = !key.hasPrefix("sk-") && !key.hasPrefix("xai-")
        case .xai: matchesProvider = key.hasPrefix("xai-")
        case .openrouter: matchesProvider = key.hasPrefix("sk-or-")
        }
        guard matchesProvider else { throw EngineError.invalid }
        return key
    }
}

// The app creates/removes a connection. Only the extension rotates its token.
// Never insert during refresh. A delayed refresh must not recreate a deleted login.
enum Vault {
    enum Problem: Error { case locked, changed }
    private static func query(account: String = "connection") throws -> [String: Any] {
        guard let group = Bundle.main.object(forInfoDictionaryKey: "TLSharedGroup") as? String,
              !group.isEmpty, !group.contains("$") else { throw Problem.locked }
        return [kSecClass as String: kSecClassGenericPassword,
                kSecAttrAccessGroup as String: group,
                kSecAttrService as String: "TubeLens.Safari.v1",
                kSecAttrAccount as String: account,
                kSecUseDataProtectionKeychain as String: true]
    }
    private static func readData(account: String) throws -> Data? {
        var q = try query(account: account)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var raw: CFTypeRef?
        let status = SecItemCopyMatching(q as CFDictionary, &raw)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = raw as? Data else { throw Problem.locked }
        return data
    }
    static func read() throws -> Connection? {
        guard let data = try readData(account: "connection") else { return nil }
        return try JSONDecoder().decode(Connection.self, from: data)
    }
    static func create(_ grant: ChatGrant) throws {
        let item = Connection(id: UUID().uuidString, grant: grant)
        var q = try query()
        q[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        q[kSecAttrGeneric as String] = Data(item.id.utf8)
        q[kSecValueData as String] = try JSONEncoder().encode(item)
        guard SecItemAdd(q as CFDictionary, nil) == errSecSuccess else { throw Problem.locked }
    }
    static func rotate(_ item: Connection) throws {
        var q = try query()
        q[kSecAttrGeneric as String] = Data(item.id.utf8)
        let update = [kSecValueData as String: try JSONEncoder().encode(item)]
        guard SecItemUpdate(q as CFDictionary, update as CFDictionary) == errSecSuccess else { throw Problem.changed }
    }
    static func remove(_ item: Connection) throws {
        var q = try query()
        q[kSecAttrGeneric as String] = Data(item.id.utf8)
        let status = SecItemDelete(q as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw Problem.locked }
    }

    static func readAPI() throws -> APIConnection? {
        guard let data = try readData(account: "api-key") else { return nil }
        return try JSONDecoder().decode(APIConnection.self, from: data)
    }

    static func saveAPI(_ input: String, provider: TranslationProvider) throws {
        let item = APIConnection(id: UUID().uuidString, key: try APIConnection.normalizedKey(input, provider: provider),
                                 provider: provider)
        let query = try query(account: "api-key")
        let data = try JSONEncoder().encode(item)
        let values: [String: Any] = [kSecValueData as String: data, kSecAttrGeneric as String: Data(item.id.utf8)]
        let updated = SecItemUpdate(query as CFDictionary, values as CFDictionary)
        if updated == errSecSuccess { return }
        guard updated == errSecItemNotFound else { throw Problem.locked }
        var newItem = query.merging(values) { _, value in value }
        newItem[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        let added = SecItemAdd(newItem as CFDictionary, nil)
        if added == errSecDuplicateItem, SecItemUpdate(query as CFDictionary, values as CFDictionary) == errSecSuccess { return }
        guard added == errSecSuccess else { throw Problem.locked }
    }

    static func removeAPI() throws {
        let query = try query(account: "api-key")
        let result = SecItemDelete(query as CFDictionary)
        guard result == errSecSuccess || result == errSecItemNotFound else { throw Problem.locked }
    }
}
