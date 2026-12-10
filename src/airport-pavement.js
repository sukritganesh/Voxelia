// Stations run south from the FAA runway 18 pavement end. Positive offsets point
// west toward the terminal. Both axes are metres in the Tahoe survey's UTM grid.
import { BLOCK } from './terrain.js';
import { registerPavementShapes, taxiways } from './airport-pavement-shapes.js';

// The city's 2025 plan describes the beacon beside the midfield segmented circle.
// The ring is visible in NAIP; the tower's position beside it is approximate.
export const WIND_CIRCLE = Object.freeze({ x: 6719.5, z: 20614 });
export const AIRPORT_BEACON = Object.freeze({ x: 6704, z: 20634 });

export const AIRPORT_RUNWAY = Object.freeze({
  north: Object.freeze({ x: 6841.4954, z: 19427.4001 }),
  south: Object.freeze({ x: 6343.5011, z: 21983.0473 }),
  width: 30.48,
  northThreshold: 243.84,
  southThreshold: 619.6584,
});
const { north, south, width, northThreshold, southThreshold } = AIRPORT_RUNWAY;
const length = Math.hypot(south.x - north.x, south.z - north.z);
const ax = (south.x - north.x) / length;
const az = (south.z - north.z) / length;
const halfWidth = width / 2;

export function airportGridPoint(station, west = 0) {
  return { x: north.x + station * ax - west * az, z: north.z + station * az + west * ax };
}

// The FAA runway-end and displaced-threshold elevations are given in feet MSL.
const grade = [
  [0, 6254.6],
  [northThreshold, 6255.4],
  [length - southThreshold, 6263.4],
  [length, 6268.3],
];
function runwayHeight(station) {
  let ft = grade[0][1];
  for (let i = 1; i < grade.length; i++) {
    const [s0, h0] = grade[i - 1];
    const [s1, h1] = grade[i];
    ft = h0 + (h1 - h0) * Math.max(0, Math.min(1, (station - s0) / (s1 - s0)));
    if (station <= s1) break;
  }
  return Math.round(ft * 0.3048 - 1340);
}

// Index the traced shapes by 64 m squares so a column checks only local edges.
const tiles = new Map();
const tileKey = (s, w) => (s + 3) * 32 + (w + 5);
function register(points, margin, contains, material) {
  const stations = points.map((p) => p[0]),
    offsets = points.map((p) => p[1]);
  const smin = Math.min(...stations) - margin,
    smax = Math.max(...stations) + margin;
  const wmin = Math.min(...offsets) - margin,
    wmax = Math.max(...offsets) + margin;
  const shape = { smin, smax, wmin, wmax, contains, material };
  for (let s = Math.floor(smin / 64); s <= Math.floor(smax / 64); s++) {
    for (let w = Math.floor(wmin / 64); w <= Math.floor(wmax / 64); w++) {
      const key = tileKey(s, w);
      if (!tiles.has(key)) tiles.set(key, []);
      tiles.get(key).push(shape);
    }
  }
}
function polygon(points, material) {
  register(
    points,
    0,
    (s, w) => {
      let inside = false;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [si, wi] = points[i],
          [sj, wj] = points[j];
        if (wi > w !== wj > w && s < si + ((sj - si) * (w - wi)) / (wj - wi)) inside = !inside;
      }
      return inside;
    },
    material,
  );
}
function line(points, breadth, material) {
  const r = breadth / 2;
  for (let i = 1; i < points.length; i++) {
    const [s0, w0] = points[i - 1],
      [s1, w1] = points[i];
    const ds = s1 - s0,
      dw = w1 - w0,
      norm = ds * ds + dw * dw;
    if (!norm) continue;
    register(
      [points[i - 1], points[i]],
      r,
      (s, w) => {
        const t = Math.max(0, Math.min(1, ((s - s0) * ds + (w - w0) * dw) / norm));
        return (s - s0 - t * ds) ** 2 + (w - w0 - t * dw) ** 2 <= r * r;
      },
      material,
    );
  }
}

const grass = 'GRASS',
  asphalt = 'ASPHALT',
  yellow = 'YELLOW_PAINT';
registerPavementShapes(polygon, line);

// Digits are stencil-like runway lettering. Station increases toward the top
// of a number as read by an observer approaching its marked threshold.
const numerals = {
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '00100'],
  8: ['01110', '11011', '11011', '01110', '11011', '11011', '01110'],
  3: ['11110', '00011', '00011', '01110', '00011', '00011', '11110'],
  6: ['01110', '11000', '11000', '11110', '11011', '11011', '01110'],
};
function numeral(text, forward, right) {
  if (forward < 0 || forward >= 18 || right < -9 || right >= 9) return false;
  const row = 6 - Math.floor((forward * 7) / 18);
  const offset = right < 0 ? right + 9 : right - 2;
  return (
    offset >= 0 &&
    offset < 7 &&
    numerals[text[right < 0 ? 0 : 1]][row][Math.floor((offset * 5) / 7)] === '1'
  );
}
function runwayPaint(s, w) {
  const a = Math.abs(w);
  const fromSouth = length - s;
  const northSide = s < length / 2;
  const fromEnd = northSide ? s : fromSouth;
  const displacement = northSide ? northThreshold : southThreshold;
  const intoRunway = fromEnd - displacement;
  if (a > halfWidth - 1.1) return 'WHITE_PAINT';
  if (intoRunway >= 0 && intoRunway < 3) return 'WHITE_PAINT';
  if (intoRunway < 0) {
    if (intoRunway > -18) {
      const across = Math.abs(((w + 16) % 8) - 4);
      if (Math.abs(across - (-5 - intoRunway) / 3) < 0.78) return 'WHITE_PAINT';
    }
    const pitch = 62;
    const arrow = (((-intoRunway - 27) % pitch) + pitch) % pitch;
    if (
      -intoRunway > 26 &&
      ((arrow < 10 && Math.abs(a - arrow * 0.34) < 0.75) || (arrow >= 6 && arrow < 26 && a < 0.65))
    )
      return 'WHITE_PAINT';
  } else {
    if (
      northSide &&
      intoRunway >= 7 &&
      intoRunway < 53 &&
      ((a >= 1.8 && a < 3.6) ||
        (a >= 5.1 && a < 6.9) ||
        (a >= 8.4 && a < 10.2) ||
        (a >= 11.7 && a < 13.5))
    )
      return 'WHITE_PAINT';
    const start = northSide ? 67 : 8;
    if (numeral(northSide ? '18' : '36', intoRunway - start, northSide ? w : -w))
      return 'WHITE_PAINT';
    if (intoRunway >= 305 && intoRunway < 350 && a >= 8.5 && a < 14.3) return 'WHITE_PAINT';
    if (intoRunway > start + 28 && a < 0.68 && (s - 350) % 61 < 36 && s >= 350)
      return 'WHITE_PAINT';
  }
  return asphalt;
}

