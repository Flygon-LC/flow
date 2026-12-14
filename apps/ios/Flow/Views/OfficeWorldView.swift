import SwiftUI
import WebKit

// Flow's live virtual worlds (2D Isometric Office and 3D Superyacht) inside the iOS & iPadOS app.
// Shares WKWebsiteDataStore.default() with WebBridge so the user is already signed in. Desktop-only
// web chrome (#top, .of-top, keyboard hints) is hidden and bridged to native HIG floating controls.

enum VirtualWorldKind: String, CaseIterable, Identifiable {
    case classic
    case yacht

    var id: String { rawValue }

    var title: String {
        switch self {
        case .classic: "Office"
        case .yacht: "Yacht"
        }
    }

    var fullTitle: String {
        switch self {
        case .classic: "Isometric Office"
        case .yacht: "3D Yacht"
        }
    }

    var systemImage: String {
        switch self {
        case .classic: "building.2"
        case .yacht: "ferry"
        }
    }
}

@MainActor
@Observable
final class OfficeWebController: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    let webView: WKWebView
    private(set) var loading = true
    private(set) var ready = false
    private(set) var activeWorld: VirtualWorldKind = .classic
    private(set) var overviewActive = false
    private(set) var minimapVisible = true
    private(set) var statusPhase = "wait"
    private(set) var statusText = "Connecting…"
    private(set) var failure: String?

    private var server: URL?
    private var desiredWorld: VirtualWorldKind = .classic
    private var desiredEnvID: String?
    private var desiredFocusAgent: String?

    // Hides the web app's top bar, desktop header bar, and intrusive connect callout (keeping controls
    // mounted offscreen so our native iOS floating HUD can trigger them cleanly), and adapts panels/dock.
    // Note: never set `bottom` on `.of-prompt-e` because office.css positions it with `top`.
    private static let injectedCSS = """
    #top{display:none!important}
    html,body{-webkit-tap-highlight-color:transparent;overscroll-behavior:none;overflow:hidden!important}
    .of{position:fixed!important;inset:0!important;z-index:900!important}
    .of-top{position:fixed!important;top:-200px!important;left:0!important;width:1px!important;height:1px!important;overflow:hidden!important;opacity:0!important;pointer-events:none!important;border:0!important;padding:0!important}
    .of-keys,.of-connect-callout{display:none!important}
    .of-panel{top:56px!important;right:12px!important;max-height:calc(100% - 140px)!important;border-radius:10px!important}
    .of-goto{top:56px!important;max-height:calc(100% - 140px)!important}
    .of-map{top:54px!important;left:12px!important;max-width:144px!important}
    .of-map-c{max-width:138px!important;height:auto!important}
    .of-dock{left:12px!important;bottom:14px!important;max-width:min(280px,calc(100vw - 88px))!important}
    .of-dock .of-emotes{display:none!important}
    .ofv{bottom:14px!important}
    html.flow-ios-compact .ofv{display:none!important}
    html.flow-ios-compact .of-dock{bottom:96px!important;left:12px!important;right:72px!important;width:auto!important;max-width:none!important}
    """

    private static let bridgeJS = """
    (function(){
      if (window.__flowIosBridgeInstalled) return;
      window.__flowIosBridgeInstalled = true;

      var s = document.createElement('style');
      s.id = 'flow-ios-world';
      s.textContent = CSS_PLACEHOLDER;
      (document.head || document.documentElement).appendChild(s);
      document.documentElement.classList.add('flow-ios', 'flow-ios-world');

      function post(msg) {
        try { window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.flowWorld && window.webkit.messageHandlers.flowWorld.postMessage(msg); } catch (e) {}
      }

      var targetWorld = 'classic';
      var targetEnv = '';
      var switchAttempts = 0;

      function syncState() {
        var root = document.querySelector('.of');
        if (!root) return false;
        var canvas = root.querySelector('.of-stage canvas:not([hidden])');
        var world = root.dataset.world || 'classic';
        var ovBtn = root.querySelector('[data-of="overview"]');
        var mapBtn = root.querySelector('[data-of="map"]');
        var statusEl = root.querySelector('.of-status');
        var statusTxt = root.querySelector('.of-status-text');
        var toastEl = document.querySelector('#toast');
        var worldSel = root.querySelector('#of-world');
        post({
          type: 'state',
          ready: !!canvas,
          world: world,
          overview: ovBtn ? ovBtn.getAttribute('aria-pressed') === 'true' : false,
          minimap: mapBtn ? mapBtn.getAttribute('aria-pressed') !== 'false' : true,
          phase: statusEl ? (statusEl.dataset.phase || 'wait') : 'wait',
          status: statusTxt ? (statusTxt.textContent || '') : '',
          debug: 'tw=' + targetWorld + ' dw=' + world + ' sel=' + (worldSel ? worldSel.value : 'none') + ' att=' + switchAttempts + ' toast=' + (toastEl ? toastEl.textContent : '')
        });
        return !!canvas;
      }

      function applyTargets() {
        var root = document.querySelector('.of');
        if (!root) return false;
        var worldSel = root.querySelector('#of-world');
        if (worldSel && targetWorld) {
          if (root.dataset.world !== targetWorld && switchAttempts < 10) {
            switchAttempts++;
            worldSel.value = targetWorld;
            worldSel.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
        return syncState();
      }

      window.__flowIosSetWorld = function(id, envId) {
        if (id) {
          targetWorld = id;
          switchAttempts = 0;
        }
        if (envId !== undefined && envId !== null) targetEnv = envId;
        applyTargets();
      };

      window.__flowIosSetCompact = function(isCompact) {
        document.documentElement.classList.toggle('flow-ios-compact', !!isCompact);
      };

      window.__flowIosAction = function(act) {
        var root = document.querySelector('.of');
        if (!root) return;
        var btn = root.querySelector('[data-of="' + act + '"]');
        if (btn) {
          btn.click();
          setTimeout(syncState, 120);
        }
      };

      window.__flowIosEmote = function(key) {
        var root = document.querySelector('.of');
        if (!root) return;
        var btn = root.querySelector('[data-emote="' + key + '"]');
        if (btn) btn.click();
      };

      window.__flowIosFocusAgent = function(agentId) {
        if (!agentId) return;
        var target = '#office/' + encodeURIComponent(agentId);
        if (location.hash !== target) {
          history.replaceState(null, '', target);
          window.dispatchEvent(new PopStateEvent('popstate'));
        }
      };

      // Continuously watch initial mount AND post-SSE snapshot resets so targetWorld sticks cleanly.
      var tries = 0;
      var poll = setInterval(function() {
        tries++;
        applyTargets();
        if (tries > 40) {
          clearInterval(poll);
          setInterval(applyTargets, 1200);
        }
      }, 250);
    })();
    """

    override init() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []

        let cssLiteral = String(reflecting: Self.injectedCSS.replacingOccurrences(of: "\n", with: " "))
        let jsSource = Self.bridgeJS.replacingOccurrences(of: "CSS_PLACEHOLDER", with: cssLiteral)
        config.userContentController.addUserScript(WKUserScript(source: jsSource, injectionTime: .atDocumentEnd, forMainFrameOnly: true))

        webView = WKWebView(frame: .zero, configuration: config)
        super.init()
        config.userContentController.add(WeakScriptHandler(self), name: "flowWorld")
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = false
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.isScrollEnabled = false
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        #if DEBUG
        webView.isInspectable = true
        #endif
    }

    func open(server: URL, envID: String?, world: VirtualWorldKind, focusAgent: String? = nil) {
        desiredWorld = world
        desiredEnvID = envID
        desiredFocusAgent = focusAgent
        activeWorld = world

        let hash: String = {
            if let focusAgent, !focusAgent.isEmpty {
                return "#office/\(seg(focusAgent))"
            }
            return "#office"
        }()

        if self.server == server, webView.url != nil, failure == nil {
            pushWorldToWeb()
            if let focusAgent, !focusAgent.isEmpty {
                webView.evaluateJavaScript("window.__flowIosFocusAgent && window.__flowIosFocusAgent(\(String(reflecting: focusAgent)))")
            }
            return
        }

        self.server = server
        loading = true
        ready = false
        failure = nil
        guard let url = URL(string: "/\(hash)", relativeTo: server)?.absoluteURL else {
            failure = "Invalid server address."
            loading = false
            return
        }
        webView.load(URLRequest(url: url, timeoutInterval: 25))
    }

    func switchWorld(_ world: VirtualWorldKind) {
        desiredWorld = world
        activeWorld = world
        pushWorldToWeb()
    }

    func setCompactInline(_ compact: Bool) {
        webView.evaluateJavaScript("window.__flowIosSetCompact && window.__flowIosSetCompact(\(compact ? "true" : "false"))")
    }

    func trigger(_ action: String) {
        webView.evaluateJavaScript("window.__flowIosAction && window.__flowIosAction(\(String(reflecting: action)))")
    }

    func sendEmote(_ key: String) {
        webView.evaluateJavaScript("window.__flowIosEmote && window.__flowIosEmote(\(String(reflecting: key)))")
    }

    func reload() {
        failure = nil
        ready = false
        loading = true
        if let server {
            self.server = nil
            open(server: server, envID: desiredEnvID, world: desiredWorld, focusAgent: desiredFocusAgent)
        } else {
            webView.reload()
        }
    }

    private func pushWorldToWeb() {
        let envArg = desiredEnvID.map { String(reflecting: $0) } ?? "null"
        let js = "window.__flowIosSetWorld && window.__flowIosSetWorld(\(String(reflecting: desiredWorld.rawValue)), \(envArg));"
        webView.evaluateJavaScript(js)
    }

    // MARK: WKScriptMessageHandler

    nonisolated func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "flowWorld", let dict = message.body as? [String: Any] else { return }
        let isReady = dict["ready"] as? Bool ?? false
        let worldRaw = dict["world"] as? String
        let ov = dict["overview"] as? Bool ?? false
        let map = dict["minimap"] as? Bool ?? true
        let phase = dict["phase"] as? String ?? "wait"
        let text = dict["status"] as? String ?? ""
        Task { @MainActor in
            if isReady {
                self.ready = true
                self.loading = false
            }
            if let worldRaw, let w = VirtualWorldKind(rawValue: worldRaw) {
                self.activeWorld = w
            }
            self.overviewActive = ov
            self.minimapVisible = map
            self.statusPhase = phase
            if !text.isEmpty { self.statusText = text }
        }
    }

    // MARK: WKNavigationDelegate / WKUIDelegate

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        loading = true
        failure = nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loading = false
        pushWorldToWeb()
        // Fallback: if the bridge doesn't report ready within 3.5s, reveal the canvas anyway.
        Task {
            try? await Task.sleep(for: .milliseconds(3500))
            if !self.ready && self.failure == nil { self.ready = true }
        }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code == NSURLErrorCancelled { return }
        loading = false
        failure = "Couldn't load the virtual world."
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code == NSURLErrorCancelled { return }
        loading = false
        failure = "Couldn't reach Flow to open the virtual world."
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url, action.targetFrame?.isMainFrame != false else { return .allow }
        if url.host == server?.host || url.scheme == "about" || url.scheme == "blob" || url.scheme == "data" { return .allow }
        if action.navigationType == .linkActivated {
            await UIApplication.shared.open(url)
            return .cancel
        }
        return .allow
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { UIApplication.shared.open(url) }
        return nil
    }
}

