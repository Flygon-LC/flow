import SwiftUI
import UIKit

@main
struct FlowApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @Environment(\.scenePhase) private var scenePhase
    @State private var model = AppModel()

    init() {
        Self.configureTabBarAppearance()
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
                .preferredColorScheme(model.appearance.colorScheme)
                .tint(Theme.tabSelected)
                .onOpenURL { url in if let route = AppRoute(url: url) { model.route = route } }
                .task {
                    PushManager.shared.onRoute = { route in model.route = route }
                    await PushManager.shared.refreshRegistration()
                }
        }
        .onChange(of: scenePhase) { if scenePhase == .background { BackgroundRefresh.schedule() } }
    }

    // Clear selected vs unselected tab tint in both Light and Flygon Night modes.
    private static func configureTabBarAppearance() {
        let selected = UIColor { $0.userInterfaceStyle == .dark ? UIColor(rgb: 0x9fd9a3) : UIColor(rgb: 0x286a34) }
        let unselected = UIColor { $0.userInterfaceStyle == .dark ? UIColor(rgb: 0x7e8790) : UIColor(rgb: 0x7c8884) }

        let appearance = UITabBarAppearance()
        appearance.configureWithDefaultBackground()
        for layout in [appearance.stackedLayoutAppearance, appearance.inlineLayoutAppearance, appearance.compactInlineLayoutAppearance] {
            layout.selected.iconColor = selected
            layout.selected.titleTextAttributes = [.foregroundColor: selected]
            layout.normal.iconColor = unselected
            layout.normal.titleTextAttributes = [.foregroundColor: unselected]
        }
        UITabBar.appearance().standardAppearance = appearance
        UITabBar.appearance().scrollEdgeAppearance = appearance
        UITabBar.appearance().unselectedItemTintColor = unselected
        UITabBar.appearance().tintColor = selected
    }
}
