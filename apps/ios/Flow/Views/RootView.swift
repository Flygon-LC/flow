import SwiftUI

struct RootView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        if model.credential == nil {
            SignInView()
        } else {
            MainView()
        }
    }
}

// Tabs on iPhone (with crisp Light/Dark selection tint), and a real pro sidebar on iPad
// (Workspaces, Navigation, Virtual Worlds, Projects, and Account).
struct MainView: View {
    enum Section: Hashable {
        case inbox, board, canvas, agents
    }

    @Environment(AppModel.self) private var model
    @Environment(\.horizontalSizeClass) private var sizeClass
    @State private var inbox = InboxStore.shared
    @State private var agents = AgentsStore.shared
    @State private var boardPath = NavigationPath()
    @State private var inboxPath = NavigationPath()
    @State private var splitVisibility: NavigationSplitViewVisibility = .all
    @State private var section: Section = {
        #if DEBUG
        switch UserDefaults.standard.string(forKey: "startTab") {
        case "board": return .board
        case "canvas": return .canvas
        case "agents": return .agents
        default: return .inbox
        }
        #else
        return .inbox
        #endif
    }()

    var body: some View {
        Group {
            if sizeClass == .regular {
                iPadShell
            } else {
                iPhoneTabs
            }
        }
        .sheet(isPresented: Binding(get: { model.showingSettings }, set: { model.showingSettings = $0 })) { SettingsScreen() }
        .onChange(of: model.route, initial: true) { open(model.route) }
        .task {
            if model.envs.isEmpty { try? await model.loadEnvs() }
            if let env = model.envID { _ = await model.meta(env) }
            PushManager.shared.onActivity = {
                guard let api = model.api else { return }
                Task { try? await InboxStore.shared.load(api, envs: model.envs) }
            }
            #if DEBUG
            if let ref = UserDefaults.standard.string(forKey: "openCard")?.split(separator: "/", maxSplits: 1), ref.count == 2 {
                model.route = .card(CardRef(env: String(ref[0]), id: String(ref[1])))
            }
            if UserDefaults.standard.bool(forKey: "showSettings") { model.showingSettings = true }
            #endif
        }
        .onChange(of: model.envID) { _, next in
            if let next { Task { _ = await model.meta(next) } }
        }
    }

    // MARK: iPhone Tab Bar

    private var iPhoneTabs: some View {
        TabView(selection: $section) {
            Tab("Inbox", systemImage: "tray", value: .inbox) {
                InboxScreen(path: $inboxPath, showProfile: true)
            }
            .badge(inbox.count)

            Tab("Board", systemImage: "rectangle.split.3x1", value: .board) {
                BoardScreen(path: $boardPath, showProfile: true)
            }

            Tab("Map", systemImage: "point.3.connected.trianglepath.dotted", value: .canvas) {
                CanvasScreen(showProfile: true)
            }

            Tab("Agents", systemImage: "sparkles", value: .agents) {
                AgentsScreen(showProfile: true)
            }
            .badge(agents.waiting)
        }
        .tint(Theme.tabSelected)
    }

    // MARK: iPad Real Sidebar

    private var iPadShell: some View {
        NavigationSplitView(columnVisibility: $splitVisibility) {
            sidebar
                .navigationSplitViewColumnWidth(min: 240, ideal: 264, max: 300)
        } detail: {
            switch section {
            case .inbox:
                InboxScreen(path: $inboxPath, showProfile: false)
            case .board:
                BoardScreen(path: $boardPath, showProfile: false)
            case .canvas:
                CanvasScreen(showProfile: false)
            case .agents:
                AgentsScreen(showProfile: false)
            }
        }
        .navigationSplitViewStyle(.balanced)
    }

