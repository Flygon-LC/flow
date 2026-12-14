import SwiftUI

// Everything waiting on you: your agents' questions and approvals, additions to approve, share
// requests, and the cards assigned to you (ready to test first).
struct InboxScreen: View {
    enum Filter: String, CaseIterable {
        case all, action, cards
        var title: String {
            switch self {
            case .all: "All"
            case .action: "Needs you"
            case .cards: "My cards"
            }
        }
    }

    @Environment(AppModel.self) private var model
    @Environment(\.scenePhase) private var scenePhase
    @Binding var path: NavigationPath
    var showProfile: Bool = true
    @State private var inbox = InboxStore.shared
    @State private var filter: Filter = .all
    @State private var error: String?
    @State private var replyTo: WaitingAgent?
    @State private var busy: Set<String> = []
    @State private var answered = 0
    @State private var mover = CardMover()

    private var waitingCount: Int {
        inbox.agents.count + inbox.proposals.count + inbox.shareRequests.count + inbox.cards.filter { $0.column == "uat" }.count
    }

    private var showAgents: Bool { filter != .cards && !inbox.agents.isEmpty }
    private var showProposals: Bool { filter != .cards && !inbox.proposals.isEmpty }
    private var showShares: Bool { filter != .cards && !inbox.shareRequests.isEmpty }
    private var filteredCards: [InboxCard] {
        switch filter {
        case .all, .cards: inbox.cards
        case .action: inbox.cards.filter { $0.column == "uat" || $0.column == "blocked" }
        }
    }
    private var isVisibleEmpty: Bool {
        inbox.loaded && !showAgents && !showProposals && !showShares && filteredCards.isEmpty
    }

