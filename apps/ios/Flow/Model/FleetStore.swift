import Foundation
import Observation
import SwiftUI

// Device-local Fleet connection manager. Hostnames, Tailscale endpoints, MAC addresses and client
// preferences stay exclusively on this device (never uploaded to a Flow server or committed).

enum MachineKind: String, Codable, CaseIterable, Identifiable {
    case macBook, macStudio, macMini, imac, windowsPC, linuxServer, nas

    var id: String { rawValue }

    var title: String {
        switch self {
        case .macBook: "MacBook"
        case .macStudio: "Mac Studio"
        case .macMini: "Mac mini"
        case .imac: "iMac"
        case .windowsPC: "Windows PC"
        case .linuxServer: "Linux Server"
        case .nas: "NAS"
        }
    }

    var systemImage: String {
        switch self {
        case .macBook: "laptopcomputer"
        case .macStudio: "macstudio"
        case .macMini: "macmini"
        case .imac: "desktopcomputer"
        case .windowsPC: "display"
        case .linuxServer: "server.rack"
        case .nas: "externaldrive.connected.to.line.below"
        }
    }

    var imageAssetName: String {
        switch self {
        case .macBook: "FleetMacBook"
        case .macStudio: "FleetMacStudio"
        case .macMini: "FleetMacMini"
        case .imac: "FleetIMac"
        case .windowsPC: "FleetWindowsPC"
        case .linuxServer: "FleetLinuxServer"
        case .nas: "FleetNAS"
        }
    }

    var defaultScreenProtocol: ScreenProtocol {
        switch self {
        case .macBook, .macStudio, .macMini, .imac: .vnc
        case .windowsPC: .rdp
        case .linuxServer, .nas: .none
        }
    }

    var defaultScreenPort: Int {
        switch defaultScreenProtocol {
        case .vnc: 5900
        case .rdp: 3389
        case .none: 5900
        }
    }

    var accentColor: Color {
        switch self {
        case .macBook, .macStudio, .macMini, .imac: Theme.accent
        case .windowsPC: Theme.person
        case .linuxServer: Theme.warn
        case .nas: Theme.note
        }
    }
}

enum RoutePolicy: String, Codable, CaseIterable, Identifiable {
    case autoTailscaleFirst
    case autoLocalFirst
    case tailscale
    case local

    var id: String { rawValue }

    var title: String {
        switch self {
        case .autoTailscaleFirst, .autoLocalFirst: "Automatic"
        case .tailscale: "Tailscale"
        case .local: "Local"
        }
    }

    var shortBadge: String {
        switch self {
        case .autoTailscaleFirst: "Tailscale first"
        case .autoLocalFirst: "Local first"
        case .tailscale: "Tailscale"
        case .local: "Local"
        }
    }

    var systemImage: String {
        switch self {
        case .autoTailscaleFirst, .autoLocalFirst: "arrow.triangle.branch"
        case .tailscale: "point.3.connected.trianglepath.dotted"
        case .local: "wifi"
        }
    }

    var isAutomatic: Bool {
        self == .autoTailscaleFirst || self == .autoLocalFirst
    }
}

enum ActiveRoute: String, Equatable {
    case local, tailscale

    var title: String {
        switch self {
        case .local: "Local"
        case .tailscale: "Tailscale"
        }
    }

    var systemImage: String {
        switch self {
        case .local: "wifi"
        case .tailscale: "point.3.connected.trianglepath.dotted"
        }
    }
}

enum ScreenProtocol: String, Codable, CaseIterable, Identifiable {
    case none, vnc, rdp

    var id: String { rawValue }

    var title: String {
        switch self {
        case .none: "Off"
        case .vnc: "Screen Sharing (VNC)"
        case .rdp: "Remote Desktop (RDP)"
        }
    }

    var actionTitle: String {
        switch self {
        case .none: "Screen"
        case .vnc: "Screen Sharing"
        case .rdp: "Remote Desktop"
        }
    }

    var systemImage: String {
        switch self {
        case .none: "rectangle.slash"
        case .vnc: "rectangle.on.rectangle"
        case .rdp: "display"
        }
    }

    var defaultPort: Int {
        switch self {
        case .vnc: 5900
        case .rdp: 3389
        case .none: 5900
        }
    }
}

enum ScreenClient: String, Codable, CaseIterable, Identifiable {
    case automatic, jumpDesktop, screens, windowsApp

    var id: String { rawValue }

