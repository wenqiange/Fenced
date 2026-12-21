// Regenerates the native icon assets from the brand shield. Run from apps/mobile:
//   npm run icons
//
// - icon.png:          app icon (expo.icon) — opaque pine canvas, full shield.
//                     RGB, no alpha channel: App Store icon validation rejects
//                     marketing icons that carry one.
// - adaptive-icon.png: Android adaptive foreground — transparent canvas, shield
//                     shrunk to the circular safe zone (central 66dp of the
//                     108dp canvas), because launchers crop to circles and
//                     rounded shapes that cut the shield's corners otherwise.
// - splash-icon.png:   opaque pine canvas, so the shield stays visible whatever
//                     backgroundColor a future expo-splash-screen setup uses.
// - favicon.png:       small opaque favicon, same look as the web icons.

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { PINE, renderIcon, toRGB, encodePNG, fitScale } from "./brand-icon.mjs";

const ASSETS = join(fileURLToPath(new URL("../assets", import.meta.url)));

// Android's adaptive-icon safe zone is a 66dp circle on a 108dp canvas; 0.30
// of the canvas leaves a small margin inside that radius.
const ADAPTIVE_SAFE_RADIUS = 0.30;

const icon = encodePNG(1024, toRGB(renderIcon(1024, { background: PINE })), 3);
const adaptive = encodePNG(1024, renderIcon(1024, { scale: fitScale(ADAPTIVE_SAFE_RADIUS) }), 4);
const splash = encodePNG(1024, renderIcon(1024, { background: PINE }), 4);
const favicon = encodePNG(64, toRGB(renderIcon(64, { background: PINE })), 3);

writeFileSync(join(ASSETS, "icon.png"), icon);
writeFileSync(join(ASSETS, "adaptive-icon.png"), adaptive);
writeFileSync(join(ASSETS, "splash-icon.png"), splash);
writeFileSync(join(ASSETS, "favicon.png"), favicon);

console.log("icons generated: icon, adaptive-icon, splash-icon, favicon");