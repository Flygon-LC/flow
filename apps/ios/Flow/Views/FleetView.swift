import SwiftUI
import UIKit

// Fleet machine connections — device-local grid of Macs, Windows PCs, servers and NAS units with
// Local vs. Tailscale automatic reachability routing, Screen Sharing / RDP / SSH / Web launch,
// Wake-on-LAN, and live Flow agent pairing.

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

    private var discovered: [DiscoveredMachine] {
        fleet.discovered(from: agents.machines)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                if fleet.machines.isEmpty && discovered.isEmpty {
                    emptyState
                } else {
                    summaryBar

                    if !fleet.machines.isEmpty {
                        VStack(alignment: .leading, spacing: 10) {
                            HStack {
                                Text("Saved machines").flowSectionTitle()
                                Spacer()
                                Button {
                                    Task { await fleet.probeAll() }
                                } label: {
                                    HStack(spacing: 4) {
                                        Image(systemName: "arrow.clockwise")
                                            .font(.caption2.weight(.semibold))
                                        Text("Check routes")
                                            .font(.caption.weight(.medium))
                                    }
                                    .foregroundStyle(Theme.accent)
                                    .frame(minHeight: 32)
                                }
                                .buttonStyle(.plain)
                                .accessibilityLabel("Check machine reachability")
                            }

                            LazyVGrid(
                                columns: [GridItem(.adaptive(minimum: sizeClass == .regular ? 220 : 162), spacing: 12)],
                                spacing: 12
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
                        FlowGroup(
                            title: "Discovered from Flow",
                            footer: "Runners and live agent hosts from your Flow workspace. Add one to attach Local or Tailscale connection details on this device."
                        ) {
                            ForEach(discovered) { item in
                                HStack(spacing: 10) {
                                    let guessed = Self.guessKind(for: item.name)
                                    Image(systemName: guessed.systemImage)
                                        .font(.system(size: 16, weight: .medium))
                                        .foregroundStyle(guessed.accentColor)
                                        .frame(width: 30, height: 30)
                                        .background(guessed.accentColor.opacity(0.12), in: .rect(cornerRadius: Theme.corner))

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
                                            .foregroundStyle(Theme.accent)
                                            .padding(.horizontal, 12)
                                            .frame(height: 30)
                                            .background(Theme.accentWash, in: .rect(cornerRadius: Theme.corner))
                                            .overlay(RoundedRectangle(cornerRadius: Theme.corner).strokeBorder(Theme.green.opacity(0.45)))
                                    }
                                    .buttonStyle(.plain)
                                }
                                .padding(.horizontal, 12)
                                .padding(.vertical, 10)
                            }
                        }
                    }

                    if fleet.machines.isEmpty {
                        quickAddRow
                    }
                }
            }
            .padding()
            .frame(maxWidth: 1100)
            .frame(maxWidth: .infinity)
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

    private var summaryBar: some View {
        HStack(spacing: 0) {
            stat(reachableCount, "Reachable", Theme.green)
            Rectangle().fill(Theme.line).frame(width: 1, height: 34)
            stat(fleet.machines.count, fleet.machines.count == 1 ? "Machine" : "Machines", Theme.accent)
            Rectangle().fill(Theme.line).frame(width: 1, height: 34)
            stat(agents.agents.count, "Live agents", agents.waiting > 0 ? Theme.brick : Theme.muted)
        }
        .padding(.vertical, 12)
        .background(Theme.surface, in: .rect(cornerRadius: Theme.panelCorner))
        .overlay(RoundedRectangle(cornerRadius: Theme.panelCorner).strokeBorder(Theme.line))
    }

    private func stat(_ n: Int, _ label: String, _ color: Color) -> some View {
        VStack(spacing: 3) {
            HStack(spacing: 6) {
                Circle().fill(color).frame(width: 7, height: 7)
                Text("\(n)")
                    .font(.title3.weight(.semibold).monospacedDigit())
                    .foregroundStyle(Theme.ink)
                    .contentTransition(.numericText())
            }
            Text(label)
                .font(.caption)
                .foregroundStyle(Theme.muted)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity)
    }

    private var emptyState: some View {
        VStack(spacing: 14) {
            ZStack {
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .fill(Theme.accentWash)
                    .frame(width: 64, height: 64)
                Image(systemName: "network")
                    .font(.system(size: 28, weight: .semibold))
                    .foregroundStyle(Theme.accent)
            }
            Text("Connect your fleet")
                .font(.headline)
                .foregroundStyle(Theme.ink)
            Text("Save your Macs, Windows PCs, servers or NAS on this device with automatic Local and Tailscale routing, one-tap Screen Sharing, RDP, SSH and Wake-on-LAN.")
                .font(.subheadline)
                .foregroundStyle(Theme.muted)
                .multilineTextAlignment(.center)

            quickAddRow
                .padding(.top, 4)

            Text("Addresses stay private on this device and are never uploaded to Flow.")
                .font(.caption)
                .foregroundStyle(Theme.faint)
                .multilineTextAlignment(.center)
                .padding(.top, 4)
        }
        .padding(.horizontal, 20)
        .frame(maxWidth: 460)
        .frame(maxWidth: .infinity)
        .padding(.top, 52)
    }

    private var quickAddRow: some View {
        HStack(spacing: 8) {
            Button {
                onAddMachine(MachineConnection(name: "", kind: .macBook, screenProtocol: .vnc, screenPort: 5900, screenUsesSSH: true))
            } label: {
                Label("Mac", systemImage: "laptopcomputer")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.flow(.accent))

            Button {
                onAddMachine(MachineConnection(name: "", kind: .windowsPC, screenProtocol: .rdp, screenPort: 3389))
            } label: {
                Label("Windows", systemImage: "display")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.flow(.secondary))

            Button {
                onAddMachine(MachineConnection(name: "", kind: .nas, screenProtocol: .none, sshEnabled: true, webEndpoint: ":5000"))
            } label: {
                Label("NAS", systemImage: "externaldrive.connected.to.line.below")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.flow(.secondary))
        }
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

    private var statusColor: Color {
        guard let probe else { return Theme.faint }
        if probe.isAnyReachable { return Theme.green }
        if probe.isChecking { return Theme.warn }
        return Theme.faint
    }

    private var resolved: (host: String, route: ActiveRoute, latencyMs: Int?)? {
        machine.resolvedEndpoint(probe: probe)
    }

    var body: some View {
        Button(action: onOpen) {
            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 6) {
                    HStack(spacing: 5) {
                        Circle()
                            .fill(statusColor)
                            .frame(width: 7, height: 7)
                        if let ms = resolved?.latencyMs {
                            Text("\(ms)ms")
                                .font(.caption2.weight(.semibold).monospacedDigit())
                                .foregroundStyle(Theme.accent)
                        } else if probe?.isChecking == true {
                            Text("Checking")
                                .font(.caption2)
                                .foregroundStyle(Theme.muted)
                        }
                    }

                    Spacer(minLength: 4)

                    if agentCount > 0 {
                        Tag(
                            text: "\(agentCount)",
                            color: waitingCount > 0 ? Theme.danger : Theme.accent,
                            icon: "sparkles"
                        )
                    }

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
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(Theme.muted)
                            .frame(width: 28, height: 28)
                            .contentShape(.rect)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Options for \(machine.name)")
                }

                ZStack {
                    RoundedRectangle(cornerRadius: Theme.panelCorner, style: .continuous)
                        .fill(machine.kind.accentColor.opacity(0.09))
                        .frame(height: 68)
                    Image(systemName: machine.kind.systemImage)
                        .font(.system(size: 30, weight: .regular))
                        .foregroundStyle(machine.kind.accentColor)
                }

                VStack(alignment: .leading, spacing: 3) {
                    Text(machine.name)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Theme.ink)
                        .lineLimit(1)

                    if !machine.subtitle.isEmpty {
                        Text(machine.subtitle)
                            .font(.caption2)
                            .foregroundStyle(Theme.muted)
                            .lineLimit(1)
                    }

                    HStack(spacing: 4) {
                        Image(systemName: machine.routePolicy.systemImage)
                            .font(.system(size: 10, weight: .semibold))
                        Text(machine.routePolicy.shortBadge)
                            .font(.caption2.weight(.medium))
                            .lineLimit(1)
                    }
                    .foregroundStyle(resolved?.latencyMs != nil ? Theme.accent : Theme.faint)
                    .padding(.top, 1)
                }
            }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Theme.surface, in: .rect(cornerRadius: Theme.panelCorner))
            .overlay(
                RoundedRectangle(cornerRadius: Theme.panelCorner)
                    .strokeBorder(waitingCount > 0 ? Theme.brick.opacity(0.55) : Theme.line)
            )
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(machine.name), \(machine.routePolicy.shortBadge)")
    }
}