    var title: String {
        switch self {
        case .automatic: "Default app"
        case .jumpDesktop: "Jump Desktop"
        case .screens: "Screens"
        case .windowsApp: "Windows App"
        }
    }
}

enum SSHClient: String, Codable, CaseIterable, Identifiable {
    case automatic, termius, blink

    var id: String { rawValue }

    var title: String {
        switch self {
        case .automatic: "Default SSH app"
        case .termius: "Termius"
        case .blink: "Blink Shell"
        }
    }
}

struct FleetQuickLink: Codable, Identifiable, Hashable {
    var id: String = UUID().uuidString
    var label: String
    var target: String
}

struct FleetQuickCommand: Codable, Identifiable, Hashable {
    var id: String = UUID().uuidString
    var label: String
    var command: String
}

struct MachineConnection: Codable, Identifiable, Hashable {
    var id: UUID = UUID()
    var name: String
    var subtitle: String = ""
    var kind: MachineKind = .macBook
    var runnerMatch: String = ""

    var localHost: String = ""
    var tailscaleHost: String = ""
    var routePolicy: RoutePolicy = .autoTailscaleFirst

    var screenProtocol: ScreenProtocol = .vnc
    var screenPort: Int = 5900
    var screenUsername: String = ""
    var screenUsesSSH: Bool = false
    var screenClient: ScreenClient = .automatic

    var sshEnabled: Bool = true
    var sshPort: Int = 22
    var sshUsername: String = ""
    var sshClient: SSHClient = .automatic

    var macAddress: String = ""
    var webEndpoint: String = ""
    var quickLinks: [FleetQuickLink] = []
    var quickCommands: [FleetQuickCommand] = []

    init(
        id: UUID = UUID(),
        name: String,
        subtitle: String = "",
        kind: MachineKind = .macBook,
        runnerMatch: String = "",
        localHost: String = "",
        tailscaleHost: String = "",
        routePolicy: RoutePolicy = .autoTailscaleFirst,
        screenProtocol: ScreenProtocol = .vnc,
        screenPort: Int = 5900,
        screenUsername: String = "",
        screenUsesSSH: Bool = false,
        screenClient: ScreenClient = .automatic,
        sshEnabled: Bool = true,
        sshPort: Int = 22,
        sshUsername: String = "",
        sshClient: SSHClient = .automatic,
        macAddress: String = "",
        webEndpoint: String = "",
        quickLinks: [FleetQuickLink] = [],
        quickCommands: [FleetQuickCommand] = []
    ) {
        self.id = id
        self.name = name
        self.subtitle = subtitle
        self.kind = kind
        self.runnerMatch = runnerMatch
        self.localHost = localHost
        self.tailscaleHost = tailscaleHost
        self.routePolicy = routePolicy
        self.screenProtocol = screenProtocol
        self.screenPort = screenPort
        self.screenUsername = screenUsername
        self.screenUsesSSH = screenUsesSSH
        self.screenClient = screenClient
        self.sshEnabled = sshEnabled
        self.sshPort = sshPort
        self.sshUsername = sshUsername
        self.sshClient = sshClient
        self.macAddress = macAddress
        self.webEndpoint = webEndpoint
        self.quickLinks = quickLinks
        self.quickCommands = quickCommands
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        if let uuid = try? c.decode(UUID.self, forKey: .id) {
            self.id = uuid
        } else if let str = try? c.decode(String.self, forKey: .id), let uuid = UUID(uuidString: str) {
            self.id = uuid
        } else {
            self.id = UUID()
        }
        self.name = (try? c.decode(String.self, forKey: .name)) ?? ""
        self.subtitle = (try? c.decode(String.self, forKey: .subtitle)) ?? ""
        self.kind = (try? c.decode(MachineKind.self, forKey: .kind)) ?? .macBook
        self.runnerMatch = (try? c.decode(String.self, forKey: .runnerMatch)) ?? ""
        self.localHost = (try? c.decode(String.self, forKey: .localHost)) ?? ""
        self.tailscaleHost = (try? c.decode(String.self, forKey: .tailscaleHost)) ?? ""
        self.routePolicy = (try? c.decode(RoutePolicy.self, forKey: .routePolicy)) ?? .autoTailscaleFirst
        self.screenProtocol = (try? c.decode(ScreenProtocol.self, forKey: .screenProtocol)) ?? kind.defaultScreenProtocol
        self.screenPort = (try? c.decode(Int.self, forKey: .screenPort)) ?? screenProtocol.defaultPort
        self.screenUsername = (try? c.decode(String.self, forKey: .screenUsername)) ?? ""
        self.screenUsesSSH = (try? c.decode(Bool.self, forKey: .screenUsesSSH)) ?? (screenProtocol == .vnc)
        self.screenClient = (try? c.decode(ScreenClient.self, forKey: .screenClient)) ?? .automatic
        self.sshEnabled = (try? c.decode(Bool.self, forKey: .sshEnabled)) ?? true
        self.sshPort = (try? c.decode(Int.self, forKey: .sshPort)) ?? 22
        self.sshUsername = (try? c.decode(String.self, forKey: .sshUsername)) ?? ""
        self.sshClient = (try? c.decode(SSHClient.self, forKey: .sshClient)) ?? .automatic
        self.macAddress = (try? c.decode(String.self, forKey: .macAddress)) ?? ""
        self.webEndpoint = (try? c.decode(String.self, forKey: .webEndpoint)) ?? ""
        self.quickLinks = (try? c.decode([FleetQuickLink].self, forKey: .quickLinks)) ?? []
        self.quickCommands = (try? c.decode([FleetQuickCommand].self, forKey: .quickCommands)) ?? []
    }

