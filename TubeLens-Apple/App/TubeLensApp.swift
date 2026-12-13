// SPDX-License-Identifier: GPL-3.0-only
import SwiftUI
import CryptoKit
#if os(iOS)
import SafariServices
#else
import AppKit
#endif

private let tr = Copy.text

#if os(iOS)
private struct LoginPage: Identifiable {
    let id = UUID()
    let url: URL
}
private struct SystemBrowser: UIViewControllerRepresentable {
    let url: URL
    func makeUIViewController(context: Context) -> SFSafariViewController {
        SFSafariViewController(url: url)
    }
    func updateUIViewController(_ controller: SFSafariViewController, context: Context) {}
}
#endif

@MainActor private final class Account: ObservableObject {
    @Published var connected = false
    @Published var busy = false
    @Published var notice = ""
    @Published var accepted = false
    #if os(iOS)
    @Published var page: LoginPage?
    #endif
    private var job: Task<Void, Never>?
    private let settings = UserDefaults.standard

    func check() {
        guard !busy else { return }
        do { connected = try Vault.read() != nil }
        catch { notice = tr("keychainError") }
    }
    private func present(_ url: URL) {
        guard job?.isCancelled == false else { return }
        #if os(iOS)
        page = LoginPage(url: url)
        #else
        if !NSWorkspace.shared.open(url) { cancel() }
        #endif
    }
    func cancel() { job?.cancel() }
    func login() {
        guard accepted, !connected, !busy else { return }
        busy = true
        notice = tr("signInBrowser")
        job = Task {
            defer {
                busy = false
                job = nil
                #if os(iOS)
                page = nil
                #endif
                check()
            }
            let host = settings.string(forKey: "host") ?? "urn:uuid:" + UUID().uuidString.lowercased()
            settings.set(host, forKey: "host")
            let previous = settings.dictionary(forKey: "registration") as? [String:String]
            do {
                let grant = try await ChatLogin.signIn(hostID: host, clientID: previous?["client"]) { [weak self] url in
                    self?.present(url)
                }
                let fingerprint = Data(SHA256.hash(data: Data((host + "|" + grant.clientID + "|" + grant.subject).utf8))).base64EncodedString()
                do {
                    try Task.checkCancellation()
                    if let previous, previous["binding"] != fingerprint { throw Vault.Problem.changed }
                    try Vault.create(grant)
                    settings.set(["client":grant.clientID, "binding":fingerprint], forKey: "registration")
                } catch {
                    try? await ChatEngine.revoke(grant)
                    throw error
                }
                notice = tr("openPopup")
            } catch {
                if Task.isCancelled {
                    notice = tr("cancelled")
                } else {
                    notice = tr("signInFailed")
                }
            }
        }
    }
    func disconnect() {
        guard !busy, connected else { return }
        busy = true
        accepted = false
        Task {
            defer { busy = false; check() }
            do {
                guard let item = try Vault.read() else { return }
                try Vault.remove(item)
                connected = false
                do {
                    try await ChatEngine.revoke(item.grant)
                    notice = tr("disconnected")
                } catch {
                    notice = tr("revokeFailed")
                }
            } catch { notice = tr("keychainError") }
        }
    }
}

@MainActor private struct APISettings: View {
    @State private var key = ""
    @State private var provider: TranslationProvider?
    @State private var saved: TranslationProvider?
    @State private var accepted = false
    @State private var notice = ""
    @Environment(\.scenePhase) private var phase

    var body: some View {
        VStack(alignment: .leading, spacing: 15) {
            Label(tr("apiKey"), systemImage: "key").font(.headline)
            if let saved {
                Text(tr("savedKey").replacingOccurrences(of: "%s", with: saved.displayName))
            }
            Picker(tr("providerLabel"), selection: $provider) {
                Text(tr("chooseProvider")).tag(Optional<TranslationProvider>.none)
                ForEach(TranslationProvider.allCases.filter(\.isPersonalAPI), id: \.self) { option in
                    Text(option.displayName).tag(Optional(option))
                }
            }
            if let provider {
                Text(tr("personalAppNotice").replacingOccurrences(of: "%s", with: provider.displayName))
                if provider == .openrouter { Text(tr("routerNotice")) }
                Toggle(tr("personalAccept"), isOn: $accepted)
                SecureField(tr("apiKey"), text: $key)
                    #if os(iOS)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    #endif
                    .textFieldStyle(.roundedBorder)
                if let url = provider.keyManagementURL {
                    Link(tr("getAPIKey"), destination: url)
                        .font(.callout)
                }
                Button(tr(saved == nil ? "saveKey" : "replaceKey")) { save(provider) }
                    .disabled(!accepted || key.isEmpty)
            }
            if saved != nil { Button(tr("deleteKey"), role: .destructive) { remove() } }
            if !notice.isEmpty { Text(notice).font(.callout).foregroundStyle(.secondary) }
        }
        .padding(20).background(.quaternary, in: RoundedRectangle(cornerRadius: 18))
        .onAppear { check() }
        .onChange(of: provider) { _, _ in key = ""; accepted = false; notice = "" }
        .onChange(of: phase) { _, newPhase in if newPhase == .active { check() } }
    }

