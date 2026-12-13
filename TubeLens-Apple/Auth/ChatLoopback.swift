// SPDX-License-Identifier: GPL-3.0-only
import Foundation
import Network

// Listener, connections and continuation are accessed only on queue.
final class ChatLoopback: @unchecked Sendable {
    static let host = "127.0.0.1"
    static let path = "/auth/callback"
    private static let headerLimit = 16_384
    private static let headerEnd = Data("\r\n\r\n".utf8)

    struct Callback: Sendable {
        let code: String
        let clientID: String
        let redirect: URL
    }

    private let queue = DispatchQueue(label: "TubeLens.ChatLoopback")
    private let listener: NWListener
    private let clientID: String
    private let state: String
    private var redirect: URL?
    private var continuation: CheckedContinuation<Callback, Error>?
    private var browser: Task<Void, Never>?
    private var connections: [ObjectIdentifier: NWConnection] = [:]
    private var consumed = false
    private var outcome: Result<Callback, Error>?

    init(clientID: String, state: String) throws {
        let parameters = NWParameters.tcp
        parameters.requiredLocalEndpoint = .hostPort(host: NWEndpoint.Host(Self.host), port: .any)
        parameters.requiredInterfaceType = .loopback
        do {
            listener = try NWListener(using: parameters)
        } catch {
            throw ChatLoginError.failed
        }
        self.clientID = clientID
        self.state = state
    }

