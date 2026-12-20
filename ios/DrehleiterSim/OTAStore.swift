import Foundation
import SwiftUI
import CryptoKit

/// This channel is compiled into our private TestFlight configuration only.
/// The web game is a single, self-contained HTML file. The native runtime is
/// never updated over the air.
@MainActor
final class OTAStore: ObservableObject {
    nonisolated static let runtime = "ios-web-v1"
    nonisolated static let channel = "internal-test"
    #if DLSIM_OTA_TEST
    nonisolated static let enabled = true
    #else
    nonisolated static let enabled = false
    #endif

    struct Manifest: Codable, Equatable {
        let schema: Int
        let runtime: String
        let channel: String
        let sequence: Int
        let commit: String
        let sha256: String
        let bytes: Int

        var valid: Bool {
            schema == 1 && runtime == OTAStore.runtime && channel == OTAStore.channel &&
            sequence > 0 && sequence < 1_000_000_000 &&
            commit.count == 40 && commit.allSatisfy { "0123456789abcdef".contains($0) } &&
            sha256.count == 64 && sha256.allSatisfy { "0123456789abcdef".contains($0) } &&
            bytes >= 16_384 && bytes <= 10_000_000
        }
    }

    private struct Storage: Codable {
        var active: Manifest?
        var pending: Manifest?
        var booting: Manifest?
        var blockedThrough = 0
    }

    private enum UpdateError: LocalizedError {
        case invalidManifest, invalidDownload, unavailable
        var errorDescription: String? {
            switch self {
            case .invalidManifest: return "Der Update-Kanal enthält keine kompatible Version."
            case .invalidDownload: return "Die Update-Datei ist unvollständig oder ungültig."
            case .unavailable: return "Der Update-Kanal ist gerade nicht erreichbar."
            }
        }
    }