    var body: some View {
        NavigationStack(path: $path) {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 18) {
                    if inbox.loaded {
                        triageHeader
                    }
                    if let error {
                        HStack(spacing: 8) {
                            Label(error, systemImage: "exclamationmark.triangle.fill")
                                .font(.footnote)
                                .foregroundStyle(Theme.danger)
                            Spacer(minLength: 4)
                            Button { withAnimation { self.error = nil } } label: {
                                Image(systemName: "xmark").font(.caption.weight(.semibold)).foregroundStyle(Theme.muted)
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("Dismiss error")
                        }
                        .cardSurface(padding: 10)
                    }
                    if !inbox.loaded && inbox.loading {
                        group("Loading", color: Theme.faint) {
                            ForEach(0..<3, id: \.self) { _ in placeholderRow.redacted(reason: .placeholder).padding(12) }
                        }
                    }
                    if showAgents {
                        VStack(alignment: .leading, spacing: 8) {
                            header("Agents waiting on you", count: inbox.agents.count, color: Theme.brick)
                            ForEach(inbox.agents) { agent in agentCard(agent).cardSurface(padding: 12) }
                        }
                    }
                    if showProposals {
                        group("Additions to approve", count: inbox.proposals.count, color: Theme.columnColor("must")) {
                            ForEach(inbox.proposals) { p in proposalRow(p).padding(12) }
                        }
                    }
                    if showShares {
                        group("Share requests", count: inbox.shareRequests.count, color: Theme.columnColor("doing")) {
                            ForEach(inbox.shareRequests) { r in shareRow(r).padding(12) }
                        }
                    }
                    let groups = Dictionary(grouping: filteredCards, by: \.column)
                    ForEach(["uat", "blocked", "doing", "requests", "must", "nice"], id: \.self) { col in
                        if let cards = groups[col], !cards.isEmpty {
                            group(col == "uat" ? "Ready for you to test" : BoardColumn(rawValue: col)?.shortTitle ?? col,
                                  count: cards.count,
                                  color: Theme.columnColor(col)) {
                                ForEach(cards) { card in cardRow(card) }
                            }
                        }
                    }
                }
                .padding(.horizontal)
                .padding(.vertical, 10)
                .frame(maxWidth: 760)
                .frame(maxWidth: .infinity)
            }
            .background(Theme.bg)
            .overlay {
                if isVisibleEmpty {
                    ContentUnavailableView {
                        Label(filter == .all ? "You're all caught up" : "Nothing here", systemImage: "checkmark.circle")
                    } description: {
                        Text(filter == .all
                             ? "Agents that need you, approvals, and cards assigned to you show up here."
                             : "Switch back to All to see the rest of your inbox.")
                    } actions: {
                        if filter != .all {
                            Button("Show all") { withAnimation(.snappy) { filter = .all } }
                                .buttonStyle(.flow(.secondary))
                        }
                    }
                }
            }
            .navigationTitle("Inbox")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if showProfile {
                    ToolbarItem(placement: .topBarLeading) { ProfileButton() }
                }
            }
            .navigationDestination(for: CardRef.self) { ref in CardDetailView(ref: ref) }
            .refreshable { await load() }
            .task { await load() }
            .onChange(of: scenePhase) { if scenePhase == .active { Task { await load() } } }
            .sensoryFeedback(.success, trigger: answered)
            .cardMoveDialog(mover)
            .sheet(item: $replyTo) { agent in
                AgentReplySheet(
                    name: agent.name,
                    vendor: agent.vendor,
                    prompt: agent.pending?.summary,
                    subtitle: [agent.vendor?.capitalized, agent.host].compactMap { $0 }.joined(separator: " · ")
                ) { text in
                    Task { await send(agent, kind: "message", text: text) }
                }
            }
            .onAppear { mover.onMoved = { _ in answered += 1; Task { await load() } } }
        }
    }

    private var triageHeader: some View {
        let doing = inbox.cards.filter { $0.column == "doing" }.count
        let uat = inbox.cards.filter { $0.column == "uat" }.count
        return VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(waitingCount == 0 ? "All clear right now" : waitingCount == 1 ? "1 thing needs you" : "\(waitingCount) things need you")
                        .font(.title3.weight(.semibold))
                        .foregroundStyle(Theme.ink)
                    Text("\(inbox.agents.count) agent\(inbox.agents.count == 1 ? "" : "s") · \(uat) UAT · \(doing) doing")
                        .font(.caption)
                        .foregroundStyle(Theme.muted)
                }
                Spacer(minLength: 8)
            }

            FlowSegmented(
                options: Filter.allCases,
                selection: $filter,
                title: \.title,
                count: { f in
                    switch f {
                    case .all: inbox.agents.count + inbox.proposals.count + inbox.shareRequests.count + inbox.cards.count
                    case .action: waitingCount
                    case .cards: inbox.cards.count
                    }
                }
            )
        }
    }

    // A titled group of rows on one Flow surface, divided by hairlines.
    private func group<C: View>(_ title: String, count: Int? = nil, color: Color, @ViewBuilder rows: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            header(title, count: count, color: color)
            VStack(spacing: 0) {
                Group(subviews: rows()) { subviews in
                    ForEach(Array(subviews.enumerated()), id: \.offset) { i, row in
                        if i > 0 { Rectangle().fill(Theme.line).frame(height: 1) }
                        row
                    }
                }
            }
            .background(Theme.surface, in: .rect(cornerRadius: Theme.panelCorner))
            .overlay(RoundedRectangle(cornerRadius: Theme.panelCorner).strokeBorder(Theme.line))
        }
    }

    private func header(_ title: String, count: Int? = nil, color: Color) -> some View {
        HStack(spacing: 6) {
            Circle().fill(color).frame(width: 7, height: 7)
            Text(title)
            if let count {
                Text("\(count)").foregroundStyle(Theme.faint).monospacedDigit()
            }
        }
        .flowSectionTitle()
    }

    private var placeholderRow: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("A card title that is loading").font(.body.weight(.medium))
            Text("Project · due soon").font(.caption)
        }
        .padding(.vertical, 4)
    }

    private func agentCard(_ agent: WaitingAgent) -> some View {
        let isBusy = busy.contains(agent.source + agent.id)
        return VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 10) {
                Mascot(vendor: agent.vendor, state: .waiting, size: 38)
                VStack(alignment: .leading, spacing: 2) {
                    Text(agent.name).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink).lineLimit(1)
                    Text([agent.isQuestion ? "Has a question" : "Wants approval", agent.vendor?.capitalized, agent.host].compactMap { $0 }.joined(separator: " · "))
                        .font(.caption).foregroundStyle(Theme.muted).lineLimit(1)
                }
                Spacer(minLength: 4)
                Tag(text: agent.isQuestion ? "Question" : "Needs you", color: Theme.danger)
            }
            if let summary = agent.pending?.summary, !summary.isEmpty {
                Text(summary)
                    .font(.footnote.monospaced())
                    .foregroundStyle(Theme.ink)
                    .lineLimit(6)
                    .padding(10)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Theme.bg, in: .rect(cornerRadius: Theme.corner))
                    .overlay(RoundedRectangle(cornerRadius: Theme.corner).strokeBorder(Theme.line))
            }
            HStack(spacing: 10) {
                if agent.isQuestion {
                    Button { replyTo = agent } label: {
                        Label("Reply", systemImage: "arrowshape.turn.up.left").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.flow(.primary))
                } else {
                    Button { Task { await send(agent, decision: "deny") } } label: {
                        Text("Deny").padding(.horizontal, 12)
                    }
                    .buttonStyle(.flow(.secondary))
                    Button { Task { await send(agent, decision: "allow") } } label: {
                        ZStack {
                            Text("Allow").opacity(isBusy ? 0 : 1)
                            if isBusy { ProgressView().tint(.white) }
                        }
                        .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.flow(.primary))
                }
            }
            .disabled(isBusy)
        }
        .padding(.vertical, 4)
    }

    private func proposalRow(_ p: Proposal) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                Avatar(name: p.proposedBy, size: 30)
                VStack(alignment: .leading, spacing: 1) {
                    Text("\(p.proposedBy) added \(summary(p))").font(.subheadline).lineLimit(2)
                    if let env = model.envs.first(where: { $0.id == p.env }) { Text(env.name).font(.caption).foregroundStyle(Theme.muted) }
                }
            }
            HStack(spacing: 10) {
                Button { Task { await decide(p, approve: false) } } label: { Text("Deny").frame(maxWidth: .infinity) }
                    .buttonStyle(.flow(.danger))
                Button { Task { await decide(p, approve: true) } } label: { Text("Approve").frame(maxWidth: .infinity) }
                    .buttonStyle(.flow(.primary))
            }
            .disabled(busy.contains(p.id))
        }
        .padding(.vertical, 4)
    }

    private func summary(_ p: Proposal) -> String {
        let names = (p.preview ?? []).map(\.label)
        if names.isEmpty { return "to a share" }
        return names.count == 1 ? "\"\(names[0])\"" : "\"\(names[0])\" and \(names.count - 1) more"
    }

    private func shareRow(_ r: ShareRequest) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                Avatar(name: r.requestedBy, size: 30)
                VStack(alignment: .leading, spacing: 1) {
                    Text("\(r.requestedBy) wants to share with \(r.toEmail)").font(.subheadline).lineLimit(2)
                    Text("\(r.permission.capitalized) access" + ((r.note ?? "").isEmpty ? "" : " · \(r.note!)")).font(.caption).foregroundStyle(Theme.muted)
                }
            }
            HStack(spacing: 10) {
                Button { Task { await decide(r, approve: false) } } label: { Text("Deny").frame(maxWidth: .infinity) }
                    .buttonStyle(.flow(.danger))
                Button { Task { await decide(r, approve: true) } } label: { Text("Approve").frame(maxWidth: .infinity) }
                    .buttonStyle(.flow(.primary))
            }
            .disabled(busy.contains(r.id))
        }
        .padding(.vertical, 4)
    }

    private func cardRow(_ card: InboxCard) -> some View {
        NavigationLink(value: CardRef(env: card.env, id: card.id)) {
            HStack(spacing: 8) {
                VStack(alignment: .leading, spacing: 6) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(card.title).font(.subheadline.weight(.medium)).foregroundStyle(Theme.ink).lineLimit(2)
                        Spacer(minLength: 6)
                        Text(card.numberText).font(.caption2.monospacedDigit()).foregroundStyle(Theme.faint)
                    }
                    HStack(spacing: 10) {
                        if let p = card.project {
                            ProjectTag(project: FlowProject(id: p.id, name: p.name, color: p.color))
                        }
                        if let due = card.due, !due.isEmpty { DueLabel(due: due) }
                        let roles = card.roles.filter { $0 != "developer" }
                        if !roles.isEmpty { Text(roles.map(\.capitalized).joined(separator: ", ")).font(.caption).foregroundStyle(Theme.muted) }
                        Spacer(minLength: 0)
                    }
                    if model.envs.count > 1, let env = card.envName {
                        Text(env).font(.caption2).foregroundStyle(Theme.faint)
                    }
                }
                Image(systemName: "chevron.right").font(.caption.weight(.semibold)).foregroundStyle(Theme.faint)
            }
            .padding(12)
            .frame(minHeight: 54)
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .contextMenu {
            if let col = BoardColumn(rawValue: card.column), let next = col.nextStep {
                Button { Task { await advance(card, to: next.to) } } label: { Label(next.title, systemImage: next.systemImage) }
            }
        }
    }

    private func load() async {
        guard let api = model.api else { return }
        do {
            if model.envs.isEmpty { try await model.loadEnvs() }
            try await inbox.load(api, envs: model.envs)
            withAnimation { error = nil }
        } catch is CancellationError {
        } catch let e as URLError where e.code == .cancelled {
        } catch {
            model.handle(error)
            withAnimation { self.error = error.localizedDescription }
        }
    }

    private func advance(_ card: InboxCard, to: BoardColumn) async {
        guard let api = model.api else { return }
        guard let full = try? await api.card(env: card.env, card: card.id) else { return }
        await mover.move(api, env: card.env, card: full, to: to, approve: full.column == BoardColumn.uat.rawValue && to == .done)
    }

    private func send(_ agent: WaitingAgent, decision: String? = nil, kind: String? = nil, text: String? = nil) async {
        guard let api = model.api else { return }
        let key = agent.source + agent.id
        busy.insert(key)
        defer { busy.remove(key) }
        do {
            try await api.answer(.init(source: agent.source, agentId: agent.id, requestId: decision == nil ? nil : agent.pending?.requestId,
                                       decision: decision, kind: kind, text: text))
            withAnimation { inbox.remove(agent: agent) }
            answered += 1
            error = nil
        } catch {
            self.error = error.localizedDescription
            await load()
        }
    }

    private func decide(_ p: Proposal, approve: Bool) async {
        guard let api = model.api else { return }
        busy.insert(p.id)
        defer { busy.remove(p.id) }
        do { try await api.decide(env: p.env, proposal: p.id, approve: approve); withAnimation { inbox.remove(proposal: p) }; answered += 1 }
        catch { self.error = error.localizedDescription }
    }

    private func decide(_ r: ShareRequest, approve: Bool) async {
        guard let api = model.api else { return }
        busy.insert(r.id)
        defer { busy.remove(r.id) }
        do { try await api.decide(shareRequest: r.id, approve: approve); withAnimation { inbox.remove(shareRequest: r) }; answered += 1 }
        catch { self.error = error.localizedDescription }
    }
}
