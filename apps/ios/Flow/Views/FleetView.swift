import SwiftUI
import UIKit

// Fleet machine connections — full-bleed luminous Flow silk-glass backdrop, native iOS 26 Liquid Glass
// hardware cards with signal telemetry, and a Bento Control Deck for Screen Sharing / RDP, SSH,
// Web Console, Wake-on-LAN ignition, dual-path Local/Tailscale routing, and paired live Flow agents.

// MARK: Luminous Backdrop & iOS 26 Liquid Glass Primitives

private struct FleetBackdrop: View {
    @Environment(\.colorScheme) private var scheme
    var blurred: Bool = false

    var body: some View {
        ZStack {
            Image("FleetBackdrop")
                .resizable()
                .scaledToFill()
                .blur(radius: blurred ? 18 : 0)
                .scaleEffect(blurred ? 1.08 : 1.0)
                .overlay {
                    if scheme == .dark {
                        LinearGradient(
                            colors: [
                                Color.black.opacity(blurred ? 0.42 : 0.28),
                                Color.black.opacity(blurred ? 0.28 : 0.10),
                                Color.black.opacity(blurred ? 0.50 : 0.36)
                            ],
                            startPoint: .top,
                            endPoint: .bottom
                        )
                    } else {
                        LinearGradient(
                            colors: [
                                Color.white.opacity(blurred ? 0.48 : 0.30),
                                Color.white.opacity(blurred ? 0.22 : 0.06),
                                Color.white.opacity(blurred ? 0.36 : 0.16)
                            ],
                            startPoint: .top,
                            endPoint: .bottom
                        )
                    }
                }
        }
        .ignoresSafeArea()
    }
}

private struct FleetHardwareStage: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let kind: MachineKind
    var height: CGFloat = 94
    var floating: Bool = false
    var glowColor: Color? = nil

    @State private var floatUp = false

    var body: some View {
        ZStack {
            if let glowColor {
                Ellipse()
                    .fill(
                        RadialGradient(
                            colors: [glowColor.opacity(scheme == .dark ? 0.34 : 0.20), .clear],
                            center: .center,
                            startRadius: 6,
                            endRadius: height * 0.82
                        )
                    )
                    .frame(width: height * 1.9, height: height * 1.15)
                    .blur(radius: 14)
            }

            Image(kind.imageAssetName)
                .resizable()
                .interpolation(.high)
                .scaledToFit()
                .frame(height: height)
                .shadow(
                    color: .black.opacity(scheme == .dark ? 0.55 : 0.22),
                    radius: height * 0.14,
                    x: 0,
                    y: height * 0.09
                )
                .offset(y: (floating && !reduceMotion && floatUp) ? -4 : 0)
        }
        .onAppear {
            guard floating && !reduceMotion else { return }
            withAnimation(.easeInOut(duration: 2.8).repeatForever(autoreverses: true)) {
                floatUp = true
            }
        }
    }
}

private struct FleetLiquidSurface<Content: View>: View {
    @Environment(\.colorScheme) private var scheme
    var cornerRadius: CGFloat = 24
    var interactive: Bool = false
    var accentStroke: Color? = nil
    @ViewBuilder var content: Content

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
        if #available(iOS 26.0, *) {
            content
                .background {
                    shape.fill(
                        scheme == .dark
                            ? Color(hex: "#101616")!.opacity(0.42)
                            : Color.white.opacity(0.46)
                    )
                }
                .glassEffect(
                    interactive ? .regular.interactive() : .regular,
                    in: shape
                )
                .overlay {
                    if let accentStroke {
                        shape.strokeBorder(accentStroke, lineWidth: 1.5)
                    }
                }
                .shadow(
                    color: .black.opacity(scheme == .dark ? 0.32 : 0.08),
                    radius: 16,
                    x: 0,
                    y: 8
                )
        } else {
            content
                .background {
                    ZStack {
                        shape.fill(scheme == .dark ? Color(hex: "#141A1B")!.opacity(0.70) : Color.white.opacity(0.72))
                        shape.fill(.ultraThinMaterial)
                    }
                }
                .clipShape(shape)
                .overlay {
                    if let accentStroke {
                        shape.strokeBorder(accentStroke, lineWidth: 1.5)
                    } else {
                        shape.strokeBorder(
                            LinearGradient(
                                colors: scheme == .dark
                                    ? [Color.white.opacity(0.24), Color.white.opacity(0.05)]
                                    : [Color.white.opacity(0.95), Color.black.opacity(0.07)],
                                startPoint: .top,
                                endPoint: .bottom
                            ),
                            lineWidth: 1
                        )
                    }
                }
                .shadow(
                    color: .black.opacity(scheme == .dark ? 0.34 : 0.09),
                    radius: 16,
                    x: 0,
                    y: 8
                )
        }
    }
}

// 3-bar precision latency telemetry indicator.
private struct SignalBars: View {
    let latencyMs: Int?
    let checking: Bool

    private var activeBars: Int {
        guard let ms = latencyMs else { return 0 }
        if ms < 25 { return 3 }
        if ms < 90 { return 2 }
        return 1
    }

    private var activeColor: Color {
        guard let ms = latencyMs else { return checking ? Theme.warn : Theme.faint }
        return ms < 90 ? Theme.green : Theme.warn
    }

    var body: some View {
        HStack(alignment: .bottom, spacing: 2) {
            ForEach(0..<3, id: \.self) { i in
                RoundedRectangle(cornerRadius: 1)
                    .fill(i < activeBars ? activeColor : Theme.faint.opacity(0.35))
                    .frame(width: 2.5, height: CGFloat(5 + i * 3))
            }
        }
        .frame(height: 11, alignment: .bottom)
    }
}

