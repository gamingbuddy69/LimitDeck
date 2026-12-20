import Foundation
import CryptoKit

struct Pairing: Codable {
    let host: String
    let key: Data

    var endpoint: URL { URL(string: "http://\(host):4732/snapshot")! }

    static func parse(_ text: String) -> Pairing? {
        // Exact wire format: plain HTTP, numeric private IPv4, fixed port/path and a 32-byte lowercase hex fragment.
        let pattern = #"^http://([0-9]{1,3}(?:\.[0-9]{1,3}){3}):4732/#ld=([0-9a-f]{64})$"#
        guard let match = text.range(of: pattern, options: .regularExpression) else { return nil }
        let parts = text[match].split(separator: "#", omittingEmptySubsequences: false)
        guard parts.count == 2, let ip = parts[0].dropFirst("http://".count).split(separator: ":").first else { return nil }
        let octets = ip.split(separator: ".").compactMap { UInt8($0) }
        guard octets.count == 4, octets.map({ String($0) }).joined(separator: ".") == ip else { return nil }
        let privateAddress = octets[0] == 10 || (octets[0] == 172 && (16...31).contains(octets[1])) || (octets[0] == 192 && octets[1] == 168)
        guard privateAddress else { return nil }
        let hex = String(parts[1].dropFirst("ld=".count))
        var bytes = [UInt8](); bytes.reserveCapacity(32)
        var i = hex.startIndex
        while i < hex.endIndex {
            let j = hex.index(i, offsetBy: 2)
            guard let byte = UInt8(hex[i..<j], radix: 16) else { return nil }
            bytes.append(byte); i = j
        }
        return Pairing(host: String(ip), key: Data(bytes))
    }
}

enum PairingStore {
    static var url: URL? { SharedFiles.url("pairing.json") }
    static func load() -> Pairing? {
        guard let url, let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(Pairing.self, from: data)
    }
    static func save(_ pairing: Pairing?) throws {
        guard let url else { throw URLError(.cannotCreateFile) }
        if let pairing {
            let data = try JSONEncoder().encode(pairing)
            try data.write(to: url, options: [.atomic, .completeFileProtectionUnlessOpen])
        } else { try? FileManager.default.removeItem(at: url) }
    }
}

private final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}

enum SnapshotClient {
    static func fetch(_ pairing: Pairing) async throws -> LimitSnapshot {
        var request = URLRequest(url: pairing.endpoint, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 6)
        request.httpMethod = "GET"
        request.setValue("application/octet-stream", forHTTPHeaderField: "Accept")
        let delegate = NoRedirect()
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 6
        configuration.timeoutIntervalForResource = 6
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        configuration.urlCache = nil
        let session = URLSession(configuration: configuration, delegate: delegate, delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        let (data, response) = try await session.data(for: request, delegate: delegate)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200, (28...64_000).contains(data.count) else { throw URLError(.badServerResponse) }
        let nonce = try AES.GCM.Nonce(data: data.prefix(12))
        let ciphertext = data.dropFirst(12).dropLast(16)
        let tag = data.suffix(16)
        let box = try AES.GCM.SealedBox(nonce: nonce, ciphertext: ciphertext, tag: tag)
        let clear = try AES.GCM.open(box, using: SymmetricKey(data: pairing.key))
        let snapshot = try JSONDecoder().decode(LimitSnapshot.self, from: clear)
        guard snapshot.format == "limitdeck-icloud-v1", snapshot.plans.count <= 16 else { throw URLError(.cannotParseResponse) }
        return snapshot
    }
}
