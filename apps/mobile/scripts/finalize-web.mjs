// Post-export finalization for the web build. Expo's static export ships no
// PWA manifest and no social meta tags, so this script rasterizes the brand
// shield (pine background, paper silhouette; the maskable entries shrink it
// into the safe zone) with no dependencies, writes manifest.json and icons,
// and patches index.html. Geometry and the PNG encoder live in
// scripts/brand-icon.mjs, shared with scripts/generate-icons.mjs for the
// native assets.
//
// Run after `expo export --platform web` (see the build:web script).

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PINE, renderIcon, toRGB, encodePNG, fitScale } from "./brand-icon.mjs";

const DIST = join(process.cwd(), "dist");

const THEME_COLOR = "#1F3D30";
const BG_COLOR = "#FAF7F2";
const DESCRIPTION =
  "Fenced builds a fence around your focus and your time: distraction blocking, tasks and calendar scheduling in one app.";

// --- artifacts ---------------------------------------------------------------

const icon192 = encodePNG(192, toRGB(renderIcon(192, { background: PINE })), 3);
const icon512 = encodePNG(512, toRGB(renderIcon(512, { background: PINE })), 3);
const appleTouch = encodePNG(180, toRGB(renderIcon(180, { background: PINE })), 3);
// Maskable icons get cropped to whatever shape the platform picks (circle,
// squircle, ...), so they shrink into the central 0.4-radius safe zone.
const maskScale = fitScale(0.4);
const mask192 = encodePNG(192, toRGB(renderIcon(192, { background: PINE, scale: maskScale })), 3);
const mask512 = encodePNG(512, toRGB(renderIcon(512, { background: PINE, scale: maskScale })), 3);
writeFileSync(join(DIST, "icon-192.png"), icon192);
writeFileSync(join(DIST, "icon-512.png"), icon512);
writeFileSync(join(DIST, "icon-192-maskable.png"), mask192);
writeFileSync(join(DIST, "icon-512-maskable.png"), mask512);
writeFileSync(join(DIST, "og-image.png"), icon512);
writeFileSync(join(DIST, "apple-touch-icon.png"), appleTouch);

const manifest = {
  name: "Fenced",
  short_name: "Fenced",
  description: DESCRIPTION,
  start_url: "/",
  scope: "/",
  display: "standalone",
  theme_color: THEME_COLOR,
  background_color: BG_COLOR,
  icons: [
    { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/icon-192-maskable.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
    { src: "/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
};
writeFileSync(join(DIST, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

const html = readFileSync(join(DIST, "index.html"), "utf8");
const head = [
  '    <link rel="manifest" href="/manifest.json" />',
  '    <link rel="icon" type="image/png" href="/icon-192.png" />',
  '    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />',
  `    <meta name="theme-color" content="${THEME_COLOR}" />`,
  '    <meta name="apple-mobile-web-app-capable" content="yes" />',
  '    <meta name="apple-mobile-web-app-status-bar-style" content="default" />',
  `    <meta name="description" content="${DESCRIPTION}" />`,
  '    <meta property="og:type" content="website" />',
  '    <meta property="og:title" content="Fenced" />',
  `    <meta property="og:description" content="${DESCRIPTION}" />`,
  '    <meta property="og:image" content="/og-image.png" />',
  '    <meta name="twitter:card" content="summary_large_image" />',
].join("\n");
const patched = html.replace("</head>", `${head}\n  </head>`);
if (patched === html) {
  throw new Error("index.html has no </head> to patch");
}
writeFileSync(join(DIST, "index.html"), patched);

console.log("web finalized: icons, manifest, meta");