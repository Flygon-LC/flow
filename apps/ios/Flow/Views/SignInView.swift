import SwiftUI

// The welcome screen: Flow's mark, one obvious way in (OneProfileID), email as the alternative, and the
// server tucked away for people who host their own Flow. Every sheet uses FlowGroup/FlowRow (no stock Form).
struct SignInView: View {
    @Environment(AppModel.self) private var model

    @State private var serverText = ""
    @State private var session: AuthSession?
    @State private var checking = false
    @State private var busy = false
    @State private var error: String?
    @State private var showEmail = false
    @State private var showServer = false

    var body: some View {
        VStack(spacing: 0) {
            Spacer()
            Spacer()
            VStack(spacing: 14) {
                FlowMark(size: 76)
                Text("Flygon Flow")
                    .font(.title.weight(.semibold))
                    .foregroundStyle(Theme.ink)
                Text("Your board, your agents, and your virtual worlds,\nready in your pocket.")
                    .font(.callout)
                    .foregroundStyle(Theme.muted)
                    .multilineTextAlignment(.center)
            }
            Spacer()
            Spacer()
            Spacer()
            VStack(spacing: 12) {
                if let error {
                    Label(error, systemImage: "exclamationmark.triangle.fill")
                        .font(.footnote)
                        .foregroundStyle(Theme.danger)
                        .multilineTextAlignment(.center)
                        .frame(maxWidth: .infinity)
                        .padding(10)
                        .background(Theme.surface, in: .rect(cornerRadius: Theme.corner))
                        .overlay(RoundedRectangle(cornerRadius: Theme.corner).strokeBorder(Theme.danger.opacity(0.4)))
                        .transition(.opacity)
                }
                primary
                if let session, session.mode != "local" {
                    Button {
                        showEmail = true
                    } label: {
                        Text("Sign in with email")
                    }
                    .buttonStyle(.flow(.secondary, large: true))
                    .disabled(busy)
                }
                Button {
                    showServer = true
                } label: {
                    HStack(spacing: 5) {
                        Circle()
                            .fill(checking ? Theme.warn : session == nil ? Theme.danger : Theme.green)
                            .frame(width: 6, height: 6)
                        Text(serverLabel).foregroundStyle(Theme.muted)
                        Text("Change").fontWeight(.semibold).foregroundStyle(Theme.accent)
                    }
                    .font(.footnote)
                    .frame(minHeight: 36)
                }
                .padding(.top, 4)
                Text("Signing in gives this device its own key. You can revoke it on the web under Settings › Connect.")
                    .font(.caption2)
                    .foregroundStyle(Theme.muted)
                    .multilineTextAlignment(.center)
            }
            .frame(maxWidth: 420)
            .padding(.horizontal, 24)
            .padding(.bottom, 20)
        }
        .frame(maxWidth: .infinity)
        .background {
            ZStack {
                Theme.bg
                // The mind map's dot grid, faintly, behind the welcome.
                Canvas { ctx, size in
                    var p = Path()
                    for x in stride(from: 8.0, to: size.width, by: 16) {
                        for y in stride(from: 8.0, to: size.height, by: 16) { p.addEllipse(in: CGRect(x: x - 0.8, y: y - 0.8, width: 1.6, height: 1.6)) }
                    }
                    ctx.fill(p, with: .color(Theme.dots.opacity(0.7)))
                }
            }
            .ignoresSafeArea()
        }
        .sheet(isPresented: $showEmail) {
            if let auth { EmailSignIn(auth: auth) { user in await finish(user) } }
        }
        .sheet(isPresented: $showServer) {
            ServerSheet(serverText: $serverText) { Task { await check() } }
        }
        .task {
            if serverText.isEmpty { serverText = Self.display(model.server) }
            await check()
            #if DEBUG
            if UserDefaults.standard.bool(forKey: "autoSignIn"), let user = session?.user { await finish(user) }
            #endif
        }
    }

