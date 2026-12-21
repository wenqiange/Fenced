require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'FencedBlocking'
  s.version        = package['version']
  s.summary        = 'Native iOS FamilyControls / ManagedSettings / DeviceActivity module for Fenced'
  s.homepage       = 'https://github.com/wenqiange/Fenced'
  s.license        = 'MIT'
  s.author         = 'Fenced'
  s.platforms      = { :ios => '16.0' }
  s.swift_version  = '5.9'
  s.source         = { :git => '' }
  s.source_files   = '**/*.swift'
  s.frameworks     = 'FamilyControls', 'ManagedSettings', 'DeviceActivity', 'SwiftUI'

  s.dependency 'ExpoModulesCore'
end
