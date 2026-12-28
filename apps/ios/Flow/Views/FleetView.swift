import SwiftUI
import UIKit

// Fleet machine connections — studio-rendered hardware grid and frosted glass connection sheets for
// Macs, Windows PCs, servers and NAS units with Local vs. Tailscale automatic reachability routing,
// Screen Sharing / RDP / SSH / Web launch, Wake-on-LAN, and live Flow agent pairing.

// MARK: Shared Fleet Visual Primitives

private struct FleetBackdrop: View {
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        ZStack {
            if scheme == .dark {
                LinearGradient(
                    colors: [Color(hex: "#0F1413")!, Color(hex: "#12181B")!, Color(hex: "#0D1114")!],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )
                RadialGradient(
                    colors: [Color(hex: "#294C33")!.opacity(0.45), .clear],
                    center: .topLeading,
                    startRadius: 20,
                    endRadius: 380
                )
                RadialGradient(
                    colors: [Color(hex: "#1E3A5F")!.opacity(0.32), .clear],
                    center: .bottomTrailing,
                    startRadius: 30,
                    endRadius: 420
                )
            } else {
                LinearGradient(
                    colors: [Color(hex: "#EEF4F0")!, Color(hex: "#F3F6F5")!, Color(hex: "#E6EFEA")!],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )
                RadialGradient(
                    colors: [Color(hex: "#CBE4C9")!.opacity(0.55), .clear],
                    center: .topLeading,
                    startRadius: 10,
                    endRadius: 360
                )
                RadialGradient(
                    colors: [Color(hex: "#CFE0EE")!.opacity(0.48), .clear],
                    center: .bottomTrailing,
                    startRadius: 20,
                    endRadius: 400
                )
            }
        }
        .ignoresSafeArea()
    }
}

private struct FleetHardwareImage: View {
    @Environment(\.colorScheme) private var scheme
    let kind: MachineKind
    var height: CGFloat = 92

    var body: some View {
        Image(kind.imageAssetName)
            .resizable()
            .interpolation(.high)
            .scaledToFit()
            .frame(height: height)
            .shadow(
                color: .black.opacity(scheme == .dark ? 0.45 : 0.16),
                radius: height * 0.13,
                x: 0,
                y: height * 0.08
            )
    }
}

private struct FleetGlassCard<Content: View>: View {
    @Environment(\.colorScheme) private var scheme
    var cornerRadius: CGFloat = 20
    var highlightBorder: Color? = nil
    @ViewBuilder var content: Content

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
        content
            .background {
                ZStack {
                    shape.fill(scheme == .dark ? Color(hex: "#1C2124")!.opacity(0.76) : Color.white.opacity(0.74))
                    shape.fill(.ultraThinMaterial)
                }
            }
            .clipShape(shape)
            .overlay {
                if let highlightBorder {
                    shape.strokeBorder(highlightBorder, lineWidth: 1.25)
                } else {
                    shape.strokeBorder(
                        LinearGradient(
                            colors: scheme == .dark
                                ? [Color.white.opacity(0.18), Color.white.opacity(0.05)]
                                : [Color.white.opacity(0.95), Color.black.opacity(0.06)],
                            startPoint: .top,
                            endPoint: .bottom
                        ),
                        lineWidth: 1
                    )
                }
            }
            .shadow(
                color: .black.opacity(scheme == .dark ? 0.30 : 0.06),
                radius: 14,
                x: 0,
                y: 6
            )
    }
}

private struct FleetActionBadge: View {
    let symbol: String
    let topColor: Color
    let bottomColor: Color

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 9, style: .continuous)
                .fill(LinearGradient(colors: [topColor, bottomColor], startPoint: .top, endPoint: .bottom))
                .overlay(
                    RoundedRectangle(cornerRadius: 9, style: .continuous)
                        .strokeBorder(Color.white.opacity(0.22), lineWidth: 0.75)
                )
            Image(systemName: symbol)
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(.white)
        }
        .frame(width: 34, height: 34)
        .shadow(color: bottomColor.opacity(0.28), radius: 4, x: 0, y: 2)
    }
}

private struct FleetPressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.972 : 1)
            .opacity(configuration.isPressed ? 0.92 : 1)
            .animation(.spring(response: 0.24, dampingFraction: 0.78), value: configuration.isPressed)
    }
}

// MARK: Fleet Grid View

