// SPDX-License-Identifier: GPL-3.0-only
import Foundation

enum Copy {
    private struct Catalog: Decodable { let messages: [String: [String: String]] }

    private static let tables: [String: [String: String]] = {
        guard let url = Bundle.main.url(forResource: "locale", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let catalog = try? JSONDecoder().decode(Catalog.self, from: data) else { return [:] }
        return catalog.messages
    }()

    static let language = Locale.preferredLanguages.lazy.compactMap { identifier -> String? in
        let language = Locale(identifier: identifier).language
        guard let code = language.languageCode?.identifier else { return nil }
        let key = code == "zh" ? "zh-" + (language.maximalIdentifier.contains("Hant") ? "Hant" : "Hans") : code
        return tables[key] == nil ? nil : key
    }.first ?? "en"

    static func text(_ key: String) -> String {
        tables[language]?[key] ?? tables["en"]?[key] ?? key
    }
}
