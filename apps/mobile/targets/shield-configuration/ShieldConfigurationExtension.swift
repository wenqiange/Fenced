import Foundation
import ManagedSettings
import ManagedSettingsUI
import UIKit

private let appGroupId = "group.com.fenced.app"
private let shieldMessageKey = "fenced.shieldMessage.v1"

/// Subtitle and button in the languages the app speaks.
private let strings: (paused: String, back: String) = {
  switch Locale.preferredLanguages.first?.prefix(2) {
  case "es": return ("En pausa durante tu sesión de foco.", "Volver a concentrarme")
  case "ca": return ("En pausa durant la teva sessió de concentració.", "Tornar a concentrar-me")
  default: return ("Paused during your focus session.", "Return to focus")
  }
}()

/// Customises the native iOS Screen Time shield with Fenced's calm pine palette
/// and the user's optional custom shield message stored in the shared App Group.
class ShieldConfigurationExtension: ShieldConfigurationDataSource {
  private func buildConfig() -> ShieldConfiguration {
    let custom = UserDefaults(suiteName: appGroupId)?
      .string(forKey: shieldMessageKey)?
      .trimmingCharacters(in: .whitespacesAndNewlines)

    let subtitleText = (custom?.isEmpty == false)
      ? "“\(custom!)”"
      : strings.paused

    let pine = UIColor(red: 0.122, green: 0.239, blue: 0.188, alpha: 1.0) // #1F3D30
    let paper = UIColor(red: 0.980, green: 0.969, blue: 0.949, alpha: 1.0) // #FAF7F2

    return ShieldConfiguration(
      backgroundBlurStyle: .systemUltraThinMaterialDark,
      backgroundColor: pine,
      title: ShieldConfiguration.Label(text: "Fenced", color: paper),
      subtitle: ShieldConfiguration.Label(text: subtitleText, color: paper.withAlphaComponent(0.85)),
      primaryButtonLabel: ShieldConfiguration.Label(text: strings.back, color: pine),
      primaryButtonBackgroundColor: paper
    )
  }

  override func configuration(shielding application: Application) -> ShieldConfiguration {
    buildConfig()
  }

  override func configuration(shielding application: Application, in category: ActivityCategory) -> ShieldConfiguration {
    buildConfig()
  }

  override func configuration(shielding webDomain: WebDomain) -> ShieldConfiguration {
    buildConfig()
  }

  override func configuration(shielding webDomain: WebDomain, in category: ActivityCategory) -> ShieldConfiguration {
    buildConfig()
  }
}
