// Bundled footprint extents are in survey metres (+X east, +Z south). Each
// record has one envelope and optional orthogonal parts retaining wings/courts.
import { BLOCK } from './terrain.js';
import { KEYS_BOUNDS } from './slt-waterfront.js';

export const TOWN_BUILDING_BOUNDS = Object.freeze({
  minX: 4050,
  maxX: 12110,
  minZ: 12730,
  maxZ: 22100,
});

const HOUSE = 0,
  TRAILER = 1,
  APARTMENT = 2,
  LODGE = 3,
  SHOP = 4,
  WORKSHOP = 5,
  SCHOOL = 6,
  CIVIC = 7,
  CHURCH = 8,
  SHED = 9;
const CELL = 64;
const cellKey = (x, z) => Math.floor(x / CELL) + 1024 * Math.floor(z / CELL);
const houseWalls = [
  BLOCK.CLAPBOARD,
  BLOCK.CREAM_SIDING,
  BLOCK.PLANKS,
  BLOCK.CEDAR_LOG,
  BLOCK.GREEN_SIDING,
  BLOCK.WALNUT_PLANKS,
];
const houseRoofs = [BLOCK.ROOF_SHINGLES, BLOCK.SLATE, BLOCK.ROOF_SHINGLES, BLOCK.RED_ROOF];
const stone = [BLOCK.STONE_BRICK, BLOCK.BRICK, BLOCK.LIMESTONE, BLOCK.CONCRETE];
const frontVectors = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

function contains(b, x, z) {
  return x >= 0 && z >= 0 && x < b.w && z < b.d && (!b.mask || b.mask[z * b.w + x]);
}

function design(b) {
  const { kind, seed, w, d } = b;
  const compact = Math.min(w, d);
  const timber = kind === HOUSE || kind === LODGE || kind === APARTMENT || kind === SHED;
  const pitched = (timber && (kind !== APARTMENT || compact < 26)) || kind === CHURCH;
  let wall, roof;
  if (timber) {
    wall = houseWalls[seed % houseWalls.length];
    roof = houseRoofs[(seed >>> 4) % houseRoofs.length];
  } else if (kind === TRAILER) {
    wall = seed & 1 ? BLOCK.CREAM_SIDING : BLOCK.CLAPBOARD;
    roof = BLOCK.METAL_SIDING;
  } else if (kind === WORKSHOP) {
    wall = seed & 1 ? BLOCK.METAL_SIDING : BLOCK.GREEN_SIDING;
    roof = BLOCK.METAL_SIDING;
  } else if (kind === CHURCH) {
    wall = BLOCK.CREAM_SIDING;
    roof = BLOCK.RED_ROOF;
  } else {
    wall = stone[seed % stone.length];
    roof = seed & 1 ? BLOCK.SLATE : BLOCK.CONCRETE;
  }
  const fallback = [
    6 + (seed % 3),
    4,
    compact > 17 ? 11 : 7,
    compact > 22 ? 15 : 8,
    compact > 27 ? 8 : 6,
    7,
    7,
    compact > 20 ? 12 : 7,
    9,
    4,
  ][kind];
  const height = Math.max(3, b.measuredHeight || fallback);
  const pitch = pitched
    ? Math.min(Math.floor(compact / 3), Math.floor(height * 0.44), height - 3, 6)
    : 0;
  const wallHeight = height - pitch;
  return {
    wall,
    roof,
    height,
    pitch,
    wallHeight,
    timber,
    storey: kind === HOUSE || kind === TRAILER ? 3 : 4,
  };
}

// Trace in from a cardinal side to find a real continuous wall on an irregular
// footprint. This lets a doorway open onto a courtyard or a recessed facade.
function portal(b, facing) {
  const [dx, dz] = frontVectors[facing];
  const width = dx ? b.d : b.w,
    depth = dx ? b.w : b.d;
  const center = Math.floor(width / 2);
  for (let i = 0; i < width; i++) {
    const across = center + (i % 2 ? -(i + 1) / 2 : i / 2);
    if (across < 0 || across >= width) continue;
    for (let inward = 0; inward < depth; inward++) {
      const along = dx + dz > 0 ? depth - 1 - inward : inward;
      const x = dx ? along : across,
        z = dx ? across : along;
      if (!contains(b, x, z)) continue;
      if (contains(b, x + dz, z + dx) && contains(b, x - dz, z - dx)) return { x, z, dx, dz };
      break;
    }
  }
  return null;
}