    private func check() {
        do { saved = try Vault.readAPI()?.provider }
        catch { notice = tr("keychainError") }
    }

    private func save(_ provider: TranslationProvider) {
        guard accepted else { return }
        defer { key = ""; accepted = false }
        do {
            try Vault.saveAPI(key, provider: provider)
            saved = provider
            notice = tr("openPopup")
        } catch EngineError.invalid {
            notice = tr("invalidPersonalKey")
        } catch {
            notice = tr("keychainError")
        }
    }

    private func remove() {
        key = ""
        accepted = false
        do {
            try Vault.removeAPI()
            saved = nil
            notice = tr("keyRemoved")
        } catch { notice = tr("keychainError") }
    }
}

@MainActor private struct Home: View {
    @StateObject private var account = Account()
    @Environment(\.scenePhase) private var phase

    private var sponsorURL: URL? {
        guard let target = Bundle.main.object(forInfoDictionaryKey: "TLSponsorURL") as? String else {
            return nil
        }
        return URL(string: target)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                HStack {
                    Image("TubeLensMark").resizable().frame(width: 32, height: 32).accessibilityHidden(true)
                    Text("TubeLens").font(.largeTitle.bold())
                    Spacer()
                    Text("Safari").foregroundStyle(.secondary)
                }
                VStack(alignment: .leading, spacing: 15) {
                    Label(tr(account.connected ? "chatConnected" : "chatgpt"),
                          systemImage: account.connected ? "checkmark.circle.fill" : "person.crop.circle")
                        .font(.headline)
                    Text(tr("chatAppNotice"))
                    if account.connected {
                        Button(tr("disconnect"), role: .destructive) { account.disconnect() }
                            .disabled(account.busy)
                    } else if account.busy {
                        HStack { ProgressView(); Button(tr("cancel")) { account.cancel() } }
                    } else {
                        Toggle(tr("chatAccept"), isOn: $account.accepted)
                        Button(tr("signIn")) { account.login() }
                            .buttonStyle(.borderedProminent).controlSize(.large).disabled(!account.accepted)
                    }
                    if !account.notice.isEmpty { Text(account.notice).font(.callout).foregroundStyle(.secondary) }
                }
                .padding(20).background(.quaternary, in: RoundedRectangle(cornerRadius: 18))
                APISettings()
                Text(tr("setupSafari")).font(.title2.bold())
                #if os(iOS)
                Text(tr("setupIOS"))
                #else
                Text(tr("setupMac"))
                #endif
                Text(tr("setupYouTube"))
                Text(tr("hint")).foregroundStyle(.secondary)
                UpdateSettings()
                if let sponsorURL {
                    Link("GitHub Sponsors", destination: sponsorURL).font(.footnote)
                }
            }.frame(maxWidth: 520, alignment: .leading).padding(24).frame(maxWidth: .infinity)
        }
        .onAppear { account.check() }
        .environment(\.layoutDirection, Copy.language == "ar" ? .rightToLeft : .leftToRight)
        .onChange(of: phase) { _, newPhase in if newPhase == .active { account.check() } }
        #if os(iOS)
        // Closing Safari can race token verification. The separate Cancel button
        // and the bounded callback timeout own cancellation, not sheet dismissal.
        .sheet(item: $account.page) { page in
            SystemBrowser(url: page.url).ignoresSafeArea()
        }
        #else
        .frame(minWidth: 440, idealWidth: 520, minHeight: 540, idealHeight: 610)
        #endif
    }
}

@main struct TubeLensApp: App {
    var body: some Scene {
        #if os(macOS)
        Window("TubeLens", id: "main") { Home() }
        #else
        WindowGroup { Home() }
        #endif
    }
}
