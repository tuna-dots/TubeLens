// SPDX-License-Identifier: GPL-3.0-only
import CryptoKit
import Foundation
import Security

enum ChatLoginError: LocalizedError {
    case timedOut
    case denied
    case permissionMissing
    case invalidCallback
    case invalidGrant
    case invalidIdentity
    case failed

    var errorDescription: String? {
        switch self {
        case .timedOut: return "ChatGPT 로그인 시간이 만료되었습니다."
        case .denied: return "ChatGPT 로그인이 취소되었습니다."
        case .permissionMissing: return "ChatGPT 플랜 사용 권한을 허용해 주세요."
        case .invalidCallback, .invalidGrant, .invalidIdentity, .failed:
            return "ChatGPT 로그인을 완료하지 못했습니다. 다시 시도해 주세요."
        }
    }
}

enum ChatLogin {
    static let issuer = "https://auth.openai.com"
    static let firstClient = "dynamic_agent_client"
    private static let resource = "https://api.openai.com/v1"
    private static let scope = "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct"

    static func signIn(
        hostID: String,
        clientID: String?,
        open: @escaping @MainActor (URL) -> Void
    ) async throws -> ChatGrant {
        guard hostID.range(of: #"\Aurn:uuid:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\z"#,
                           options: .regularExpression) != nil,
              clientID.map(validClientID) ?? true else {
            throw ChatLoginError.failed
        }
        return try await withThrowingTaskGroup(of: ChatGrant.self) { tasks in
            tasks.addTask {
                try await authorize(hostID: hostID, clientID: clientID ?? firstClient, open: open)
            }
            tasks.addTask {
                try await Task.sleep(for: .seconds(300))
                throw ChatLoginError.timedOut
            }
            defer { tasks.cancelAll() }
            guard let result = try await tasks.next() else { throw ChatLoginError.failed }
            try Task.checkCancellation()
            return result
        }
    }