function inWaterfront(b) {
  const { x, z, width, height } = KEYS_BOUNDS;
  return b.x < x + width && b.z < z + height && b.x + b.w > x && b.z + b.d > z;
}

function facade(b, sampleNatural, streets) {
  const portals = frontVectors.map((_, side) => portal(b, side));
  const preferred = (b.w > b.d ? 0 : 1) + ((b.seed >>> 5) & 2);
  let street = preferred,
    deck = null;
  // Waterfront homes often have a second, lower deck facing the lagoon.
  if (b.kind === HOUSE && inWaterfront(b)) {
    for (const radius of [7, 15, 22]) {
      for (let side = 0; side < 4; side++) {
        const p = portals[side];
        if (!p) continue;
        const land = sampleNatural(b.x + p.x + p.dx * radius, b.z + p.z + p.dz * radius);
        if (land && land.waterLevel > land.height) {
          deck = p;
          street = (side + 2) % 4;
          break;
        }
      }
      if (deck) break;
    }
  }
  // Street addresses and entrance locations are not source attributes. Use
  // the closest visible road to choose a plausible entrance on this parcel.
  let entry = portals[street] ?? portals.find(Boolean);
  if (streets?.pavement) {
    approach: for (let distance = 2; distance <= 41; distance += 3) {
      for (let i = 0; i < 4; i++) {
        const p = portals[(street + i) % 4];
        if (!p || p === deck) continue;
        if (streets.pavement(b.x + p.x + p.dx * distance, b.z + p.z + p.dz * distance)) {
          entry = p;
          break approach;
        }
      }
    }
  }
  b.entry = entry;
  b.deck = deck;
  b.facadeReady = true;
}

function roofLevel(b, x, z) {
  if (!b.pitch) return b.height;
  const distance = b.w < b.d ? Math.min(x, b.w - 1 - x) : Math.min(z, b.d - 1 - z);
  const halfWidth = Math.max(1, Math.floor((Math.min(b.w, b.d) - 1) / 2));
  return b.wallHeight + Math.round((b.pitch * Math.max(0, distance)) / halfWidth);
}

function nearPortal(p, x, z) {
  if (!p) return { across: Infinity, lateral: Infinity, out: Infinity };
  const lateral = (x - p.x) * p.dz + (z - p.z) * p.dx;
  return {
    across: Math.abs(lateral),
    lateral,
    out: (x - p.x) * p.dx + (z - p.z) * p.dz,
  };
}

