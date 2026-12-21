// Shared brand-shield geometry and dependency-free PNG encoder for the icon
// generation scripts. The shield is a quadratic-bezier polygon rasterized with
// 2x2 supersampling and written as a plain PNG (filter 0, deflate level 9),
// so no image library is needed anywhere in the build.

import { deflateSync } from "node:zlib";

export const PINE = [0x1f, 0x3d, 0x30]; // #1F3D30 — brand pine
export const PAPER = [0xfa, 0xf7, 0xf2]; // #FAF7F2 — paper silhouette

// --- shield geometry -------------------------------------------------------

function quadBezier(p0, p1, p2, t) {
  const u = 1 - t;
  return [
    u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
    u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
  ];
}

/** Shield outline in normalized 0..1 space (spans roughly 0.16..0.88). Masked
 * consumers — Android adaptive icons and web maskable icons — shrink it with
 * fitScale(), because launchers crop to shapes narrower than that footprint. */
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

/** Shield polygon shrunk by `scale` around the canvas center (1 = full footprint). */
function scaledShieldPolygon(scale) {
  return shieldPolygon().map(([x, y]) => [0.5 + (x - 0.5) * scale, 0.5 + (y - 0.5) * scale]);
}

/** Farthest shield vertex from the canvas center, as a fraction of the canvas. */
function maxVertexRadius() {
  let max = 0;
  for (const [x, y] of shieldPolygon()) max = Math.max(max, Math.hypot(x - 0.5, y - 0.5));
  return max;
}

/**
 * Scale factor that fits the whole shield inside a circular safe zone of
 * `radius` (fraction of the canvas), e.g. fitScale(0.30) for Android adaptive
 * icons (central 66dp circle on a 108dp canvas) or fitScale(0.4) for web
 * maskable icons.
 */
export function fitScale(radius) {
  return radius / maxVertexRadius();
}

/** Per-pixel shield coverage (0..1); small icons supersample 4x4 for smooth edges. */
function shieldCoverage(size, scale) {
  const poly = scaledShieldPolygon(scale);
  const cov = new Float64Array(size * size);
  const SS = size <= 256 ? 4 : 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let inside = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const fx = (x + (sx + 0.5) / SS) / size;
          const fy = (y + (sy + 0.5) / SS) / size;
          if (pointInPolygon(fx, fy, poly)) inside++;
        }
      }
      cov[y * size + x] = inside / (SS * SS);
    }
  }
  return cov;
}

// --- rendering ---------------------------------------------------------------

/**
 * RGBA icon pixels. With `background`, the canvas is opaque and blends toward
 * paper by shield coverage; without it, the canvas is transparent and the
 * shield carries the coverage in its alpha channel.
 */
export function renderIcon(size, { background = null, scale = 1 } = {}) {
  const cov = shieldCoverage(size, scale);
  const px = Buffer.alloc(size * size * 4);
  for (let i = 0; i < cov.length; i++) {
    const c = cov[i];
    const o = i * 4;
    if (background) {
      px[o] = Math.round(background[0] + (PAPER[0] - background[0]) * c);
      px[o + 1] = Math.round(background[1] + (PAPER[1] - background[1]) * c);
      px[o + 2] = Math.round(background[2] + (PAPER[2] - background[2]) * c);
      px[o + 3] = 255;
    } else {
      px[o] = PAPER[0];
      px[o + 1] = PAPER[1];
      px[o + 2] = PAPER[2];
      px[o + 3] = Math.round(c * 255);
    }
  }
  return px;
}

/** RGB view of an opaque renderIcon buffer (keeps web icons on color type 2). */
export function toRGB(rgba) {
  const count = rgba.length / 4;
  const rgb = Buffer.alloc(count * 3);
  for (let i = 0; i < count; i++) rgba.copy(rgb, i * 3, i * 4, i * 4 + 3);
  return rgb;
}

// --- minimal PNG encoder (filter 0) ------------------------------------------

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

/** PNG with `channels` bytes per pixel (3 = RGB, 4 = RGBA), 8-bit, no filters. */
export function encodePNG(size, pixels, channels) {
  if (channels !== 3 && channels !== 4) throw new Error(`encodePNG: channels must be 3 or 4, got ${channels}`);
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = channels === 4 ? 6 : 2; // color type: truecolor RGB / RGBA
  const stride = 1 + size * channels;
  const raw = Buffer.alloc(size * stride);
  for (let y = 0; y < size; y++) {
    pixels.copy(raw, y * stride + 1, y * size * channels, (y + 1) * size * channels);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}