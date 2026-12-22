import DeviceActivity
import ExpoModulesCore
import FamilyControls
import Foundation
import ManagedSettings
import SwiftUI
import UIKit

// The storage keys, `boundaryPrefix` and `reconcile` are mirrored in
// apps/mobile/targets: extensions cannot link this pod.
private let appGroupId = "group.com.fenced.app"
private let selectionStorageKey = "fenced.selection.v1"
private let shieldMessageKey = "fenced.shieldMessage.v1"
private let shieldHitsKey = "fenced.shieldHits.v1"
private let activeFlagKey = "fenced.shieldActive.v1"
private let windowsKey = "fenced.windows.v1"
private let pausedUntilKey = "fenced.pausedUntil.v1"
private let boundaryPrefix = "com.fenced.app.boundary."

/// iOS allows 20 monitored activities per app; one is kept for the emergency pass.
private let maxBoundaries = 18
/// iOS rejects monitoring intervals shorter than 15 minutes, so every boundary
/// is the *end* of an interval that started long enough before it.
private let intervalLength: TimeInterval = 16 * 60

extension ManagedSettingsStore.Name {
  static let fenced = Self("com.fenced.app.activeFence")
}

public final class FencedBlockingModule: Module {
  private var defaults: UserDefaults? {
    UserDefaults(suiteName: appGroupId)
  }

  public func definition() -> ModuleDefinition {
    Name("FencedBlocking")
    Events("onShieldHit")

    AsyncFunction("getAuthorizationStatus") { () -> String in
      self.authorizationStatus()
    }

    AsyncFunction("requestAuthorization") { () async -> String in
      // Always use .individual authorization for all bands (docs/04-tech-stack.md).
      do {
        try await AuthorizationCenter.shared.requestAuthorization(for: .individual)
      } catch {
        return "denied"
      }
      return self.authorizationStatus()
    }

    AsyncFunction("setCustomShieldMessage") { (message: String) in
      self.defaults?.set(String(message.prefix(140)), forKey: shieldMessageKey)
    }

    // Apple's picker is the only way to choose apps, and its tokens are opaque:
    // they come back as strings that only `applyShield` can read again.
    AsyncFunction("presentAppPicker") { (categories: [String], selected: [String], promise: Promise) in
      guard let presenter = self.appContext?.utilities?.currentViewController() else {
        promise.resolve(["appTokens": selected, "categoryTokens": categories])
        return
      }
      let picker = FencePickerView(selection: decodeSelection(selected)) { selection in
        presenter.dismiss(animated: true) {
          promise.resolve(["appTokens": encodeSelection(selection), "categoryTokens": categories])
        }
      }
      let host = UIHostingController(rootView: picker)
      // Swiping it away would leave the promise unanswered.
      host.isModalInPresentation = true
      presenter.present(host, animated: true)
    }.runOnQueue(.main)

    AsyncFunction("applyShield") { (selectionDict: [String: [String]], windows: [Double]) -> [String: Bool] in
      let selection = decodeSelection(selectionDict["appTokens"] ?? [])
      let isEmpty = selection.applicationTokens.isEmpty
        && selection.categoryTokens.isEmpty
        && selection.webDomainTokens.isEmpty
      guard !isEmpty, !windows.isEmpty, self.authorizationStatus() == "approved",
            let data = try? PropertyListEncoder().encode(selection)
      else {
        self.clear()
        return ["applied": false]
      }

      self.defaults?.set(data, forKey: selectionStorageKey)
      self.defaults?.set(windows, forKey: windowsKey)
      self.defaults?.removeObject(forKey: pausedUntilKey)
      self.defaults?.set(true, forKey: activeFlagKey)
      self.reconcile()

      // iOS suspends the app, so the system has to raise and lower the shield.
      let center = DeviceActivityCenter()
      center.stopMonitoring(self.boundaryActivities(center))
      let now = Date().timeIntervalSince1970 * 1000
      var boundaries = Array(windows.enumerated().filter { $0.element > now }.prefix(maxBoundaries))
      // Even positions are starts: one without its end would never be lowered.
      if let last = boundaries.last, last.offset % 2 == 0 { boundaries.removeLast() }
      for (index, boundary) in boundaries {
        self.monitor(center, name: String(index), at: Date(timeIntervalSince1970: boundary / 1000))
      }
      self.flushShieldHits()
      return ["applied": true]
    }

    AsyncFunction("clearShield") { () in
      self.clear()
      self.flushShieldHits()
    }

    AsyncFunction("pauseShield") { (seconds: Int) in
      let end = Date().addingTimeInterval(TimeInterval(max(15, seconds)))
      self.defaults?.set(end.timeIntervalSince1970 * 1000, forKey: pausedUntilKey)
      self.reconcile()
      self.monitor(DeviceActivityCenter(), name: "pause", at: end)
    }

    AsyncFunction("drainShieldHits") { () -> Int in
      self.flushShieldHits()
    }
  }