function detail(b, x, z, inside, base) {
  const { kind, storey, wallHeight } = b;
  const logHome = kind === HOUSE || kind === SHED;
  const tallLodge = kind === APARTMENT || kind === LODGE;
  const shop = kind === SHOP;
  const publicHall = kind === CIVIC || kind === SCHOOL;
  const west = !contains(b, x - 1, z),
    east = !contains(b, x + 1, z);
  const north = !contains(b, x, z - 1),
    south = !contains(b, x, z + 1);
  const exposed = west || east || north || south;
  const along = (west || east ? z : x) + (b.seed % 5);
  const corner = (west || east) && (north || south);
  const front = nearPortal(b.entry, x, z),
    water = nearPortal(b.deck, x, z);
  const doorway = front.out === 0 && front.across <= (logHome || kind === TRAILER ? 0 : 1);
  const balcony = tallLodge && !corner && (along + 1) % 9 < 6;
  const overhang = !inside && (!west || !east || !north || !south);
  const covered = front.across <= (shop || publicHall ? 4 : 2) && front.out > 0 && front.out <= 2;
  const waterside = water.across <= 3 && water.out > 0 && water.out <= 2;
  const level = roofLevel(b, x, z);
  const frontage = b.entry?.dx ? b.d : b.w;
  const bayOffset = Math.floor(frontage * 0.28) * (b.seed & 1 ? 1 : -1);
  const garage =
    kind === HOUSE &&
    frontage >= 14 &&
    b.seed & 4 &&
    front.out === 0 &&
    Math.abs(front.lateral - bayOffset) <= 1;
  // A three-metre dormer interrupts some of the larger alpine gables. Work in
  // ridge/cross-ridge coordinates so the window faces the roof slope.
  let dormerTop = level,
    dormerWindow = false;
  if (inside && kind === HOUSE && b.pitch >= 3 && Math.max(b.w, b.d) >= 15 && (b.seed & 3) === 1) {
    const ridgeAlongX = b.w >= b.d;
    const along = ridgeAlongX ? x : z;
    const shortSpan = Math.min(b.w, b.d);
    const side = ridgeAlongX ? z : x;
    const distance = b.seed & 8 ? side : shortSpan - 1 - side;
    const middle = Math.floor(Math.max(b.w, b.d) * 0.58);
    if (Math.abs(along - middle) <= 1 && distance >= 1 && distance <= Math.floor(shortSpan * 0.3)) {
      dormerTop = Math.max(level, b.wallHeight + 2 + Number(along === middle));
      dormerWindow = along === middle && distance === 1;
    }
  }
  const stack =
    kind === HOUSE &&
    b.w >= 8 &&
    b.d >= 8 &&
    (b.seed & 3) === 0 &&
    (x === 2 || (b.w > 16 && x === 3)) &&
    z === 3;
  const hvac =
    !b.pitch &&
    kind !== TRAILER &&
    b.w > 12 &&
    b.d > 12 &&
    (x === Math.floor(b.w * 0.36) || x === Math.floor(b.w * 0.36) + 1) &&
    (z === Math.floor(b.d * 0.4) || z === Math.floor(b.d * 0.4) + 1);
  if (!inside && !covered && !waterside && !(overhang && (b.pitch || balcony))) return null;
  const top = !inside
    ? covered && front.out === 2
      ? 4
      : overhang
        ? level
        : 2
    : Math.max(dormerTop, level + (stack || hvac ? 1 : 0));
  return {
    base,
    top: base + top,
    blockAt(y) {
      const h = y - base;
      if (h < 1 || h > top) return BLOCK.AIR;
      if (!inside) {
        if (waterside && h === 1) return BLOCK.PLANKS;
        if (waterside && h === 2 && (water.across === 3 || (water.out === 2 && water.across > 1)))
          return BLOCK.WALNUT_PLANKS;
        if (covered && h === 1 && front.across >= 2) return BLOCK.CONCRETE;
        if (covered && h === 4 && (shop || publicHall || tallLodge))
          return shop ? (b.seed & 1 ? BLOCK.RED_ROOF : BLOCK.GREEN_SIDING) : BLOCK.WOOD;
        if (overhang && b.pitch && h === level) return b.roof;
        if (balcony && overhang && h >= 4 && h < wallHeight && h % storey === 0)
          return BLOCK.PLANKS;
        return BLOCK.AIR;
      }
      if (stack && h >= level) return BLOCK.BRICK;
      if (hvac && h === level + 1) return BLOCK.STEEL;
      if (dormerTop > level && h >= level) {
        if (h === dormerTop) return b.roof;
        if (h === dormerTop - 1 && dormerWindow) return BLOCK.GLASS;
        return b.wall;
      }
      if (h === level) return b.roof;
      if (h > wallHeight) return exposed ? b.wall : BLOCK.AIR;
      if (doorway && h <= 2) return BLOCK.AIR;
      if (kind === HOUSE && front.out === 0 && front.across <= 1 && h === 3) return BLOCK.WOOD;
      if (garage && h <= 3) return h === 3 ? BLOCK.GLASS : BLOCK.CREAM_SIDING;
      if (!exposed) {
        if (
          (tallLodge || publicHall || logHome) &&
          h >= storey &&
          h < wallHeight &&
          h % storey === 0
        )
          return BLOCK.PLANKS;
        return BLOCK.AIR;
      }
      if (kind === WORKSHOP) {
        if (front.out === 0 && front.across >= 3 && front.across <= 6 && h <= 4)
          return h === 3 ? BLOCK.GLASS : BLOCK.STEEL;
        return !corner && h === wallHeight - 1 && along % 8 < 5 ? BLOCK.GLASS : b.wall;
      }
      if (h === 1 && !shop && !doorway) return logHome ? BLOCK.COBBLE : BLOCK.STONE_BRICK;
      if (corner) return b.timber ? BLOCK.WOOD : b.wall;
      const phase = (h - 1) % storey;
      if (shop && h <= 3) return along % 5 === 0 ? BLOCK.WOOD : BLOCK.GLASS;
      if (shop && h === 4) return b.seed & 1 ? BLOCK.CREAM_SIDING : BLOCK.RED_ROOF;
      if (publicHall && phase === 3) return BLOCK.CONCRETE;
      if (tallLodge && phase === 3) return BLOCK.PLANKS;
      if (kind === CHURCH && along % 5 === 1 && h > 1 && h < wallHeight) return BLOCK.GLASS;
      if (
        (phase === 1 || phase === 2) &&
        along % (publicHall ? 7 : 6) < (publicHall ? 5 : tallLodge ? 3 : 2)
      )
        return BLOCK.GLASS;
      return b.wall;
    },
  };
}

