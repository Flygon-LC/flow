import SwiftUI

struct BoardScreen: View {
    @Environment(AppModel.self) private var model
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.scenePhase) private var scenePhase
    @Binding var path: NavigationPath
    var showProfile: Bool = true
    @State private var board = BoardStore()
    @State private var mover = CardMover()
    @State private var column: BoardColumn = .doing
    @State private var searchQuery = ""
    @State private var labelFilter: String?
    @State private var error: String?
    @State private var newCardColumn: BoardColumn?
    @State private var moved = 0
    @State private var iPadScrollTarget: BoardColumn?

    private var meta: AppModel.EnvMeta { model.metas[model.envID ?? ""] ?? AppModel.EnvMeta() }

    private var activeProject: FlowProject? {
        board.projectFilter.flatMap { board.projects[$0] ?? meta.projects[$0] }
    }

    private var activeLabel: FlowLabel? {
        labelFilter.flatMap { board.labels[$0] ?? meta.labels[$0] }
    }

    private var hasFilters: Bool {
        board.projectFilter != nil || labelFilter != nil || !searchQuery.trimmingCharacters(in: .whitespaces).isEmpty
    }

    private func filteredCards(in col: BoardColumn) -> [FlowCard] {
        let q = searchQuery.trimmingCharacters(in: .whitespaces).lowercased()
        return board.cards(in: col).filter { card in
            if let labelFilter, !(card.labels ?? []).contains(labelFilter) { return false }
            if !q.isEmpty {
                let num = card.number.map { "#\($0)" } ?? ""
                let match = card.title.lowercased().contains(q)
                    || (card.description ?? "").lowercased().contains(q)
                    || num.contains(q)
                    || (card.number.map(String.init)?.contains(q) ?? false)
                if !match { return false }
            }
            return true
        }
    }

    var body: some View {
        NavigationStack(path: $path) {
            content
                .background(Theme.bg)
                .navigationTitle(activeProject?.name ?? model.env?.name ?? "Board")
                .navigationBarTitleDisplayMode(.inline)
                .searchable(text: $searchQuery, placement: .navigationBarDrawer(displayMode: .automatic), prompt: "Search cards or #number")
                .toolbarTitleMenu {
                    if model.envs.count > 1 {
                        Picker("Workspace", selection: Binding(get: { model.envID }, set: { model.envID = $0 })) {
                            ForEach(model.envs) { Text($0.name).tag(Optional($0.id)) }
                        }
                    }
                }
                .navigationDestination(for: CardRef.self) { ref in
                    CardDetailView(ref: ref, initial: board.cards.first { $0.id == ref.id }) { board.replace($0) }
                }
                .toolbar { toolbar }
                .refreshable { await load() }
                .task {
                    board.projectFilter = model.selectedProjectFilter
                    if !(board.isFresh && board.loadedEnv == model.envID && !board.cards.isEmpty) {
                        await load()
                    }
                }
                .onChange(of: model.envID) { old, next in
                    guard old != nil, old != next else { return }
                    Task { await load() }
                }
                .onChange(of: model.selectedProjectFilter) { _, next in
                    if board.projectFilter != next {
                        board.projectFilter = next
                        Task { await load() }
                    }
                }
                .onChange(of: board.projectFilter) { _, next in
                    if model.selectedProjectFilter != next { model.selectedProjectFilter = next }
                    Task { await load() }
                }
                .onChange(of: scenePhase) { if scenePhase == .active && !board.isFresh { Task { await load() } } }
                .safeAreaInset(edge: .bottom) { banner }
                .cardMoveDialog(mover)
                .sensoryFeedback(.success, trigger: moved)
                .sheet(item: $newCardColumn) { col in
                    if let env = model.envID {
                        CardEditorView(mode: .create(env: env, column: col, project: board.projectFilter)) { card in
                            board.replace(card)
                            withAnimation { column = BoardColumn(rawValue: card.column) ?? column }
                        }
                    }
                }
                .onAppear { mover.onMoved = { card in board.replace(card); moved += 1 } }
        }
    }

    @ViewBuilder
    private var banner: some View {
        if let message = error ?? mover.error {
            Label(message, systemImage: "exclamationmark.triangle.fill")
                .font(.footnote)
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(.regularMaterial, in: .rect(cornerRadius: 12))
                .padding(.horizontal)
                .padding(.bottom, 6)
                .onTapGesture { error = nil; mover.error = nil }
                .transition(.move(edge: .bottom).combined(with: .opacity))
        }
    }

    @ViewBuilder
    private var activeFilterBar: some View {
        if board.projectFilter != nil || labelFilter != nil {
            HStack(spacing: 8) {
                if let p = activeProject {
                    HStack(spacing: 5) {
                        RoundedRectangle(cornerRadius: 2).fill(Color(flow: p.color)).frame(width: 8, height: 8)
                        Text(p.name).font(.caption.weight(.semibold)).foregroundStyle(Theme.ink)
                        Button { board.projectFilter = nil } label: {
                            Image(systemName: "xmark").font(.system(size: 9, weight: .bold)).foregroundStyle(Theme.muted)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Clear project filter")
                    }
                    .padding(.horizontal, 8)
                    .frame(height: 26)
                    .background(Theme.surface, in: .rect(cornerRadius: Theme.corner))
                    .overlay(RoundedRectangle(cornerRadius: Theme.corner).strokeBorder(Theme.line2))
                }
                if let l = activeLabel {
                    HStack(spacing: 5) {
                        LabelChip(label: l)
                        Button { labelFilter = nil } label: {
                            Image(systemName: "xmark").font(.system(size: 9, weight: .bold)).foregroundStyle(Theme.muted)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Clear label filter")
                    }
                    .padding(.trailing, 6)
                    .padding(.leading, 2)
                    .frame(height: 26)
                    .background(Theme.surface, in: .rect(cornerRadius: Theme.corner))
                    .overlay(RoundedRectangle(cornerRadius: Theme.corner).strokeBorder(Theme.line2))
                }
                Spacer(minLength: 0)
                Button("Reset") {
                    board.projectFilter = nil
                    labelFilter = nil
                }
                .font(.caption.weight(.semibold))
                .foregroundStyle(Theme.accent)
            }
            .padding(.horizontal, 16)
            .padding(.top, 6)
        }
    }

    @ViewBuilder
    private var content: some View {
        if model.envsLoaded && model.envs.isEmpty {
            ContentUnavailableView {
                Label("No workspace yet", systemImage: "square.stack.3d.up")
            } description: {
                Text("A workspace holds your mind map, timeline and board.")
            } actions: {
                Button("Create a workspace") {
                    Task {
                        do { try await model.createEnvironment(named: "My workspace") } catch { self.error = error.localizedDescription }
                    }
                }
                .buttonStyle(.flow(.primary))
            }
        } else if sizeClass == .regular {
            iPadBoard
        } else {
            VStack(spacing: 0) {
                activeFilterBar
                ColumnStrip(counts: Dictionary(uniqueKeysWithValues: BoardColumn.allCases.map { ($0, filteredCards(in: $0).count) }), column: $column)
                // One list for the chosen column: no pager of lists (zero flicker).
                columnPage(column)
                    .id("\(column.rawValue)-\(labelFilter ?? "")-\(searchQuery)")
                    .transition(.opacity)
            }
        }
    }

    // iPad multi-column board: column quick-jump strip + horizontally scrollable columns + trailing fade cue.
    private var iPadBoard: some View {
        VStack(spacing: 0) {
            activeFilterBar
            ScrollViewReader { proxy in
                VStack(spacing: 0) {
                    // Quick-jump column overview strip so every column & its count is immediately visible.
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 6) {
                            ForEach(BoardColumn.allCases) { col in
                                let n = filteredCards(in: col).count
                                Button {
                                    withAnimation(.snappy) {
                                        iPadScrollTarget = col
                                        proxy.scrollTo(col, anchor: .leading)
                                    }
                                } label: {
                                    HStack(spacing: 5) {
                                        Circle().fill(Theme.columnColor(col.rawValue)).frame(width: 6, height: 6)
                                        Text(col.shortTitle)
                                            .font(.caption.weight(.semibold))
                                            .foregroundStyle(Theme.ink)
                                        Text("\(n)")
                                            .font(.caption2.monospacedDigit())
                                            .foregroundStyle(Theme.faint)
                                    }
                                    .padding(.horizontal, 9)
                                    .frame(height: 28)
                                    .background(iPadScrollTarget == col ? Theme.surface : Theme.hover.opacity(0.65), in: .rect(cornerRadius: Theme.corner))
                                    .overlay(RoundedRectangle(cornerRadius: Theme.corner).strokeBorder(iPadScrollTarget == col ? Theme.line2 : Color.clear))
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 8)
                    }
                    .overlay(alignment: .bottom) { Rectangle().fill(Theme.line).frame(height: 1) }

                    GeometryReader { geo in
                        ZStack(alignment: .trailing) {
                            ScrollView([.horizontal, .vertical], showsIndicators: true) {
                                HStack(alignment: .top, spacing: 12) {
                                    ForEach(BoardColumn.allCases) { col in
                                        ColumnView(
                                            cards: filteredCards(in: col),
                                            allCards: board.cards,
                                            meta: meta,
                                            column: col,
                                            onMove: requestMove,
                                            onAdd: { newCardColumn = col }
                                        )
                                        .frame(width: 278)
                                        .id(col)
                                    }
                                }
                                .padding(.leading, 16)
                                .padding(.trailing, 40)
                                .padding(.vertical, 14)
                                .frame(minHeight: geo.size.height, alignment: .top)
                            }

                            // Subtle trailing edge fade cue showing more columns lie to the right (#686).
                            LinearGradient(
                                colors: [Theme.bg.opacity(0), Theme.bg.opacity(0.88)],
                                startPoint: .leading,
                                endPoint: .trailing
                            )
                            .frame(width: 34)
                            .allowsHitTesting(false)
                        }
                    }
                }
            }
        }
    }

    private func columnPage(_ col: BoardColumn) -> some View {
        let cards = filteredCards(in: col)
        return List {
            if !board.loadedOnce {
                ForEach(0..<4, id: \.self) { _ in
                    CardTile(card: .placeholder, meta: AppModel.EnvMeta())
                        .redacted(reason: .placeholder)
                        .listRowBackground(Color.clear)
                        .listRowSeparator(.hidden)
                        .listRowInsets(EdgeInsets(top: 5, leading: 16, bottom: 5, trailing: 16))
                }
            }
            ForEach(cards) { card in
                CardTile(card: card, meta: meta)
                    .background { NavigationLink(value: CardRef(env: model.envID ?? "", id: card.id)) { EmptyView() }.opacity(0) }
                    .listRowBackground(Color.clear)
                    .listRowSeparator(.hidden)
                    .listRowInsets(EdgeInsets(top: 3, leading: 16, bottom: 3, trailing: 16))
                    .swipeActions(edge: .leading, allowsFullSwipe: true) {
                        if let next = col.nextStep {
                            Button { requestMove(card, next.to) } label: { Label(next.title, systemImage: next.systemImage) }
                                .tint(Theme.columnColor(next.to.rawValue))
                        }
                    }
                    .swipeActions(edge: .trailing) {
                        if col != .blocked && col != .done {
                            Button { requestMove(card, .blocked) } label: { Label("Block", systemImage: "hand.raised.fill") }.tint(.red)
                        }
                        if col != .requests {
                            Button { requestMove(card, .requests) } label: { Label("Requests", systemImage: "tray") }.tint(.gray)
                        }
                    }
                    .contextMenu { MoveMenu(card: card) { requestMove(card, $0) } }
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .overlay {
            if board.loadedOnce && cards.isEmpty {
                ContentUnavailableView {
                    Label(hasFilters ? "No matching cards" : "Nothing in \(col.shortTitle)", systemImage: hasFilters ? "magnifyingglass" : col.systemImage)
                } description: {
                    Text(hasFilters ? "Try clearing your search or filters." : (col == .doing ? "Swipe a card right to start it." : ""))
                } actions: {
                    if hasFilters {
                        Button("Clear filters") {
                            searchQuery = ""
                            board.projectFilter = nil
                            labelFilter = nil
                        }
                        .buttonStyle(.flow(.secondary))
                    } else {
                        Button("New card", systemImage: "plus") { newCardColumn = col }
                            .buttonStyle(.flow(.secondary))
                    }
                }
            }
        }
    }

    @ToolbarContentBuilder
    private var toolbar: some ToolbarContent {
        if showProfile {
            ToolbarItem(placement: .topBarLeading) { ProfileButton() }
        }
        ToolbarItemGroup(placement: .topBarTrailing) {
            Menu {
                Picker("Project", selection: $board.projectFilter) {
                    Label("All projects", systemImage: "square.grid.2x2").tag(String?.none)
                    ForEach(board.sortedProjects) { p in Text(p.name).tag(Optional(p.id)) }
                }
                if !meta.sortedLabels.isEmpty {
                    Divider()
                    Picker("Label", selection: $labelFilter) {
                        Label("All labels", systemImage: "tag").tag(String?.none)
                        ForEach(meta.sortedLabels) { l in Text(l.name).tag(Optional(l.id)) }
                    }
                }
                if board.projectFilter != nil || labelFilter != nil {
                    Divider()
                    Button("Clear filters", role: .destructive) {
                        board.projectFilter = nil
                        labelFilter = nil
                    }
                }
            } label: {
                Image(systemName: (board.projectFilter == nil && labelFilter == nil) ? "line.3.horizontal.decrease" : "line.3.horizontal.decrease.circle.fill")
            }
            .accessibilityLabel("Filter board")
            Button("New card", systemImage: "plus") {
                newCardColumn = sizeClass == .regular ? .requests : column
            }
            .disabled(model.envID == nil)
        }
    }

    private func requestMove(_ card: FlowCard, _ to: BoardColumn) {
        guard let api = model.api, let env = model.envID else { return }
        Task { await mover.move(api, env: env, card: card, to: to, approve: card.column == BoardColumn.uat.rawValue && to == .done) }
    }

    private func load() async {
        guard let api = model.api else { return }
        do {
            if model.envs.isEmpty || model.env == nil { try await model.loadEnvs() }
            guard let env = model.envID else { return }
            try await board.load(api, env: env)
            model.setMeta(env, projects: Array(board.projects.values), labels: Array(board.labels.values), people: board.people)
            withAnimation { error = nil }
        } catch is CancellationError {
        } catch let e as URLError where e.code == .cancelled {
        } catch {
            model.handle(error)
            withAnimation { self.error = error.localizedDescription }
        }
    }
}

// The iPhone's column header: every column with its count, active highlight, and subtle trailing fade.
private struct ColumnStrip: View {
    let counts: [BoardColumn: Int]
    @Binding var column: BoardColumn

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(BoardColumn.allCases) { col in
                        let selected = col == column
                        Button {
                            withAnimation(.easeInOut(duration: 0.18)) { column = col }
                        } label: {
                            HStack(spacing: 5) {
                                Circle().fill(Theme.columnColor(col.rawValue)).frame(width: 6, height: 6)
                                Text(col.shortTitle)
                                Text("\(counts[col] ?? 0)")
                                    .font(.caption.monospacedDigit())
                                    .foregroundStyle(selected ? Theme.muted : Theme.faint)
                            }
                            .font(.subheadline.weight(.semibold))
                            .padding(.horizontal, 10)
                            .frame(minHeight: 34)
                            .background {
                                if selected {
                                    RoundedRectangle(cornerRadius: 3).fill(Theme.surface)
                                        .overlay(RoundedRectangle(cornerRadius: 3).strokeBorder(Theme.line2))
                                }
                            }
                            .foregroundStyle(selected ? Theme.ink : Theme.muted)
                        }
                        .buttonStyle(.plain)
                        .id(col)
                    }
                }
                .padding(2)
                .background(Theme.hover.opacity(0.65), in: .rect(cornerRadius: Theme.corner))
                .padding(.leading, 16)
                .padding(.trailing, 28)
                .padding(.vertical, 8)
            }
            .overlay(alignment: .trailing) {
                LinearGradient(colors: [Theme.bg.opacity(0), Theme.bg], startPoint: .leading, endPoint: .trailing)
                    .frame(width: 24)
                    .allowsHitTesting(false)
            }
            .onChange(of: column) { withAnimation(.easeInOut(duration: 0.25)) { proxy.scrollTo(column, anchor: .center) } }
        }
        .sensoryFeedback(.selection, trigger: column)
    }
}

