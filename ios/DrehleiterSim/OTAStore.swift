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
    // Build 4 ships the exact, device-confirmed OTA 13 payload. Fallback can
    // never return the player to the obsolete Build 3 bundle.
    nonisolated static let bundledSequence = 13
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
        var previous: Manifest?
        var lastFailure: String?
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
    @Published private(set) var currentSequence = OTAStore.bundledSequence
    @Published private(set) var availableSequence: Int?
    @Published private(set) var retryBlockedSequence: Int?
    var usingBundled: Bool { selected == nil }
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
        currentSequence = Self.bundledSequence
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
            // Old Build 3 data is migrated in place: the bundled baseline is
            // now OTA 13, so obsolete cached versions cannot supersede it.
            if let active = storage.active, active.sequence <= Self.bundledSequence { storage.active = nil }
            if let previous = storage.previous, previous.sequence <= Self.bundledSequence { storage.previous = nil }
            if let failed = storage.booting {
                if failed.sequence > Self.bundledSequence {
                    reject(failed)
                    storage.lastFailure = "OTA \(failed.sequence): erster Start wurde unterbrochen."
                    status = "Letzter Update-Start wurde unterbrochen. Der bestätigte Stand bleibt erhalten."
                } else { storage.booting = nil }
                try save()
            }
            if let candidate = storage.pending, candidate.valid,
               candidate.sequence > max(Self.bundledSequence, storage.active?.sequence ?? 0, storage.blockedThrough),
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
            currentSequence = Self.bundledSequence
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
        currentSequence = m?.sequence ?? Self.bundledSequence
        gameURL = url
    }

    private func restoreActive() {
        if let m = storage.active, m.sequence > Self.bundledSequence {
            if let url = checkedURL(m) { select(m, url: url); return }
            reject(m)
            storage.lastFailure = "OTA \(m.sequence): gespeicherte Datei fehlt oder ist beschädigt."
            if let previous = storage.previous, previous.sequence > Self.bundledSequence,
               let url = checkedURL(previous) {
                storage.active = previous
                storage.previous = nil
                select(previous, url: url)
                return
            }
        }
        storage.active = nil
        select(nil, url: bundledURL)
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
            // Keep the last confirmed downloaded version for recovery even
            // after the new version has rendered its first frame.
            if let old = storage.active, old != m { storage.previous = old }
            storage.active = m
            storage.pending = nil
            storage.booting = nil
            storage.lastFailure = nil
            retryBlockedSequence = nil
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

    /// Only reject an unconfirmed candidate that failed before its first
    /// frame. WebKit may terminate a running process while iOS backgrounds the
    /// app; a confirmed OTA must survive that event and later cold starts.
    func fallbackAfterFailure(_ message: String, wasReady: Bool) -> Bool {
        let sequence = currentSequence
        storage.lastFailure = "OTA \(sequence): \(message)"
        guard !wasReady, let m = selected, storage.booting == m else {
            try? save()
            status = "OTA \(sequence) bleibt installiert. \(message)"
            return false
        }
        reject(m)
        restoreActive()
        try? save()
        syncAvailable()
        cleanup()
        status = "OTA \(m.sequence) konnte nicht gestartet werden. OTA \(currentSequence) geladen. \(message)"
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
        // An intentional switch to the bundled baseline does not permanently
        // quarantine the confirmed version. It remains cached for recovery.
        if let m = storage.active { storage.previous = m }
        if let m = storage.pending { reject(m) }
        storage.active = nil
        storage.booting = nil
        select(nil, url: bundledURL)
        try? save()
        syncAvailable()
        cleanup()
        status = "Mitgelieferter Stand OTA \(Self.bundledSequence) aktiv. Neuere OTA-Versionen bleiben möglich."
    }

    private func cleanup() {
        let keep = Set([storage.active, storage.pending, storage.booting, storage.previous, selected].compactMap { $0 }.map { localURL($0).lastPathComponent })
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

    func check(force: Bool = false, retryBlocked: Bool = false) async {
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
            retryBlockedSequence = nil
            let newestInstalled = [currentSequence, storage.active?.sequence ?? 0, storage.pending?.sequence ?? 0].max() ?? 0
            if m.sequence <= newestInstalled {
                syncAvailable()
                status = availableSequence.map { "OTA \($0) ist bereit." } ?? "OTA \(currentSequence) ist installiert."
                return
            }
            if m.sequence <= storage.blockedThrough && !retryBlocked {
                retryBlockedSequence = m.sequence
                status = "OTA \(m.sequence) wurde nach einem fehlgeschlagenen oder unterbrochenen Start gesperrt. Aktiver Stand: OTA \(currentSequence)."
                if let failure = storage.lastFailure { status += " \(failure)" }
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
            // Explicit retry is allowed only after the same full manifest,
            // immutable commit, SHA-256, size and runtime checks succeeded.
            if retryBlocked { storage.blockedThrough = min(storage.blockedThrough, m.sequence - 1) }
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