    static func validClientID(_ value: String) -> Bool {
        value != firstClient && value.range(of: #"\A[A-Za-z0-9._~-]{1,256}\z"#, options: .regularExpression) != nil
    }

    private static func authorize(
        hostID: String,
        clientID: String,
        open: @escaping @MainActor (URL) -> Void
    ) async throws -> ChatGrant {
        var activeClient = clientID
        for attempt in 0..<2 {
            try Task.checkCancellation()
            let state = try randomSecret()
            let nonce = try randomSecret()
            let verifier = try randomSecret()
            let challenge = Data(SHA256.hash(data: Data(verifier.utf8))).base64URL
            let currentClient = activeClient
            let callback = try await ChatLoopback(clientID: currentClient, state: state).wait { redirect in
                var query = [
                    ("client_id", currentClient), ("ext_agent_host_id", hostID),
                    ("response_type", "code"), ("redirect_uri", redirect.absoluteString),
                    ("resource", resource), ("scope", scope), ("state", state), ("nonce", nonce),
                    ("code_challenge_method", "S256"), ("code_challenge", challenge),
                ]
                if currentClient == firstClient { query.append(("agent_name_hint", "TubeLens")) }
                if let url = URL(string: "\(issuer)/api/accounts/authorize?\(encodeForm(query))") {
                    open(url)
                }
            }
            activeClient = callback.clientID

            let token: TokenResponse
            do {
                token = try await exchange(callback: callback, verifier: verifier)
            } catch ChatLoginError.invalidGrant where attempt == 0 {
                continue
            }

            let expires = Date().addingTimeInterval(token.expiresIn)
            let subject: String
            do {
                guard let idToken = token.idToken else { throw ChatLoginError.invalidIdentity }
                subject = try await ChatIdentity.verify(idToken, clientID: activeClient, nonce: nonce)
                let scopes = Set(token.scope?.split(whereSeparator: { $0.isWhitespace }) ?? [])
                guard scopes.contains("chatgpt.tokens.use.direct"), scopes.contains("resource.invoke") else {
                    throw ChatLoginError.permissionMissing
                }
            } catch {
                if !Task.isCancelled {
                    // Revocation uses only the issued client ID and refresh token.
                    let unverified = ChatGrant(clientID: activeClient, subject: "", access: token.access,
                                               refresh: token.refresh, expires: expires)
                    try? await ChatEngine.revoke(unverified)
                }
                throw error
            }
            try Task.checkCancellation()
            return ChatGrant(clientID: activeClient, subject: subject,
                             access: token.access, refresh: token.refresh, expires: expires)
        }
        throw ChatLoginError.failed
    }

    private struct TokenResponse: Decodable {
        let access: String
        let refresh: String
        let idToken: String?
        let tokenType: String
        let expiresIn: Double
        let scope: String?

        enum CodingKeys: String, CodingKey {
            case access = "access_token"
            case refresh = "refresh_token"
            case idToken = "id_token"
            case tokenType = "token_type"
            case expiresIn = "expires_in"
            case scope
        }
    }

    private struct TokenError: Decodable {
        let error: String
    }

    private static func exchange(callback: ChatLoopback.Callback, verifier: String) async throws -> TokenResponse {
        guard let url = URL(string: "\(issuer)/api/accounts/oauth/token") else { throw ChatLoginError.failed }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data(encodeForm([
            ("grant_type", "authorization_code"), ("client_id", callback.clientID), ("code", callback.code),
            ("code_verifier", verifier), ("redirect_uri", callback.redirect.absoluteString), ("resource", resource),
        ]).utf8)
        let (data, status) = try await requestData(request, maximumBytes: 131_072)
        let decoder = JSONDecoder()
        guard (200..<300).contains(status) else {
            if (try? decoder.decode(TokenError.self, from: data))?.error == "invalid_grant" {
                throw ChatLoginError.invalidGrant
            }
            throw ChatLoginError.failed
        }
        guard let token = try? decoder.decode(TokenResponse.self, from: data),
              token.tokenType.lowercased() == "bearer", !token.access.isEmpty, !token.refresh.isEmpty,
              token.expiresIn.isFinite, token.expiresIn > 0 else {
            throw ChatLoginError.failed
        }
        return token
    }

    private final class NoRedirect: NSObject, URLSessionTaskDelegate {
        func urlSession(
            _ session: URLSession,
            task: URLSessionTask,
            willPerformHTTPRedirection response: HTTPURLResponse,
            newRequest request: URLRequest,
            completionHandler: @escaping (URLRequest?) -> Void
        ) {
            completionHandler(nil)
        }
    }

    static func requestData(_ request: URLRequest, maximumBytes: Int) async throws -> (Data, Int) {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 10
        configuration.timeoutIntervalForResource = 10
        configuration.urlCache = nil
        configuration.httpCookieStorage = nil
        let session = URLSession(configuration: configuration, delegate: NoRedirect(), delegateQueue: nil)
        defer { session.finishTasksAndInvalidate() }
        do {
            let (data, response) = try await session.data(for: request)
            try Task.checkCancellation()
            guard let http = response as? HTTPURLResponse, data.count <= maximumBytes else {
                throw ChatLoginError.failed
            }
            return (data, http.statusCode)
        } catch {
            try Task.checkCancellation()
            throw ChatLoginError.failed
        }
    }

    private static func randomSecret() throws -> String {
        var bytes = Data(count: 32)
        let status = bytes.withUnsafeMutableBytes { (buffer: UnsafeMutableRawBufferPointer) in
            guard let address = buffer.baseAddress else { return errSecParam }
            return SecRandomCopyBytes(kSecRandomDefault, buffer.count, address)
        }
        guard status == errSecSuccess else { throw ChatLoginError.failed }
        return bytes.base64URL
    }

    private static func encodeForm(_ fields: [(String, String)]) -> String {
        let unreserved = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~")
        return fields.map { name, value in
            "\(name)=\(value.addingPercentEncoding(withAllowedCharacters: unreserved) ?? "")"
        }.joined(separator: "&")
    }
}

private extension Data {
    var base64URL: String {
        base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }
}