function placeBase(b, sampleNatural) {
  if (b.base === undefined) {
    const site = sampleNatural(b.x + Math.floor(b.w / 2), b.z + Math.floor(b.d / 2));
    b.base = site ? Math.max(site.height, (site.waterLevel ?? -1) + 1) : 0;
  }
  return b.base;
}

// Rectify small street conflicts into a complete smaller home. The widest
// all-buildable rectangle can be found in one pass by treating each row as a
// histogram of uninterrupted buildable depths.
function largestLot(mask, width, depth) {
  const heights = new Uint16Array(width + 1),
    stack = [];
  let best = null,
    bestArea = 0;
  for (let z = 0; z < depth; z++) {
    stack.length = 0;
    for (let x = 0; x <= width; x++) {
      heights[x] = x < width && mask[z * width + x] ? heights[x] + 1 : 0;
      while (stack.length && heights[stack.at(-1)] > heights[x]) {
        const h = heights[stack.pop()];
        const left = stack.length ? stack.at(-1) + 1 : 0;
        const span = x - left;
        if (span >= 4 && h >= 4 && span * h > bestArea) {
          bestArea = span * h;
          best = [left, z + 1 - h, x, z + 1];
        }
      }
      stack.push(x);
    }
  }
  return { rect: best, area: bestArea };
}

// Join equal horizontal spans between rows. Sharing this clipped silhouette
// between close voxel walls and distant roof meshes keeps courtyards open.
function rectangles(mask, width, depth) {
  let active = new Map();
  const parts = [];
  for (let z = 0; z < depth; z++) {
    const next = new Map();
    for (let x = 0; x < width; ) {
      while (x < width && !mask[z * width + x]) x++;
      const start = x;
      while (x < width && mask[z * width + x]) x++;
      if (start === x) break;
      const key = start * (width + 1) + x;
      const span = active.get(key) ?? [start, z, x, z + 1];
      span[3] = z + 1;
      next.set(key, span);
      active.delete(key);
    }
    parts.push(...active.values());
    active = next;
  }
  parts.push(...active.values());
  return parts;
}

function fitParcel(b, streets, waterfront) {
  const roads = streets?.roadRects(b.x, b.z, b.x + b.w, b.z + b.d) ?? [];
  const byWater = waterfront && inWaterfront(b);
  if (!roads.length && !byWater) return true;
  const mask = b.mask?.slice() ?? new Uint8Array(b.w * b.d).fill(1);
  const area = b.parts.length
    ? b.parts.reduce((sum, [x, z, e, s]) => sum + (e - x) * (s - z), 0)
    : mask.length;
  let removed = 0;
  for (const r of roads) {
    for (let z = r.z0 - b.z; z < r.z1 - b.z; z++) {
      for (let x = r.x0 - b.x; x < r.x1 - b.x; x++) {
        const idx = z * b.w + x;
        removed += mask[idx];
        mask[idx] = 0;
      }
    }
  }
  if (byWater) {
    for (let z = 0; z < b.d; z++) {
      for (let x = 0; x < b.w; x++) {
        const index = z * b.w + x;
        if (mask[index] && waterfront.waterDepth(b.x + x, b.z + z)) {
          mask[index] = 0;
          removed++;
        }
      }
    }
  }
  if (!removed) return true;
  // A badly severed cottage would open directly onto a traffic lane. A shop
  // plaza or school instead keeps its full surviving wings and interior courts.
  if (area < 1100 && b.w < 60 && b.d < 60) {
    const lot = largestLot(mask, b.w, b.d);
    if (!lot.rect || lot.area < area * 0.52) return false;
    const [x, z, e, s] = lot.rect;
    Object.assign(b, { x: b.x + x, z: b.z + z, w: e - x, d: s - z, mask: null, parts: [] });
  } else {
    if (area - removed < 16) return false;
    b.mask = mask;
    b.parts = rectangles(mask, b.w, b.d);
  }
  return true;
}