    var trimmedLocal: String { localHost.trimmingCharacters(in: .whitespacesAndNewlines) }
    var trimmedTailscale: String { tailscaleHost.trimmingCharacters(in: .whitespacesAndNewlines) }
    var trimmedMAC: String { macAddress.trimmingCharacters(in: .whitespacesAndNewlines) }
    var hasValidMAC: Bool { FleetNetworking.parseMACAddress(trimmedMAC) != nil }

    var probePort: UInt16 {
        if sshEnabled, (1...65535).contains(sshPort) { return UInt16(sshPort) }
        if screenProtocol != .none, (1...65535).contains(screenPort) { return UInt16(screenPort) }
        if let port = parsedWebPort { return port }
        return 22
    }

    private var parsedWebPort: UInt16? {
        let trimmed = webEndpoint.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        if trimmed.hasPrefix(":"), let p = UInt16(trimmed.dropFirst().prefix(while: \.isNumber)) {
            return p
        }
        if let url = URL(string: trimmed), let p = url.port, (1...65535).contains(p) {
            return UInt16(p)
        }
        return nil
    }

    func matches(machineName: String) -> Bool {
        let target = machineName.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !target.isEmpty else { return false }
        let matchKey = runnerMatch.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if !matchKey.isEmpty, target == matchKey { return true }
        return name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == target
    }

    // Resolves which host to connect to based on routePolicy and latest reachability probes.
    func resolvedEndpoint(probe: MachineProbe?) -> (host: String, route: ActiveRoute, latencyMs: Int?)? {
        let local = trimmedLocal
        let ts = trimmedTailscale
        let localMs = probe?.local.latencyMs
        let tsMs = probe?.tailscale.latencyMs

        switch routePolicy {
        case .tailscale:
            if !ts.isEmpty { return (ts, .tailscale, tsMs) }
            if !local.isEmpty { return (local, .local, localMs) }
            return nil
        case .local:
            if !local.isEmpty { return (local, .local, localMs) }
            if !ts.isEmpty { return (ts, .tailscale, tsMs) }
            return nil
        case .autoTailscaleFirst:
            if !ts.isEmpty && tsMs != nil { return (ts, .tailscale, tsMs) }
            if !local.isEmpty && localMs != nil { return (local, .local, localMs) }
            if !ts.isEmpty { return (ts, .tailscale, tsMs) }
            if !local.isEmpty { return (local, .local, localMs) }
            return nil
        case .autoLocalFirst:
            if !local.isEmpty && localMs != nil { return (local, .local, localMs) }
            if !ts.isEmpty && tsMs != nil { return (ts, .tailscale, tsMs) }
            if !local.isEmpty { return (local, .local, localMs) }
            if !ts.isEmpty { return (ts, .tailscale, tsMs) }
            return nil
        }
    }