    func wait(open: @escaping @MainActor (URL) -> Void) async throws -> Callback {
        try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { continuation in
                queue.async {
                    if let outcome = self.outcome {
                        continuation.resume(with: outcome)
                        return
                    }
                    guard self.continuation == nil else {
                        continuation.resume(throwing: ChatLoginError.failed)
                        return
                    }
                    self.continuation = continuation
                    self.start(open: open)
                }
            }
        } onCancel: {
            self.queue.async { self.finish(.failure(CancellationError())) }
        }
    }

    private func start(open: @escaping @MainActor (URL) -> Void) {
        listener.stateUpdateHandler = { [weak self] state in
            guard let self else { return }
            switch state {
            case .ready:
                guard self.redirect == nil else { return }
                guard let port = self.listener.port, port.rawValue != 0,
                      let url = URL(string: "http://\(Self.host):\(port.rawValue)\(Self.path)") else {
                    self.finish(.failure(ChatLoginError.failed))
                    return
                }
                self.redirect = url
                self.browser = Task { @MainActor in
                    guard !Task.isCancelled else { return }
                    open(url)
                }
            case .failed, .cancelled:
                self.finish(.failure(ChatLoginError.failed))
            default:
                break
            }
        }
        listener.newConnectionHandler = { [weak self] connection in
            guard let self, self.outcome == nil, !self.consumed, self.connections.count < 16 else {
                connection.cancel()
                return
            }
            let identifier = ObjectIdentifier(connection)
            self.connections[identifier] = connection
            connection.stateUpdateHandler = { [weak self, weak connection] state in
                guard let self, let connection else { return }
                switch state {
                case .failed, .cancelled:
                    self.close(connection)
                default:
                    break
                }
            }
            connection.start(queue: self.queue)
            self.receive(connection, buffered: Data())
            self.queue.asyncAfter(deadline: .now() + .seconds(5)) { [weak self, weak connection] in
                guard let self, let connection else { return }
                self.close(connection)
            }
        }
        listener.start(queue: queue)
    }

    private func receive(_ connection: NWConnection, buffered: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 4096) {
            [weak self, weak connection] data, _, complete, error in
            guard let self, let connection,
                  self.connections[ObjectIdentifier(connection)] != nil else { return }
            var buffer = buffered
            if let data { buffer.append(data) }
            if let boundary = buffer.range(of: Self.headerEnd), boundary.upperBound <= Self.headerLimit {
                self.handle(connection, headers: buffer.prefix(upTo: boundary.lowerBound))
            } else if buffer.count >= Self.headerLimit {
                self.reply(connection, status: "431 Request Header Fields Too Large", body: "요청 헤더가 너무 큽니다.")
            } else if complete || error != nil {
                self.close(connection)
            } else {
                self.receive(connection, buffered: buffer)
            }
        }
    }

    private func handle(_ connection: NWConnection, headers: Data) {
        guard !consumed, let redirect, let port = redirect.port,
              let request = String(data: headers, encoding: .utf8) else {
            reply(connection, status: "400 Bad Request", body: "로그인 요청을 확인할 수 없습니다.")
            return
        }
        let lines = request.components(separatedBy: "\r\n")
        let requestLine = lines.first?.split(separator: " ", omittingEmptySubsequences: false) ?? []
        let hostHeaders = lines.dropFirst().compactMap { line -> String? in
            let pair = line.split(separator: ":", maxSplits: 1, omittingEmptySubsequences: false)
            guard pair.count == 2, pair[0].lowercased() == "host" else { return nil }
            return pair[1].trimmingCharacters(in: .whitespaces)
        }
        guard requestLine.count == 3, requestLine[0] == "GET",
              requestLine[2] == "HTTP/1.1" || requestLine[2] == "HTTP/1.0",
              hostHeaders == ["\(Self.host):\(port)"],
              requestLine[1].hasPrefix("\(Self.path)?"), !requestLine[1].contains("#"),
              let query = URLComponents(string: "http://\(Self.host):\(port)\(requestLine[1])")?.queryItems else {
            reply(connection, status: "404 Not Found", body: "이 페이지를 찾을 수 없습니다.")
            return
        }
        let grouped = Dictionary(grouping: query, by: \.name)
        guard ["state", "code", "client_id", "error"].allSatisfy({ (grouped[$0]?.count ?? 0) <= 1 }),
              let returnedState = grouped["state"]?.first?.value, statesMatch(returnedState) else {
            reply(connection, status: "400 Bad Request", body: "로그인 요청을 확인할 수 없습니다.")
            return
        }

        consumed = true
        let returnedClient = grouped["client_id"]?.first?.value
        let callbackClient: String?
        if clientID == ChatLogin.firstClient {
            callbackClient = returnedClient.flatMap { ChatLogin.validClientID($0) ? $0 : nil }
        } else {
            callbackClient = grouped["client_id"] == nil || returnedClient == clientID ? clientID : nil
        }
        guard grouped["error"] == nil, let callbackClient,
              let code = grouped["code"]?.first?.value, !code.isEmpty else {
            let denied = grouped["error"]?.first?.value == "access_denied"
            reply(connection, status: "400 Bad Request",
                  body: "로그인이 완료되지 않았습니다. TubeLens에서 다시 시도해 주세요.",
                  result: .failure(denied ? ChatLoginError.denied : ChatLoginError.invalidCallback))
            return
        }
        let callback = Callback(code: code, clientID: callbackClient, redirect: redirect)
        reply(connection, status: "200 OK",
              body: "로그인 응답을 받았습니다. 이 화면을 닫고 TubeLens에서 연결 상태를 확인해 주세요.",
              result: .success(callback))
    }

    private func statesMatch(_ returnedState: String) -> Bool {
        guard returnedState.utf8.count == state.utf8.count else { return false }
        var different: UInt8 = 0
        for (received, expected) in zip(returnedState.utf8, state.utf8) {
            different |= received ^ expected
        }
        return different == 0
    }

    private func reply(_ connection: NWConnection, status: String, body: String,
                       result: Result<Callback, Error>? = nil) {
        let headers = [
            "HTTP/1.1 \(status)", "Content-Type: text/plain; charset=utf-8",
            "Content-Length: \(body.utf8.count)", "Cache-Control: no-store", "Content-Security-Policy: default-src 'none'",
            "Referrer-Policy: no-referrer", "X-Content-Type-Options: nosniff", "Connection: close", "", "",
        ].joined(separator: "\r\n")
        connection.send(content: Data((headers + body).utf8), isComplete: true, completion: .contentProcessed {
            [weak self, weak connection] _ in
            guard let self else { return }
            if let connection { self.close(connection) }
            if let result { self.finish(result) }
        })
        if let result {
            // Finish even if the browser disconnects before the response is sent.
            queue.asyncAfter(deadline: .now() + .seconds(1)) { [weak self] in self?.finish(result) }
        }
    }

    private func close(_ connection: NWConnection) {
        guard connections.removeValue(forKey: ObjectIdentifier(connection)) != nil else { return }
        connection.stateUpdateHandler = nil
        connection.cancel()
    }

    private func finish(_ result: Result<Callback, Error>) {
        guard outcome == nil else { return }
        outcome = result
        browser?.cancel()
        browser = nil
        listener.stateUpdateHandler = nil
        listener.newConnectionHandler = nil
        listener.cancel()
        for connection in Array(connections.values) { close(connection) }
        continuation?.resume(with: result)
        continuation = nil
    }
}