// A column on iPad: header with count and +, then its cards; cards drag between columns.
private struct ColumnView: View {
    @Environment(AppModel.self) private var model
    let cards: [FlowCard]
    let allCards: [FlowCard]
    let meta: AppModel.EnvMeta
    let column: BoardColumn
    let onMove: (FlowCard, BoardColumn) -> Void
    let onAdd: () -> Void
    @State private var targeted = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 6) {
                Circle().fill(Theme.columnColor(column.rawValue)).frame(width: 7, height: 7)
                Text(column.shortTitle).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
                Text("\(cards.count)").font(.caption.monospacedDigit()).foregroundStyle(Theme.faint)
                Spacer()
                Button(action: onAdd) {
                    Image(systemName: "plus").font(.subheadline.weight(.medium)).foregroundStyle(Theme.muted).frame(width: 32, height: 32)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Add a card to \(column.title)")
            }
            .padding(.leading, 6)
            VStack(spacing: 6) {
                ForEach(cards) { card in
                    NavigationLink(value: CardRef(env: model.envID ?? "", id: card.id)) {
                        CardTile(card: card, meta: meta)
                    }
                    .buttonStyle(.plain)
                    .contextMenu { MoveMenu(card: card) { onMove(card, $0) } }
                    .draggable(card.id)
                }
                Button(action: onAdd) {
                    HStack(spacing: 6) {
                        Image(systemName: "plus").font(.caption.weight(.semibold))
                        Text("Add a card")
                    }
                    .font(.footnote.weight(.medium))
                    .foregroundStyle(Theme.muted)
                    .frame(maxWidth: .infinity, minHeight: 38)
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(8)
        .background(targeted ? Theme.accentWash : Theme.hover.opacity(0.45), in: .rect(cornerRadius: Theme.panelCorner))
        .overlay(RoundedRectangle(cornerRadius: Theme.panelCorner).strokeBorder(targeted ? Theme.green : Theme.line))
        .dropDestination(for: String.self) { ids, _ in
            guard let id = ids.first, let card = allCards.first(where: { $0.id == id }), card.column != column.rawValue else { return false }
            onMove(card, column)
            return true
        } isTargeted: { targeted = $0 }
    }
}

// One card on the board or in the inbox.
struct CardTile: View {
    let card: FlowCard
    let meta: AppModel.EnvMeta

    var body: some View {
        let labels = (card.labels ?? []).compactMap { meta.labels[$0] }
        let people = meta.assignees(card)
        let items = card.checklist ?? []
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(card.title)
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(card.column == "done" ? Theme.muted : Theme.ink)
                    .lineLimit(3)
                    .multilineTextAlignment(.leading)
                Spacer(minLength: 4)
                Text(card.numberText).font(.caption2.monospacedDigit()).foregroundStyle(Theme.faint)
            }
            HStack(alignment: .bottom, spacing: 8) {
                FlowLayout(spacing: 7) {
                    ProjectTag(project: card.project.flatMap { meta.projects[$0] }).fixedSize()
                    ForEach(labels.prefix(2)) { LabelChip(label: $0).fixedSize() }
                    if labels.count > 2 { Text("+\(labels.count - 2)").font(.caption2).foregroundStyle(Theme.faint) }
                    if let due = card.due, !due.isEmpty { DueLabel(due: due, done: card.column == "done").fixedSize() }
                    if !items.isEmpty { ChecklistProgress(done: items.filter(\.done).count, total: items.count).fixedSize() }
                    if let pts = card.points {
                        Text("\(pts.formatted())pt")
                            .font(.caption2.weight(.medium).monospacedDigit())
                            .foregroundStyle(Theme.muted)
                            .padding(.horizontal, 5)
                            .frame(height: 18)
                            .background(Theme.bg, in: .rect(cornerRadius: 3))
                            .overlay(RoundedRectangle(cornerRadius: 3).strokeBorder(Theme.line))
                            .fixedSize()
                    }
                }
                Spacer(minLength: 0)
                if !people.isEmpty { AvatarStack(people: people) }
            }
        }
        .cardSurface(padding: 11)
        .contentShape(.rect(cornerRadius: Theme.corner))
    }
}

extension FlowCard {
    static let placeholder = FlowCard(id: UUID().uuidString, number: 12, title: "A card title that is loading", description: nil, column: "doing",
                                      project: nil, labels: nil, points: nil, due: "2026-12-01", assignees: nil, checklist: nil, links: nil, updated: nil, snoozedUntil: nil)
}