    private var sidebar: some View {
        let meta = model.metas[model.envID ?? ""] ?? AppModel.EnvMeta()
        return VStack(spacing: 0) {
            // Workspace switcher header
            HStack(spacing: 10) {
                FlowMark(size: 28)
                if model.envs.count > 1 {
                    Menu {
                        Picker("Workspace", selection: Binding(get: { model.envID }, set: { model.envID = $0 })) {
                            ForEach(model.envs) { env in
                                Text(env.name).tag(Optional(env.id))
                            }
                        }
                    } label: {
                        HStack(spacing: 4) {
                            Text(model.env?.name ?? "Flow")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(Theme.ink)
                                .lineLimit(1)
                            Image(systemName: "chevron.up.chevron.down")
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(Theme.faint)
                        }
                    }
                } else {
                    Text(model.env?.name ?? "Flygon Flow")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Theme.ink)
                        .lineLimit(1)
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 14)

            Rectangle().fill(Theme.line).frame(height: 1)

            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    sidebarGroup("Workspace") {
                        sidebarRow("Inbox", icon: "tray", badge: inbox.count, active: section == .inbox) {
                            section = .inbox
                        }
                        sidebarRow("Board", icon: "rectangle.split.3x1", active: section == .board && model.selectedProjectFilter == nil) {
                            model.selectedProjectFilter = nil
                            section = .board
                        }
                        sidebarRow("Map & Timeline", icon: "point.3.connected.trianglepath.dotted", active: section == .canvas) {
                            section = .canvas
                        }
                        sidebarRow("Agents", icon: "sparkles", badge: agents.waiting, active: section == .agents && model.agentsMode == .desks) {
                            model.agentsMode = .desks
                            section = .agents
                        }
                        sidebarRow("Fleet", icon: "network", active: section == .agents && model.agentsMode == .fleet) {
                            model.agentsMode = .fleet
                            section = .agents
                        }
                    }

                    sidebarGroup("Virtual Worlds") {
                        sidebarRow("Isometric Office", icon: "building.2", active: section == .agents && model.agentsMode == .office) {
                            model.focusAgentInWorld = nil
                            model.agentsMode = .office
                            section = .agents
                        }
                        sidebarRow("3D Yacht", icon: "ferry", active: section == .agents && model.agentsMode == .yacht) {
                            model.focusAgentInWorld = nil
                            model.agentsMode = .yacht
                            section = .agents
                        }
                    }

                    if !meta.sortedProjects.isEmpty {
                        sidebarGroup("Projects") {
                            ForEach(meta.sortedProjects) { proj in
                                let active = section == .board && model.selectedProjectFilter == proj.id
                                Button {
                                    model.selectedProjectFilter = proj.id
                                    section = .board
                                } label: {
                                    HStack(spacing: 10) {
                                        RoundedRectangle(cornerRadius: 2.5)
                                            .fill(Color(flow: proj.color))
                                            .frame(width: 10, height: 10)
                                        Text(proj.name)
                                            .font(.subheadline.weight(active ? .semibold : .regular))
                                            .foregroundStyle(active ? Theme.accent : Theme.ink)
                                            .lineLimit(1)
                                        Spacer(minLength: 4)
                                    }
                                    .padding(.horizontal, 10)
                                    .frame(minHeight: 44)
                                    .background(active ? Theme.accentWash : Color.clear, in: .rect(cornerRadius: Theme.corner))
                                    .contentShape(.rect)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }
                .padding(12)
            }

            Rectangle().fill(Theme.line).frame(height: 1)

            // Account & Settings footer
            Button {
                model.showingSettings = true
            } label: {
                HStack(spacing: 10) {
                    Avatar(name: model.credential?.displayName ?? "Flow", size: 30, ring: false)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(model.credential?.displayName ?? "Account")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(Theme.ink)
                            .lineLimit(1)
                        Text("Settings & preferences")
                            .font(.caption)
                            .foregroundStyle(Theme.muted)
                            .lineLimit(1)
                    }
                    Spacer(minLength: 0)
                    Image(systemName: "gearshape")
                        .font(.subheadline)
                        .foregroundStyle(Theme.muted)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 12)
                .contentShape(.rect)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Account and settings")
        }
        .background(Theme.bg)
        .toolbar(.hidden, for: .navigationBar)
    }

    private func sidebarGroup<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title)
                .font(.caption.weight(.semibold))
                .foregroundStyle(Theme.faint)
                .textCase(.uppercase)
                .padding(.horizontal, 10)
                .padding(.bottom, 3)
            content()
        }
    }

    private func sidebarRow(_ title: String, icon: String, badge: Int = 0, active: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 10) {
                Image(systemName: icon)
                    .font(.system(size: 15, weight: active ? .semibold : .medium))
                    .foregroundStyle(active ? Theme.accent : Theme.muted)
                    .frame(width: 20)
                Text(title)
                    .font(.subheadline.weight(active ? .semibold : .regular))
                    .foregroundStyle(active ? Theme.ink : Theme.ink.opacity(0.88))
                    .lineLimit(1)
                Spacer(minLength: 4)
                if badge > 0 {
                    Text("\(badge)")
                        .font(.caption2.weight(.semibold).monospacedDigit())
                        .foregroundStyle(.white)
                        .padding(.horizontal, 6)
                        .frame(minWidth: 20, minHeight: 18)
                        .background(Theme.brick, in: Capsule())
                }
            }
            .padding(.horizontal, 10)
            .frame(minHeight: 44)
            .background(active ? Theme.accentWash : Color.clear, in: .rect(cornerRadius: Theme.corner))
            .overlay {
                if active {
                    RoundedRectangle(cornerRadius: Theme.corner)
                        .strokeBorder(Theme.green.opacity(0.45), lineWidth: 1)
                }
            }
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
    }

    // A notification or widget tap: the inbox, agents, or the card (on the inbox's stack, wherever it lives).
    private func open(_ route: AppRoute?) {
        guard let route else { return }
        model.route = nil
        switch route {
        case .inbox:
            section = .inbox
        case .agents:
            section = .agents
        case .card(let ref):
            section = .inbox
            inboxPath = NavigationPath()
            inboxPath.append(ref)
        }
    }
}

// The signed-in person, top left of Inbox, Board, Map and Agents on iPhone: opens Settings.
struct ProfileButton: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Button {
            model.showingSettings = true
        } label: {
            Avatar(name: model.credential?.displayName ?? "Flow", size: 28, ring: false)
        }
        .accessibilityLabel("Account and settings")
    }
}