struct FleetGridView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.horizontalSizeClass) private var sizeClass
    @State private var fleet = FleetStore.shared
    @State private var agents = AgentsStore.shared

    var onSelectMachine: (MachineConnection) -> Void
    var onAddMachine: (MachineConnection?) -> Void
    var onEditMachine: (MachineConnection) -> Void

    private var reachableCount: Int {
        fleet.machines.filter { fleet.probes[$0.id]?.isAnyReachable == true }.count
    }

    private var isCheckingAny: Bool {
        fleet.machines.contains { fleet.probes[$0.id]?.isChecking == true }
    }

    private var discovered: [DiscoveredMachine] {
        fleet.discovered(from: agents.machines)
    }

    var body: some View {
        ZStack {
            FleetBackdrop()

            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if fleet.machines.isEmpty && discovered.isEmpty {
                        emptyState
                    } else {
                        statusStrip

                        if !fleet.machines.isEmpty {
                            LazyVGrid(
                                columns: [GridItem(.adaptive(minimum: sizeClass == .regular ? 210 : 162), spacing: 14)],
                                spacing: 14
                            ) {
                                ForEach(fleet.machines) { machine in
                                    let live = agentsFor(machine)
                                    MachineTileCard(
                                        machine: machine,
                                        probe: fleet.probes[machine.id],
                                        agentCount: live.count,
                                        waitingCount: live.filter { $0.state == .waiting }.count,
                                        onOpen: { onSelectMachine(machine) },
                                        onEdit: { onEditMachine(machine) },
                                        onProbe: { Task { await fleet.probe(machine) } },
                                        onDelete: { fleet.delete(machine.id) }
                                    )
                                }
                            }
                        }

                        if !discovered.isEmpty {
                            discoveredSection
                        }

                        if fleet.machines.isEmpty {
                            quickAddRow
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.top, 14)
                .padding(.bottom, 28)
                .frame(maxWidth: 1100)
                .frame(maxWidth: .infinity)
            }
        }
        .task(id: model.envID) {
            if let api = model.api {
                await fleet.refreshRunners(api, env: model.envID)
            }
            if !fleet.machines.isEmpty {
                await fleet.probeAll()
            }
        }
        .refreshable {
            if let api = model.api {
                async let r: Void = fleet.refreshRunners(api, env: model.envID)
                async let a: Void = agents.refresh(api)
                async let p: Void = fleet.probeAll()
                _ = await (r, a, p)
            } else {
                await fleet.probeAll()
            }
        }
    }

    // Compact glass status pill strip keeps the hardware grid front and center above the fold.
    private var statusStrip: some View {
        FleetGlassCard(cornerRadius: 15) {
            HStack(spacing: 10) {
                HStack(spacing: 6) {
                    Circle()
                        .fill(reachableCount > 0 ? Theme.green : Theme.faint)
                        .frame(width: 8, height: 8)
                        .shadow(color: reachableCount > 0 ? Theme.green.opacity(0.6) : .clear, radius: 4)
                    Text("\(reachableCount) online")
                        .font(.subheadline.weight(.semibold).monospacedDigit())
                        .foregroundStyle(Theme.ink)
                }

                Text("·")
                    .foregroundStyle(Theme.faint)

                Text("\(fleet.machines.count) \(fleet.machines.count == 1 ? "machine" : "machines")")
                    .font(.subheadline)
                    .foregroundStyle(Theme.muted)

                if agents.agents.count > 0 {
                    Text("·")
                        .foregroundStyle(Theme.faint)
                    HStack(spacing: 3) {
                        Image(systemName: "sparkles")
                            .font(.caption2.weight(.semibold))
                        Text("\(agents.agents.count)")
                            .font(.subheadline.weight(.medium).monospacedDigit())
                    }
                    .foregroundStyle(agents.waiting > 0 ? Theme.brick : Theme.accent)
                }

                Spacer(minLength: 4)

                Button {
                    Task { await fleet.probeAll() }
                } label: {
                    HStack(spacing: 4) {
                        Image(systemName: "arrow.clockwise")
                            .font(.caption.weight(.semibold))
                            .rotationEffect(.degrees(isCheckingAny ? 180 : 0))
                        Text(isCheckingAny ? "Checking" : "Ping")
                            .font(.caption.weight(.semibold))
                    }
                    .foregroundStyle(Theme.accent)
                    .padding(.horizontal, 10)
                    .frame(height: 28)
                    .background(Theme.accentWash, in: Capsule())
                }
                .buttonStyle(.plain)
                .disabled(isCheckingAny)
                .accessibilityLabel("Check machine reachability")
            }
            .padding(.horizontal, 14)
            .frame(minHeight: 46)
        }
    }

    private var discoveredSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Discovered from Flow")
                .flowSectionTitle()
                .padding(.horizontal, 4)

            FleetGlassCard(cornerRadius: 20) {
                VStack(spacing: 0) {
                    ForEach(Array(discovered.enumerated()), id: \.element.id) { idx, item in
                        if idx > 0 {
                            Rectangle().fill(Theme.line.opacity(0.65)).frame(height: 1).padding(.leading, 64)
                        }
                        let guessed = Self.guessKind(for: item.name)
                        HStack(spacing: 12) {
                            FleetHardwareImage(kind: guessed, height: 34)
                                .frame(width: 44)

                            VStack(alignment: .leading, spacing: 2) {
                                Text(item.name)
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(Theme.ink)
                                    .lineLimit(1)
                                Text(discoveredSubtitle(item))
                                    .font(.caption)
                                    .foregroundStyle(Theme.muted)
                                    .lineLimit(1)
                            }

                            Spacer(minLength: 8)

                            Button {
                                onAddMachine(Self.draft(for: item.name))
                            } label: {
                                Text("Add")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(.white)
                                    .padding(.horizontal, 14)
                                    .frame(height: 30)
                                    .background(Theme.accent, in: Capsule())
                            }
                            .buttonStyle(.plain)
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 11)
                    }
                }
            }

            Text("Runners and live hosts from your Flow workspace. Addresses stay private on this device.")
                .font(.caption)
                .foregroundStyle(Theme.muted)
                .padding(.horizontal, 4)
        }
    }

    private var emptyState: some View {
        VStack(spacing: 18) {
            HStack(spacing: -12) {
                FleetHardwareImage(kind: .macStudio, height: 64)
                FleetHardwareImage(kind: .macBook, height: 78)
                FleetHardwareImage(kind: .windowsPC, height: 70)
            }
            .padding(.top, 24)

            VStack(spacing: 6) {
                Text("Control your fleet")
                    .font(.title3.weight(.bold))
                    .foregroundStyle(Theme.ink)
                Text("Add your Macs, Windows PCs, servers or NAS on this device for automatic Local & Tailscale routing, Screen Sharing, RDP, SSH and Wake-on-LAN.")
                    .font(.subheadline)
                    .foregroundStyle(Theme.muted)
                    .multilineTextAlignment(.center)
            }

            quickAddRow

            Text("Machine addresses stay private on this device and are never uploaded to Flow.")
                .font(.caption)
                .foregroundStyle(Theme.faint)
                .multilineTextAlignment(.center)
        }
        .padding(.horizontal, 18)
        .frame(maxWidth: 460)
        .frame(maxWidth: .infinity)
        .padding(.top, 24)
    }

    private var quickAddRow: some View {
        HStack(spacing: 10) {
            quickAddTile(title: "Mac", kind: .macBook) {
                onAddMachine(MachineConnection(name: "", kind: .macBook, screenProtocol: .vnc, screenPort: 5900, screenUsesSSH: true))
            }
            quickAddTile(title: "Windows", kind: .windowsPC) {
                onAddMachine(MachineConnection(name: "", kind: .windowsPC, screenProtocol: .rdp, screenPort: 3389))
            }
            quickAddTile(title: "NAS", kind: .nas) {
                onAddMachine(MachineConnection(name: "", kind: .nas, screenProtocol: .none, sshEnabled: true, webEndpoint: ":5000"))
            }
        }
    }

    private func quickAddTile(title: String, kind: MachineKind, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            FleetGlassCard(cornerRadius: 16) {
                VStack(spacing: 8) {
                    FleetHardwareImage(kind: kind, height: 42)
                    Text("+ \(title)")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(Theme.ink)
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 12)
            }
        }
        .buttonStyle(FleetPressStyle())
    }

    private func agentsFor(_ machine: MachineConnection) -> [LiveAgent] {
        agents.agents.filter { machine.matches(machineName: $0.machine) }
    }

    private func discoveredSubtitle(_ item: DiscoveredMachine) -> String {
        var parts: [String] = []
        if item.agentCount > 0 {
            parts.append(item.agentCount == 1 ? "1 live agent" : "\(item.agentCount) live agents")
        }
        if item.isRunner {
            parts.append(item.runnerModels > 0 ? "Flow runner · \(item.runnerModels) models" : "Flow runner")
        }
        return parts.isEmpty ? "Seen in Flow" : parts.joined(separator: " · ")
    }

    static func guessKind(for name: String) -> MachineKind {
        let lower = name.lowercased()
        if lower.contains("studio") { return .macStudio }
        if lower.contains("mini") { return .macMini }
        if lower.contains("imac") { return .imac }
        if lower.contains("desktop") || lower.contains("win") || lower.contains("pc") { return .windowsPC }
        if lower.contains("nas") || lower.contains("synology") { return .nas }
        if lower.contains("server") || lower.contains("vps") || lower.contains("linux") { return .linuxServer }
        return .macBook
    }

    static func draft(for name: String) -> MachineConnection {
        let kind = guessKind(for: name)
        return MachineConnection(
            name: name,
            kind: kind,
            runnerMatch: name,
            screenProtocol: kind.defaultScreenProtocol,
            screenPort: kind.defaultScreenPort,
            screenUsesSSH: kind.defaultScreenProtocol == .vnc
        )
    }
}

