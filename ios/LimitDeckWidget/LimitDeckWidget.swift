import SwiftUI
import WidgetKit

struct DeckEntry: TimelineEntry { let date: Date; let snapshot: LimitSnapshot? }

struct DeckProvider: TimelineProvider {
    func placeholder(in context: Context) -> DeckEntry { DeckEntry(date: .now, snapshot: nil) }
    func getSnapshot(in context: Context, completion: @escaping (DeckEntry) -> Void) { completion(DeckEntry(date: .now, snapshot: SharedFiles.snapshot)) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<DeckEntry>) -> Void) {
        Task {
            let value: LimitSnapshot
            if let pairing = PairingStore.load() {
                do {
                    let fresh = try await SnapshotClient.fetch(pairing)
                    guard PairingStore.load()?.key == pairing.key else { throw URLError(.cancelled) }
                    try? SharedFiles.save(fresh)
                    value = fresh
                } catch { value = SharedFiles.snapshot ?? EmptySnapshot.value }
            } else { value = EmptySnapshot.value }
            completion(Timeline(entries: [DeckEntry(date: .now, snapshot: value)], policy: .after(.now.addingTimeInterval(15 * 60))))
        }
    }
}

private enum EmptySnapshot {
    static let value = LimitSnapshot(format: "limitdeck-icloud-v1", updated: 0, plans: [])
}

struct DeckWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: DeckEntry
    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            HStack { Text("LIMITDECK").font(.system(size: 10, weight: .bold, design: .monospaced)); Spacer(); Text("/\\_/\\\n( o.o )").font(.system(size: 9, design: .monospaced)) }
            if let snapshot = entry.snapshot, !snapshot.plans.isEmpty {
                ForEach(Array(snapshot.plans.prefix(family == .systemSmall ? 2 : family == .systemMedium ? 3 : 5))) { plan in
                    VStack(alignment: .leading, spacing: 1) {
                        HStack { Text(plan.name.uppercased()).lineLimit(1); Spacer(); if let count = plan.count { Text("\(count)") } }
                        if family == .systemLarge {
                            ForEach(Array(plan.windows.enumerated()), id: \.offset) { index, meter in
                                if let meter { meterView(meter, index == 0 ? "5h" : index == 1 ? "7d" : "Mo") }
                            }
                            if let budget = plan.budget { meterView(budget, "Mo") }
                        } else if let i = plan.windows.firstIndex(where: { $0 != nil }), let meter = plan.windows[i] {
                            meterView(meter, i == 0 ? "5h" : i == 1 ? "7d" : "Mo")
                        } else if let budget = plan.budget { meterView(budget, "Mo") }
                    }.font(.system(size: 10, weight: .medium, design: .monospaced))
                }
                Spacer(minLength: 0)
                let stale = Date().timeIntervalSince1970 * 1000 - snapshot.updated > 10 * 60 * 1000
                Text(stale ? "[ stale ]" : "[ live cache ]").font(.system(size: 9, design: .monospaced)).foregroundStyle(.secondary)
            } else {
                Spacer(); Text("=^.^=\nPAIR IN APP").font(.system(size: 11, design: .monospaced)); Spacer()
            }
        }
        .foregroundStyle(.white).fontDesign(.monospaced)
        .containerBackground(.black, for: .widget)
    }
    @ViewBuilder private func meterView(_ meter: LimitSnapshot.Meter, _ label: String) -> some View {
        let value = max(0, min(100, Int(meter.left.rounded())))
        let filled = value / 10
        if let reset = meter.reset, reset <= Date().timeIntervalSince1970 * 1000 { Text("\(label) · refresh due") }
        else { Text("\(label) [\(String(repeating: "#", count: filled))\(String(repeating: ".", count: 10-filled))] \(value)%").lineLimit(1).minimumScaleFactor(0.7) }
    }
}

@main struct LimitDeckWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "LimitDeckWidget", provider: DeckProvider()) { DeckWidgetView(entry: $0) }
            .configurationDisplayName("LimitDeck")
            .description("A monochrome view of your cached usage.")
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}
