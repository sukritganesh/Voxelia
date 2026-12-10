// Offline color sampler for build-airport-views.mjs. The image contains only
// land-cover swatches plus confidence. Shade and confidence mix at 8 m spacing.
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { AIRPORT_MAP } from '../src/tahoe-terrain.js';

const cell = 8;

function axisWeights(size, stride) {
  const count = size / cell;
  return Array.from({ length: size }, (_, i) => {
    const center = (i + 0.5) / cell - 0.5;
    const index = Math.floor(center);
    return {
      low: Math.max(0, index) * stride,
      high: Math.min(count - 1, index + 1) * stride,
      t: center - index,
    };
  });
}

export async function loadAirportCover() {
  const { minX, minZ, width, height } = AIRPORT_MAP;
  const gridWidth = width / cell, gridHeight = height / cell;
  const file = new URL('./data/airport-cover.pam.gz', import.meta.url);
  const image = gunzipSync(await readFile(file));
  const header = `P7\nWIDTH ${gridWidth}\nHEIGHT ${gridHeight}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n`;
  if (!image.subarray(0, header.length).equals(Buffer.from(header)) ||
      image.length !== header.length + gridWidth * gridHeight * 4) {
    throw new Error('Airport land-cover dimensions do not match the airport map');
  }
  const pixels = Float32Array.from(image.subarray(header.length));
  for (let i = 0; i < pixels.length; i += 4) {
    const fraction = pixels[i + 3] / 255;
    for (let channel = 0; channel < 3; channel++) pixels[i + channel] *= fraction;
  }
  const horizontal = axisWeights(width, 4);
  const vertical = axisWeights(height, gridWidth * 4);
  // The near mesh uses grass blocks. Keep mown land close to that palette.
  const meadow = Uint32Array.from({ length: 256 }, (_, green) => {
    const t = Math.max(0, Math.min(1, (green - 116) / 43));
    const r = Math.round(116 + 25 * t), g = Math.round(144 + 9 * t), b = Math.round(78 + 15 * t);
    return (r * 65536 + g * 256 + b) * 256 + 255;
  });
  return (x, z, mown = false) => {
    const col = horizontal[Math.floor(x) - minX], row = vertical[Math.floor(z) - minZ];
    if (!col || !row) return 0;
    const tl = row.low + col.low, bl = row.high + col.low;
    const tr = row.low + col.high, br = row.high + col.high;
    const wtl = (1 - col.t) * (1 - row.t), wbl = (1 - col.t) * row.t;
    const wtr = col.t * (1 - row.t), wbr = col.t * row.t;
    const mix = channel => pixels[tl + channel] * wtl + pixels[bl + channel] * wbl +
      pixels[tr + channel] * wtr + pixels[br + channel] * wbr;
    const alpha = mix(3);
    if (mown) return meadow[Math.round(mix(1) + 138 * (1 - alpha / 255))];
    if (alpha < 0.5) return 0;
    const scale = 255 / alpha;
    const r = Math.round(mix(0) * scale), g = Math.round(mix(1) * scale), b = Math.round(mix(2) * scale);
    return (r * 65536 + g * 256 + b) * 256 + Math.round(alpha);
  };
}
