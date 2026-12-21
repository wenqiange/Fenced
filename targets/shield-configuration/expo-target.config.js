/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: "shield-configuration",
  name: "FencedShieldConfiguration",
  bundleIdentifier: ".ShieldConfiguration",
  deploymentTarget: "16.0",
  entitlements: {
    "com.apple.developer.family-controls": true,
    "com.apple.security.application-groups": ["group.com.fenced.app"],
  },
});
