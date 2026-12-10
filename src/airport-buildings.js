import { AIRPORT_ROOFS } from './airport-building-data.js';
import { BLOCK } from './terrain.js';

// Projected metre coordinates, with exclusive upper bounds. Each roof uses a
// separate flat foundation, so neither its ridge nor its doors climb the hillside.
export const AIRPORT_BUILDING_BOUNDS = Object.freeze({
  minX: Math.min(...AIRPORT_ROOFS.map((record) => record.x)),
  maxX: Math.max(...AIRPORT_ROOFS.map((record) => record.x + record.width)),
  minZ: Math.min(...AIRPORT_ROOFS.map((record) => record.z)),
  maxZ: Math.max(...AIRPORT_ROOFS.map((record) => record.z + record.depth)),
});

// The ramp-facing long axis of the terminal's glazed gable and the ridges
// of the hangar rows are both about 10.5 degrees south of grid east.
const COS = Math.cos((10.5 * Math.PI) / 180);
const SIN = Math.sin((10.5 * Math.PI) / 180);
const roofs = new Map();
const sectors = new Map();

for (const record of AIRPORT_ROOFS) {
  for (let sz = record.z >> 5; sz <= (record.z + record.depth - 1) >> 5; sz++)
    for (let sx = record.x >> 5; sx <= (record.x + record.width - 1) >> 5; sx++) {
      const key = sx + ',' + sz;
      if (!sectors.has(key)) sectors.set(key, []);
      sectors.get(key).push(record);
    }
}

function readRoof(record) {
  if (roofs.has(record)) return roofs.get(record);
  const data = atob(record.heights);
  const heights = new Uint8Array(record.width * record.depth);
  let offset = 0;
  for (let i = 0; i < data.length; i += 2) {
    const length = data.charCodeAt(i);
    heights.fill(data.charCodeAt(i + 1), offset, offset + length);
    offset += length;
  }

  let minU = Infinity,
    maxU = -Infinity,
    minV = Infinity,
    maxV = -Infinity;
  for (let z = 0; z < record.depth; z++)
    for (let x = 0; x < record.width; x++) {
      if (!heights[x + z * record.width]) continue;
      const u = x * COS + z * SIN,
        v = -x * SIN + z * COS;
      minU = Math.min(minU, u);
      maxU = Math.max(maxU, u);
      minV = Math.min(minV, v);
      maxV = Math.max(maxV, v);
    }
  const result = { heights, minU, maxU, minV, maxV };
  roofs.set(record, result);
  return result;
}

function rooftop(kind, h, across, span, depth, length, edge) {
  if (kind === 'terminal') {
    if (h <= 5) return edge ? BLOCK.GREEN_SIDING : BLOCK.WALNUT_PLANKS;
    if (h > 10) return BLOCK.SLATE;
    return edge ? BLOCK.STEEL : BLOCK.METAL_SIDING;
  }
  if (kind === 'tower') return BLOCK.MARBLE;
  if (kind === 'maintenance' || kind === 'northShop') return BLOCK.GREEN_SIDING;
  // In the 2022 orthoimagery C has a partial array and D/E have longer arrays.
  if (kind === 'hangarC' || kind === 'hangarD' || kind === 'hangarE') {
    const arrayEnd = length * (kind === 'hangarC' ? 0.54 : 0.92);
    if (depth > 4 && depth < arrayEnd && across > 2 && across < span - 2) {
      const frame = Math.floor(depth) % 13 === 0 || Math.abs(across - span / 2) < 1;
      return frame ? BLOCK.STEEL : BLOCK.SLATE;
    }
  }
  return kind === 'northGable' ? BLOCK.LIMESTONE : BLOCK.METAL_SIDING;
}

function terminalLevel(y, h, edge, u, v, uSpan, vSpan, neighbor) {
  const front = u > uSpan - 7;
  const middle = Math.abs(v - vSpan / 2);
  if (y === 4) return front && edge ? BLOCK.GREEN_SIDING : BLOCK.WALNUT_PLANKS;
  if (!edge && y <= neighbor) return BLOCK.AIR;
  if (y >= 9) {
    if (front || u < 3) {
      if (y >= h - 1 || Math.floor(middle + 0.5) % 3 === 0) return BLOCK.MARBLE;
      return BLOCK.GLASS;
    }
    return BLOCK.SLATE;
  }
  // Two long ribbon-window storeys. The wing facing the parking lot has a
  // timber finish. The ramp side is deep green with white metal window frames.
  if (middle < 1.4 && front && y <= 3) return BLOCK.AIR;
  if (y === 1 || y === 5) return front ? BLOCK.GREEN_SIDING : BLOCK.WALNUT_PLANKS;
  if ((y >= 2 && y <= 3) || (y >= 6 && y <= 8)) {
    const bay = Math.floor(front || u < 4 ? v : u);
    if (y <= 3 && bay % 12 < 3) return BLOCK.GREEN_SIDING;
    return bay % 4 === 0 ? BLOCK.MARBLE : BLOCK.GLASS;
  }
  return BLOCK.GREEN_SIDING;
}

