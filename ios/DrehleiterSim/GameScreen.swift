import SwiftUI
import WebKit

struct GameScreen: View {
    @State private var restartID = UUID()
    @State private var error: String?

    var body: some View {
        ZStack {
            Color(red: 0.055, green: 0.063, blue: 0.075)
                .ignoresSafeArea()
            GameWebView(onFailure: { error = $0 })
                .id(restartID)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            if let error {
                VStack(spacing: 16) {
                    Text("Drehleiter.Sim")
                        .font(.title2.bold())
                    Text(error)
                        .multilineTextAlignment(.center)
                        .font(.body)
                    Button("Neu starten") {
                        self.error = nil
                        restartID = UUID()
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(.red)
                }
                .padding(24)
                .frame(maxWidth: 420)
                .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16))
                .padding()
            }
        }
    }
}

/// The packaged Three.js prototype runs locally in WebKit. No server, login or
/// network access is required. Simulation and controls are defined in the HTML.
struct GameWebView: UIViewRepresentable {
    var onFailure: (String) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(onFailure: onFailure)
    }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.defaultWebpagePreferences.allowsContentJavaScript = true
        config.allowsInlineMediaPlayback = true
        // Prevent arbitrary pop-ups or navigation away from the offline game.
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.isOpaque = false
        webView.backgroundColor = UIColor(red: 0.055, green: 0.063, blue: 0.075, alpha: 1)
        webView.scrollView.backgroundColor = webView.backgroundColor
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        #if DEBUG
        if #available(iOS 16.4, *) { webView.isInspectable = true }
        #endif

        guard let url = Bundle.main.url(forResource: "DrehleiterGame", withExtension: "html") else {
            context.coordinator.fail("Die mitgelieferte Spieldatei fehlt im App-Bundle.")
            return webView
        }
        context.coordinator.gameURL = url.standardizedFileURL
        webView.loadFileURL(url, allowingReadAccessTo: url)
        context.coordinator.watchStartup(in: webView)
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    static func dismantleUIView(_ uiView: WKWebView, coordinator: Coordinator) {
        coordinator.cancelWatchdog()
        uiView.stopLoading()
        uiView.navigationDelegate = nil
    }

    final class Coordinator: NSObject, WKNavigationDelegate {
        private let onFailure: (String) -> Void
        private var watchdog: DispatchWorkItem?
        private var didFail = false
        var gameURL: URL?

        init(onFailure: @escaping (String) -> Void) {
            self.onFailure = onFailure
        }

        func fail(_ message: String) {
            guard !didFail else { return }
            didFail = true
            cancelWatchdog()
            DispatchQueue.main.async { [onFailure] in onFailure(message) }
        }

        func watchStartup(in webView: WKWebView) {
            cancelWatchdog()
            let item = DispatchWorkItem { [weak self, weak webView] in
                guard let self, let webView else { return }
                webView.evaluateJavaScript("({ready: window.__dlFirstFrame === true, failed: window.__dlPreviewFailed === true, status: document.getElementById('load')?.textContent || ''})") { result, error in
                    if let error {
                        self.fail("JavaScript konnte nicht gestartet werden: \(error.localizedDescription)")
                        return
                    }
                    guard let info = result as? [String: Any] else {
                        self.fail("WebKit hat keinen Spielstatus geliefert.")
                        return
                    }
                    if (info["ready"] as? Bool) != true || (info["failed"] as? Bool) == true {
                        self.fail((info["status"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "Es konnte keine 3D-Szene angezeigt werden.")
                    }
                }
            }
            watchdog = item
            DispatchQueue.main.asyncAfter(deadline: .now() + 40, execute: item)
        }

        func cancelWatchdog() {
            watchdog?.cancel()
            watchdog = nil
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