export function createTownBuildings(bytes, sampleNatural, streets, waterfront) {
  const view = new DataView(bytes);
  if (view.byteLength < 8 || view.getUint32(0) !== 0x534c4231)
    throw new Error('Unrecognized South Lake Tahoe building survey.');
  let cursor = 8;
  const count = view.getUint32(4, true),
    buildings = [],
    cells = new Map();
  for (let i = 0; i < count; i++) {
    if (cursor + 12 > view.byteLength)
      throw new Error('Incomplete South Lake Tahoe building record.');
    const x = view.getInt16(cursor, true),
      z = view.getInt16(cursor + 2, true);
    const w = view.getUint16(cursor + 4, true),
      d = view.getUint16(cursor + 6, true);
    const kind = view.getUint8(cursor + 8),
      measuredHeight = view.getUint8(cursor + 9);
    const n = view.getUint16(cursor + 10, true);
    cursor += 12;
    if (!w || !d || w > 512 || d > 512 || kind > SHED || cursor + n * 8 > view.byteLength)
      throw new Error('Invalid South Lake Tahoe footprint dimensions.');
    const parts = [],
      mask = n ? new Uint8Array(w * d) : null;
    for (let k = 0; k < n; k++, cursor += 8) {
      const a = view.getUint16(cursor, true),
        b = view.getUint16(cursor + 2, true);
      const c = view.getUint16(cursor + 4, true),
        e = view.getUint16(cursor + 6, true);
      if (c <= a || e <= b || c > w || e > d)
        throw new Error('Invalid South Lake Tahoe building wing.');
      parts.push([a, b, c, e]);
      for (let row = b; row < e; row++) mask.fill(1, row * w + a, row * w + c);
    }
    const seed = (Math.imul(x, 73856093) ^ Math.imul(z, 19349663)) >>> 0;
    const b = { x, z, w, d, kind, seed, measuredHeight, parts, mask };
    if (!fitParcel(b, streets, waterfront)) continue;
    Object.assign(b, design(b));
    buildings.push(b);
    for (let cz = Math.floor((b.z - 2) / CELL); cz <= Math.floor((b.z + b.d + 1) / CELL); cz++)
      for (let cx = Math.floor((b.x - 2) / CELL); cx <= Math.floor((b.x + b.w + 1) / CELL); cx++) {
        const key = cx + cz * 1024;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(b);
      }
  }
  if (cursor !== view.byteLength)
    throw new Error('Unexpected trailing South Lake Tahoe building data.');
  return {
    count: buildings.length,
    column(x, z, natural) {
      const bucket = cells.get(cellKey(x, z));
      if (!bucket) return null;
      let edge = null;
      for (const b of bucket) {
        const u = Math.floor(x) - b.x,
          v = Math.floor(z) - b.z;
        if (u < -2 || u > b.w + 1 || v < -2 || v > b.d + 1) continue;
        const inside = contains(b, u, v);
        if (!inside && (natural?.waterLevel ?? -1) > (natural?.height ?? Infinity)) continue;
        if (!b.facadeReady) facade(b, sampleNatural, streets);
        const base = placeBase(b, sampleNatural);
        const building = detail(b, u, v, inside, base);
        if (!building) continue;
        const column = {
          height: base,
          surface: b.timber ? BLOCK.PLANKS : BLOCK.CONCRETE,
          waterLevel: -1,
          biome: 'South Lake Tahoe',
          clear: true,
          building,
        };
        if (inside) return column;
        edge = column;
      }
      return edge;
    },
    *roofs() {
      for (const b of buildings) {
        const base = placeBase(b, sampleNatural);
        const parts = b.mask ? b.parts : [[0, 0, b.w, b.d]];
        for (const [x, z, e, s] of parts)
          yield {
            x0: b.x + x,
            z0: b.z + z,
            x1: b.x + e,
            z1: b.z + s,
            base,
            top: base + b.height,
            pitch: b.mask ? 0 : b.pitch,
            wall: b.wall,
            roof: b.roof,
          };
      }
    },
  };
}

export async function loadTownBuildings(fetcher, sampleNatural, streets, waterfront) {
  const response = await fetcher(new URL('../assets/tahoe/south-buildings.vtz', import.meta.url));
  if (!response.ok) throw new Error('Could not open the South Lake Tahoe building survey.');
  const bytes = await new Response(
    response.body.pipeThrough(new DecompressionStream('gzip')),
  ).arrayBuffer();
  return createTownBuildings(bytes, sampleNatural, streets, waterfront);
}