// MARK: Machine Connection Sheet

struct MachineConnectionSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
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
            Group {
                if let machine {
                    let resolved = machine.resolvedEndpoint(probe: probe)
                    let attachedAgents = liveAgents(for: machine)

                    ScrollView {
                        VStack(alignment: .leading, spacing: 18) {
                            // Machine hero header
                            VStack(spacing: 8) {
                                ZStack {
                                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                                        .fill(machine.kind.accentColor.opacity(0.11))
                                        .frame(width: 68, height: 68)
                                    Image(systemName: machine.kind.systemImage)
                                        .font(.system(size: 32, weight: .regular))
                                        .foregroundStyle(machine.kind.accentColor)
                                }

                                Text(machine.name)
                                    .font(.title3.weight(.semibold))
                                    .foregroundStyle(Theme.ink)

                                if !machine.subtitle.isEmpty {
                                    Text(machine.subtitle)
                                        .font(.subheadline)
                                        .foregroundStyle(Theme.muted)
                                }

                                statusBadge(resolved: resolved, probe: probe)
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.top, 4)

                            if let banner {
                                HStack(spacing: 8) {
                                    Image(systemName: banner.isError ? "exclamationmark.triangle" : "checkmark.circle.fill")
                                        .foregroundStyle(banner.isError ? Theme.warn : Theme.accent)
                                    Text(banner.text)
                                        .font(.caption)
                                        .foregroundStyle(Theme.ink)
                                    Spacer(minLength: 4)
                                }
                                .padding(10)
                                .background(Theme.surface, in: .rect(cornerRadius: Theme.corner))
                                .overlay(RoundedRectangle(cornerRadius: Theme.corner).strokeBorder(banner.isError ? Theme.warn.opacity(0.45) : Theme.green.opacity(0.5)))
                            }

                            // Connect actions
                            FlowGroup(
                                title: "Connect",
                                footer: machine.screenProtocol == .vnc && machine.screenUsesSSH
                                    ? "Screen Sharing uses SSH."
                                    : nil
                            ) {
                                if machine.screenProtocol != .none {
                                    Button {
                                        launchScreen(machine, host: resolved?.host)
                                    } label: {
                                        FlowRow(
                                            icon: machine.screenProtocol.systemImage,
                                            title: machine.screenProtocol.actionTitle,
                                            tint: Theme.person
                                        ) {
                                            HStack(spacing: 6) {
                                                Text(screenClientCaption(machine))
                                                    .font(.caption)
                                                    .foregroundStyle(Theme.muted)
                                                Image(systemName: "chevron.right")
                                                    .font(.caption.weight(.semibold))
                                                    .foregroundStyle(Theme.faint)
                                            }
                                        }
                                        .contentShape(.rect)
                                    }
                                    .buttonStyle(.plain)
                                    .disabled(resolved == nil)
                                }

                                if machine.sshEnabled {
                                    HStack(spacing: 0) {
                                        Button {
                                            launchSSH(machine, host: resolved?.host)
                                        } label: {
                                            FlowRow(
                                                icon: "terminal",
                                                title: "SSH",
                                                tint: Theme.ink
                                            ) {
                                                HStack(spacing: 6) {
                                                    Text(machine.sshClient == .automatic ? "Port \(machine.sshPort)" : machine.sshClient.title)
                                                        .font(.caption)
                                                        .foregroundStyle(Theme.muted)
                                                    Image(systemName: "chevron.right")
                                                        .font(.caption.weight(.semibold))
                                                        .foregroundStyle(Theme.faint)
                                                }
                                            }
                                            .contentShape(.rect)
                                        }
                                        .buttonStyle(.plain)
                                        .disabled(resolved == nil)

                                        if let host = resolved?.host {
                                            Rectangle().fill(Theme.line).frame(width: 1, height: 24)
                                            Button {
                                                let cmd = machine.sshCommand(host: host)
                                                UIPasteboard.general.string = cmd
                                                showBanner("Copied: \(cmd)", isError: false)
                                            } label: {
                                                Image(systemName: "doc.on.doc")
                                                    .font(.subheadline)
                                                    .foregroundStyle(Theme.muted)
                                                    .frame(width: 44, height: 46)
                                                    .contentShape(.rect)
                                            }
                                            .buttonStyle(.plain)
                                            .accessibilityLabel("Copy SSH command")
                                        }
                                    }
                                }

                                if let host = resolved?.host, let webURL = machine.webURL(host: host) {
                                    Button {
                                        openURL(webURL)
                                        hapticCount += 1
                                    } label: {
                                        FlowRow(icon: "globe", title: "Web Console", tint: Theme.accent) {
                                            HStack(spacing: 6) {
                                                Text(machine.webEndpoint)
                                                    .font(.caption.monospaced())
                                                    .foregroundStyle(Theme.muted)
                                                    .lineLimit(1)
                                                Image(systemName: "arrow.up.right")
                                                    .font(.caption.weight(.semibold))
                                                    .foregroundStyle(Theme.faint)
                                            }
                                        }
                                        .contentShape(.rect)
                                    }
                                    .buttonStyle(.plain)
                                }

                                if machine.hasValidMAC {
                                    let waking = fleet.wakingIDs.contains(machine.id)
                                    Button {
                                        Task { await sendWake(machine) }
                                    } label: {
                                        FlowRow(icon: "power", title: "Wake-on-LAN", tint: Theme.warn) {
                                            if waking {
                                                ProgressView().controlSize(.small)
                                            } else {
                                                HStack(spacing: 6) {
                                                    Text(machine.trimmedMAC)
                                                        .font(.caption.monospaced())
                                                        .foregroundStyle(Theme.muted)
                                                    Image(systemName: "bolt.fill")
                                                        .font(.caption.weight(.semibold))
                                                        .foregroundStyle(Theme.warn)
                                                }
                                            }
                                        }
                                        .contentShape(.rect)
                                    }
                                    .buttonStyle(.plain)
                                    .disabled(waking)
                                }

                                if machine.screenProtocol == .none && !machine.sshEnabled && !machine.hasValidMAC && machine.webEndpoint.isEmpty {
                                    FlowRow(icon: "slider.horizontal.3", title: "No services enabled") {
                                        Button("Configure") { onEdit(machine) }
                                            .font(.subheadline.weight(.semibold))
                                            .foregroundStyle(Theme.accent)
                                    }
                                }
                            }

                            // Route selector (Automatic / Tailscale / Local)
                            FlowGroup(title: "Route") {
                                routeRow(
                                    icon: "arrow.triangle.branch",
                                    title: "Automatic",
                                    detail: machine.routePolicy == .autoLocalFirst ? "Local first" : "Tailscale first",
                                    probeState: nil,
                                    selected: machine.routePolicy.isAutomatic
                                ) {
                                    let next: RoutePolicy = machine.routePolicy == .autoTailscaleFirst ? .autoLocalFirst : .autoTailscaleFirst
                                    fleet.setRoutePolicy(machine.id, policy: next)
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
                                    fleet.setRoutePolicy(machine.id, policy: .tailscale)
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
                                    fleet.setRoutePolicy(machine.id, policy: .local)
                                    hapticCount += 1
                                }
                            }

                            HStack {
                                if let host = resolved?.host {
                                    Button {
                                        UIPasteboard.general.string = host
                                        showBanner("Copied address: \(host)", isError: false)
                                    } label: {
                                        Label("Copy active host", systemImage: "doc.on.doc")
                                            .font(.caption.weight(.medium))
                                            .foregroundStyle(Theme.muted)
                                    }
                                    .buttonStyle(.plain)
                                }
                                Spacer()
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
                            .padding(.horizontal, 2)

                            // Paired Flow live agents on this machine
                            if !attachedAgents.isEmpty {
                                FlowGroup(title: "Live agents on \(machine.name)") {
                                    ForEach(attachedAgents) { agent in
                                        Button {
                                            dismiss()
                                            onOpenAgent(agent)
                                        } label: {
                                            HStack(spacing: 10) {
                                                Mascot(vendor: agent.vendor, state: agent.state, size: 32)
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
                                            .padding(.horizontal, 12)
                                            .padding(.vertical, 10)
                                            .contentShape(.rect)
                                        }
                                        .buttonStyle(.plain)
                                    }
                                }
                            }
                        }
                        .padding()
                        .frame(maxWidth: 600)
                        .frame(maxWidth: .infinity)
                    }
                    .background(Theme.bg)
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
                    Button("Done") { dismiss() }
                }
            }
            .sensoryFeedback(.selection, trigger: hapticCount)
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
    }

    @ViewBuilder
    private func statusBadge(resolved: (host: String, route: ActiveRoute, latencyMs: Int?)?, probe: MachineProbe?) -> some View {
        if let resolved, let ms = resolved.latencyMs {
            Tag(text: "\(resolved.route.title) · \(ms)ms", color: Theme.accent, icon: resolved.route.systemImage)
        } else if probe?.isChecking == true {
            Tag(text: "Checking routes…", color: Theme.warn, icon: "antenna.radiowaves.left.and.right")
        } else if let resolved {
            Tag(text: "\(resolved.route.title) · \(resolved.host)", color: Theme.muted, icon: resolved.route.systemImage)
        } else {
            Tag(text: "Add Local or Tailscale host", color: Theme.faint, icon: "plus")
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
            HStack(spacing: 10) {
                Image(systemName: icon)
                    .font(.system(size: 15, weight: .medium))
                    .foregroundStyle(selected ? Theme.accent : Theme.muted)
                    .frame(width: 22)
                Text(title)
                    .font(.subheadline.weight(selected ? .semibold : .regular))
                    .foregroundStyle(Theme.ink)
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 2) {
                    Text(detail)
                        .font(monospaced ? .caption.monospaced() : .caption)
                        .foregroundStyle(Theme.muted)
                        .lineLimit(1)
                    if let probeState {
                        switch probeState {
                        case .reachable(let ms):
                            Text("Online · \(ms)ms")
                                .font(.caption2.weight(.medium).monospacedDigit())
                                .foregroundStyle(Theme.accent)
                        case .checking:
                            Text("Checking…")
                                .font(.caption2)
                                .foregroundStyle(Theme.warn)
                        case .unreachable:
                            Text("Unreachable")
                                .font(.caption2)
                                .foregroundStyle(Theme.faint)
                        case .unknown:
                            EmptyView()
                        }
                    }
                }
                if selected {
                    Image(systemName: "checkmark")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(Theme.accent)
                        .frame(width: 16)
                } else {
                    Color.clear.frame(width: 16, height: 1)
                }
            }
            .padding(.horizontal, 12)
            .frame(minHeight: 48)
            .background(selected ? Theme.accentWash.opacity(0.65) : Color.clear)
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