const fixtureCells = new Map();
function fixture(station, west, name) {
  const { x, z } = airportGridPoint(station, west);
  fixtureCells.set((Math.floor(z) - 19136) * 1536 + Math.floor(x) - 5600, name);
}
// White runway edge lights, with openings where the taxi exits meet the strip.
for (let s = 0; s <= length; s += length / 44) {
  fixture(s, -halfWidth - 2, 'RUNWAY_LIGHT');
  if (![11, 106, 778, 1401, 1599, 2592].some((j) => Math.abs(s - j) < 18))
    fixture(s, halfWidth + 2, 'RUNWAY_LIGHT');
}
for (const [s, w] of [
  [1200, 108],
  [1200, 119],
  [1500, 113],
  [1500, 126],
  [1838, 108],
  [1838, 121],
]) {
  fixture(s - 10.5, w, 'TAXI_LIGHT');
  fixture(s + 10.5, w, 'TAXI_LIGHT');
}
for (const id of ['F-north', 'E']) {
  const points = taxiways.find((t) => t.id === id).points;
  for (let i = 1; i < points.length - 1; i++) {
    const [s, w] = points[i],
      [s0, w0] = points[i - 1],
      [s1, w1] = points[i + 1];
    const dist = Math.hypot(s1 - s0, w1 - w0);
    for (const side of [-1, 1])
      fixture(s + (side * 11 * (w1 - w0)) / dist, w - (side * 11 * (s1 - s0)) / dist, 'TAXI_LIGHT');
  }
}

// Reuse the small set of surface/grade combinations during chunk generation.
const samples = new Map();
function surfaceSample(name, height, light) {
  const surface = BLOCK[name],
    fixture = light && BLOCK[light];
  const key = surface + (height ?? 0) * 256 + (fixture ?? 0) * 1048576;
  let result = samples.get(key);
  if (!result) {
    result = Object.freeze({
      surface,
      clear: true,
      ...(height == null ? {} : { height }),
      ...(fixture ? { fixture } : {}),
    });
    samples.set(key, result);
  }
  return result;
}

export function airportPavement(x, z) {
  if (x < 5990 || x > 6970 || z < 19285 || z > 22110) return null;
  const ix = Math.floor(x),
    iz = Math.floor(z);
  const circleX = ix + 0.5 - WIND_CIRCLE.x,
    circleZ = iz + 0.5 - WIND_CIRCLE.z;
  if (Math.abs(circleX) < 27 && Math.abs(circleZ) < 27) {
    const radius = Math.hypot(circleX, circleZ);
    if (radius <= 27) {
      const segment = Math.floor(((Math.atan2(circleZ, circleX) + Math.PI) * 12) / Math.PI);
      const ring = radius >= 14.7 && radius <= 16.5 && segment % 2 === 0;
      return surfaceSample(ring ? 'WHITE_PAINT' : grass);
    }
  }
  const dx = ix + 0.5 - north.x,
    dz = iz + 0.5 - north.z;
  const s = dx * ax + dz * az,
    w = -dx * az + dz * ax;
  if (s < -76 || s > 2683 || w < -65 || w > 391) return null;
  const light = fixtureCells.get((iz - 19136) * 1536 + ix - 5600);
  const hg = runwayHeight(s);
  if (Math.abs(w) <= halfWidth && s >= 0 && s < length)
    return surfaceSample(runwayPaint(s, w), hg, light);
  // The blast pads extend farther west than east. Their chevrons point inward.
  if (((s >= -60 && s < 0) || (s >= length && s <= length + 60)) && Math.abs(w - 8) < 30.4) {
    const depth = s < 0 ? -s : s - length;
    const offset = Math.abs(w - 2);
    const arms = depth - offset * 0.85;
    const chevron = offset <= 21 && (Math.abs(arms - 15) < 1.2 || Math.abs(arms - 44) < 1.2);
    return surfaceSample(chevron ? yellow : asphalt, hg, light);
  }
  const candidates = tiles.get(tileKey(Math.floor(s / 64), Math.floor(w / 64)));
  if (candidates)
    for (let i = candidates.length - 1; i >= 0; i--) {
      const f = candidates[i];
      if (s >= f.smin && s <= f.smax && w >= f.wmin && w <= f.wmax && f.contains(s, w))
        return surfaceSample(f.material, w >= -22 && w <= 106 ? hg : undefined, light);
    }
  return null;
}