    @ViewBuilder
    private var primary: some View {
        let label: String = {
            if let user = session?.user { return "Continue as \(user.name ?? user.email)" }
            if session?.mode == "local" { return "Continue" }
            if session?.device == true { return "Continue with OneProfileID" }
            return "Sign in"
        }()
        Button {
            Task {
                if let user = session?.user { await finish(user) }
                else if session?.device == true { await run { try await $0.signInWithOneProfileID() } }
                else { showEmail = true }
            }
        } label: {
            HStack(spacing: 8) {
                if busy || checking {
                    ProgressView().tint(.white)
                    Text(checking ? "Connecting…" : "Signing in…")
                } else {
                    Text(label)
                }
            }
        }
        .buttonStyle(.flow(.primary, large: true))
        .disabled(busy || checking || session == nil)
    }

    private var serverLabel: String {
        if checking { return "Connecting to \(serverText)…" }
        if session == nil { return "Can't reach \(serverText)" }
        return serverText == Self.display(AppModel.defaultServer) ? "Flygon Flow" : serverText
    }

    private static func display(_ url: URL) -> String {
        guard let host = url.host(percentEncoded: false) else { return url.absoluteString }
        return url.port.map { "\(host):\($0)" } ?? host
    }

    private var auth: AuthService? { normalizedServer(serverText).map(AuthService.init) }

    private func check() async {
        withAnimation { error = nil }
        session = nil
        guard let auth else {
            if !serverText.isEmpty { error = "That isn't a server address. Try flow.flygonlc.com." }
            return
        }
        checking = true
        defer { checking = false }
        do { session = try await auth.session() } catch { withAnimation { self.error = error.localizedDescription } }
    }

    private func finish(_ user: SessionUser) async {
        await run { _ in user }
    }

    private func run(_ step: (AuthService) async throws -> SessionUser?) async {
        guard let auth else { return }
        withAnimation { error = nil }
        busy = true
        defer { busy = false }
        do {
            guard let user = try await step(auth) else { return }
            model.signedIn(try await auth.makeCredential(for: user))
        } catch is CancellationError {
        } catch {
            withAnimation { self.error = error.localizedDescription }
        }
    }
}

// Email, password and (when asked) the authenticator code — styled with FlowGroup/FlowRow.
private struct EmailSignIn: View {
    @Environment(\.dismiss) private var dismiss
    let auth: AuthService
    let done: (SessionUser) async -> Void

    @State private var email = ""
    @State private var password = ""
    @State private var needsCode = false
    @State private var code = ""
    @State private var trustDevice = true
    @State private var busy = false
    @State private var error: String?
    @FocusState private var focus: Field?

    private enum Field { case email, password, code }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    if let error {
                        Label(error, systemImage: "exclamationmark.triangle.fill")
                            .font(.footnote)
                            .foregroundStyle(Theme.danger)
                            .cardSurface(padding: 10)
                    }

                    if needsCode {
                        FlowGroup(title: "Authenticator code", footer: "Enter the code from your authenticator app, or a recovery code.") {
                            TextField("123456", text: $code)
                                .textContentType(.oneTimeCode)
                                .keyboardType(.numberPad)
                                .font(.title3.monospacedDigit())
                                .foregroundStyle(Theme.ink)
                                .focused($focus, equals: .code)
                                .padding(.horizontal, 12)
                                .frame(minHeight: 48)
                            FlowRow(icon: "checkmark.shield", title: "Trust this device") {
                                Toggle("", isOn: $trustDevice).labelsHidden().tint(Theme.green)
                            }
                        }
                    } else {
                        FlowGroup(title: "Account") {
                            FlowRow(icon: "envelope", title: "Email") {
                                TextField("you@example.com", text: $email)
                                    .textContentType(.username)
                                    .keyboardType(.emailAddress)
                                    .textInputAutocapitalization(.never)
                                    .autocorrectionDisabled()
                                    .multilineTextAlignment(.trailing)
                                    .font(.subheadline)
                                    .foregroundStyle(Theme.ink)
                                    .focused($focus, equals: .email)
                                    .submitLabel(.next)
                                    .onSubmit { focus = .password }
                            }
                            FlowRow(icon: "lock", title: "Password") {
                                SecureField("Required", text: $password)
                                    .textContentType(.password)
                                    .multilineTextAlignment(.trailing)
                                    .font(.subheadline)
                                    .foregroundStyle(Theme.ink)
                                    .focused($focus, equals: .password)
                                    .submitLabel(.go)
                                    .onSubmit { Task { await submit() } }
                            }
                        }
                    }