// Breaks WKUserContentController's strong retain cycle on the message handler.
private final class WeakScriptHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

private struct OfficeWebViewRepresentable: UIViewRepresentable {
    let controller: OfficeWebController
    func makeUIView(context: Context) -> WKWebView { controller.webView }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

// MARK: World Canvas + Native Floating Mobile HUD

struct OfficeWorldView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Bindable var controller: OfficeWebController
    let world: VirtualWorldKind
    var focusAgentID: String?
    var waitingCount: Int = 0
    var isFullScreen: Bool = false
    var onToggleFullScreen: () -> Void = {}
    var onOpenWaiting: () -> Void = {}
    var onSwitchWorld: (VirtualWorldKind) -> Void = { _ in }

    @State private var showEmotes = false
    @State private var emoted = 0

    private var isCompactInline: Bool { !isFullScreen && sizeClass == .compact }

    var body: some View {
        ZStack {
            // World backdrop matches the world's sky/studio tone so there's never a white flash.
            (world == .classic ? Color(hex: "#122f2a")! : Color(hex: "#b9dff0")!)
                .ignoresSafeArea(edges: isFullScreen ? .all : .bottom)

            OfficeWebViewRepresentable(controller: controller)
                .ignoresSafeArea(edges: isFullScreen ? .all : .bottom)
                .opacity(controller.ready ? 1 : 0.01)
                .animation(.easeOut(duration: 0.28), value: controller.ready)

            if !controller.ready && controller.failure == nil {
                loadingOverlay
            }

            if let failure = controller.failure {
                errorOverlay(failure)
            }

            if controller.ready && controller.failure == nil {
                hudOverlay
            }
        }
        .onAppear {
            controller.open(server: model.server, envID: model.envID, world: world, focusAgent: focusAgentID)
            controller.setCompactInline(isCompactInline)
        }
        .onChange(of: world) { _, next in
            controller.switchWorld(next)
        }
        .onChange(of: isCompactInline) { _, next in
            controller.setCompactInline(next)
        }
        .onChange(of: controller.ready) { _, ready in
            if ready {
                controller.setCompactInline(isCompactInline)
                controller.switchWorld(world)
            }
        }
        .onChange(of: focusAgentID) { _, next in
            if let next, !next.isEmpty {
                controller.open(server: model.server, envID: model.envID, world: world, focusAgent: next)
            }
        }
        .sensoryFeedback(.impact(weight: .light), trigger: emoted)
    }