    func screenShareURL(host: String) -> URL? {
        guard screenProtocol != .none, !host.isEmpty else { return nil }
        let user = screenUsername.trimmingCharacters(in: .whitespacesAndNewlines)
        let encUser = user.addingPercentEncoding(withAllowedCharacters: .urlUserAllowed) ?? user
        let encHost = host.addingPercentEncoding(withAllowedCharacters: .urlHostAllowed) ?? host

        switch screenClient {
        case .screens:
            let auth = encUser.isEmpty ? "" : "\(encUser)@"
            let portPart = screenPort != 5900 ? ":\(screenPort)" : ""
            return URL(string: "screens://\(auth)\(encHost)\(portPart)")
        case .jumpDesktop:
            let proto = screenProtocol == .rdp ? "rdp" : "vnc"
            let auth = encUser.isEmpty ? "" : "\(encUser)@"
            return URL(string: "jump://\(proto)/\(auth)\(encHost):\(screenPort)")
        case .windowsApp:
            var parts = ["full%20address=s:\(encHost):\(screenPort)"]
            if !user.isEmpty, let qUser = user.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) {
                parts.append("username=s:\(qUser)")
            }
            return URL(string: "rdp://\(parts.joined(separator: "&"))")
        case .automatic:
            if screenProtocol == .rdp {
                var parts = ["full%20address=s:\(encHost):\(screenPort)"]
                if !user.isEmpty, let qUser = user.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) {
                    parts.append("username=s:\(qUser)")
                }
                return URL(string: "rdp://\(parts.joined(separator: "&"))")
            } else {
                let auth = encUser.isEmpty ? "" : "\(encUser)@"
                let portPart = screenPort != 5900 ? ":\(screenPort)" : ""
                return URL(string: "vnc://\(auth)\(encHost)\(portPart)")
            }
        }
    }

    func sshURL(host: String) -> URL? {
        guard sshEnabled, !host.isEmpty else { return nil }
        let user = sshUsername.trimmingCharacters(in: .whitespacesAndNewlines)
        let encUser = user.addingPercentEncoding(withAllowedCharacters: .urlUserAllowed) ?? user
        let encHost = host.addingPercentEncoding(withAllowedCharacters: .urlHostAllowed) ?? host

        switch sshClient {
        case .termius:
            var comps = URLComponents(string: "termius://app/host-connect")
            var items = [
                URLQueryItem(name: "label", value: name),
                URLQueryItem(name: "address", value: host),
                URLQueryItem(name: "port", value: String(sshPort))
            ]
            if !user.isEmpty { items.append(URLQueryItem(name: "username", value: user)) }
            comps?.queryItems = items
            return comps?.url
        case .blink:
            let cmd = sshCommand(host: host)
            var comps = URLComponents(string: "blinkshell://run")
            comps?.queryItems = [URLQueryItem(name: "cmd", value: cmd)]
            return comps?.url
        case .automatic:
            let auth = encUser.isEmpty ? "" : "\(encUser)@"
            let portPart = sshPort != 22 ? ":\(sshPort)" : ""
            return URL(string: "ssh://\(auth)\(encHost)\(portPart)")
        }
    }

    func sshCommand(host: String) -> String {
        let user = sshUsername.trimmingCharacters(in: .whitespacesAndNewlines)
        let target = user.isEmpty ? host : "\(user)@\(host)"
        return sshPort == 22 ? "ssh \(target)" : "ssh -p \(sshPort) \(target)"
    }

    func webURL(host: String) -> URL? {
        let trimmed = webEndpoint.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        if trimmed.contains("://") {
            return URL(string: trimmed)
        }
        guard !host.isEmpty else { return nil }
        if trimmed.hasPrefix(":") || trimmed.hasPrefix("/") {
            return URL(string: "http://\(host)\(trimmed)")
        }
        return URL(string: "http://\(host)/\(trimmed)")
    }
}

enum EndpointProbe: Equatable {
    case unknown
    case checking
    case reachable(ms: Int)
    case unreachable

    var latencyMs: Int? {
        if case .reachable(let ms) = self { return ms }
        return nil
    }

    var isReachable: Bool { latencyMs != nil }
}

struct MachineProbe: Equatable {
    var local: EndpointProbe = .unknown
    var tailscale: EndpointProbe = .unknown
    var checkedAt: Date?

    var isAnyReachable: Bool { local.isReachable || tailscale.isReachable }
    var isChecking: Bool { local == .checking || tailscale == .checking }
}

struct DiscoveredMachine: Identifiable, Hashable {
    var id: String { name.lowercased() }
    let name: String
    let agentCount: Int
    let runnerModels: Int
    let isRunner: Bool
}

@MainActor
@Observable
final class FleetStore {
    static let shared = FleetStore()

    private static let storageKey = "flow.fleet.machines.v1"

