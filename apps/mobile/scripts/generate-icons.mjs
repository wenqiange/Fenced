// Regenerates the native icon assets from the brand shield. Run from apps/mobile:
//   npm run icons
//
// - icon.png:          app icon (expo.icon) — opaque pine canvas, full shield.
// - adaptive-icon.png: Android adaptive foreground — transparent canvas, shield
//                     shrunk into the central safe zone the launchers crop to.
// - splash-icon.png:   transparent shield, for a future expo-splash-screen setup.
// - favicon.png:       small opaque favicon, same look as the web icons.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { PINE, renderIcon, toRGB, encodePNG } from "./brand-icon.mjs";

const ASSETS = join(process.cwd(), "assets");

// The shield footprint is 0.72 tall in normalized space; Android launchers
// safely show roughly the central 0.66 of an adaptive icon canvas.
const ADAPTIVE_SCALE = 0.66 / 0.72;

const icon = encodePNG(1024, renderIcon(1024, { background: PINE }), 4);
const adaptive = encodePNG(1024, renderIcon(1024, { scale: ADAPTIVE_SCALE }), 4);
const splash = encodePNG(1024, renderIcon(1024), 4);
const favicon = encodePNG(64, toRGB(renderIcon(64, { background: PINE })), 3);

writeFileSync(join(ASSETS, "icon.png"), icon);
writeFileSync(join(ASSETS, "adaptive-icon.png"), adaptive);
writeFileSync(join(ASSETS, "splash-icon.png"), splash);
writeFileSync(join(ASSETS, "favicon.png"), favicon);

console.log("icons generated: icon, adaptive-icon, splash-icon, favicon");