    private var loadingOverlay: some View {
        VStack(spacing: 14) {
            ZStack {
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .fill(Theme.surface.opacity(0.95))
                    .frame(width: 64, height: 64)
                    .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(Theme.line))
                Image(systemName: world.systemImage)
                    .font(.title2.weight(.semibold))
                    .foregroundStyle(Theme.accent)
            }
            VStack(spacing: 4) {
                Text("Entering \(world.fullTitle)")
                    .font(.headline)
                    .foregroundStyle(world == .classic ? .white : Theme.ink)
                Text(world == .classic ? "Loading isometric studio & live agent mascots…" : "Launching 3D superyacht deck…")
                    .font(.caption)
                    .foregroundStyle(world == .classic ? Color.white.opacity(0.72) : Theme.muted)
            }
            ProgressView()
                .tint(world == .classic ? Theme.light : Theme.accent)
        }
        .padding(24)
        .transition(.opacity)
    }

    private func errorOverlay(_ message: String) -> some View {
        VStack(spacing: 14) {
            Image(systemName: "wifi.exclamationmark")
                .font(.largeTitle)
                .foregroundStyle(Theme.danger)
            Text(message)
                .font(.subheadline.weight(.medium))
                .foregroundStyle(Theme.ink)
                .multilineTextAlignment(.center)
            Button("Try again") { controller.reload() }
                .buttonStyle(.flow(.primary))
        }
        .padding(24)
        .background(Theme.surface, in: .rect(cornerRadius: Theme.panelCorner))
        .overlay(RoundedRectangle(cornerRadius: Theme.panelCorner).strokeBorder(Theme.line))
        .padding()
    }

    private var hudOverlay: some View {
        VStack {
            // Top bar inside the world: live status pill + waiting shortcut + optional fullscreen switcher
            HStack(alignment: .center, spacing: 8) {
                statusPill
                if waitingCount > 0 {
                    Button(action: onOpenWaiting) {
                        HStack(spacing: 5) {
                            Circle().fill(.white).frame(width: 6, height: 6)
                            Text(waitingCount == 1 ? "1 needs you" : "\(waitingCount) need you")
                                .font(.caption.weight(.semibold))
                        }
                        .foregroundStyle(.white)
                        .padding(.horizontal, 10)
                        .frame(height: 30)
                        .background(Theme.brick, in: Capsule())
                        .shadow(color: .black.opacity(0.18), radius: 4, y: 2)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("View waiting agents")
                }
                Spacer(minLength: 8)
                if isFullScreen {
                    HStack(spacing: 4) {
                        ForEach(VirtualWorldKind.allCases) { kind in
                            let on = kind == world
                            Button {
                                onSwitchWorld(kind)
                            } label: {
                                Label(kind.title, systemImage: kind.systemImage)
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(on ? Theme.ink : Theme.muted)
                                    .padding(.horizontal, 10)
                                    .frame(height: 32)
                                    .background(on ? Theme.surface : Color.clear, in: Capsule())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .padding(3)
                    .background(.ultraThinMaterial, in: Capsule())
                    .overlay(Capsule().strokeBorder(Theme.line.opacity(0.8)))

                    Button(action: onToggleFullScreen) {
                        Image(systemName: "xmark")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(Theme.ink)
                            .frame(width: 38, height: 38)
                            .background(.ultraThinMaterial, in: Circle())
                            .overlay(Circle().strokeBorder(Theme.line.opacity(0.8)))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Exit full screen")
                }
            }
            .padding(.horizontal, 12)
            .padding(.top, isFullScreen ? 8 : 10)

            Spacer()

            // Bottom-right native control rail (HIG 44pt targets)
            HStack(alignment: .bottom) {
                Spacer()
                VStack(alignment: .trailing, spacing: 8) {
                    if showEmotes {
                        HStack(spacing: 6) {
                            ForEach([("wave", "👋", "Wave"), ("thumbs", "👍", "Thumbs up"), ("clap", "👏", "Clap"), ("heart", "❤️", "Heart")], id: \.0) { key, emoji, label in
                                Button {
                                    controller.sendEmote(key)
                                    emoted += 1
                                    withAnimation(.snappy(duration: 0.2)) { showEmotes = false }
                                } label: {
                                    Text(emoji)
                                        .font(.title3)
                                        .frame(width: 44, height: 44)
                                        .background(.regularMaterial, in: Circle())
                                        .overlay(Circle().strokeBorder(Theme.line.opacity(0.8)))
                                }
                                .buttonStyle(.plain)
                                .accessibilityLabel(label)
                            }
                        }
                        .transition(.scale(scale: 0.9, anchor: .trailing).combined(with: .opacity))
                    }

                    VStack(spacing: 0) {
                        hudButton("magnifyingglass", label: "Go to a place or agent") { controller.trigger("goto") }
                        hudDivider
                        hudButton(controller.overviewActive ? "viewfinder.circle.fill" : "viewfinder", label: "Toggle overview", active: controller.overviewActive) {
                            controller.trigger("overview")
                        }
                        hudDivider
                        hudButton(controller.minimapVisible ? "map.fill" : "map", label: "Toggle minimap", active: controller.minimapVisible) {
                            controller.trigger("map")
                        }
                        hudDivider
                        hudButton("plus", label: "Zoom in") { controller.trigger("zoomIn") }
                        hudDivider
                        hudButton("minus", label: "Zoom out") { controller.trigger("zoomOut") }
                        hudDivider
                        hudButton("face.smiling", label: "Send emote", active: showEmotes) {
                            withAnimation(.snappy(duration: 0.2)) { showEmotes.toggle() }
                        }
                    }
                    .background(.regularMaterial, in: .rect(cornerRadius: 12))
                    .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(Theme.line.opacity(0.85)))
                    .shadow(color: .black.opacity(0.14), radius: 8, y: 3)
                }
            }
            .padding(.horizontal, 12)
            .padding(.bottom, isFullScreen ? 68 : (isCompactInline ? 104 : 68))
        }
    }

    private var statusPill: some View {
        HStack(spacing: 6) {
            Circle()
                .fill(controller.statusPhase == "live" ? Theme.green : controller.statusPhase == "bad" ? Theme.danger : Theme.warn)
                .frame(width: 7, height: 7)
            Text(isFullScreen ? world.fullTitle : (controller.statusPhase == "live" ? "Live" : "Connecting…"))
                .font(.caption.weight(.semibold))
                .foregroundStyle(Theme.ink)
        }
        .padding(.horizontal, 10)
        .frame(height: 30)
        .background(.regularMaterial, in: Capsule())
        .overlay(Capsule().strokeBorder(Theme.line.opacity(0.85)))
        .shadow(color: .black.opacity(0.1), radius: 4, y: 2)
    }

    private func hudButton(_ symbol: String, label: String, active: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol)
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(active ? Theme.accent : Theme.ink)
                .frame(width: 44, height: 44)
                .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }

    private var hudDivider: some View {
        Rectangle()
            .fill(Theme.line.opacity(0.75))
            .frame(width: 28, height: 1)
    }
}