    private(set) var machines: [MachineConnection] = []
    private(set) var runners: [FlowRunner] = []
    private(set) var probes: [UUID: MachineProbe] = [:]
    private(set) var wakingIDs: Set<UUID> = []

    init() {
        load()
        #if DEBUG
        if UserDefaults.standard.bool(forKey: "seedFleet"), machines.isEmpty {
            machines = Self.sampleFleet()
            for (idx, m) in machines.enumerated() {
                probes[m.id] = MachineProbe(
                    local: idx.isMultiple(of: 2) ? .reachable(ms: 4 + idx * 2) : .unreachable,
                    tailscale: .reachable(ms: 19 + idx * 5),
                    checkedAt: .now
                )
            }
        }
        #endif
    }

    func load() {
        guard let data = UserDefaults.standard.data(forKey: Self.storageKey),
              let decoded = try? JSONDecoder().decode([MachineConnection].self, from: data) else {
            return
        }
        machines = decoded
    }

    private func save() {
        #if DEBUG
        if UserDefaults.standard.bool(forKey: "seedFleet") { return }
        #endif
        if let data = try? JSONEncoder().encode(machines) {
            UserDefaults.standard.set(data, forKey: Self.storageKey)
        }
    }

    func upsert(_ machine: MachineConnection) {
        if let i = machines.firstIndex(where: { $0.id == machine.id }) {
            machines[i] = machine
        } else {
            machines.append(machine)
        }
        save()
        Task { await probe(machine) }
    }

    func delete(_ id: UUID) {
        machines.removeAll { $0.id == id }
        probes.removeValue(forKey: id)
        save()
    }

    func setRoutePolicy(_ id: UUID, policy: RoutePolicy) {
        guard let i = machines.firstIndex(where: { $0.id == id }) else { return }
        machines[i].routePolicy = policy
        save()
    }

    func connection(forMachineName name: String) -> MachineConnection? {
        machines.first { $0.matches(machineName: name) }
    }

    func refreshRunners(_ api: FlowAPI, env: String?) async {
        guard let env, !env.isEmpty else { return }
        if let list = try? await api.runners(env: env) {
            runners = list
        }
    }

    func discovered(from liveMachines: [(name: String, agents: [LiveAgent])]) -> [DiscoveredMachine] {
        var byKey: [String: DiscoveredMachine] = [:]

        for runner in runners {
            let trimmed = runner.name.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmed.isEmpty, connection(forMachineName: trimmed) == nil else { continue }
            byKey[trimmed.lowercased()] = DiscoveredMachine(
                name: trimmed,
                agentCount: 0,
                runnerModels: runner.models?.count ?? 0,
                isRunner: true
            )
        }

        for m in liveMachines {
            let trimmed = m.name.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmed.isEmpty, connection(forMachineName: trimmed) == nil else { continue }
            let key = trimmed.lowercased()
            if let existing = byKey[key] {
                byKey[key] = DiscoveredMachine(
                    name: existing.name,
                    agentCount: m.agents.count,
                    runnerModels: existing.runnerModels,
                    isRunner: existing.isRunner
                )
            } else {
                byKey[key] = DiscoveredMachine(
                    name: trimmed,
                    agentCount: m.agents.count,
                    runnerModels: 0,
                    isRunner: false
                )
            }
        }

        return byKey.values.sorted {
            if $0.agentCount != $1.agentCount { return $0.agentCount > $1.agentCount }
            return $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending
        }
    }

    func probe(_ machine: MachineConnection) async {
        #if DEBUG
        if UserDefaults.standard.bool(forKey: "seedFleet"), probes[machine.id] != nil { return }
        #endif
        let localHost = machine.trimmedLocal
        let tsHost = machine.trimmedTailscale
        let port = machine.probePort

        var initial = probes[machine.id] ?? MachineProbe()
        initial.local = localHost.isEmpty ? .unknown : .checking
        initial.tailscale = tsHost.isEmpty ? .unknown : .checking
        probes[machine.id] = initial

        async let localRTT: Int? = localHost.isEmpty ? nil : FleetNetworking.probeTCP(host: localHost, port: port)
        async let tsRTT: Int? = tsHost.isEmpty ? nil : FleetNetworking.probeTCP(host: tsHost, port: port)

        let (l, t) = await (localRTT, tsRTT)
        probes[machine.id] = MachineProbe(
            local: localHost.isEmpty ? .unknown : l.map(EndpointProbe.reachable) ?? .unreachable,
            tailscale: tsHost.isEmpty ? .unknown : t.map(EndpointProbe.reachable) ?? .unreachable,
            checkedAt: .now
        )
    }