function hangarLevel(kind, y, h, edge, u, v, uSpan, vSpan) {
  if (!edge) return BLOCK.AIR;
  if (kind === 'office' || kind === 'trailer') {
    if ((y === 2 || y === 3) && Math.floor(v) % 6 < 3) return BLOCK.GLASS;
    return y === 1 ? BLOCK.CONCRETE : BLOCK.METAL_SIDING;
  }
  const row = kind.startsWith('hangar');
  const doorSide = row ? Math.min(v, vSpan - v) < 3 : u > uSpan - 3;
  if (doorSide && y < h - 1) {
    const bay = Math.floor(row ? u : v);
    if (bay % (row ? 14 : 20) < 1) return BLOCK.STEEL;
    return kind === 'northShop' ? BLOCK.GREEN_SIDING : BLOCK.METAL_SIDING;
  }
  if (y === 1) return BLOCK.CONCRETE;
  if (kind === 'northGable') return BLOCK.LIMESTONE;
  if (kind === 'northShop' || kind === 'maintenance') return BLOCK.GREEN_SIDING;
  return y === h - 1 ? BLOCK.STEEL : BLOCK.METAL_SIDING;
}

// A column is queried once per generated metre. The decoded roofs together
// occupy under 19 KiB. The column function returns air inside hollow shells.
export function airportBuildingColumn(x, z) {
  const b = AIRPORT_BUILDING_BOUNDS;
  if (x < b.minX || x >= b.maxX || z < b.minZ || z >= b.maxZ) return null;
  for (const record of sectors.get((x >> 5) + ',' + (z >> 5)) ?? []) {
    const dx = Math.floor(x) - record.x,
      dz = Math.floor(z) - record.z;
    if (dx < 0 || dx >= record.width || dz < 0 || dz >= record.depth) continue;
    const roof = readRoof(record),
      index = dx + dz * record.width,
      h = roof.heights[index];
    if (!h) continue;
    const u = dx * COS + dz * SIN - roof.minU;
    const v = -dx * SIN + dz * COS - roof.minV;
    const uSpan = roof.maxU - roof.minU,
      vSpan = roof.maxV - roof.minV;
    const neighbor = Math.min(
      dx > 0 ? roof.heights[index - 1] : 0,
      dx < record.width - 1 ? roof.heights[index + 1] : 0,
      dz > 0 ? roof.heights[index - record.width] : 0,
      dz < record.depth - 1 ? roof.heights[index + record.width] : 0,
    );
    const edge = neighbor === 0;
    const roofMaterial = rooftop(record.kind, h, v, vSpan, u, uSpan, edge);
    const rail = record.kind === 'terminal' && h <= 5 && edge && u > uSpan - 4;
    const top = record.base + h + Number(rail);
    return {
      base: record.base,
      top,
      roofMaterial,
      blockAt(y) {
        const level = y - record.base;
        if (level < 1 || y > top) return BLOCK.AIR;
        if (rail && level > h) return BLOCK.GLASS_PANE + 1;
        if (level === h) return roofMaterial;
        if (record.kind === 'terminal')
          return terminalLevel(level, h, edge, u, v, uSpan, vSpan, neighbor);
        if (record.kind === 'tower') {
          // A narrow base supports the projecting glazed cab and gallery.
          const radius = Math.hypot(u - uSpan / 2, v - vSpan / 2);
          if (level <= 12) return radius < 3.5 ? BLOCK.CONCRETE : BLOCK.AIR;
          if (level === 13) return BLOCK.STEEL;
          return edge ? BLOCK.GLASS : BLOCK.AIR;
        }
        return hangarLevel(record.kind, level, h, edge || level > neighbor, u, v, uSpan, vSpan);
      },
    };
  }
  return null;
}
