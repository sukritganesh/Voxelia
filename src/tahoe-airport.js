import { BLOCK } from './terrain.js';
import { AIRPORT_MAP } from './tahoe-terrain.js';
import { airportBuildingColumn } from './airport-buildings.js';
import { AIRPORT_BEACON, WIND_CIRCLE, airportPavement } from './airport-pavement.js';

// Representative unbranded light aircraft on tie-downs visible in NAIP imagery.
// Positions refer to the cabin center. Axes below are metres forward and to port.
const apronAircraft = [
  [6493, 20518, -0.982, -0.191],
  [6453, 20719, -0.982, -0.191],
  [6412, 20638, 0.191, -0.982],
];
function parkedAircraft(x, z, base) {
  for (const [cx, cz, fx, fz] of apronAircraft) {
    const dx = x + 0.5 - cx,
      dz = z + 0.5 - cz;
    if (Math.abs(dx) > 7 || Math.abs(dz) > 7) continue;
    const along = Math.round(dx * fx + dz * fz);
    const side = Math.abs(Math.round(-dx * fz + dz * fx));
    if (along < -5 || along > 4 || side > 5) continue;
    function blockAt(y) {
      const level = y - base;
      if (level === 1 && ((side === 1 && along === -1) || (!side && along === 3)))
        return BLOCK.BASALT;
      if (level === 2 && !side && along >= -4 && along <= 3) return BLOCK.METAL_SIDING;
      if (level === 3 && !side && along >= 0 && along <= 1) return BLOCK.GLASS;
      if (level === 3 && !side && along === -1) return BLOCK.GREEN_SIDING;
      if (level === 3 && along === 4 && side <= 1) return BLOCK.METAL_PLATE;
      if (level === 4 && along >= -1 && along <= 0 && side <= 5) return BLOCK.METAL_PLATE;
      if (level === 3 && along === -4 && side <= 2) return BLOCK.METAL_PLATE;
      if (level >= 3 && level <= 4 && !side && along === -5) return BLOCK.GREEN_SIDING;
      return BLOCK.AIR;
    }
    if ([1, 2, 3, 4].some((h) => blockAt(base + h))) return { base, top: base + 4, blockAt };
  }
  return null;
}

// The municipal plan locates the rotating beacon by the midfield wind indicator.
// Its stepped support is a representative voxel mast on a concrete foundation.
function beaconMast(x, z, base) {
  const dx = Math.abs(Math.floor(x) - AIRPORT_BEACON.x);
  const dz = Math.abs(Math.floor(z) - AIRPORT_BEACON.z);
  if (dx > 1 || dz > 1) return null;
  const center = dx === 0 && dz === 0;
  const top = base + (center ? 9 : 5);
  return {
    base,
    top,
    blockAt(y) {
      const h = y - base;
      if (h === 1) return BLOCK.CONCRETE;
      if (h === 5 || (dx && dz && h < 5) || (center && h > 5 && h < 9)) return BLOCK.STEEL;
      return center && h === 9 ? BLOCK.BEACON : BLOCK.AIR;
    },
  };
}

// A static striped wind cone occupies the center of the segmented circle.
function windsock(x, z, base) {
  const dx = Math.floor(x) - Math.floor(WIND_CIRCLE.x);
  if (Math.floor(z) !== WIND_CIRCLE.z || dx < 0 || dx > 3) return null;
  const top = base + (dx === 3 ? 4 : 5);
  return {
    base,
    top,
    blockAt(y) {
      if (y === top) return dx % 2 ? BLOCK.COPPER : BLOCK.MARBLE;
      return dx === 0 && y > base ? BLOCK.METAL_SHEET + 1 : BLOCK.AIR;
    },
  };
}

// The 32 m basin terrain averages the terminal's upper parking lot into the
// apron below. Lidar measures about Y569 at the east doors and across the ramp.
function terminalApronHeight(x, z, height) {
  const dx = x + 0.5 - 6321,
    dz = z + 0.5 - 20864;
  if (Math.abs(dx) > 64 || Math.abs(dz) > 64) return height;
  const outward = dx * 0.98325 + dz * 0.18224;
  const along = -dx * 0.18224 + dz * 0.98325;
  const distance = Math.hypot(
    Math.max(12 - outward, 0, outward - 32),
    Math.max(0, Math.abs(along) - 29),
  );
  if (distance >= 16) return height;
  return Math.round(569 + ((height - 569) * distance) / 16);
}

export function airportColumn(x, z, natural) {
  if (
    x < AIRPORT_MAP.minX ||
    z < AIRPORT_MAP.minZ ||
    x >= AIRPORT_MAP.minX + AIRPORT_MAP.width ||
    z >= AIRPORT_MAP.minZ + AIRPORT_MAP.height
  )
    return null;
  const pavement = airportPavement(x, z);
  const ground = pavement
    ? terminalApronHeight(x, z, pavement.height ?? natural.height)
    : natural.height;
  const footprint = airportBuildingColumn(x, z);
  const building =
    footprint ?? beaconMast(x, z, ground) ?? windsock(x, z, ground) ?? parkedAircraft(x, z, ground);
  if (!pavement && !building) return null;
  return {
    height: building?.base ?? ground,
    surface: footprint ? BLOCK.CONCRETE : (pavement?.surface ?? natural.surface),
    waterLevel: -1,
    biome: 'Lake Tahoe Airport',
    clear: true,
    building,
    fixture: pavement?.fixture,
  };
}

export async function loadAirport(fetcher) {
  const response = await fetcher(new URL('../assets/tahoe/airport-horizon.vtz', import.meta.url));
  if (!response.ok) throw new Error('Could not open the Lake Tahoe Airport model.');
  const buffer = await new Response(
    response.body.pipeThrough(new DecompressionStream('gzip')),
  ).arrayBuffer();
  const head = new DataView(buffer);
  if (buffer.byteLength < 12 || head.getUint32(0) !== 0x54564c31)
    throw new Error('Unrecognized Lake Tahoe Airport model.');
  const quads = head.getUint32(4, true),
    lamps = head.getUint32(8, true);
  if (buffer.byteLength !== 12 + 2 * (quads * 7 + lamps * 4))
    throw new Error('Incomplete Lake Tahoe Airport model.');
  return {
    column: airportColumn,
    quads: new Int16Array(buffer, 12, quads * 7),
    lights: new Int16Array(buffer, 12 + 14 * quads, lamps * 4),
  };
}
