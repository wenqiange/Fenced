// Post-export finalization for the web build. Expo's static export ships no
// PWA manifest, no social meta tags, and the repo's icon assets are 1x1
// placeholders, so this script rasterizes the brand shield (pine background,
// paper silhouette, inside the maskable safe zone) with no dependencies,
// writes manifest.json and icons, and patches index.html.
//
// Run after `expo export --platform web` (see the build:web script).

import { deflateSync } from "node:zlib";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DIST = join(process.cwd(), "dist");

const PINE = [0x1f, 0x3d, 0x30]; // #1F3D30 — brand pine
const PAPER = [0xfa, 0xf7, 0xf2]; // #FAF7F2 — paper silhouette
const THEME_COLOR = "#1F3D30";
const BG_COLOR = "#FAF7F2";
const DESCRIPTION =
  "Fenced builds a fence around your focus and your time: distraction blocking, tasks and calendar scheduling in one app.";

// --- shield geometry -------------------------------------------------------

function quadBezier(p0, p1, p2, t) {
  const u = 1 - t;
  return [
    u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
    u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
  ];
}

/** Shield outline in normalized 0..1 space, inside the 0.1..0.9 maskable safe zone. */
function shieldPolygon() {
  const samples = 16;
  const topY = 0.16;
  const bottomY = 0.88;
  const midX = 0.16;
  const maxRight = 0.84;
  const ctrlY = 0.5;
  const poly = [];
  // Top edge, left to right.
  poly.push([midX, topY]);
  poly.push([maxRight, topY]);
  // Right side: top-right corner down to the bottom point.
  for (let i = 1; i <= samples; i++) {
    poly.push(quadBezier([maxRight, topY], [maxRight, ctrlY], [0.5, bottomY], i / samples));
  }
  // Left side: bottom point back up to the top-left corner.
  for (let i = 1; i < samples; i++) {
    poly.push(quadBezier([0.5, bottomY], [midX, ctrlY], [midX, topY], i / samples));
  }
  return poly;
}

function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/** Shield pixels at `size`, pine background blended toward paper by coverage. */
function renderShield(size) {
  const poly = shieldPolygon();
  const px = Buffer.alloc(size * size * 3);
  const SS = 2; // 2x2 supersampling for smooth edges
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let cov = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const fx = (x + (sx + 0.5) / SS) / size;
          const fy = (y + (sy + 0.5) / SS) / size;
          if (pointInPolygon(fx, fy, poly)) cov++;
        }
      }
      const c = cov / (SS * SS);
      const i = (y * size + x) * 3;
      px[i] = Math.round(PINE[0] + (PAPER[0] - PINE[0]) * c);
      px[i + 1] = Math.round(PINE[1] + (PAPER[1] - PINE[1]) * c);
      px[i + 2] = Math.round(PINE[2] + (PAPER[2] - PINE[2]) * c);
    }
  }
  return px;
}

// --- minimal PNG encoder (RGB, filter 0) -----------------------------------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePNG(size, rgb) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: truecolor RGB
  const stride = 1 + size * 3;
  const raw = Buffer.alloc(size * stride);
  for (let y = 0; y < size; y++) {
    rgb.copy(raw, y * stride + 1, y * size * 3, (y + 1) * size * 3);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// --- artifacts ---------------------------------------------------------------

const icon192 = encodePNG(192, renderShield(192));
const icon512 = encodePNG(512, renderShield(512));
writeFileSync(join(DIST, "icon-192.png"), icon192);
writeFileSync(join(DIST, "icon-512.png"), icon512);
writeFileSync(join(DIST, "og-image.png"), icon512);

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
    { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
};
writeFileSync(join(DIST, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

const html = readFileSync(join(DIST, "index.html"), "utf8");
const head = [
  '    <link rel="manifest" href="/manifest.json" />',
  '    <link rel="icon" type="image/png" href="/icon-192.png" />',
  '    <link rel="apple-touch-icon" href="/icon-192.png" />',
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