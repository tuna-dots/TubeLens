// SPDX-License-Identifier: GPL-3.0-only
import Foundation
import SwiftUI

private enum AppleUpdates {
    private struct Release: Decodable {
        let draft: Bool
        let prerelease: Bool
        let tag_name: String
    }

    private enum Failure: Error { case invalidResponse }

    private final class NoRedirect: NSObject, URLSessionTaskDelegate {
        func urlSession(
            _ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
            newRequest request: URLRequest
        ) async -> URLRequest? { nil }
    }

    static var repository: String? {
        guard let repo = Bundle.main.object(forInfoDictionaryKey: "TLUpdateRepo") as? String,
              repo.utf8.count <= 150,
              repo.range(of: #"\A[A-Za-z0-9_-]+/[A-Za-z0-9_.-]+\z"#, options: .regularExpression) != nil,
              let name = repo.split(separator: "/").last, name != ".", name != ".." else { return nil }
        return repo
    }

    static var installed: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "—"
    }

    private static func version(_ source: String) -> [Int]? {
        let parts = source.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count == 3 else { return nil }
        let values = parts.compactMap { part -> Int? in
            guard let value = Int(part), value >= 0, String(value) == part else { return nil }
            return value
        }
        return values.count == 3 ? values : nil
    }

    static func newerRelease(repo: String) async throws -> (version: String, url: URL)? {
        guard let installedVersion = version(installed),
              let url = URL(string: "https://api.github.com/repos/\(repo)/releases?per_page=30") else {
            throw Failure.invalidResponse
        }
        let settings = URLSessionConfiguration.ephemeral
        settings.httpShouldSetCookies = false
        settings.httpCookieStorage = nil
        settings.urlCredentialStorage = nil
        settings.urlCache = nil
        settings.requestCachePolicy = .reloadIgnoringLocalCacheData
        settings.timeoutIntervalForRequest = 12
        settings.timeoutIntervalForResource = 16
        let session = URLSession(configuration: settings, delegate: NoRedirect(), delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        var request = URLRequest(url: url)
        request.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        let (body, response) = try await session.bytes(for: request)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200, http.url == url else {
            throw Failure.invalidResponse
        }
        var data = Data()
        for try await byte in body {
            guard data.count < 2 * 1024 * 1024 else { throw Failure.invalidResponse }
            data.append(byte)
        }
        let releases = try JSONDecoder().decode([Release].self, from: data)
        let newer = releases.compactMap { release -> (String, [Int])? in
            guard !release.draft, !release.prerelease, release.tag_name.hasPrefix("apple-v") else { return nil }
            let label = String(release.tag_name.dropFirst("apple-v".count))
            guard let number = version(label), installedVersion.lexicographicallyPrecedes(number) else { return nil }
            return (label, number)
        }.max { $0.1.lexicographicallyPrecedes($1.1) }
        guard let (label, _) = newer,
              let releaseURL = URL(string: "https://github.com/\(repo)/releases/tag/apple-v\(label)") else { return nil }
        return (label, releaseURL)
    }
}

@MainActor struct UpdateSettings: View {
    @State private var checking = false
    @State private var notice = ""
    @State private var newer: (version: String, url: URL)?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(Copy.text("updates")).font(.title2.bold())
            Text("\(Copy.text("version")) \(AppleUpdates.installed)").foregroundStyle(.secondary)
            Button(Copy.text("checkUpdates")) { check() }.disabled(checking)
            if checking { ProgressView() }
            if !notice.isEmpty { Text(notice).font(.callout).foregroundStyle(.secondary) }
            if let newer { Link("\(Copy.text("openRelease")) \(newer.version)", destination: newer.url) }
        }
    }

    private func check() {
        newer = nil
        guard let repo = AppleUpdates.repository else {
            notice = Copy.text("updatesUnavailable")
            return
        }
        notice = ""
        checking = true
        Task {
            defer { checking = false }
            do {
                newer = try await AppleUpdates.newerRelease(repo: repo)
                if newer == nil { notice = Copy.text("updatesCurrent") }
            } catch {
                notice = Copy.text("updatesFailed")
            }
        }
    }
}
