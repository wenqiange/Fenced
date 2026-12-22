import DeviceActivity
import FamilyControls
import Foundation
import ManagedSettings

// Mirrors FencedBlockingModule.swift: extensions cannot link that pod.
private let appGroupId = "group.com.fenced.app"
private let selectionStorageKey = "fenced.selection.v1"
private let activeFlagKey = "fenced.shieldActive.v1"
private let windowsKey = "fenced.windows.v1"
private let pausedUntilKey = "fenced.pausedUntil.v1"
private let boundaryPrefix = "com.fenced.app.boundary."

extension ManagedSettingsStore.Name {
  static let fenced = Self("com.fenced.app.activeFence")
}

/// Memory-light (<6MB) monitor extension that raises or lowers the shield when
/// a focus block starts or ends, or an emergency pass runs out, even if the
/// app is suspended or was closed.
class DeviceActivityMonitorExtension: DeviceActivityMonitor {
  override func intervalDidEnd(for activity: DeviceActivityName) {
    super.intervalDidEnd(for: activity)
    if activity.rawValue.hasPrefix(boundaryPrefix) { reconcile() }
  }

  private func reconcile() {
    let defaults = UserDefaults(suiteName: appGroupId)
    let store = ManagedSettingsStore(named: .fenced)
    // The callback can land a moment before the exact boundary.
    let now = Date().timeIntervalSince1970 * 1000 + 5000
    let windows = defaults?.array(forKey: windowsKey) as? [Double] ?? []
    let inFocus = stride(from: 0, to: windows.count - 1, by: 2)
      .contains { now >= windows[$0] && now < windows[$0 + 1] }
    guard defaults?.bool(forKey: activeFlagKey) == true,
          inFocus,
          now >= (defaults?.double(forKey: pausedUntilKey) ?? 0),
          let data = defaults?.data(forKey: selectionStorageKey),
          let selection = try? PropertyListDecoder().decode(FamilyActivitySelection.self, from: data)
    else {
      store.clearAllSettings()
      return
    }
    store.shield.applications = selection.applicationTokens
    store.shield.applicationCategories = .specific(selection.categoryTokens)
    store.shield.webDomains = selection.webDomainTokens
  }
}
