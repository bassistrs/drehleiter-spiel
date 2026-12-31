import SwiftUI
import WebKit

@MainActor
struct GameScreen: View {
    @StateObject private var ota = OTAStore()
    @Environment(\.scenePhase) private var scenePhase
    @State private var restartID = UUID()
    @State private var error: String?
    @State private var showUpdates = false
    @State private var needsWebReload = false
    @State private var automaticRecoveryUsed = false

    var body: some View {
        ZStack(alignment: .bottom) {
            Color(red: 0.055, green: 0.063, blue: 0.075)
                .ignoresSafeArea()
            if let url = ota.gameURL {
                GameWebView(gameURL: url, onReady: {
                    ota.didStart()
                    Task { await ota.check() }
                }, onFailure: { message, wasReady in
                    if ota.fallbackAfterFailure(message, wasReady: wasReady) {
                        restartID = UUID()
                    } else if wasReady && !automaticRecoveryUsed {
                        // A suspended WebKit process can be reclaimed by iOS.
                        // Reload the SAME installed update, never reject it.
                        automaticRecoveryUsed = true
                        if scenePhase == .active { restartID = UUID() }
                        else { needsWebReload = true }
                    } else {
                        error = message
                    }
                })
                .id(restartID)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            if OTAStore.enabled {
                Button {
                    showUpdates = true
                } label: {
                    HStack(spacing: 4) {
                        Image(systemName: ota.availableSequence == nil ? "arrow.triangle.2.circlepath" : "arrow.down.circle.fill")
                        Text(ota.availableSequence == nil ? "OTA \(ota.currentSequence)" : "Update \(ota.availableSequence!)")
                    }
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(ota.availableSequence == nil ? Color.white : Color.green)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 8)
                    .background(.black.opacity(0.78), in: Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Spielstand und Updates öffnen")
                .padding(.bottom, 8)
            }
            if let error {
                VStack(spacing: 16) {
                    Text("Drehleiter.Sim").font(.title2.bold())
                    Text(error).multilineTextAlignment(.center).font(.body)
                    Button("Neu starten") {
                        self.error = nil
                        automaticRecoveryUsed = false
                        restartID = UUID()
                    }
                    .buttonStyle(.borderedProminent).tint(.red)
                    if !ota.usingBundled {
                        Button("Mitgelieferten Stand OTA \(OTAStore.bundledSequence) laden") {
                            ota.useBundled()
                            self.error = nil
                            automaticRecoveryUsed = false
                            restartID = UUID()
                        }
                        .buttonStyle(.bordered)
                    }
                }
                .padding(24)
                .frame(maxWidth: 420)
                .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16))
                .padding()
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .task {
            if ota.gameURL == nil { error = "Die mitgelieferte Spieldatei fehlt im App-Bundle." }
            await ota.check()
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active {
                if needsWebReload {
                    needsWebReload = false
                    error = nil
                    restartID = UUID()
                } else { automaticRecoveryUsed = false }
                Task { await ota.check() }
            }
        }
        .sheet(isPresented: $showUpdates) {
            VStack(alignment: .leading, spacing: 16) {
                HStack {
                    Text("Spielstand").font(.title2.bold())
                    Spacer()
                    Button("Schließen") { showUpdates = false }
                }
                Text("App \(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "–") · Build \(Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "–")")
                    .foregroundStyle(.secondary)
                Text(ota.usingBundled ? "Mitgelieferte Version · OTA \(ota.currentSequence)" : "OTA \(ota.currentSequence)")
                    .font(.title3.bold())
                Text(ota.status).font(.callout)
                Button {
                    Task { await ota.check(force: true) }
                } label: {
                    HStack {
                        if ota.checking { ProgressView() }
                        Text(ota.checking ? "Prüfe …" : "Auf Updates prüfen")
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered).disabled(ota.checking)
                if let sequence = ota.availableSequence {
                    Button {
                        if ota.applyPending() {
                            showUpdates = false
                            error = nil
                            needsWebReload = false
                            automaticRecoveryUsed = false
                            restartID = UUID()
                        }
                    } label: {
                        Text("OTA \(sequence) laden – Einsatz neu starten")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                }
                if let sequence = ota.retryBlockedSequence {
                    Button("OTA \(sequence) erneut herunterladen") {
                        Task { await ota.check(force: true, retryBlocked: true) }
                    }
                    .buttonStyle(.bordered).disabled(ota.checking)
                }
                if !ota.usingBundled || ota.availableSequence != nil {
                    Button("Mitgelieferten Stand OTA \(OTAStore.bundledSequence) laden") {
                        ota.useBundled()
                        showUpdates = false
                        error = nil
                        restartID = UUID()
                    }
                    .buttonStyle(.bordered)
                }
                Text("Der interne Testkanal lädt nur kompatible Spielupdates. Ohne Internet bleibt der letzte funktionierende Stand verfügbar.")
                    .font(.footnote).foregroundStyle(.secondary)
                Spacer(minLength: 0)
            }
            .padding(24)
            .presentationDetents([.medium, .large])
        }
    }
}

/// Self-contained web game: no native bridge or arbitrary external navigation.
/// All HTTP/HTTPS and WebSocket requests from the web content are blocked;
/// only OTAStore can fetch the specifically configured update channel.
struct GameWebView: UIViewRepresentable {
    let gameURL: URL
    var onReady: () -> Void
    var onFailure: (String, Bool) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onReady: onReady, onFailure: onFailure)
    }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.defaultWebpagePreferences.allowsContentJavaScript = true
        config.allowsInlineMediaPlayback = true
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.websiteDataStore = .nonPersistent()
        let webView = WKWebView(frame: .zero, configuration: config)
        let coordinator = context.coordinator
        webView.navigationDelegate = coordinator
        webView.isOpaque = false
        webView.backgroundColor = UIColor(red: 0.055, green: 0.063, blue: 0.075, alpha: 1)
        webView.scrollView.backgroundColor = webView.backgroundColor
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        #if DEBUG
        if #available(iOS 16.4, *) { webView.isInspectable = true }
        #endif

        coordinator.gameURL = gameURL.standardizedFileURL
        let rules = """
        [{"trigger":{"url-filter":"^https?://"},"action":{"type":"block"}},{"trigger":{"url-filter":"^wss?://"},"action":{"type":"block"}}]
        """
        WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "DLSim-NoNetwork-v1", encodedContentRuleList: rules) { list, _ in
            DispatchQueue.main.async {
                guard coordinator.active else { return }
                if let list {
                    webView.configuration.userContentController.add(list)
                    webView.loadFileURL(gameURL, allowingReadAccessTo: gameURL)
                    coordinator.watchStartup(in: webView)
                } else {
                    // The bundled game also has a restrictive CSP, but never execute
                    // downloaded content if the native network block failed to install.
                    if gameURL == Bundle.main.url(forResource: "DrehleiterGame", withExtension: "html") {
                        webView.loadFileURL(gameURL, allowingReadAccessTo: gameURL)
                        coordinator.watchStartup(in: webView)
                    } else {
                        coordinator.fail("Die Sicherheitsregeln für das Spielupdate konnten nicht geladen werden.")
                    }
                }
            }
        }
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    static func dismantleUIView(_ uiView: WKWebView, coordinator: Coordinator) {
        coordinator.active = false
        coordinator.cancelWatchdog()
        uiView.stopLoading()
        uiView.navigationDelegate = nil
    }

    final class Coordinator: NSObject, WKNavigationDelegate {
        private let onReady: () -> Void
        private let onFailure: (String, Bool) -> Void
        private var watchdog: DispatchWorkItem?
        private var deadlineTask: DispatchWorkItem?
        private var didFail = false
        private var didStart = false
        var active = true
        var gameURL: URL?

        init(onReady: @escaping () -> Void, onFailure: @escaping (String, Bool) -> Void) {
            self.onReady = onReady
            self.onFailure = onFailure
        }

        func fail(_ message: String) {
            guard active, !didFail else { return }
            didFail = true
            cancelWatchdog()
            DispatchQueue.main.async { [weak self] in
                guard let self, self.active else { return }
                self.onFailure(message, self.didStart)
            }
        }

        func watchStartup(in webView: WKWebView) {
            cancelWatchdog()
            let deadline = Date().addingTimeInterval(40)
            let hardLimit = DispatchWorkItem { [weak self] in
                guard let self, self.active, !self.didStart else { return }
                self.fail("Zeitüberschreitung beim Start der 3D-Szene.")
            }
            deadlineTask = hardLimit
            DispatchQueue.main.asyncAfter(deadline: .now() + 40, execute: hardLimit)
            poll(webView, deadline: deadline)
        }

        private func poll(_ webView: WKWebView, deadline: Date) {
            guard active, !didFail, !didStart else { return }
            let item = DispatchWorkItem { [weak self, weak webView] in
                guard let self, let webView, self.active, !self.didFail else { return }
                webView.evaluateJavaScript("({ready: window.__dlFirstFrame === true, failed: window.__dlPreviewFailed === true, status: document.getElementById('load')?.textContent || ''})") { result, _ in
                    guard self.active, !self.didFail else { return }
                    let info = result as? [String: Any]
                    if (info?["ready"] as? Bool) == true && (info?["failed"] as? Bool) != true {
                        self.didStart = true
                        self.cancelWatchdog()
                        self.onReady()
                    } else if (info?["failed"] as? Bool) == true || Date() >= deadline {
                        self.fail((info?["status"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "Es konnte keine 3D-Szene angezeigt werden.")
                    } else {
                        self.poll(webView, deadline: deadline)
                    }
                }
            }
            watchdog = item
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.75, execute: item)
        }

        func cancelWatchdog() {
            watchdog?.cancel()
            watchdog = nil
            deadlineTask?.cancel()
            deadlineTask = nil
        }

        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let gameURL, let url = navigationAction.request.url, url.isFileURL else {
                decisionHandler(.cancel)
                return
            }
            decisionHandler(url.standardizedFileURL == gameURL ? .allow : .cancel)
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            guard (error as NSError).code != NSURLErrorCancelled else { return }
            fail("Das Spiel konnte nicht geladen werden: \(error.localizedDescription)")
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            guard (error as NSError).code != NSURLErrorCancelled else { return }
            fail("Fehler beim Öffnen des Spiels: \(error.localizedDescription)")
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            fail("Der WebKit-Spielprozess wurde beendet. Bitte starte das Spiel neu.")
        }
    }
}
