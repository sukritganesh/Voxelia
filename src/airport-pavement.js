// Stations start at the runway 18 pavement end. Offsets increase westward
// toward the terminal. One world block is one metre on both axes.
import { BLOCK } from './terrain.js';
import { registerPavementShapes, taxiways } from './airport-pavement-shapes.js';

// Use a rigid rotation for the whole airport so lengths and relative distances
// survive the move from survey coordinates to the north/south block grid.
const surveyNorth = { x: 6841.4954, z: 19427.4001 };
const surveySouth = { x: 6343.5011, z: 21983.0473 };
const length = Math.hypot(surveySouth.x - surveyNorth.x, surveySouth.z - surveyNorth.z);
const ax = (surveySouth.x - surveyNorth.x) / length;
const az = (surveySouth.z - surveyNorth.z) / length;
const north = Object.freeze({ x: 6593, z: 19403 });

export const AIRPORT_FLOOR = 569;
export const AIRPORT_RUNWAY = Object.freeze({
  north,
  south: Object.freeze({ x: north.x, z: north.z + length }),
  width: 30.48,
  northThreshold: 243.84,
  southThreshold: 619.6584,
});
const { width, northThreshold, southThreshold } = AIRPORT_RUNWAY;
const halfWidth = width / 2;

export function airportGridPoint(station, west = 0) {
  return { x: north.x - west, z: north.z + station };
}

export function surveyToAirport(x, z) {
  const dx = x - surveyNorth.x, dz = z - surveyNorth.z;
  return airportGridPoint(dx * ax + dz * az, -dx * az + dz * ax);
}

export function airportToSurvey(x, z) {
  const station = z - north.z, west = north.x - x;
  return {
    x: surveyNorth.x + station * ax - west * az,
    z: surveyNorth.z + station * az + west * ax,
  };
}

function siteCell(x, z) {
  const point = surveyToAirport(x, z);
  return Object.freeze({ x: Math.round(point.x), z: Math.round(point.z) });
}

// The 2025 city plan places the beacon beside the midfield segmented circle.
// NAIP supplies the ring center; the tower's position beside it is approximate.
export const AIRPORT_WIND_CIRCLE = siteCell(6719.5, 20614);
export const AIRPORT_BEACON = siteCell(6704, 20634);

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
      ((arrow < 10 && Math.abs(a - arrow * 0.34) < 0.75) || (arrow >= 6 && arrow < 26 && w >= -1 && w < 0))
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
    if (intoRunway > start + 28 && w >= -1 && w < 0 && (s - 350) % 61 < 36 && s >= 350)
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

// Reuse surface/fixture combinations while filling a level airfield chunk.
const samples = new Map();
function surfaceSample(name, light) {
  const surface = BLOCK[name],
    fixture = light && BLOCK[light];
  const key = surface + (fixture ?? 0) * 256;
  let result = samples.get(key);
  if (!result) {
    result = Object.freeze({
      surface,
      clear: true,
      height: AIRPORT_FLOOR,
      ...(fixture ? { fixture } : {}),
    });
    samples.set(key, result);
  }
  return result;
}

export function airportPavement(x, z) {
  if (x < north.x - 392 || x > AIRPORT_WIND_CIRCLE.x + 28 || z < north.z - 77 || z > north.z + 2684) return null;
  const ix = Math.floor(x),
    iz = Math.floor(z);
  const circleX = ix + 0.5 - AIRPORT_WIND_CIRCLE.x,
    circleZ = iz + 0.5 - AIRPORT_WIND_CIRCLE.z;
  if (Math.abs(circleX) < 27 && Math.abs(circleZ) < 27) {
    const radius = Math.hypot(circleX, circleZ);
    if (radius <= 27) {
      const segment = Math.floor(((Math.atan2(circleZ, circleX) + Math.PI) * 12) / Math.PI);
      const ring = radius >= 14.7 && radius <= 16.5 && segment % 2 === 0;
      return surfaceSample(ring ? 'WHITE_PAINT' : grass);
    }
  }
  const s = iz + 0.5 - north.z, w = north.x - ix - 0.5;
  if (s < -76 || s > 2683 || w < -65 || w > 391) return null;
  const light = fixtureCells.get((iz - 19136) * 1536 + ix - 5600);
  if (Math.abs(w) <= halfWidth && s >= 0 && s < length)
    return surfaceSample(runwayPaint(s, w), light);
  // The blast pads extend farther west than east. Their chevrons point inward.
  if (((s >= -60 && s < 0) || (s >= length && s <= length + 60)) && Math.abs(w - 8) < 30.4) {
    const depth = s < 0 ? -s : s - length;
    const offset = Math.abs(w - 2);
    const arms = depth - offset * 0.85;
    const chevron = offset <= 21 && (Math.abs(arms - 15) < 1.2 || Math.abs(arms - 44) < 1.2);
    return surfaceSample(chevron ? yellow : asphalt, light);
  }
  const candidates = tiles.get(tileKey(Math.floor(s / 64), Math.floor(w / 64)));
  if (candidates)
    for (let i = candidates.length - 1; i >= 0; i--) {
      const f = candidates[i];
      if (s >= f.smin && s <= f.smax && w >= f.wmin && w <= f.wmax && f.contains(s, w))
        return surfaceSample(f.material, light);
    }
  return null;
}