  private func authorizationStatus() -> String {
    switch AuthorizationCenter.shared.authorizationStatus {
    case .notDetermined: return "notDetermined"
    case .denied: return "denied"
    // Newer iOS versions add further approved states.
    default: return "approved"
    }
  }

  private func boundaryActivities(_ center: DeviceActivityCenter) -> [DeviceActivityName] {
    center.activities.filter { $0.rawValue.hasPrefix(boundaryPrefix) }
  }

  private func clear() {
    ManagedSettingsStore(named: .fenced).clearAllSettings()
    let center = DeviceActivityCenter()
    center.stopMonitoring(boundaryActivities(center))
    defaults?.set(false, forKey: activeFlagKey)
  }

  private func monitor(_ center: DeviceActivityCenter, name: String, at end: Date) {
    let parts: Set<Calendar.Component> = [.year, .month, .day, .hour, .minute, .second]
    let schedule = DeviceActivitySchedule(
      intervalStart: Calendar.current.dateComponents(parts, from: end.addingTimeInterval(-intervalLength)),
      intervalEnd: Calendar.current.dateComponents(parts, from: end),
      repeats: false
    )
    let activity = DeviceActivityName(boundaryPrefix + name)
    center.stopMonitoring([activity])
    do {
      try center.startMonitoring(activity, during: schedule)
    } catch {
      NSLog("[FencedBlocking] could not monitor boundary \(name): \(error)")
    }
  }

  /// Makes the system shield match the stored session at this instant.
  private func reconcile() {
    let store = ManagedSettingsStore(named: .fenced)
    let now = Date().timeIntervalSince1970 * 1000
    let windows = defaults?.array(forKey: windowsKey) as? [Double] ?? []
    let inFocus = stride(from: 0, to: windows.count - 1, by: 2)
      .contains { now >= windows[$0] - 1000 && now < windows[$0 + 1] }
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

  @discardableResult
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
}

// MARK: - Selection as strings

private func encodeTokens<T: Encodable>(_ tokens: Set<T>, _ kind: String) -> [String] {
  tokens.compactMap { try? JSONEncoder().encode($0) }.map { "ios.\(kind):\($0.base64EncodedString())" }
}

private func decodeTokens<T: Decodable & Hashable>(_ strings: [String], _ kind: String) -> Set<T> {
  let prefix = "ios.\(kind):"
  return Set(strings.filter { $0.hasPrefix(prefix) }.compactMap { string in
    Data(base64Encoded: String(string.dropFirst(prefix.count)))
      .flatMap { try? JSONDecoder().decode(T.self, from: $0) }
  })
}

private func encodeSelection(_ selection: FamilyActivitySelection) -> [String] {
  encodeTokens(selection.applicationTokens, "app")
    + encodeTokens(selection.categoryTokens, "category")
    + encodeTokens(selection.webDomainTokens, "web")
}

private func decodeSelection(_ strings: [String]) -> FamilyActivitySelection {
  var selection = FamilyActivitySelection()
  selection.applicationTokens = decodeTokens(strings, "app")
  selection.categoryTokens = decodeTokens(strings, "category")
  selection.webDomainTokens = decodeTokens(strings, "web")
  return selection
}

// MARK: - Picker

private struct FencePickerView: View {
  @State var selection: FamilyActivitySelection
  let onDone: (FamilyActivitySelection) -> Void

  var body: some View {
    NavigationView {
      FamilyActivityPicker(selection: $selection)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
          ToolbarItem(placement: .confirmationAction) {
            Button("OK") { onDone(selection) }
          }
        }
    }
    .navigationViewStyle(.stack)
  }
}