                    Button {
                        Task { await submit() }
                    } label: {
                        ZStack {
                            Text(needsCode ? "Verify" : "Sign in").opacity(busy ? 0 : 1)
                            if busy { ProgressView().tint(.white) }
                        }
                    }
                    .buttonStyle(.flow(.primary, large: true))
                    .disabled(busy || (needsCode ? code.count < 4 : email.isEmpty || password.isEmpty))
                }
                .padding()
                .frame(maxWidth: 520)
                .frame(maxWidth: .infinity)
            }
            .background(Theme.bg)
            .navigationTitle(needsCode ? "Two-factor" : "Sign in with email")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
            }
            .onAppear { focus = .email }
        }
        .presentationDetents([.medium, .large])
    }

    private func submit() async {
        busy = true
        error = nil
        defer { busy = false }
        do {
            let step = needsCode ? try await auth.verify(code: code, trustDevice: trustDevice) : try await auth.signIn(email: email, password: password)
            switch step {
            case .done(let user):
                await done(user)
                dismiss()
            case .twoFactor:
                withAnimation { needsCode = true }
                focus = .code
            }
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// Another Flow server, or (for testing) an API key — styled with FlowGroup/FlowRow.
private struct ServerSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(AppModel.self) private var model
    @Binding var serverText: String
    let onChange: () -> Void
    @State private var draft = ""
    @State private var pastedKey = ""

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    FlowGroup(title: "Server", footer: "Only change this if you run your own Flow.") {
                        FlowRow(icon: "globe", title: "Address") {
                            TextField("flow.flygonlc.com", text: $draft)
                                .textContentType(.URL)
                                .keyboardType(.URL)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .multilineTextAlignment(.trailing)
                                .font(.subheadline)
                                .foregroundStyle(Theme.ink)
                        }
                        Button {
                            draft = "flow.flygonlc.com"
                        } label: {
                            FlowRow(icon: "arrow.uturn.backward", title: "Use Flygon Flow", tint: Theme.accent)
                        }
                        .buttonStyle(.plain)
                    }

                    FlowGroup(title: "API key (for testing)", footer: "Notifications, the inbox, and the virtual worlds need a normal sign-in.") {
                        FlowRow(icon: "key", title: "Key") {
                            SecureField("flow_live_…", text: $pastedKey)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .multilineTextAlignment(.trailing)
                                .font(.subheadline)
                                .foregroundStyle(Theme.ink)
                        }
                        Button {
                            guard let server = normalizedServer(draft) else { return }
                            model.signedIn(Credential(server: server, key: pastedKey.trimmingCharacters(in: .whitespaces), keyId: nil, email: nil, prefix: String(pastedKey.prefix(18))))
                            dismiss()
                        } label: {
                            FlowRow(icon: "checkmark.circle", title: "Use this key", tint: pastedKey.hasPrefix("flow_") ? Theme.accent : Theme.faint)
                        }
                        .buttonStyle(.plain)
                        .disabled(!pastedKey.hasPrefix("flow_"))
                    }
                }
                .padding()
                .frame(maxWidth: 520)
                .frame(maxWidth: .infinity)
            }
            .background(Theme.bg)
            .navigationTitle("Server")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Connect") { serverText = draft; onChange(); dismiss() }
                        .disabled(normalizedServer(draft) == nil)
                }
            }
            .onAppear { draft = serverText }
        }
    }
}
