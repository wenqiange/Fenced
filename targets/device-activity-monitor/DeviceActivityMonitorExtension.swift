import DeviceActivity
import FamilyControls
import Foundation
import ManagedSettings

private let appGroupId = "group.com.fenced.app"
private let selectionStorageKey = "fenced.selection.v1"
private let activeFlagKey = "fenced.shieldActive.v1"

extension ManagedSettingsStore.Name {
  static let fenced = Self("com.fenced.app.activeFence")
}

/// Memory-light (<6MB) monitor extension that re-arms the ManagedSettings shield
/// when an emergency pass interval ends or a scheduled Fenced Hour begins.
class DeviceActivityMonitorExtension: DeviceActivityMonitor {
  private var defaults: UserDefaults? {
    UserDefaults(suiteName: appGroupId)
  }

  override func intervalDidStart(for activity: DeviceActivityName) {
    super.intervalDidStart(for: activity)
    if activity.rawValue == "com.fenced.app.fencedHour" {
      applyStoredShield()
    }
  }

  override func intervalDidEnd(for activity: DeviceActivityName) {
    super.intervalDidEnd(for: activity)
    if activity.rawValue == "com.fenced.app.emergencyPassRearm" {
      if defaults?.bool(forKey: activeFlagKey) == true {
        applyStoredShield()
      }
    } else if activity.rawValue == "com.fenced.app.fencedHour" {
      ManagedSettingsStore(named: .fenced).clearAllSettings()
    }
  }

  private func applyStoredShield() {
    guard let data = defaults?.data(forKey: selectionStorageKey),
          let selection = try? PropertyListDecoder().decode(FamilyActivitySelection.self, from: data)
    else { return }
    let store = ManagedSettingsStore(named: .fenced)
    store.shield.applications = selection.applicationTokens.isEmpty ? nil : selection.applicationTokens
    store.shield.applicationCategories = selection.categoryTokens.isEmpty
      ? nil
      : .specific(selection.categoryTokens)
  }
}
