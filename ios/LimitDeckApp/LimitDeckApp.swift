import SwiftUI
import WidgetKit

@main struct LimitDeckApp: App {
    var body: some Scene { WindowGroup { HomeView() } }
}

@MainActor final class Model: ObservableObject {
    @Published var pairing = PairingStore.load()
    @Published var snapshot = SharedFiles.snapshot
    @Published var scanning = false
    @Published var busy = false
    @Published var message: String?

    func pair(_ value: Pairing) {
        do {
            try PairingStore.save(value); pairing = value; snapshot = nil
            if let url = SharedFiles.url("snapshot.json") { try? FileManager.default.removeItem(at: url) }
            scanning = false; Task { await refresh() }
        }
        catch { message = "Could not save pairing." }
    }
    func unpair() {
        try? PairingStore.save(nil); pairing = nil; snapshot = nil
        if let url = SharedFiles.url("snapshot.json") { try? FileManager.default.removeItem(at: url) }
        WidgetCenter.shared.reloadAllTimelines()
    }
    func refresh() async {
        guard let pairing, !busy else { return }
        busy = true; defer { busy = false }
        do {
            let fresh = try await SnapshotClient.fetch(pairing)
            guard self.pairing?.key == pairing.key else { return }
            try SharedFiles.save(fresh)
            snapshot = fresh; message = nil; WidgetCenter.shared.reloadAllTimelines()
        } catch { message = "Refresh failed. Showing the last saved reading." }
    }
}

struct HomeView: View {
    @StateObject private var model = Model()
    var body: some View {
        NavigationStack {
            List {
                if model.scanning {
                    Section { QRScanner { text in
                        guard let pairing = Pairing.parse(text) else { model.scanning = false; model.message = "That QR code is not a valid private LimitDeck address."; return }
                        model.pair(pairing)
                    }.frame(height: 340) }
                    Button("Cancel") { model.scanning = false }
                } else if model.pairing == nil {
                    ContentUnavailableView("Pair LimitDeck", systemImage: "qrcode.viewfinder", description: Text("Scan the QR code shown by LimitDeck on your computer. Both devices must be on the same Wi-Fi network."))
                    if let message = model.message { Text(message).font(.footnote) }
                    Button("Scan pairing QR") { model.message = nil; model.scanning = true }
                } else {
                    if let snapshot = model.snapshot {
                        Section {
                            ForEach(snapshot.plans) { plan in PlanRow(plan: plan) }
                            HStack {
                                Text("Updated \(Date(timeIntervalSince1970: snapshot.updated / 1000), style: .relative)")
                                if Date().timeIntervalSince1970 * 1000 - snapshot.updated > 600_000 { Text("· stale") }
                            }.font(.caption).foregroundStyle(.secondary)
                        } header: { Text("Usage") }
                    } else {
                        ContentUnavailableView("No reading yet", systemImage: "wifi", description: Text("Refresh while the computer is reachable on your local Wi-Fi."))
                    }
                    if let message = model.message { Text(message).font(.footnote).foregroundStyle(.secondary) }
                    Button { Task { await model.refresh() } } label: { Label("Refresh now", systemImage: "arrow.clockwise") }
                        .disabled(model.busy)
                    Button("Unpair", role: .destructive) { model.unpair() }.disabled(model.busy)
                }
            }
            .navigationTitle("LimitDeck")
            .refreshable { await model.refresh() }
            .task { if model.pairing != nil { await model.refresh() } }
        }
    }
}

private struct PlanRow: View {
    let plan: LimitSnapshot.Plan
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack { Text(plan.name).font(.headline); Spacer(); if plan.manual { Text("MANUAL") }; if plan.cached { Text("CACHED") } }
            if let count = plan.count { Text("Today: \(count)").font(.caption) }
            ForEach(Array(plan.windows.enumerated()), id: \.offset) { index, meter in
                if let meter { meterLine(index == 0 ? "5 hours" : index == 1 ? "Weekly" : "Monthly", meter) }
            }
            if let budget = plan.budget { meterLine("Budget", budget) }
        }.padding(.vertical, 3)
    }
    private func meterLine(_ title: String, _ meter: LimitSnapshot.Meter) -> some View {
        HStack { Text(title); Spacer(); Text("\(Int(meter.left.rounded()))% left").monospacedDigit() }.font(.subheadline)
    }
}
