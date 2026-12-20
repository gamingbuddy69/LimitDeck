import Foundation

struct LimitSnapshot: Codable {
    let format: String
    let updated: Double
    let plans: [Plan]

    struct Plan: Codable, Identifiable {
        var id: String { name }
        let name: String
        let count: Int?
        let updated: Double?
        let windows: [Meter?]
        let budget: Meter?
        let manual: Bool
        let cached: Bool
    }

    struct Meter: Codable {
        let left: Double
        let reset: Double?
    }
}

enum SharedFiles {
    static let group = "group.com.limitdeck.shared"
    static func url(_ name: String) -> URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?.appendingPathComponent(name)
    }
    static var snapshot: LimitSnapshot? {
        guard let url = url("snapshot.json"), let data = try? Data(contentsOf: url),
              let value = try? JSONDecoder().decode(LimitSnapshot.self, from: data), value.format == "limitdeck-icloud-v1" else { return nil }
        return value
    }
    static func save(_ snapshot: LimitSnapshot) throws {
        guard let url = url("snapshot.json") else { throw URLError(.cannotCreateFile) }
        try JSONEncoder().encode(snapshot).write(to: url, options: [.atomic, .completeFileProtectionUnlessOpen])
    }
}