// MARK: Machine Grid Tile

private struct MachineTileCard: View {
    let machine: MachineConnection
    let probe: MachineProbe?
    let agentCount: Int
    let waitingCount: Int
    let onOpen: () -> Void
    let onEdit: () -> Void
    let onProbe: () -> Void
    let onDelete: () -> Void

    private var resolved: (host: String, route: ActiveRoute, latencyMs: Int?)? {
        machine.resolvedEndpoint(probe: probe)
    }

    private var isReachable: Bool {
        resolved?.latencyMs != nil
    }

    var body: some View {
        Button(action: onOpen) {
            FleetGlassCard(
                cornerRadius: 22,
                highlightBorder: waitingCount > 0 ? Theme.brick.opacity(0.6) : nil
            ) {
                VStack(alignment: .leading, spacing: 10) {
                    // Top status + agent badge row
                    HStack(spacing: 6) {
                        statusPill
                        Spacer(minLength: 4)
                        if agentCount > 0 {
                            HStack(spacing: 3) {
                                Image(systemName: "sparkles")
                                    .font(.system(size: 9, weight: .bold))
                                Text("\(agentCount)")
                                    .font(.caption2.weight(.bold).monospacedDigit())
                            }
                            .foregroundStyle(waitingCount > 0 ? .white : Theme.accent)
                            .padding(.horizontal, 7)
                            .frame(height: 20)
                            .background(
                                waitingCount > 0 ? Theme.brick : Theme.accentWash,
                                in: Capsule()
                            )
                        }
                    }

                    // Floating studio hardware render — no boxy frame behind it
                    FleetHardwareImage(kind: machine.kind, height: 88)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 2)

                    // Machine name spans full card width; route + ellipsis menu sit cleanly below
                    VStack(alignment: .leading, spacing: 4) {
                        Text(machine.name)
                            .font(.system(size: 16, weight: .semibold))
                            .foregroundStyle(Theme.ink)
                            .lineLimit(1)

                        HStack(spacing: 4) {
                            Image(systemName: resolved?.route.systemImage ?? machine.routePolicy.systemImage)
                                .font(.system(size: 10, weight: .semibold))
                            Text(machine.routePolicy.shortBadge)
                                .font(.caption.weight(.medium))
                                .lineLimit(1)
                            Spacer(minLength: 2)
                            Menu {
                                Button("Connect", systemImage: "bolt.horizontal", action: onOpen)
                                Button("Check reachability", systemImage: "arrow.clockwise", action: onProbe)
                                Button("Edit machine", systemImage: "pencil", action: onEdit)
                                if let host = resolved?.host, machine.sshEnabled {
                                    Button("Copy SSH command", systemImage: "doc.on.doc") {
                                        UIPasteboard.general.string = machine.sshCommand(host: host)
                                    }
                                }
                                Divider()
                                Button("Delete", systemImage: "trash", role: .destructive, action: onDelete)
                            } label: {
                                Image(systemName: "ellipsis")
                                    .font(.system(size: 14, weight: .semibold))
                                    .foregroundStyle(Theme.muted)
                                    .frame(width: 28, height: 22, alignment: .trailing)
                                    .contentShape(.rect)
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("Options for \(machine.name)")
                        }
                        .foregroundStyle(Theme.muted)
                    }
                }
                .padding(14)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .buttonStyle(FleetPressStyle())
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(machine.name), \(machine.routePolicy.shortBadge)")
    }

    @ViewBuilder
    private var statusPill: some View {
        if let ms = resolved?.latencyMs {
            HStack(spacing: 4) {
                Circle()
                    .fill(Theme.green)
                    .frame(width: 6, height: 6)
                Text("\(ms)ms")
                    .font(.caption2.weight(.semibold).monospacedDigit())
                    .foregroundStyle(Theme.accent)
            }
            .padding(.horizontal, 7)
            .frame(height: 20)
            .background(Theme.accentWash, in: Capsule())
        } else if probe?.isChecking == true {
            HStack(spacing: 4) {
                Circle().fill(Theme.warn).frame(width: 6, height: 6)
                Text("Checking")
                    .font(.caption2.weight(.medium))
                    .foregroundStyle(Theme.warn)
            }
            .padding(.horizontal, 7)
            .frame(height: 20)
            .background(Theme.warn.opacity(0.14), in: Capsule())
        } else {
            Circle()
                .fill(Theme.faint.opacity(0.65))
                .frame(width: 7, height: 7)
                .padding(.vertical, 6)
        }
    }
}

// MARK: Machine Connection Sheet

struct MachineConnectionSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @Environment(\.colorScheme) private var scheme
    @State private var fleet = FleetStore.shared
    @State private var agents = AgentsStore.shared

    let machineID: UUID
    var onEdit: (MachineConnection) -> Void
    var onOpenAgent: (LiveAgent) -> Void

    @State private var banner: (text: String, isError: Bool)?
    @State private var hapticCount = 0

    private var machine: MachineConnection? {
        fleet.machines.first { $0.id == machineID }
    }

    private var probe: MachineProbe? {
        fleet.probes[machineID]
    }

    private func liveAgents(for m: MachineConnection) -> [LiveAgent] {
        agents.agents
            .filter { m.matches(machineName: $0.machine) }
            .sorted { ($0.state, $0.name) < ($1.state, $1.name) }
    }

    var body: some View {
        NavigationStack {
            ZStack {
                FleetBackdrop()

                if let machine {
                    let resolved = machine.resolvedEndpoint(probe: probe)
                    let attachedAgents = liveAgents(for: machine)

                    ScrollView {
                        VStack(spacing: 20) {
                            // Hero hardware display
                            VStack(spacing: 10) {
                                ZStack {
                                    Ellipse()
                                        .fill(
                                            RadialGradient(
                                                colors: [Theme.green.opacity(scheme == .dark ? 0.24 : 0.16), .clear],
                                                center: .center,
                                                startRadius: 8,
                                                endRadius: 96
                                            )
                                        )
                                        .frame(width: 240, height: 148)
                                        .blur(radius: 14)
                                    FleetHardwareImage(kind: machine.kind, height: 112)
                                }

                                VStack(spacing: 3) {
                                    Text(machine.name)
                                        .font(.title2.weight(.bold))
                                        .foregroundStyle(Theme.ink)
                                    if !machine.subtitle.isEmpty {
                                        Text(machine.subtitle)
                                            .font(.subheadline)
                                            .foregroundStyle(Theme.muted)
                                    }
                                }

                                statusCapsule(resolved: resolved, probe: probe)
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.top, 2)

                            if let banner {
                                FleetGlassCard(
                                    cornerRadius: 14,
                                    highlightBorder: banner.isError ? Theme.warn.opacity(0.55) : Theme.green.opacity(0.55)
                                ) {
                                    HStack(spacing: 10) {
                                        Image(systemName: banner.isError ? "exclamationmark.triangle.fill" : "checkmark.circle.fill")
                                            .foregroundStyle(banner.isError ? Theme.warn : Theme.green)
                                        Text(banner.text)
                                            .font(.footnote)
                                            .foregroundStyle(Theme.ink)
                                        Spacer(minLength: 4)
                                    }
                                    .padding(12)
                                }
                            }

                            // Connect action list with vivid squircle app-style badges
                            FleetGlassCard(cornerRadius: 20) {
                                VStack(spacing: 0) {
                                    let rows = buildActionRows(machine: machine, resolved: resolved)
                                    ForEach(Array(rows.enumerated()), id: \.offset) { idx, row in
                                        if idx > 0 {
                                            Rectangle()
                                                .fill(Theme.line.opacity(0.6))
                                                .frame(height: 1)
                                                .padding(.leading, 62)
                                        }
                                        row
                                    }
                                }
                            }

                            // Route selector card
                            FleetGlassCard(cornerRadius: 20) {
                                VStack(spacing: 4) {
                                    routeRow(
                                        icon: "arrow.triangle.branch",
                                        title: "Automatic",
                                        detail: machine.routePolicy == .autoLocalFirst ? "Local first" : "Tailscale first",
                                        probeState: nil,
                                        selected: machine.routePolicy.isAutomatic
                                    ) {
                                        withAnimation(.snappy(duration: 0.22)) {
                                            let next: RoutePolicy = machine.routePolicy == .autoTailscaleFirst ? .autoLocalFirst : .autoTailscaleFirst
                                            fleet.setRoutePolicy(machine.id, policy: next)
                                        }
                                        hapticCount += 1
                                    }

                                    routeRow(
                                        icon: "point.3.connected.trianglepath.dotted",
                                        title: "Tailscale",
                                        detail: machine.trimmedTailscale.isEmpty ? "Not set" : machine.trimmedTailscale,
                                        probeState: probe?.tailscale,
                                        selected: machine.routePolicy == .tailscale,
                                        monospaced: !machine.trimmedTailscale.isEmpty
                                    ) {
                                        guard !machine.trimmedTailscale.isEmpty else {
                                            onEdit(machine)
                                            return
                                        }
                                        withAnimation(.snappy(duration: 0.22)) {
                                            fleet.setRoutePolicy(machine.id, policy: .tailscale)
                                        }
                                        hapticCount += 1
                                    }

                                    routeRow(
                                        icon: "wifi",
                                        title: "Local",
                                        detail: machine.trimmedLocal.isEmpty ? "Not set" : machine.trimmedLocal,
                                        probeState: probe?.local,
                                        selected: machine.routePolicy == .local,
                                        monospaced: !machine.trimmedLocal.isEmpty
                                    ) {
                                        guard !machine.trimmedLocal.isEmpty else {
                                            onEdit(machine)
                                            return
                                        }
                                        withAnimation(.snappy(duration: 0.22)) {
                                            fleet.setRoutePolicy(machine.id, policy: .local)
                                        }
                                        hapticCount += 1
                                    }
                                }
                                .padding(6)
                            }

                            // Subtle footer note + utility actions
                            VStack(spacing: 10) {
                                if machine.screenProtocol == .vnc && machine.screenUsesSSH {
                                    HStack(spacing: 5) {
                                        Image(systemName: "lock.shield.fill")
                                            .font(.caption2)
                                        Text("Screen Sharing uses SSH")
                                            .font(.caption.weight(.medium))
                                    }
                                    .foregroundStyle(Theme.muted)
                                }

                                HStack(spacing: 16) {
                                    if let host = resolved?.host {
                                        Button {
                                            UIPasteboard.general.string = host
                                            showBanner("Copied address: \(host)", isError: false)
                                        } label: {
                                            Label("Copy host", systemImage: "doc.on.doc")
                                                .font(.caption.weight(.medium))
                                                .foregroundStyle(Theme.muted)
                                        }
                                        .buttonStyle(.plain)
                                    }

                                    Button {
                                        Task { await fleet.probe(machine) }
                                    } label: {
                                        Label(
                                            probe?.isChecking == true ? "Checking…" : "Re-check routes",
                                            systemImage: "arrow.clockwise"
                                        )
                                        .font(.caption.weight(.medium))
                                        .foregroundStyle(Theme.accent)
                                    }
                                    .buttonStyle(.plain)
                                    .disabled(probe?.isChecking == true)
                                }
                            }

                            // Live agents paired to this machine
                            if !attachedAgents.isEmpty {
                                VStack(alignment: .leading, spacing: 8) {
                                    Text("Live agents on \(machine.name)")
                                        .flowSectionTitle()
                                        .padding(.horizontal, 4)

                                    FleetGlassCard(cornerRadius: 20) {
                                        VStack(spacing: 0) {
                                            ForEach(Array(attachedAgents.enumerated()), id: \.element.id) { idx, agent in
                                                if idx > 0 {
                                                    Rectangle().fill(Theme.line.opacity(0.6)).frame(height: 1).padding(.leading, 58)
                                                }
                                                Button {
                                                    dismiss()
                                                    onOpenAgent(agent)
                                                } label: {
                                                    HStack(spacing: 12) {
                                                        Mascot(vendor: agent.vendor, state: agent.state, size: 34)
                                                        VStack(alignment: .leading, spacing: 2) {
                                                            Text(agent.name)
                                                                .font(.subheadline.weight(.semibold))
                                                                .foregroundStyle(Theme.ink)
                                                                .lineLimit(1)
                                                            Text(agent.activity?.isEmpty == false ? agent.activity! : (agent.model ?? "Running"))
                                                                .font(.caption)
                                                                .foregroundStyle(Theme.muted)
                                                                .lineLimit(1)
                                                        }
                                                        Spacer(minLength: 4)
                                                        StateTag(state: agent.state, question: agent.isQuestion)
                                                        Image(systemName: "chevron.right")
                                                            .font(.caption2.weight(.semibold))
                                                            .foregroundStyle(Theme.faint)
                                                    }
                                                    .padding(.horizontal, 14)
                                                    .padding(.vertical, 11)
                                                    .contentShape(.rect)
                                                }
                                                .buttonStyle(.plain)
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        .padding(.horizontal, 18)
                        .padding(.bottom, 28)
                        .frame(maxWidth: 560)
                        .frame(maxWidth: .infinity)
                    }
                    .task {
                        if probe == nil {
                            await fleet.probe(machine)
                        }
                    }
                } else {
                    ContentUnavailableView("Machine removed", systemImage: "desktopcomputer.trianglebadge.exclamationmark")
                }
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if let machine {
                    ToolbarItem(placement: .topBarLeading) {
                        Button("Edit") { onEdit(machine) }
                    }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button {
                        dismiss()
                    } label: {
                        Image(systemName: "xmark")
                            .font(.subheadline.weight(.semibold))
                    }
                    .accessibilityLabel("Close")
                }
            }
            .sensoryFeedback(.selection, trigger: hapticCount)
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
    }

    private func buildActionRows(
        machine: MachineConnection,
        resolved: (host: String, route: ActiveRoute, latencyMs: Int?)?
    ) -> [AnyView] {
        var rows: [AnyView] = []

        if machine.screenProtocol != .none {
            let isRDP = machine.screenProtocol == .rdp
            rows.append(AnyView(
                Button {
                    launchScreen(machine, host: resolved?.host)
                } label: {
                    HStack(spacing: 14) {
                        FleetActionBadge(
                            symbol: isRDP ? "display" : "rectangle.on.rectangle.angled",
                            topColor: isRDP ? Color(hex: "#3E76EB")! : Color(hex: "#4B97FF")!,
                            bottomColor: isRDP ? Color(hex: "#214EB3")! : Color(hex: "#1E66E5")!
                        )
                        Text(machine.screenProtocol.actionTitle)
                            .font(.body.weight(.medium))
                            .foregroundStyle(Theme.ink)
                        Spacer(minLength: 8)
                        Text(screenClientCaption(machine))
                            .font(.subheadline)
                            .foregroundStyle(Theme.muted)
                        Image(systemName: "chevron.right")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(Theme.faint)
                    }
                    .padding(.horizontal, 14)
                    .frame(minHeight: 56)
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .disabled(resolved == nil)
            ))
        }

        if machine.sshEnabled {
            rows.append(AnyView(
                HStack(spacing: 0) {
                    Button {
                        launchSSH(machine, host: resolved?.host)
                    } label: {
                        HStack(spacing: 14) {
                            FleetActionBadge(
                                symbol: "apple.terminal.fill",
                                topColor: Color(hex: "#32373D")!,
                                bottomColor: Color(hex: "#14171A")!
                            )
                            Text("SSH")
                                .font(.body.weight(.medium))
                                .foregroundStyle(Theme.ink)
                            Spacer(minLength: 8)
                            Text(machine.sshClient == .automatic ? "Port \(machine.sshPort)" : machine.sshClient.title)
                                .font(.subheadline)
                                .foregroundStyle(Theme.muted)
                            Image(systemName: "chevron.right")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(Theme.faint)
                        }
                        .padding(.leading, 14)
                        .padding(.trailing, resolved == nil ? 14 : 10)
                        .frame(minHeight: 56)
                        .contentShape(.rect)
                    }
                    .buttonStyle(.plain)
                    .disabled(resolved == nil)

                    if let host = resolved?.host {
                        Rectangle().fill(Theme.line.opacity(0.65)).frame(width: 1, height: 24)
                        Button {
                            let cmd = machine.sshCommand(host: host)
                            UIPasteboard.general.string = cmd
                            showBanner("Copied: \(cmd)", isError: false)
                        } label: {
                            Image(systemName: "doc.on.doc")
                                .font(.subheadline.weight(.medium))
                                .foregroundStyle(Theme.muted)
                                .frame(width: 48, height: 56)
                                .contentShape(.rect)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Copy SSH command")
                    }
                }
            ))
        }

        if let host = resolved?.host, let webURL = machine.webURL(host: host) {
            rows.append(AnyView(
                Button {
                    openURL(webURL)
                    hapticCount += 1
                } label: {
                    HStack(spacing: 14) {
                        FleetActionBadge(
                            symbol: "globe",
                            topColor: Color(hex: "#5EA568")!,
                            bottomColor: Color(hex: "#325E38")!
                        )
                        Text("Web Console")
                            .font(.body.weight(.medium))
                            .foregroundStyle(Theme.ink)
                        Spacer(minLength: 8)
                        Text(machine.webEndpoint)
                            .font(.subheadline.monospaced())
                            .foregroundStyle(Theme.muted)
                            .lineLimit(1)
                        Image(systemName: "arrow.up.right")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(Theme.faint)
                    }
                    .padding(.horizontal, 14)
                    .frame(minHeight: 56)
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
            ))
        }

        if machine.hasValidMAC {
            let waking = fleet.wakingIDs.contains(machine.id)
            rows.append(AnyView(
                Button {
                    Task { await sendWake(machine) }
                } label: {
                    HStack(spacing: 14) {
                        FleetActionBadge(
                            symbol: "bolt.fill",
                            topColor: Color(hex: "#F0A83C")!,
                            bottomColor: Color(hex: "#C77614")!
                        )
                        Text("Wake-on-LAN")
                            .font(.body.weight(.medium))
                            .foregroundStyle(Theme.ink)
                        Spacer(minLength: 8)
                        if waking {
                            ProgressView().controlSize(.small)
                        } else {
                            Text(machine.trimmedMAC)
                                .font(.caption.monospaced())
                                .foregroundStyle(Theme.muted)
                            Image(systemName: "chevron.right")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(Theme.faint)
                        }
                    }
                    .padding(.horizontal, 14)
                    .frame(minHeight: 56)
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .disabled(waking)
            ))
        }

        if rows.isEmpty {
            rows.append(AnyView(
                HStack(spacing: 12) {
                    Text("No services enabled")
                        .font(.subheadline)
                        .foregroundStyle(Theme.muted)
                    Spacer()
                    Button("Configure") { onEdit(machine) }
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Theme.accent)
                }
                .padding(.horizontal, 16)
                .frame(minHeight: 54)
            ))
        }

        return rows
    }

    @ViewBuilder
    private func statusCapsule(resolved: (host: String, route: ActiveRoute, latencyMs: Int?)?, probe: MachineProbe?) -> some View {
        if let resolved, let ms = resolved.latencyMs {
            HStack(spacing: 6) {
                Circle()
                    .fill(Theme.green)
                    .frame(width: 7, height: 7)
                    .shadow(color: Theme.green.opacity(0.65), radius: 3)
                Text("\(resolved.route.title) · \(ms)ms")
                    .font(.caption.weight(.semibold).monospacedDigit())
                    .foregroundStyle(Theme.accent)
            }
            .padding(.horizontal, 11)
            .frame(height: 26)
            .background(Theme.accentWash, in: Capsule())
            .overlay(Capsule().strokeBorder(Theme.green.opacity(0.35), lineWidth: 1))
        } else if probe?.isChecking == true {
            HStack(spacing: 6) {
                ProgressView().controlSize(.mini)
                Text("Checking routes…")
                    .font(.caption.weight(.medium))
                    .foregroundStyle(Theme.warn)
            }
            .padding(.horizontal, 11)
            .frame(height: 26)
            .background(Theme.warn.opacity(0.14), in: Capsule())
        } else if let resolved {
            HStack(spacing: 5) {
                Image(systemName: resolved.route.systemImage)
                    .font(.caption2.weight(.semibold))
                Text(resolved.host)
                    .font(.caption.monospaced())
            }
            .foregroundStyle(Theme.muted)
            .padding(.horizontal, 11)
            .frame(height: 26)
            .background(Theme.hover, in: Capsule())
        } else {
            Text("Add Local or Tailscale host")
                .font(.caption.weight(.medium))
                .foregroundStyle(Theme.muted)
                .padding(.horizontal, 11)
                .frame(height: 26)
                .background(Theme.hover, in: Capsule())
        }
    }

    private func routeRow(
        icon: String,
        title: String,
        detail: String,
        probeState: EndpointProbe?,
        selected: Bool,
        monospaced: Bool = false,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            HStack(spacing: 12) {
                Image(systemName: icon)
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(selected ? Theme.accent : Theme.muted)
                    .frame(width: 24)
                Text(title)
                    .font(.body.weight(selected ? .semibold : .regular))
                    .foregroundStyle(Theme.ink)
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 2) {
                    Text(detail)
                        .font(monospaced ? .caption.monospaced() : .subheadline)
                        .foregroundStyle(selected ? Theme.ink.opacity(0.85) : Theme.muted)
                        .lineLimit(1)
                    if let probeState {
                        switch probeState {
                        case .reachable(let ms):
                            HStack(spacing: 4) {
                                Circle().fill(Theme.green).frame(width: 5, height: 5)
                                Text("\(ms)ms")
                                    .font(.caption2.weight(.semibold).monospacedDigit())
                                    .foregroundStyle(Theme.accent)
                            }
                        case .checking:
                            Text("Checking…")
                                .font(.caption2)
                                .foregroundStyle(Theme.warn)
                        case .unreachable:
                            Text("Offline")
                                .font(.caption2)
                                .foregroundStyle(Theme.faint)
                        case .unknown:
                            EmptyView()
                        }
                    }
                }
                if selected {
                    Image(systemName: "checkmark")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(Theme.accent)
                        .frame(width: 18)
                }
            }
            .padding(.horizontal, 12)
            .frame(minHeight: 50)
            .background {
                if selected {
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .fill(scheme == .dark ? Theme.accentWash.opacity(0.95) : Color.white.opacity(0.92))
                        .overlay(
                            RoundedRectangle(cornerRadius: 14, style: .continuous)
                                .strokeBorder(scheme == .dark ? Theme.green.opacity(0.35) : Color.black.opacity(0.05), lineWidth: 1)
                        )
                        .shadow(color: .black.opacity(scheme == .dark ? 0.22 : 0.05), radius: 6, x: 0, y: 2)
                }
            }
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
    }

    private func screenClientCaption(_ machine: MachineConnection) -> String {
        switch machine.screenClient {
        case .automatic:
            machine.screenProtocol == .rdp ? "RDP" : "VNC"
        default:
            machine.screenClient.title
        }
    }

    private func launchScreen(_ machine: MachineConnection, host: String?) {
        guard let host, let url = machine.screenShareURL(host: host) else {
            showBanner("Add a Local or Tailscale host first.", isError: true)
            return
        }
        if UIApplication.shared.canOpenURL(url) {
            openURL(url)
            hapticCount += 1
        } else {
            UIPasteboard.general.string = "\(host):\(machine.screenPort)"
            let suggested = machine.screenProtocol == .rdp ? "Windows App or Jump Desktop" : "Screens or Jump Desktop"
            showBanner("No \(screenClientCaption(machine)) app installed. Copied \(host):\(machine.screenPort) — install \(suggested) to launch in one tap.", isError: true)
        }
    }

    private func launchSSH(_ machine: MachineConnection, host: String?) {
        guard let host, let url = machine.sshURL(host: host) else {
            showBanner("Add a Local or Tailscale host first.", isError: true)
            return
        }
        if UIApplication.shared.canOpenURL(url) {
            openURL(url)
            hapticCount += 1
        } else {
            let cmd = machine.sshCommand(host: host)
            UIPasteboard.general.string = cmd
            showBanner("No SSH app installed. Copied \"\(cmd)\" — install Termius or Blink to launch in one tap.", isError: true)
        }
    }

    private func sendWake(_ machine: MachineConnection) async {
        let result = await fleet.wake(machine)
        switch result {
        case .success:
            hapticCount += 1
            showBanner("Wake-on-LAN packet sent to \(machine.name).", isError: false)
            try? await Task.sleep(for: .seconds(4))
            await fleet.probe(machine)
        case .failure(let error):
            showBanner(error.localizedDescription, isError: true)
        }
    }

    private func showBanner(_ text: String, isError: Bool) {
        withAnimation(.snappy) {
            banner = (text, isError)
        }
    }
}

// MARK: Add / Edit Machine Sheet

struct MachineEditorSheet: View {
    @Environment(\.dismiss) private var dismiss
    @State private var fleet = FleetStore.shared

    let existingID: UUID?
    @State private var draft: MachineConnection
    @State private var confirmDelete = false

    init(machine: MachineConnection? = nil) {
        if let machine, FleetStore.shared.machines.contains(where: { $0.id == machine.id }) {
            self.existingID = machine.id
            _draft = State(initialValue: machine)
        } else {
            self.existingID = nil
            _draft = State(initialValue: machine ?? MachineConnection(name: ""))
        }
    }

    private var canSave: Bool {
        !draft.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    // Live hardware preview banner
                    FleetGlassCard(cornerRadius: 20) {
                        HStack(spacing: 16) {
                            FleetHardwareImage(kind: draft.kind, height: 68)
                                .frame(width: 96)
                                .id(draft.kind)
                                .transition(.opacity.combined(with: .scale(scale: 0.94)))
                            VStack(alignment: .leading, spacing: 3) {
                                Text(draft.name.isEmpty ? draft.kind.title : draft.name)
                                    .font(.headline)
                                    .foregroundStyle(Theme.ink)
                                    .lineLimit(1)
                                Text(draft.routePolicy.shortBadge)
                                    .font(.caption)
                                    .foregroundStyle(Theme.muted)
                            }
                            Spacer(minLength: 4)
                        }
                        .padding(14)
                        .animation(.snappy(duration: 0.22), value: draft.kind)
                    }

                    FlowGroup(title: "Machine") {
                        textFieldRow(icon: "tag", title: "Name", placeholder: "Mac Studio, Windows PC…", text: $draft.name)
                        textFieldRow(icon: "text.alignleft", title: "Note", placeholder: "Optional (e.g. GPU & renders)", text: $draft.subtitle)
                        FlowRow(icon: draft.kind.systemImage, title: "Type", tint: draft.kind.accentColor) {
                            ValueMenu(value: draft.kind.title) {
                                Picker("Type", selection: $draft.kind) {
                                    ForEach(MachineKind.allCases) { kind in
                                        Label(kind.title, systemImage: kind.systemImage).tag(kind)
                                    }
                                }
                            }
                            .onChange(of: draft.kind) { _, next in
                                if existingID == nil {
                                    draft.screenProtocol = next.defaultScreenProtocol
                                    draft.screenPort = next.defaultScreenPort
                                    draft.screenUsesSSH = next.defaultScreenProtocol == .vnc
                                }
                            }
                        }
                        textFieldRow(icon: "sparkles", title: "Flow runner", placeholder: "Match live agent machine name", text: $draft.runnerMatch)
                    }

                    FlowGroup(
                        title: "Network & Routing",
                        footer: "Automatic probes both endpoints and connects over your preferred route first, falling back if unreachable."
                    ) {
                        textFieldRow(icon: "point.3.connected.trianglepath.dotted", title: "Tailscale", placeholder: "host.tailnet.ts.net or 100.x.y.z", text: $draft.tailscaleHost, autocap: false)
                        textFieldRow(icon: "wifi", title: "Local", placeholder: "host.local or 192.168.1.x", text: $draft.localHost, autocap: false)
                        FlowRow(icon: "arrow.triangle.branch", title: "Route") {
                            ValueMenu(value: draft.routePolicy.shortBadge) {
                                Picker("Route", selection: $draft.routePolicy) {
                                    Text("Automatic · Tailscale first").tag(RoutePolicy.autoTailscaleFirst)
                                    Text("Automatic · Local first").tag(RoutePolicy.autoLocalFirst)
                                    Text("Tailscale only").tag(RoutePolicy.tailscale)
                                    Text("Local only").tag(RoutePolicy.local)
                                }
                            }
                        }
                    }

                    FlowGroup(title: "Screen Control") {
                        FlowRow(icon: draft.screenProtocol.systemImage, title: "Protocol") {
                            ValueMenu(value: draft.screenProtocol.title) {
                                Picker("Protocol", selection: $draft.screenProtocol) {
                                    ForEach(ScreenProtocol.allCases) { proto in
                                        Text(proto.title).tag(proto)
                                    }
                                }
                            }
                            .onChange(of: draft.screenProtocol) { _, next in
                                if next != .none { draft.screenPort = next.defaultPort }
                            }
                        }
                        if draft.screenProtocol != .none {
                            FlowRow(icon: "app.badge", title: "Client app") {
                                ValueMenu(value: draft.screenClient.title) {
                                    Picker("Client app", selection: $draft.screenClient) {
                                        ForEach(ScreenClient.allCases) { client in
                                            Text(client.title).tag(client)
                                        }
                                    }
                                }
                            }
                            numberFieldRow(icon: "number", title: "Port", value: $draft.screenPort)
                            textFieldRow(icon: "person", title: "Username", placeholder: "Optional", text: $draft.screenUsername, autocap: false)
                            if draft.screenProtocol == .vnc {
                                FlowRow(icon: "lock.shield", title: "Screen Sharing uses SSH") {
                                    Toggle("", isOn: $draft.screenUsesSSH).labelsHidden().tint(Theme.green)
                                }
                            }
                        }
                    }

                    FlowGroup(title: "SSH") {
                        FlowRow(icon: "terminal", title: "Enable SSH") {
                            Toggle("", isOn: $draft.sshEnabled).labelsHidden().tint(Theme.green)
                        }
                        if draft.sshEnabled {
                            FlowRow(icon: "app.badge", title: "SSH client") {
                                ValueMenu(value: draft.sshClient.title) {
                                    Picker("SSH client", selection: $draft.sshClient) {
                                        ForEach(SSHClient.allCases) { client in
                                            Text(client.title).tag(client)
                                        }
                                    }
                                }
                            }
                            numberFieldRow(icon: "number", title: "Port", value: $draft.sshPort)
                            textFieldRow(icon: "person", title: "Username", placeholder: "Optional", text: $draft.sshUsername, autocap: false)
                        }
                    }

                    FlowGroup(
                        title: "Power & Web Console",
                        footer: "Saved only on this device. Machine addresses and usernames are never sent to Flow."
                    ) {
                        textFieldRow(icon: "power", title: "MAC (WoL)", placeholder: "AA:BB:CC:DD:EE:FF", text: $draft.macAddress, autocap: false)
                        textFieldRow(icon: "globe", title: "Web console", placeholder: ":5000 or https://…", text: $draft.webEndpoint, autocap: false)
                    }

                    if existingID != nil {
                        Button(role: .destructive) {
                            confirmDelete = true
                        } label: {
                            Text("Remove machine")
                        }
                        .buttonStyle(.flow(.danger, large: true))
                    }
                }
                .padding()
                .frame(maxWidth: 600)
                .frame(maxWidth: .infinity)
            }
            .background(Theme.bg)
            .navigationTitle(existingID == nil ? "Add Machine" : "Edit Machine")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        draft.name = draft.name.trimmingCharacters(in: .whitespacesAndNewlines)
                        draft.subtitle = draft.subtitle.trimmingCharacters(in: .whitespacesAndNewlines)
                        draft.runnerMatch = draft.runnerMatch.trimmingCharacters(in: .whitespacesAndNewlines)
                        fleet.upsert(draft)
                        dismiss()
                    }
                    .fontWeight(.semibold)
                    .disabled(!canSave)
                }
            }
            .confirmationDialog("Remove \(draft.name) from this device?", isPresented: $confirmDelete, titleVisibility: .visible) {
                Button("Remove", role: .destructive) {
                    if let existingID { fleet.delete(existingID) }
                    dismiss()
                }
            }
        }
        .presentationDetents([.large])
    }

    private func textFieldRow(icon: String, title: String, placeholder: String, text: Binding<String>, autocap: Bool = true) -> some View {
        FlowRow(icon: icon, title: title) {
            TextField(placeholder, text: text)
                .font(.subheadline)
                .foregroundStyle(Theme.ink)
                .multilineTextAlignment(.trailing)
                .textInputAutocapitalization(autocap ? .words : .never)
                .autocorrectionDisabled(!autocap)
                .frame(maxWidth: 230)
        }
    }

    private func numberFieldRow(icon: String, title: String, value: Binding<Int>) -> some View {
        FlowRow(icon: icon, title: title) {
            TextField("Port", value: value, format: .number.grouping(.never))
                .font(.subheadline.monospacedDigit())
                .foregroundStyle(Theme.ink)
                .multilineTextAlignment(.trailing)
                .keyboardType(.numberPad)
                .frame(maxWidth: 90)
        }
    }
}
