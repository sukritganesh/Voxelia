import { BLOCK } from './terrain.js';
import { AIRPORT_MAP } from './tahoe-terrain.js';
import { airportBuildingColumn } from './airport-buildings.js';
import {
  AIRPORT_BEACON,
  AIRPORT_FLOOR,
  AIRPORT_RUNWAY,
  AIRPORT_WIND_CIRCLE,
  airportPavement,
  surveyToAirport,
} from './airport-pavement.js';
import { gradeAirportSurroundings } from './airport-grading.js';

// Keep the tie-downs in their surveyed places relative to the straightened apron.
const apronAircraft = [
  [6493, 20518, false],
  [6453, 20719, false],
  [6412, 20638, true],
].map(([x, z, north]) => {
  const center = surveyToAirport(x, z);
  return { x: Math.floor(center.x), z: Math.floor(center.z), north };
});

function parkedAircraft(x, z, base) {
  for (const plane of apronAircraft) {
    const dx = x - plane.x,
      dz = z - plane.z;
    const along = plane.north ? -dz : -dx;
    const side = Math.abs(plane.north ? dx : dz);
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
  const dx = Math.floor(x) - Math.floor(AIRPORT_WIND_CIRCLE.x);
  if (Math.floor(z) !== AIRPORT_WIND_CIRCLE.z || dx < 0 || dx > 3) return null;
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

export function airportColumn(x, z, natural) {
  if (
    x < AIRPORT_MAP.minX ||
    z < AIRPORT_MAP.minZ ||
    x >= AIRPORT_MAP.minX + AIRPORT_MAP.width ||
    z >= AIRPORT_MAP.minZ + AIRPORT_MAP.height
  )
    return null;
  const pavement = airportPavement(x, z);
  const footprint = airportBuildingColumn(x, z);
  const building =
    footprint ??
    beaconMast(x, z, AIRPORT_FLOOR) ??
    windsock(x, z, AIRPORT_FLOOR) ??
    parkedAircraft(x, z, AIRPORT_FLOOR);
  if (!pavement && !building) return gradeAirportSurroundings(x, z, natural);
  return {
    height: building?.base ?? AIRPORT_FLOOR,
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
    // Pin the long flat strips and apron in the lower-resolution landscape as
    // well. Otherwise a triangle crossing the nearby hillside can tilt a runway.
    meshLines: {
      x: [
        AIRPORT_RUNWAY.north.x - 235,
        AIRPORT_RUNWAY.north.x - 125,
        AIRPORT_RUNWAY.north.x - 90,
        AIRPORT_RUNWAY.north.x - 16,
        AIRPORT_RUNWAY.north.x + 16,
      ],
      z: [
        AIRPORT_RUNWAY.north.z,
        AIRPORT_RUNWAY.north.z + 900,
        AIRPORT_RUNWAY.north.z + 1470,
        AIRPORT_RUNWAY.north.z + 1840,
        Math.floor(AIRPORT_RUNWAY.south.z) - 1,
      ],
    },
    quads: new Int16Array(buffer, 12, quads * 7),
    lights: new Int16Array(buffer, 12 + 14 * quads, lamps * 4),
  };
}