    func probeAll() async {
        let snapshot = machines
        await withTaskGroup(of: Void.self) { group in
            for machine in snapshot {
                group.addTask { await self.probe(machine) }
            }
        }
    }

    func wake(_ machine: MachineConnection) async -> Result<Void, Error> {
        wakingIDs.insert(machine.id)
        defer { wakingIDs.remove(machine.id) }
        do {
            try await FleetNetworking.sendWakeOnLAN(macAddress: machine.trimmedMAC, localHostHint: machine.trimmedLocal)
            return .success(())
        } catch {
            return .failure(error)
        }
    }

    // MARK: Web <-> iOS Device-Local Transfer Bundle (flow-fleet-v1)

    struct TransferBundle: Codable {
        var format: String = "flow-fleet-v1"
        var machines: [MachineConnection]
    }

    func exportJSON() -> String {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        let bundle = TransferBundle(machines: machines)
        guard let data = try? encoder.encode(bundle), let text = String(data: data, encoding: .utf8) else {
            return "{}"
        }
        return text
    }

    enum TransferError: LocalizedError {
        case invalidJSON
        var errorDescription: String? { "Paste a valid Flow Fleet JSON bundle exported from Flow Web or iOS." }
    }

    @discardableResult
    func importJSON(_ rawText: String) throws -> (added: Int, updated: Int) {
        guard let data = rawText.data(using: .utf8) else { throw TransferError.invalidJSON }
        let decoder = JSONDecoder()
        let incoming: [MachineConnection]
        if let bundle = try? decoder.decode(TransferBundle.self, from: data) {
            incoming = bundle.machines
        } else if let list = try? decoder.decode([MachineConnection].self, from: data) {
            incoming = list
        } else {
            throw TransferError.invalidJSON
        }

        var added = 0
        var updated = 0
        for item in incoming {
            let trimmed = item.name.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmed.isEmpty else { continue }
            if let idx = machines.firstIndex(where: { $0.id == item.id }) ??
                machines.firstIndex(where: { $0.name.localizedCaseInsensitiveCompare(trimmed) == .orderedSame }) {
                var merged = item
                merged.id = machines[idx].id
                machines[idx] = merged
                updated += 1
            } else {
                machines.append(item)
                added += 1
            }
        }
        save()
        Task { await probeAll() }
        return (added, updated)
    }

    // RFC 2606 / RFC 5737 documentation placeholders used only for DEBUG UI previews and tests.
    static func sampleFleet() -> [MachineConnection] {
        [
            MachineConnection(
                name: "Mac Studio",
                subtitle: "Build & agents",
                kind: .macStudio,
                runnerMatch: "Mac Studio",
                localHost: "studio.local",
                tailscaleHost: "studio.ts.example",
                routePolicy: .autoTailscaleFirst,
                screenProtocol: .vnc,
                screenPort: 5900,
                screenUsesSSH: true,
                sshEnabled: true,
                sshPort: 22
            ),
            MachineConnection(
                name: "Workstation PC",
                subtitle: "GPU & renders",
                kind: .windowsPC,
                runnerMatch: "Workstation PC",
                localHost: "192.0.2.20",
                tailscaleHost: "workstation.ts.example",
                routePolicy: .autoLocalFirst,
                screenProtocol: .rdp,
                screenPort: 3389,
                sshEnabled: true,
                sshPort: 22,
                macAddress: "00:00:5E:00:53:01"
            ),
            MachineConnection(
                name: "MacBook",
                subtitle: "Daily driver",
                kind: .macBook,
                runnerMatch: "MacBook",
                localHost: "macbook.local",
                tailscaleHost: "macbook.ts.example",
                routePolicy: .autoLocalFirst,
                screenProtocol: .vnc,
                screenPort: 5900,
                screenUsesSSH: true,
                sshEnabled: true,
                sshPort: 22
            ),
            MachineConnection(
                name: "Home NAS",
                subtitle: "Media & dashboard",
                kind: .nas,
                localHost: "192.0.2.50",
                tailscaleHost: "nas.ts.example",
                routePolicy: .autoTailscaleFirst,
                screenProtocol: .none,
                sshEnabled: true,
                sshPort: 22,
                webEndpoint: ":5000"
            )
        ]
    }
}
