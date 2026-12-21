import Foundation
import ManagedSettings

private let appGroupId = "group.com.fenced.app"
private let shieldHitsKey = "fenced.shieldHits.v1"

/// Handles shield button taps and logs each shield hit timestamp into the shared
/// App Group (unlike DeviceActivityReport, ShieldAction is permitted to write).
class ShieldActionExtension: ShieldActionDelegate {
  private func recordHit() {
    guard let defaults = UserDefaults(suiteName: appGroupId) else { return }
    var hits = defaults.stringArray(forKey: shieldHitsKey) ?? []
    hits.append(ISO8601DateFormatter().string(from: Date()))
    // Cap buffered hits to stay well inside extension memory limits.
    if hits.count > 200 { hits = Array(hits.suffix(200)) }
    defaults.set(hits, forKey: shieldHitsKey)
  }

  override func handle(
    action: ShieldAction,
    for application: ApplicationToken,
    completionHandler: @escaping (ShieldActionResponse) -> Void
  ) {
    recordHit()
    completionHandler(.close)
  }

  override func handle(
    action: ShieldAction,
    for webDomain: WebDomainToken,
    completionHandler: @escaping (ShieldActionResponse) -> Void
  ) {
    recordHit()
    completionHandler(.close)
  }

  override func handle(
    action: ShieldAction,
    for category: ActivityCategoryToken,
    completionHandler: @escaping (ShieldActionResponse) -> Void
  ) {
    recordHit()
    completionHandler(.close)
  }
}