private struct PulsingBeacon: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let color: Color
    var active: Bool = true
    @State private var pulse = false

    var body: some View {
        ZStack {
            if active && !reduceMotion {
                Circle()
                    .fill(color.opacity(pulse ? 0 : 0.45))
                    .frame(width: 16, height: 16)
                    .scaleEffect(pulse ? 1.55 : 0.55)
            }
            Circle()
                .fill(color)
                .frame(width: 7, height: 7)
                .shadow(color: active ? color.opacity(0.75) : .clear, radius: 4)
        }
        .frame(width: 14, height: 14)
        .onAppear {
            guard active && !reduceMotion else { return }
            withAnimation(.easeOut(duration: 1.9).repeatForever(autoreverses: false)) {
                pulse = true
            }
        }
    }
}

private struct FleetPressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.965 : 1)
            .opacity(configuration.isPressed ? 0.94 : 1)
            .animation(.spring(response: 0.24, dampingFraction: 0.74), value: configuration.isPressed)
    }
}

// MARK: Fleet Grid View

struct FleetGridView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.horizontalSizeClass) private var sizeClass
    @State private var fleet = FleetStore.shared
    @State private var agents = AgentsStore.shared
    @State private var compactList = false

    var onSelectMachine: (MachineConnection) -> Void
    var onAddMachine: (MachineConnection?) -> Void
    var onEditMachine: (MachineConnection) -> Void

    private var reachableCount: Int {
        fleet.machines.filter { fleet.probes[$0.id]?.isAnyReachable == true }.count
    }

    private var avgLatencyMs: Int? {
        let samples = fleet.machines.compactMap { $0.resolvedEndpoint(probe: fleet.probes[$0.id])?.latencyMs }
        guard !samples.isEmpty else { return nil }
        return samples.reduce(0, +) / samples.count
    }

    private var isCheckingAny: Bool {
        fleet.machines.contains { fleet.probes[$0.id]?.isChecking == true }
    }

    private var discovered: [DiscoveredMachine] {
        fleet.discovered(from: agents.machines)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                if fleet.machines.isEmpty && discovered.isEmpty {
                    emptyState
                } else {
                    missionControlBar

                    if !fleet.machines.isEmpty {
                        if compactList {
                            VStack(spacing: 12) {
                                ForEach(fleet.machines) { machine in
                                    let live = agentsFor(machine)
                                    MachineCompactRow(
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
                        } else {
                            LazyVGrid(
                                columns: [GridItem(.adaptive(minimum: sizeClass == .regular ? 215 : 162), spacing: 14)],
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
            .padding(.top, 10)
            .padding(.bottom, 32)
            .frame(maxWidth: 1100)
            .frame(maxWidth: .infinity)
        }
        .background { FleetBackdrop() }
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

    // Mission-control header bar: live radar telemetry pill on left, glass action cluster on right.
    private var missionControlBar: some View {
        HStack(spacing: 10) {
            FleetLiquidSurface(cornerRadius: 20) {
                HStack(spacing: 8) {
                    PulsingBeacon(color: reachableCount > 0 ? Theme.green : Theme.faint, active: reachableCount > 0)
                    Text("\(reachableCount)/\(fleet.machines.count) Online")
                        .font(.subheadline.weight(.semibold).monospacedDigit())
                        .foregroundStyle(Theme.ink)
                    if let avg = avgLatencyMs {
                        Text("·")
                            .foregroundStyle(Theme.faint)
                        Text("\(avg)ms")
                            .font(.caption.weight(.semibold).monospacedDigit())
                            .foregroundStyle(Theme.accent)
                    }
                    if agents.agents.count > 0 {
                        Text("·")
                            .foregroundStyle(Theme.faint)
                        HStack(spacing: 3) {
                            Image(systemName: "sparkles")
                                .font(.caption2.weight(.bold))
                            Text("\(agents.agents.count)")
                                .font(.caption.weight(.bold).monospacedDigit())
                        }
                        .foregroundStyle(agents.waiting > 0 ? Theme.brick : Theme.accent)
                    }
                }
                .padding(.horizontal, 14)
                .frame(height: 40)
            }

            Spacer(minLength: 4)

            // Floating glass action cluster (Ping | Layout toggle)
            FleetLiquidSurface(cornerRadius: 20, interactive: true) {
                HStack(spacing: 0) {
                    Button {
                        Task { await fleet.probeAll() }
                    } label: {
                        Image(systemName: isCheckingAny ? "antenna.radiowaves.left.and.right" : "bolt.fill")
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundStyle(isCheckingAny ? Theme.warn : Theme.accent)
                            .frame(width: 40, height: 40)
                            .contentShape(.rect)
                    }
                    .buttonStyle(.plain)
                    .disabled(isCheckingAny)
                    .accessibilityLabel("Check machine reachability")

                    Rectangle()
                        .fill(Theme.line.opacity(0.6))
                        .frame(width: 1, height: 18)

                    Button {
                        withAnimation(.spring(response: 0.32, dampingFraction: 0.82)) {
                            compactList.toggle()
                        }
                    } label: {
                        Image(systemName: compactList ? "square.grid.2x2" : "rectangle.grid.1x2")
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundStyle(Theme.ink)
                            .frame(width: 40, height: 40)
                            .contentShape(.rect)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(compactList ? "Grid layout" : "List layout")
                }
            }
        }
    }

    private var discoveredSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Discovered from Flow")
                .font(.caption.weight(.semibold))
                .foregroundStyle(Theme.muted)
                .textCase(.uppercase)
                .padding(.horizontal, 6)

            FleetLiquidSurface(cornerRadius: 22) {
                VStack(spacing: 0) {
                    ForEach(Array(discovered.enumerated()), id: \.element.id) { idx, item in
                        if idx > 0 {
                            Rectangle().fill(Theme.line.opacity(0.5)).frame(height: 1).padding(.leading, 68)
                        }
                        let guessed = Self.guessKind(for: item.name)
                        HStack(spacing: 12) {
                            FleetHardwareStage(kind: guessed, height: 34)
                                .frame(width: 46)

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
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(.white)
                                    .padding(.horizontal, 14)
                                    .frame(height: 30)
                                    .background(Theme.accent, in: Capsule())
                            }
                            .buttonStyle(.plain)
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 12)
                    }
                }
            }
        }
    }

    private var emptyState: some View {
        VStack(spacing: 20) {
            HStack(spacing: -14) {
                FleetHardwareStage(kind: .macStudio, height: 68)
                FleetHardwareStage(kind: .macBook, height: 84, floating: true, glowColor: Theme.green)
                FleetHardwareStage(kind: .windowsPC, height: 74)
            }
            .padding(.top, 28)

            VStack(spacing: 6) {
                Text("Your Fleet, On Tap")
                    .font(.title2.weight(.bold))
                    .foregroundStyle(Theme.ink)
                Text("Connect Macs, Windows PCs, servers and NAS over Local LAN or Tailscale—with Screen Sharing, RDP, SSH and Wake-on-LAN.")
                    .font(.subheadline)
                    .foregroundStyle(Theme.muted)
                    .multilineTextAlignment(.center)
            }

            quickAddRow

            Text("Addresses stay private on this device and are never uploaded to Flow.")
                .font(.caption)
                .foregroundStyle(Theme.muted)
                .multilineTextAlignment(.center)
        }
        .padding(.horizontal, 18)
        .frame(maxWidth: 460)
        .frame(maxWidth: .infinity)
        .padding(.top, 18)
    }

    private var quickAddRow: some View {
        HStack(spacing: 12) {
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
            FleetLiquidSurface(cornerRadius: 18, interactive: true) {
                VStack(spacing: 8) {
                    FleetHardwareStage(kind: kind, height: 44)
                    Text("+ \(title)")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(Theme.ink)
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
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

// MARK: Liquid Glass Machine Card (Grid)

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

    private var capabilitySummary: String {
        var tags: [String] = []
        if machine.screenProtocol == .vnc { tags.append("VNC") }
        else if machine.screenProtocol == .rdp { tags.append("RDP") }
        if machine.sshEnabled { tags.append("SSH") }
        if machine.hasValidMAC && tags.count < 2 { tags.append("WoL") }
        if !machine.webEndpoint.isEmpty && tags.count < 2 { tags.append("WEB") }
        return tags.joined(separator: " · ")
    }

    var body: some View {
        Button(action: onOpen) {
            FleetLiquidSurface(
                cornerRadius: 24,
                interactive: true,
                accentStroke: waitingCount > 0 ? Theme.brick.opacity(0.75) : nil
            ) {
                VStack(alignment: .leading, spacing: 10) {
                    // Top telemetry row: signal bars + RTT on left, agent badge or ellipsis on right
                    HStack(spacing: 6) {
                        HStack(spacing: 5) {
                            SignalBars(latencyMs: resolved?.latencyMs, checking: probe?.isChecking == true)
                            if let ms = resolved?.latencyMs {
                                Text("\(ms)ms")
                                    .font(.caption2.weight(.bold).monospacedDigit())
                                    .foregroundStyle(Theme.ink.opacity(0.85))
                            } else if probe?.isChecking == true {
                                Text("…")
                                    .font(.caption2.weight(.bold))
                                    .foregroundStyle(Theme.warn)
                            }
                        }
                        .padding(.horizontal, 8)
                        .frame(height: 22)
                        .background(
                            (resolved?.latencyMs != nil ? Theme.green.opacity(0.18) : Theme.hover.opacity(0.7)),
                            in: Capsule()
                        )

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
                            .frame(height: 22)
                            .background(waitingCount > 0 ? Theme.brick : Theme.accentWash, in: Capsule())
                        } else {
                            cardMenu
                        }
                    }

                    // Center hero hardware render with soft ambient aura
                    FleetHardwareStage(
                        kind: machine.kind,
                        height: 92,
                        glowColor: waitingCount > 0 ? Theme.brick : (resolved?.latencyMs != nil ? Theme.green : nil)
                    )
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 2)

                    // Full-width bold name + route & protocol badges
                    VStack(alignment: .leading, spacing: 4) {
                        Text(machine.name)
                            .font(.system(size: 16.5, weight: .bold))
                            .foregroundStyle(Theme.ink)
                            .lineLimit(1)

                        HStack(spacing: 4) {
                            Image(systemName: resolved?.route.systemImage ?? machine.routePolicy.systemImage)
                                .font(.system(size: 10, weight: .semibold))
                            Text(machine.routePolicy.shortBadge)
                                .font(.caption.weight(.medium))
                                .lineLimit(1)
                            Spacer(minLength: 2)
                            if agentCount > 0 {
                                cardMenu
                            } else if !capabilitySummary.isEmpty {
                                Text(capabilitySummary)
                                    .font(.system(size: 9.5, weight: .bold, design: .monospaced))
                                    .foregroundStyle(Theme.accent)
                                    .padding(.horizontal, 6)
                                    .frame(height: 18)
                                    .background(Theme.accentWash.opacity(0.85), in: Capsule())
                            }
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

    private var cardMenu: some View {
        Menu {
            Button("Open Control Deck", systemImage: "bolt.horizontal", action: onOpen)
            Button("Ping routes", systemImage: "arrow.clockwise", action: onProbe)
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
                .font(.system(size: 13, weight: .bold))
                .foregroundStyle(Theme.muted)
                .frame(width: 24, height: 22, alignment: .trailing)
                .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Options for \(machine.name)")
    }
}

// MARK: Compact List Row (when toggled)

private struct MachineCompactRow: View {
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

    var body: some View {
        Button(action: onOpen) {
            FleetLiquidSurface(
                cornerRadius: 20,
                interactive: true,
                accentStroke: waitingCount > 0 ? Theme.brick.opacity(0.75) : nil
            ) {
                HStack(spacing: 14) {
                    FleetHardwareStage(kind: machine.kind, height: 48)
                        .frame(width: 66)

                    VStack(alignment: .leading, spacing: 3) {
                        HStack(spacing: 6) {
                            Text(machine.name)
                                .font(.body.weight(.bold))
                                .foregroundStyle(Theme.ink)
                                .lineLimit(1)
                            if agentCount > 0 {
                                Tag(text: "\(agentCount)", color: waitingCount > 0 ? Theme.danger : Theme.accent, icon: "sparkles")
                            }
                        }
                        HStack(spacing: 6) {
                            Image(systemName: resolved?.route.systemImage ?? machine.routePolicy.systemImage)
                                .font(.caption2.weight(.semibold))
                            Text(resolved?.host ?? machine.routePolicy.shortBadge)
                                .font(.caption.monospaced())
                                .lineLimit(1)
                        }
                        .foregroundStyle(Theme.muted)
                    }

                    Spacer(minLength: 4)

                    VStack(alignment: .trailing, spacing: 4) {
                        HStack(spacing: 5) {
                            SignalBars(latencyMs: resolved?.latencyMs, checking: probe?.isChecking == true)
                            if let ms = resolved?.latencyMs {
                                Text("\(ms)ms")
                                    .font(.caption.weight(.bold).monospacedDigit())
                                    .foregroundStyle(Theme.accent)
                            }
                        }
                        Text(machine.routePolicy.shortBadge)
                            .font(.caption2.weight(.medium))
                            .foregroundStyle(Theme.muted)
                    }

                    Image(systemName: "chevron.right")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(Theme.faint)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 12)
            }
        }
        .buttonStyle(FleetPressStyle())
        .contextMenu {
            Button("Ping routes", systemImage: "arrow.clockwise", action: onProbe)
            Button("Edit machine", systemImage: "pencil", action: onEdit)
            Button("Delete", systemImage: "trash", role: .destructive, action: onDelete)
        }
    }
}

// MARK: Bento Control Deck Sheet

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
                FleetBackdrop(blurred: true)

                if let machine {
                    let resolved = machine.resolvedEndpoint(probe: probe)
                    let attachedAgents = liveAgents(for: machine)

                    ScrollView {
                        VStack(spacing: 18) {
                            // Floating 3D Hardware Hero Stage
                            VStack(spacing: 10) {
                                FleetHardwareStage(
                                    kind: machine.kind,
                                    height: 126,
                                    floating: true,
                                    glowColor: resolved?.latencyMs != nil ? Theme.green : Theme.person
                                )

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
                                FleetLiquidSurface(
                                    cornerRadius: 16,
                                    accentStroke: banner.isError ? Theme.warn.opacity(0.65) : Theme.green.opacity(0.65)
                                ) {
                                    HStack(spacing: 10) {
                                        Image(systemName: banner.isError ? "exclamationmark.triangle.fill" : "checkmark.circle.fill")
                                            .foregroundStyle(banner.isError ? Theme.warn : Theme.green)
                                        Text(banner.text)
                                            .font(.footnote.weight(.medium))
                                            .foregroundStyle(Theme.ink)
                                        Spacer(minLength: 4)
                                    }
                                    .padding(12)
                                }
                            }

                            // 2-Up Tactile Hero Bento Tiles (Screen Sharing / RDP + SSH Terminal)
                            heroLaunchGrid(machine: machine, resolved: resolved)

                            // Secondary Tiles (Web Console + Wake-on-LAN Ignition)
                            secondaryActions(machine: machine, resolved: resolved)

                            // Dual-Path Live Route Matrix (Auto / Tailscale / Local + side-by-side endpoint cards)
                            routeMatrix(machine: machine, resolved: resolved)

                            // Footer: SSH tunnel badge + quick utility pills
                            VStack(spacing: 10) {
                                if machine.screenProtocol == .vnc && machine.screenUsesSSH {
                                    HStack(spacing: 6) {
                                        Image(systemName: "lock.shield.fill")
                                            .font(.caption2)
                                            .foregroundStyle(Theme.green)
                                        Text("Screen Sharing uses SSH")
                                            .font(.caption.weight(.semibold))
                                            .foregroundStyle(Theme.muted)
                                    }
                                }

                                HStack(spacing: 10) {
                                    if let host = resolved?.host {
                                        utilityPill(icon: "doc.on.doc", title: "Copy host") {
                                            UIPasteboard.general.string = host
                                            showBanner("Copied address: \(host)", isError: false)
                                        }
                                    }
                                    utilityPill(
                                        icon: "arrow.clockwise",
                                        title: probe?.isChecking == true ? "Pinging…" : "Re-ping",
                                        accent: true
                                    ) {
                                        Task { await fleet.probe(machine) }
                                    }
                                }
                            }

                            // Live Agents Dock on this machine
                            if !attachedAgents.isEmpty {
                                VStack(alignment: .leading, spacing: 8) {
                                    Text("LIVE AGENTS ON \(machine.name.uppercased())")
                                        .font(.caption2.weight(.bold))
                                        .tracking(0.8)
                                        .foregroundStyle(Theme.muted)
                                        .padding(.horizontal, 4)

                                    FleetLiquidSurface(cornerRadius: 22) {
                                        VStack(spacing: 0) {
                                            ForEach(Array(attachedAgents.enumerated()), id: \.element.id) { idx, agent in
                                                if idx > 0 {
                                                    Rectangle().fill(Theme.line.opacity(0.55)).frame(height: 1).padding(.leading, 58)
                                                }
                                                Button {
                                                    dismiss()
                                                    onOpenAgent(agent)
                                                } label: {
                                                    HStack(spacing: 12) {
                                                        Mascot(vendor: agent.vendor, state: agent.state, size: 36)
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
                                                            .font(.caption2.weight(.bold))
                                                            .foregroundStyle(Theme.faint)
                                                    }
                                                    .padding(.horizontal, 14)
                                                    .padding(.vertical, 12)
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
                        .padding(.bottom, 30)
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
            .toolbarBackground(.hidden, for: .navigationBar)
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
                            .font(.subheadline.weight(.bold))
                    }
                    .accessibilityLabel("Close")
                }
            }
            .sensoryFeedback(.selection, trigger: hapticCount)
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
    }

    // MARK: Hero 2-Up Bento Tiles

    @ViewBuilder
    private func heroLaunchGrid(
        machine: MachineConnection,
        resolved: (host: String, route: ActiveRoute, latencyMs: Int?)?
    ) -> some View {
        let hasScreen = machine.screenProtocol != .none
        let hasSSH = machine.sshEnabled

        if hasScreen || hasSSH {
            HStack(spacing: 12) {
                if hasScreen {
                    let isRDP = machine.screenProtocol == .rdp
                    Button {
                        launchScreen(machine, host: resolved?.host)
                    } label: {
                        VStack(alignment: .leading, spacing: 14) {
                            HStack {
                                Image(systemName: isRDP ? "display" : "rectangle.on.rectangle.angled")
                                    .font(.system(size: 22, weight: .semibold))
                                    .foregroundStyle(.white)
                                    .frame(width: 40, height: 40)
                                    .background(Color.white.opacity(0.18), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                                Spacer()
                                Image(systemName: "arrow.up.right")
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(.white.opacity(0.75))
                            }
                            VStack(alignment: .leading, spacing: 2) {
                                Text(machine.screenProtocol.actionTitle)
                                    .font(.system(size: 16, weight: .bold))
                                    .foregroundStyle(.white)
                                    .lineLimit(1)
                                Text("\(screenClientCaption(machine)) · :\(String(machine.screenPort))")
                                    .font(.caption.weight(.medium).monospacedDigit())
                                    .foregroundStyle(.white.opacity(0.82))
                            }
                        }
                        .padding(16)
                        .frame(maxWidth: .infinity, minHeight: 118, alignment: .leading)
                        .background {
                            RoundedRectangle(cornerRadius: 22, style: .continuous)
                                .fill(
                                    LinearGradient(
                                        colors: isRDP
                                            ? [Color(hex: "#3B77F5")!, Color(hex: "#1C46B8")!]
                                            : [Color(hex: "#3A94FF")!, Color(hex: "#1560DB")!],
                                        startPoint: .topLeading,
                                        endPoint: .bottomTrailing
                                    )
                                )
                                .overlay(
                                    RoundedRectangle(cornerRadius: 22, style: .continuous)
                                        .strokeBorder(
                                            LinearGradient(
                                                colors: [Color.white.opacity(0.42), Color.white.opacity(0.06)],
                                                startPoint: .top,
                                                endPoint: .bottom
                                            ),
                                            lineWidth: 1
                                        )
                                )
                                .shadow(color: Color(hex: "#1560DB")!.opacity(scheme == .dark ? 0.45 : 0.28), radius: 14, x: 0, y: 7)
                        }
                    }
                    .buttonStyle(FleetPressStyle())
                    .disabled(resolved == nil)
                }

                if hasSSH {
                    ZStack(alignment: .topTrailing) {
                        Button {
                            launchSSH(machine, host: resolved?.host)
                        } label: {
                            VStack(alignment: .leading, spacing: 14) {
                                HStack {
                                    Image(systemName: "apple.terminal.fill")
                                        .font(.system(size: 21, weight: .semibold))
                                        .foregroundStyle(Color(hex: "#8CE89A")!)
                                        .frame(width: 40, height: 40)
                                        .background(Color(hex: "#8CE89A")!.opacity(0.14), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                                    Spacer()
                                }
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("SSH Terminal")
                                        .font(.system(size: 16, weight: .bold))
                                        .foregroundStyle(.white)
                                        .lineLimit(1)
                                    Text(machine.sshClient == .automatic ? "Port \(String(machine.sshPort))" : machine.sshClient.title)
                                        .font(.caption.weight(.medium).monospacedDigit())
                                        .foregroundStyle(Color.white.opacity(0.68))
                                }
                            }
                            .padding(16)
                            .frame(maxWidth: .infinity, minHeight: 118, alignment: .leading)
                            .background {
                                RoundedRectangle(cornerRadius: 22, style: .continuous)
                                    .fill(
                                        LinearGradient(
                                            colors: [Color(hex: "#252D2C")!, Color(hex: "#101415")!],
                                            startPoint: .topLeading,
                                            endPoint: .bottomTrailing
                                        )
                                    )
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 22, style: .continuous)
                                            .strokeBorder(
                                                LinearGradient(
                                                    colors: [Color(hex: "#8CE89A")!.opacity(0.32), Color.white.opacity(0.06)],
                                                    startPoint: .top,
                                                    endPoint: .bottom
                                                ),
                                                lineWidth: 1
                                            )
                                    )
                                    .shadow(color: .black.opacity(scheme == .dark ? 0.50 : 0.22), radius: 14, x: 0, y: 7)
                            }
                        }
                        .buttonStyle(FleetPressStyle())
                        .disabled(resolved == nil)

                        if let host = resolved?.host {
                            Button {
                                let cmd = machine.sshCommand(host: host)
                                UIPasteboard.general.string = cmd
                                hapticCount += 1
                                showBanner("Copied: \(cmd)", isError: false)
                            } label: {
                                Image(systemName: "doc.on.doc")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(.white.opacity(0.85))
                                    .frame(width: 32, height: 32)
                                    .background(Color.white.opacity(0.12), in: Circle())
                            }
                            .buttonStyle(.plain)
                            .padding(12)
                            .accessibilityLabel("Copy SSH command")
                        }
                    }
                }
            }
        }
    }

    // MARK: Web Console & Wake-on-LAN Ignition

    @ViewBuilder
    private func secondaryActions(
        machine: MachineConnection,
        resolved: (host: String, route: ActiveRoute, latencyMs: Int?)?
    ) -> some View {
        let webURL = resolved.flatMap { machine.webURL(host: $0.host) }
        if webURL != nil || machine.hasValidMAC {
            VStack(spacing: 10) {
                if let webURL {
                    Button {
                        openURL(webURL)
                        hapticCount += 1
                    } label: {
                        FleetLiquidSurface(cornerRadius: 18, interactive: true) {
                            HStack(spacing: 12) {
                                ZStack {
                                    RoundedRectangle(cornerRadius: 10, style: .continuous)
                                        .fill(LinearGradient(colors: [Color(hex: "#58A866")!, Color(hex: "#2E6637")!], startPoint: .top, endPoint: .bottom))
                                    Image(systemName: "globe")
                                        .font(.system(size: 16, weight: .semibold))
                                        .foregroundStyle(.white)
                                }
                                .frame(width: 36, height: 36)

                                VStack(alignment: .leading, spacing: 1) {
                                    Text("Web Console")
                                        .font(.subheadline.weight(.bold))
                                        .foregroundStyle(Theme.ink)
                                    Text(webURL.absoluteString)
                                        .font(.caption2.monospaced())
                                        .foregroundStyle(Theme.muted)
                                        .lineLimit(1)
                                }

                                Spacer()

                                Image(systemName: "arrow.up.right")
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(Theme.accent)
                            }
                            .padding(.horizontal, 14)
                            .padding(.vertical, 12)
                        }
                    }
                    .buttonStyle(FleetPressStyle())
                }

                if machine.hasValidMAC {
                    let waking = fleet.wakingIDs.contains(machine.id)
                    Button {
                        Task { await sendWake(machine) }
                    } label: {
                        FleetLiquidSurface(
                            cornerRadius: 18,
                            interactive: true,
                            accentStroke: Theme.warn.opacity(0.45)
                        ) {
                            HStack(spacing: 12) {
                                ZStack {
                                    RoundedRectangle(cornerRadius: 10, style: .continuous)
                                        .fill(LinearGradient(colors: [Color(hex: "#F5AE3D")!, Color(hex: "#C97512")!], startPoint: .top, endPoint: .bottom))
                                    Image(systemName: "bolt.fill")
                                        .font(.system(size: 16, weight: .bold))
                                        .foregroundStyle(.white)
                                }
                                .frame(width: 36, height: 36)
                                .shadow(color: Theme.warn.opacity(0.45), radius: 6, x: 0, y: 2)

                                VStack(alignment: .leading, spacing: 1) {
                                    Text("Wake-on-LAN Ignition")
                                        .font(.subheadline.weight(.bold))
                                        .foregroundStyle(Theme.ink)
                                    Text(machine.trimmedMAC)
                                        .font(.caption2.monospaced())
                                        .foregroundStyle(Theme.muted)
                                }

                                Spacer()

                                if waking {
                                    ProgressView().controlSize(.small)
                                } else {
                                    Text("WAKE")
                                        .font(.caption2.weight(.heavy))
                                        .tracking(0.6)
                                        .foregroundStyle(.white)
                                        .padding(.horizontal, 11)
                                        .frame(height: 26)
                                        .background(Theme.warn, in: Capsule())
                                }
                            }
                            .padding(.horizontal, 14)
                            .padding(.vertical, 12)
                        }
                    }
                    .buttonStyle(FleetPressStyle())
                    .disabled(waking)
                }
            }
        }
    }

    // MARK: Dual-Path Route Matrix

    private func routeMatrix(
        machine: MachineConnection,
        resolved: (host: String, route: ActiveRoute, latencyMs: Int?)?
    ) -> some View {
        FleetLiquidSurface(cornerRadius: 22) {
            VStack(spacing: 12) {
                HStack(spacing: 8) {
                    Text("ROUTE")
                        .font(.caption2.weight(.bold))
                        .tracking(0.8)
                        .foregroundStyle(Theme.muted)
                    Spacer()
                    if machine.routePolicy.isAutomatic {
                        Button {
                            withAnimation(.snappy(duration: 0.22)) {
                                let next: RoutePolicy = machine.routePolicy == .autoTailscaleFirst ? .autoLocalFirst : .autoTailscaleFirst
                                fleet.setRoutePolicy(machine.id, policy: next)
                            }
                            hapticCount += 1
                        } label: {
                            HStack(spacing: 4) {
                                Text(machine.routePolicy == .autoLocalFirst ? "Local first" : "Tailscale first")
                                    .font(.caption2.weight(.bold))
                                Image(systemName: "arrow.left.arrow.right")
                                    .font(.system(size: 9, weight: .bold))
                            }
                            .foregroundStyle(Theme.accent)
                            .padding(.horizontal, 9)
                            .frame(height: 22)
                            .background(Theme.accentWash, in: Capsule())
                        }
                        .buttonStyle(.plain)
                    }
                }

                // 3-way glass mode picker (Auto | Tailscale | Local)
                HStack(spacing: 4) {
                    routeModePill("Auto", icon: "arrow.triangle.branch", selected: machine.routePolicy.isAutomatic) {
                        withAnimation(.snappy(duration: 0.22)) {
                            if !machine.routePolicy.isAutomatic {
                                fleet.setRoutePolicy(machine.id, policy: .autoTailscaleFirst)
                            }
                        }
                        hapticCount += 1
                    }
                    routeModePill("Tailscale", icon: "point.3.connected.trianglepath.dotted", selected: machine.routePolicy == .tailscale) {
                        guard !machine.trimmedTailscale.isEmpty else { onEdit(machine); return }
                        withAnimation(.snappy(duration: 0.22)) { fleet.setRoutePolicy(machine.id, policy: .tailscale) }
                        hapticCount += 1
                    }
                    routeModePill("Local", icon: "wifi", selected: machine.routePolicy == .local) {
                        guard !machine.trimmedLocal.isEmpty else { onEdit(machine); return }
                        withAnimation(.snappy(duration: 0.22)) { fleet.setRoutePolicy(machine.id, policy: .local) }
                        hapticCount += 1
                    }
                }
                .padding(3)
                .background(
                    scheme == .dark ? Color.black.opacity(0.28) : Color.black.opacity(0.05),
                    in: RoundedRectangle(cornerRadius: 13, style: .continuous)
                )

                // Side-by-side live dual-path telemetry cards
                HStack(spacing: 10) {
                    endpointCard(
                        title: "Tailscale",
                        icon: "point.3.connected.trianglepath.dotted",
                        host: machine.trimmedTailscale,
                        probe: probe?.tailscale,
                        isActive: resolved?.route == .tailscale
                    ) {
                        guard !machine.trimmedTailscale.isEmpty else { onEdit(machine); return }
                        withAnimation(.snappy(duration: 0.22)) { fleet.setRoutePolicy(machine.id, policy: .tailscale) }
                        hapticCount += 1
                    }

                    endpointCard(
                        title: "Local",
                        icon: "wifi",
                        host: machine.trimmedLocal,
                        probe: probe?.local,
                        isActive: resolved?.route == .local
                    ) {
                        guard !machine.trimmedLocal.isEmpty else { onEdit(machine); return }
                        withAnimation(.snappy(duration: 0.22)) { fleet.setRoutePolicy(machine.id, policy: .local) }
                        hapticCount += 1
                    }
                }
            }
            .padding(14)
        }
    }

    private func routeModePill(_ title: String, icon: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 5) {
                Image(systemName: icon)
                    .font(.caption2.weight(.bold))
                Text(title)
                    .font(.caption.weight(.semibold))
            }
            .foregroundStyle(selected ? Theme.ink : Theme.muted)
            .frame(maxWidth: .infinity, minHeight: 32)
            .background {
                if selected {
                    RoundedRectangle(cornerRadius: 10, style: .continuous)
                        .fill(scheme == .dark ? Color.white.opacity(0.14) : Color.white)
                        .shadow(color: .black.opacity(scheme == .dark ? 0.25 : 0.07), radius: 4, x: 0, y: 1)
                }
            }
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
    }

    private func endpointCard(
        title: String,
        icon: String,
        host: String,
        probe: EndpointProbe?,
        isActive: Bool,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 5) {
                    Image(systemName: icon)
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(isActive ? Theme.green : Theme.muted)
                    Text(title)
                        .font(.caption.weight(.bold))
                        .foregroundStyle(Theme.ink)
                    Spacer(minLength: 2)
                    if isActive {
                        Text("LIVE")
                            .font(.system(size: 8.5, weight: .heavy))
                            .tracking(0.5)
                            .foregroundStyle(Theme.accent)
                            .padding(.horizontal, 5)
                            .frame(height: 16)
                            .background(Theme.accentWash, in: Capsule())
                    }
                }

                Text(host.isEmpty ? "Tap to add" : host)
                    .font(.system(size: 11, design: .monospaced))
                    .foregroundStyle(host.isEmpty ? Theme.faint : Theme.muted)
                    .lineLimit(1)
                    .truncationMode(.middle)

                HStack(spacing: 5) {
                    SignalBars(latencyMs: probe?.latencyMs, checking: probe == .checking)
                    switch probe {
                    case .reachable(let ms):
                        Text("\(ms)ms")
                            .font(.caption2.weight(.bold).monospacedDigit())
                            .foregroundStyle(Theme.accent)
                    case .checking:
                        Text("Checking…")
                            .font(.caption2)
                            .foregroundStyle(Theme.warn)
                    case .unreachable:
                        Text("Offline")
                            .font(.caption2)
                            .foregroundStyle(Theme.faint)
                    default:
                        Text(host.isEmpty ? "Unset" : "Ready")
                            .font(.caption2)
                            .foregroundStyle(Theme.faint)
                    }
                }
            }
            .padding(11)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background {
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .fill(
                        isActive
                            ? (scheme == .dark ? Theme.accentWash.opacity(0.65) : Color.white.opacity(0.82))
                            : (scheme == .dark ? Color.white.opacity(0.05) : Color.white.opacity(0.42))
                    )
                    .overlay(
                        RoundedRectangle(cornerRadius: 14, style: .continuous)
                            .strokeBorder(
                                isActive ? Theme.green.opacity(0.65) : Theme.line.opacity(0.55),
                                lineWidth: isActive ? 1.25 : 1
                            )
                    )
            }
        }
        .buttonStyle(.plain)
    }

    private func utilityPill(icon: String, title: String, accent: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            FleetLiquidSurface(cornerRadius: 16, interactive: true) {
                HStack(spacing: 5) {
                    Image(systemName: icon)
                        .font(.caption2.weight(.bold))
                    Text(title)
                        .font(.caption.weight(.semibold))
                }
                .foregroundStyle(accent ? Theme.accent : Theme.muted)
                .padding(.horizontal, 12)
                .frame(height: 32)
            }
        }
        .buttonStyle(.plain)
    }

    @ViewBuilder
    private func statusCapsule(resolved: (host: String, route: ActiveRoute, latencyMs: Int?)?, probe: MachineProbe?) -> some View {
        if let resolved, let ms = resolved.latencyMs {
            FleetLiquidSurface(cornerRadius: 16, accentStroke: Theme.green.opacity(0.45)) {
                HStack(spacing: 7) {
                    PulsingBeacon(color: Theme.green, active: true)
                    Text("ONLINE · \(resolved.route.title.uppercased()) · \(ms)ms")
                        .font(.system(size: 11, weight: .bold, design: .monospaced))
                        .foregroundStyle(Theme.accent)
                }
                .padding(.horizontal, 12)
                .frame(height: 28)
            }
        } else if probe?.isChecking == true {
            FleetLiquidSurface(cornerRadius: 16) {
                HStack(spacing: 6) {
                    ProgressView().controlSize(.mini)
                    Text("PROBING ROUTES…")
                        .font(.system(size: 11, weight: .bold, design: .monospaced))
                        .foregroundStyle(Theme.warn)
                }
                .padding(.horizontal, 12)
                .frame(height: 28)
            }
        } else if let resolved {
            FleetLiquidSurface(cornerRadius: 16) {
                HStack(spacing: 6) {
                    Image(systemName: resolved.route.systemImage)
                        .font(.caption2.weight(.bold))
                    Text(resolved.host)
                        .font(.caption.monospaced())
                }
                .foregroundStyle(Theme.muted)
                .padding(.horizontal, 12)
                .frame(height: 28)
            }
        } else {
            FleetLiquidSurface(cornerRadius: 16) {
                Text("Add Local or Tailscale host")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(Theme.muted)
                    .padding(.horizontal, 12)
                    .frame(height: 28)
            }
        }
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
                    FleetLiquidSurface(cornerRadius: 22) {
                        HStack(spacing: 16) {
                            FleetHardwareStage(kind: draft.kind, height: 68)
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

// MARK: Web <-> iOS Device-Local Transfer Sheet

struct FleetTransferSheet: View {
    @Environment(\.dismiss) private var dismiss
    @State private var fleet = FleetStore.shared
    @State private var jsonText = ""
    @State private var feedback: (text: String, isError: Bool)?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text("Fleet connections stay private on your devices—never uploaded to Flow. Export from Flow Web (AgentFlow › Fleet › Web ↔ iOS) and paste here, or copy this device's JSON back to Flow Web.")
                        .font(.subheadline)
                        .foregroundStyle(Theme.muted)

                    if let feedback {
                        Text(feedback.text)
                            .font(.footnote.weight(.medium))
                            .foregroundStyle(feedback.isError ? Theme.danger : Theme.accent)
                            .padding(10)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(Theme.surface, in: .rect(cornerRadius: Theme.corner))
                            .overlay(RoundedRectangle(cornerRadius: Theme.corner).strokeBorder(feedback.isError ? Theme.danger.opacity(0.45) : Theme.green.opacity(0.5)))
                    }

                    HStack(spacing: 8) {
                        Button {
                            let exported = fleet.exportJSON()
                            UIPasteboard.general.string = exported
                            jsonText = exported
                            feedback = ("Copied \(fleet.machines.count) machines to clipboard.", false)
                        } label: {
                            Label("Copy JSON", systemImage: "doc.on.doc").frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.flow(.secondary))

                        Button {
                            if let pasted = UIPasteboard.general.string, !pasted.isEmpty {
                                jsonText = pasted
                            }
                        } label: {
                            Label("Paste", systemImage: "doc.on.clipboard").frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.flow(.secondary))
                    }

                    VStack(alignment: .leading, spacing: 6) {
                        Text("Fleet JSON").flowSectionTitle()
                        TextEditor(text: $jsonText)
                            .font(.caption.monospaced())
                            .foregroundStyle(Theme.ink)
                            .frame(minHeight: 190)
                            .padding(8)
                            .scrollContentBackground(.hidden)
                            .background(Theme.surface, in: .rect(cornerRadius: Theme.panelCorner))
                            .overlay(RoundedRectangle(cornerRadius: Theme.panelCorner).strokeBorder(Theme.line2))
                    }

                    Button {
                        do {
                            let res = try fleet.importJSON(jsonText)
                            feedback = ("Imported Fleet: \(res.added) added, \(res.updated) updated.", false)
                        } catch {
                            feedback = (error.localizedDescription, true)
                        }
                    } label: {
                        Label("Import & Merge JSON", systemImage: "square.and.arrow.down")
                    }
                    .buttonStyle(.flow(.primary, large: true))
                    .disabled(jsonText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
                .padding()
                .frame(maxWidth: 600)
                .frame(maxWidth: .infinity)
            }
            .background(Theme.bg)
            .navigationTitle("Web ↔ iOS Transfer")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
            .onAppear {
                if !fleet.machines.isEmpty { jsonText = fleet.exportJSON() }
            }
        }
        .presentationDetents([.large])
    }
}