    private final class NoRedirect: NSObject, URLSessionTaskDelegate {
        func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                        newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
            completionHandler(nil)
        }
    }

    @Published private(set) var gameURL: URL?
    @Published private(set) var currentSequence = 0
    @Published private(set) var availableSequence: Int?
    @Published private(set) var checking = false
    @Published private(set) var status = "Installierter Spielstand ist bereit."

    private let bundledURL = Bundle.main.url(forResource: "DrehleiterGame", withExtension: "html")
    private let directory: URL
    private var storage = Storage()
    private var selected: Manifest?
    private var lastCheck = Date.distantPast
    private let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 15
        config.timeoutIntervalForResource = 35
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.httpShouldSetCookies = false
        config.urlCache = nil
        return URLSession(configuration: config, delegate: NoRedirect(), delegateQueue: nil)
    }()

    init() {
        directory = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("DLSimOTA", isDirectory: true)
            .appendingPathComponent(Self.runtime, isDirectory: true)
        gameURL = bundledURL
        guard Self.enabled else { return }
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            var noBackup = directory
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            try? noBackup.setResourceValues(values)
            if let data = try? Data(contentsOf: stateURL), let decoded = try? JSONDecoder().decode(Storage.self, from: data) {
                storage = decoded
            }
            // An unconfirmed run was interrupted; do not loop into that version again.
            if let failed = storage.booting {
                reject(failed)
                try save()
                status = "Letzter Update-Start wurde unterbrochen. Verwende den letzten funktionierenden Stand."
            }
            if let candidate = storage.pending, candidate.valid,
               candidate.sequence > max(storage.active?.sequence ?? 0, storage.blockedThrough),
               let url = checkedURL(candidate) {
                try begin(candidate, url: url)
            } else {
                storage.pending = nil
                restoreActive()
                try save()
            }
            syncAvailable()
            cleanup()
        } catch {
            selected = nil
            gameURL = bundledURL
            currentSequence = 0
            status = "Lokaler Update-Speicher nicht verfügbar. Verwende die mitgelieferte Version."
        }
    }

    private var stateURL: URL { directory.appendingPathComponent("state.json") }
    private func localURL(_ m: Manifest) -> URL {
        directory.appendingPathComponent("game-\(m.sequence)-\(m.sha256).html")
    }

    private func save() throws {
        try JSONEncoder().encode(storage).write(to: stateURL, options: .atomic)
    }

    private func digest(_ data: Data) -> String {
        SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }

    private func checkedURL(_ m: Manifest) -> URL? {
        guard m.valid else { return nil }
        let url = localURL(m)
        guard let size = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize, size == m.bytes,
              let data = try? Data(contentsOf: url, options: .mappedIfSafe), digest(data) == m.sha256 else { return nil }
        return url
    }

    private func select(_ m: Manifest?, url: URL?) {
        selected = m
        currentSequence = m?.sequence ?? 0
        gameURL = url
    }

    private func restoreActive() {
        if let m = storage.active, let url = checkedURL(m) {
            select(m, url: url)
        } else {
            if let invalid = storage.active { reject(invalid) }
            select(nil, url: bundledURL)
        }
    }

    private func reject(_ m: Manifest) {
        storage.blockedThrough = max(storage.blockedThrough, m.sequence)
        if storage.pending == m { storage.pending = nil }
        if storage.active == m { storage.active = nil }
        if storage.booting == m { storage.booting = nil }
    }

    private func begin(_ m: Manifest, url: URL) throws {
        storage.booting = m
        // Persist the attempt before executing remote game code.
        try save()
        select(m, url: url)
        syncAvailable()
        status = "Starte OTA \(m.sequence) …"
    }

    private func syncAvailable() {
        let m = storage.pending
        availableSequence = (m != selected && (m?.sequence ?? 0) > max(currentSequence, storage.blockedThrough)) ? m?.sequence : nil
    }

    /// The standard game boot signal is emitted only after its first rendered frame.
    func didStart() {
        if let m = selected, storage.booting == m {
            // Previous active remains available until this new game succeeds.
            storage.active = m
            storage.pending = nil
            storage.booting = nil
            do {
                try save()
                status = "OTA \(m.sequence) erfolgreich gestartet."
                cleanup()
            } catch {
                status = "OTA \(m.sequence) gestartet, konnte aber nicht dauerhaft bestätigt werden."
            }
        }
        syncAvailable()
    }

    /// Return true if a failed OTA can be replaced by a known-good version.
    func fallbackAfterFailure() -> Bool {
        guard let m = selected else { return false }
        reject(m)
        restoreActive()
        try? save()
        syncAvailable()
        cleanup()
        status = "OTA \(m.sequence) konnte nicht gestartet werden. Letzter funktionierender Stand geladen."
        return true
    }

    func applyPending() -> Bool {
        guard let m = storage.pending, m.sequence > max(currentSequence, storage.blockedThrough),
              let url = checkedURL(m) else { return false }
        do {
            try begin(m, url: url)
            return true
        } catch {
            status = "Die neue Version konnte nicht gespeichert werden."
            return false
        }
    }

    /// Manual recovery, also available when networking is offline.
    func useBundled() {
        if let m = selected { reject(m) }
        if let m = storage.pending { reject(m) }
        if let m = storage.active { reject(m) }
        storage.booting = nil
        select(nil, url: bundledURL)
        try? save()
        syncAvailable()
        cleanup()
        status = "Mitgelieferter Spielstand aktiv. Neuere OTA-Versionen bleiben möglich."
    }

    private func cleanup() {
        let keep = Set([storage.active, storage.pending, storage.booting, selected].compactMap { $0 }.map { localURL($0).lastPathComponent })
        guard let urls = try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil) else { return }
        for url in urls where url.lastPathComponent.hasPrefix("game-") && !keep.contains(url.lastPathComponent) {
            try? FileManager.default.removeItem(at: url)
        }
    }

    // Only the existing public game repository is trusted. The manifest never
    // supplies a network address: a validated immutable git SHA determines it.
    private func download(_ url: URL, maxBytes: Int) async throws -> Data {
        guard url.scheme == "https", url.host == "raw.githubusercontent.com" else { throw UpdateError.unavailable }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
        request.setValue("no-cache", forHTTPHeaderField: "Cache-Control")
        let (file, response) = try await session.download(for: request)
        defer { try? FileManager.default.removeItem(at: file) }
        guard let http = response as? HTTPURLResponse, http.statusCode == 200,
              http.url == url else { throw UpdateError.unavailable }
        guard let size = try file.resourceValues(forKeys: [.fileSizeKey]).fileSize,
              size > 0, size <= maxBytes else { throw UpdateError.invalidDownload }
        return try Data(contentsOf: file, options: .mappedIfSafe)
    }

    func check(force: Bool = false) async {
        guard Self.enabled, !checking, storage.booting == nil,
              force || Date().timeIntervalSince(lastCheck) > 30 else { return }
        checking = true
        lastCheck = Date()
        defer { checking = false }
        do {
            let stamp = Int(Date().timeIntervalSince1970)
            let manifestURL = URL(string: "https://raw.githubusercontent.com/bassistrs/drehleiter-spiel/refs/heads/codex/ota-test/ota/manifest.json?t=\(stamp)")!
            let data = try await download(manifestURL, maxBytes: 16_384)
            let m = try JSONDecoder().decode(Manifest.self, from: data)
            guard m.valid else { throw UpdateError.invalidManifest }
            let newest = [currentSequence, storage.active?.sequence ?? 0, storage.pending?.sequence ?? 0, storage.blockedThrough].max() ?? 0
            guard m.sequence > newest else {
                syncAvailable()
                status = availableSequence == nil ? "Du hast den aktuellen kompatiblen Spielstand." : "OTA \(availableSequence!) ist bereit."
                return
            }
            let source = URL(string: "https://raw.githubusercontent.com/bassistrs/drehleiter-spiel/\(m.commit)/ios/DrehleiterSim/Game/DrehleiterGame.html")!
            let payload = try await download(source, maxBytes: m.bytes)
            guard payload.count == m.bytes, digest(payload) == m.sha256,
                  let html = String(data: payload, encoding: .utf8),
                  html.contains("DLSim-OTA-Runtime: ios-web-v1"),
                  html.contains("connect-src 'none'") else { throw UpdateError.invalidDownload }
            // A valid update is staged atomically; the running scene is never interrupted.
            try payload.write(to: localURL(m), options: .atomic)
            storage.pending = m
            try save()
            syncAvailable()
            cleanup()
            status = "OTA \(m.sequence) bereit. Lade den neuen Spielstand, wenn du möchtest."
        } catch {
            status = "Update-Prüfung nicht abgeschlossen. Der installierte Spielstand bleibt nutzbar."
        }
    }
}
