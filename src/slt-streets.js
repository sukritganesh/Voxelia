import { BLOCK } from './terrain.js';

// Half-width of the carriageway and the shoulder/sidewalk, in world metres.
const profiles = [
  { half: 3, edge: 1 },
  { half: 4, edge: 1 },
  { half: 5, edge: 2 },
  { half: 8, edge: 2 },
];
const tileSize = 64;
const tileKey = (x, z) => x * 1024 + z;

function indexRect(index, item, x0, z0, x1, z1) {
  for (let tx = Math.floor(x0 / tileSize); tx <= Math.floor(x1 / tileSize); tx++) {
    for (let tz = Math.floor(z0 / tileSize); tz <= Math.floor(z1 / tileSize); tz++) {
      const key = tileKey(tx, tz);
      if (!index.has(key)) index.set(key, []);
      index.get(key).push(item);
    }
  }
}

export function createTownStreets({ version, names, paths, crossings }) {
  if (version !== 1 || !Array.isArray(names) || !Array.isArray(paths) || !Array.isArray(crossings))
    throw new Error('Unrecognized South Lake Tahoe street survey.');
  const streets = new Map(),
    junctions = new Map();
  const bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const [name, kind, startX, startZ, firstAxis, ...lengths] of paths) {
    if (!names[name] || !profiles[kind] || ![0, 1].includes(firstAxis))
      throw new Error('Invalid street in South Lake Tahoe survey.');
    let x = startX,
      z = startZ,
      axis = firstAxis;
    const { half, edge } = profiles[kind];
    for (const length of lengths) {
      const nx = axis === 0 ? x + length : x,
        nz = axis === 1 ? z + length : z;
      const r = half + edge;
      const x0 = Math.min(x, nx) - r,
        x1 = Math.max(x, nx) + r;
      const z0 = Math.min(z, nz) - r,
        z1 = Math.max(z, nz) + r;
      const lo = axis === 0 ? Math.min(x, nx) : Math.min(z, nz);
      const hi = axis === 0 ? Math.max(x, nx) : Math.max(z, nz);
      const center = axis === 0 ? z : x;
      const rect = { x0, z0, x1: x1 + 1, z1: z1 + 1 };
      indexRect(streets, { name, kind, axis, center, lo, hi, half, r, rect }, x0, z0, x1, z1);
      bounds.minX = Math.min(bounds.minX, x0);
      bounds.maxX = Math.max(bounds.maxX, x1);
      bounds.minZ = Math.min(bounds.minZ, z0);
      bounds.maxZ = Math.max(bounds.maxZ, z1);
      x = nx;
      z = nz;
      axis = 1 - axis;
    }
  }
  for (const [x, z] of crossings) indexRect(junctions, [x, z], x - 19, z - 19, x + 19, z + 19);

  // Return the occupied pavement cells (shoulders included) in a half-open
  // parcel. Elbows and intersections may have overlapping rectangles.
  function roadRects(x0, z0, x1, z1) {
    x0 = Math.max(bounds.minX, Math.ceil(x0));
    z0 = Math.max(bounds.minZ, Math.ceil(z0));
    x1 = Math.min(bounds.maxX + 1, Math.ceil(x1));
    z1 = Math.min(bounds.maxZ + 1, Math.ceil(z1));
    const result = [];
    if (x0 >= x1 || z0 >= z1) return result;
    const seen = new Set();
    for (let tx = Math.floor(x0 / tileSize); tx <= Math.floor((x1 - 1) / tileSize); tx++) {
      for (let tz = Math.floor(z0 / tileSize); tz <= Math.floor((z1 - 1) / tileSize); tz++) {
        for (const { rect } of streets.get(tileKey(tx, tz)) ?? []) {
          if (seen.has(rect)) continue;
          seen.add(rect);
          if (rect.x0 >= x1 || rect.z0 >= z1 || rect.x1 <= x0 || rect.z1 <= z0) continue;
          result.push({
            x0: Math.max(x0, rect.x0),
            z0: Math.max(z0, rect.z0),
            x1: Math.min(x1, rect.x1),
            z1: Math.min(z1, rect.z1),
          });
        }
      }
    }
    return result;
  }

  function pavement(worldX, worldZ) {
    if (
      worldX < bounds.minX ||
      worldX > bounds.maxX + 1 ||
      worldZ < bounds.minZ ||
      worldZ > bounds.maxZ + 1
    )
      return null;
    const x = Math.floor(worldX),
      z = Math.floor(worldZ);
    const key = tileKey(Math.floor(x / tileSize), Math.floor(z / tileSize));
    const candidates = streets.get(key);
    if (!candidates) return null;
    let chosen = null,
      best = -Infinity,
      transverse = 0,
      station = 0;
    for (const segment of candidates) {
      const horizontal = segment.axis === 0;
      const along = horizontal ? x : z;
      const cross = Math.abs((horizontal ? z : x) - segment.center);
      const distance = Math.max(cross, segment.lo - along, along - segment.hi);
      if (distance > segment.r) continue;
      // Carriageway takes precedence over every neighboring sidewalk. At an
      // elbow prefer its longer through section over the square end cap.
      const score =
        (distance <= segment.half ? 1000 : 0) +
        segment.kind * 30 -
        distance -
        Math.max(0, segment.lo - along, along - segment.hi) * 2;
      if (score <= best) continue;
      best = score;
      chosen = segment;
      transverse = distance;
      station = along;
    }
    if (!chosen) return null;
    const { kind, half, axis, name } = chosen;
    let surface = BLOCK.ASPHALT;
    if (transverse > half) surface = kind === 0 ? BLOCK.GRAVEL : BLOCK.CONCRETE;
    else {
      let junction = false;
      for (const [jx, jz] of junctions.get(key) ?? []) {
        const reach = Math.max(Math.abs(x - jx), Math.abs(z - jz));
        if (reach <= 17) {
          junction = true;
          // Painted walks sit outside the shared intersection box.
          if (reach >= 13 && reach <= 15 && (axis === 0 ? z : x) % 3 !== 0)
            surface = BLOCK.WHITE_PAINT;
          break;
        }
      }
      if (!junction && transverse === 0 && (kind >= 2 || (kind === 1 && station % 13 < 5)))
        surface = BLOCK.YELLOW_PAINT;
      if (!junction && kind === 3 && transverse === 4 && station % 14 < 6)
        surface = BLOCK.WHITE_PAINT;
    }
    return { surface, name: names[name], kind, axis };
  }

  function column(x, z, natural) {
    const p = pavement(x, z);
    if (!p || !natural || natural.waterLevel > natural.height) return null;
    let height = natural.height;
    if (p.name === 'Venice Dr' && Math.abs(z - 16941) <= 10 && x >= 5045 && x <= 5105) {
      const distance = Math.max(0, 5058 - x, x - 5092);
      height = Math.max(height, 561 - Math.floor(distance / 5));
    }
    return { height, waterLevel: -1, surface: p.surface, clear: true, biome: 'South Lake Tahoe' };
  }
  return {
    pavement,
    roadRects,
    column,
    bounds,
    streetCount: names.length,
    pathCount: paths.length,
  };
}

export async function loadTownStreets(fetcher = fetch) {
  const response = await fetcher(new URL('../assets/tahoe/slt-streets.vtz', import.meta.url));
  if (!response.ok) throw new Error('Could not load South Lake Tahoe streets.');
  const catalog = await new Response(
    response.body.pipeThrough(new DecompressionStream('gzip')),
  ).json();
  return createTownStreets(catalog);
}
