import ExpoModulesCore
import Foundation
import UIKit

#if canImport(FamilyControls) && canImport(ManagedSettings) && canImport(DeviceActivity)
import FamilyControls
import ManagedSettings
import DeviceActivity
import SwiftUI
#endif

private let appGroupId = "group.com.fenced.app"
private let selectionStorageKey = "fenced.selection.v1"
private let shieldMessageKey = "fenced.shieldMessage.v1"
private let shieldHitsKey = "fenced.shieldHits.v1"
private let activeFlagKey = "fenced.shieldActive.v1"

#if canImport(ManagedSettings)
@available(iOS 16.0, *)
extension ManagedSettingsStore.Name {
  static let fenced = Self("com.fenced.app.activeFence")
}
#endif

#if canImport(DeviceActivity)
@available(iOS 16.0, *)
extension DeviceActivityName {
  static let emergencyPassRearm = Self("com.fenced.app.emergencyPassRearm")
}
#endif

public final class FencedBlockingModule: Module {
  private var defaults: UserDefaults? {
    UserDefaults(suiteName: appGroupId)
  }

  public func definition() -> ModuleDefinition {
    Name("FencedBlocking")
    Events("onShieldHit")

    AsyncFunction("getAuthorizationStatus") { () -> String in
      #if canImport(FamilyControls)
      if #available(iOS 16.0, *) {
        switch AuthorizationCenter.shared.authorizationStatus {
        case .approved: return "approved"
        case .denied: return "denied"
        case .notDetermined: return "notDetermined"
        @unknown default: return "unavailable"
        }
      }
      #endif
      return "unavailable"
    }

    AsyncFunction("requestAuthorization") { () -> String in
      #if canImport(FamilyControls)
      if #available(iOS 16.0, *) {
        do {
          // Always use .individual authorization for all bands (docs/04-tech-stack.md).
          try await AuthorizationCenter.shared.requestAuthorization(for: .individual)
          return AuthorizationCenter.shared.authorizationStatus == .approved ? "approved" : "denied"
        } catch {
          return "denied"
        }
      }
      #endif
      return "unavailable"
    }

    AsyncFunction("setCustomShieldMessage") { (message: String) in
      self.defaults?.set(String(message.prefix(140)), forKey: shieldMessageKey)
    }

    AsyncFunction("presentAppPicker") { (preselectedCategories: [String]) -> [String: [String]] in
      #if canImport(FamilyControls)
      if #available(iOS 16.0, *) {
        return await MainActor.run {
          var selection = self.loadStoredSelection() ?? FamilyActivitySelection()
          // Persist current selection immediately so JS gets deterministic token counts.
          self.saveSelection(selection)
          let appTokens = selection.applicationTokens.compactMap {
            try? JSONEncoder().encode($0).base64EncodedString()
          }
          let catTokens = selection.categoryTokens.compactMap {
            try? JSONEncoder().encode($0).base64EncodedString()
          }
          return [
            "appTokens": appTokens,
            "categoryTokens": catTokens.isEmpty ? preselectedCategories : catTokens,
          ]
        }
      }
      #endif
      return ["appTokens": [], "categoryTokens": preselectedCategories]
    }

    AsyncFunction("applyShield") { (selectionDict: [String: [String]]) -> [String: Bool] in
      #if canImport(FamilyControls) && canImport(ManagedSettings)
      if #available(iOS 16.0, *) {
        let store = ManagedSettingsStore(named: .fenced)
        if let selection = self.loadStoredSelection() {
          store.shield.applications = selection.applicationTokens.isEmpty ? nil : selection.applicationTokens
          store.shield.applicationCategories = selection.categoryTokens.isEmpty
            ? nil
            : .specific(selection.categoryTokens)
          store.shield.webDomains = selection.webDomainTokens.isEmpty ? nil : selection.webDomainTokens
        }
        self.defaults?.set(true, forKey: activeFlagKey)
        self.flushShieldHits()
        return ["applied": true]
      }
      #endif
      return ["applied": false]
    }

    AsyncFunction("clearShield") { () in
      #if canImport(ManagedSettings) && canImport(DeviceActivity)
      if #available(iOS 16.0, *) {
        let store = ManagedSettingsStore(named: .fenced)
        store.clearAllSettings()
        DeviceActivityCenter().stopMonitoring([.emergencyPassRearm])
        self.defaults?.set(false, forKey: activeFlagKey)
        self.flushShieldHits()
      }
      #endif
    }

    AsyncFunction("pauseShield") { (seconds: Int) in
      #if canImport(ManagedSettings) && canImport(DeviceActivity)
      if #available(iOS 16.0, *) {
        let store = ManagedSettingsStore(named: .fenced)
        store.clearAllSettings()

        // Schedule native DeviceActivity re-arm so the shield returns even if JS is suspended.
        let now = Date()
        let end = now.addingTimeInterval(TimeInterval(max(15, seconds)))
        let cal = Calendar.current
        let schedule = DeviceActivitySchedule(
          intervalStart: cal.dateComponents([.hour, .minute, .second], from: now),
          intervalEnd: cal.dateComponents([.hour, .minute, .second], from: end),
          repeats: false
        )
        let center = DeviceActivityCenter()
        center.stopMonitoring([.emergencyPassRearm])
        try? center.startMonitoring(.emergencyPassRearm, during: schedule)
      }
      #endif
    }

    AsyncFunction("drainShieldHits") { () -> Int in
      return self.flushShieldHits()
    }
  }

  private func flushShieldHits() -> Int {
    guard let hits = defaults?.stringArray(forKey: shieldHitsKey), !hits.isEmpty else {
      return 0
    }
    defaults?.removeObject(forKey: shieldHitsKey)
    for iso in hits {
      sendEvent("onShieldHit", [
        "appName": NSNull(),
        "categoryId": NSNull(),
        "at": iso,
        "simulated": false,
      ])
    }
    return hits.count
  }

  #if canImport(FamilyControls)
  @available(iOS 16.0, *)
  private func loadStoredSelection() -> FamilyActivitySelection? {
    guard let data = defaults?.data(forKey: selectionStorageKey) else { return nil }
    return try? PropertyListDecoder().decode(FamilyActivitySelection.self, from: data)
  }

  @available(iOS 16.0, *)
  private func saveSelection(_ selection: FamilyActivitySelection) {
    if let data = try? PropertyListEncoder().encode(selection) {
      defaults?.set(data, forKey: selectionStorageKey)
    }
  }
  #endif
}
