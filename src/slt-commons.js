import { BLOCK } from './terrain.js';
import { architectureVariant } from './architecture-catalog.js';
import { TAHOE_SEA_LEVEL as LAKE } from './tahoe-terrain.js';

// Metre coordinates traced on the 2022 USDA aerial (UTM 10N). The curved
// shoreline stays natural; the amphitheatre retains long, level voxel treads.
const shoreline = [
  [7943, 14984],
  [7977, 14979],
  [8000, 14976],
  [8031, 14971],
  [8062, 14964],
  [8104, 14954],
];
const front = (x) => 15002 - 2 * Math.floor((x - 7990) / 8);
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const lerp = (a, b, t) => a + (b - a) * t;

function beachEdge(x) {
  for (let i = 1; i < shoreline.length; i++) {
    const [right, z1] = shoreline[i];
    if (x <= right) {
      const [left, z0] = shoreline[i - 1];
      return Math.round(lerp(z0, z1, (x - left) / (right - left)));
    }
  }
  return shoreline.at(-1)[1];
}

function seat(x, z, height) {
  // Backrests face inland, leaving the lake view open over the front rail.
  for (const [cx, cz] of [
    [8001, 15016],
    [8020, 15012],
    [8039, 15008],
  ]) {
    if (Math.abs(x - cx) > 1 || z < cz || z > cz + 1) continue;
    const back = z === cz + 1;
    return {
      base: height,
      top: height + (back ? 2 : 1),
      blockAt(y) {
        if (y === height + 1) return back ? BLOCK.WALNUT_PLANKS : BLOCK.PLANKS;
        return back && y === height + 2 ? BLOCK.WALNUT_PLANKS : BLOCK.AIR;
      },
    };
  }
  return null;
}

export function createLakeviewCommons(sample) {
  const pin = { x: 8011, z: 15015, lookX: -0.19, lookZ: -0.982 };
  const plaza = clamp(sample(pin.x, pin.z)?.height ?? LAKE + 6, LAKE + 5, LAKE + 7);
  function column(x, z, natural) {
    if (x < 7943 || x > 8104 || z < 14902 || z > 15031 || !natural) return null;
    x = Math.floor(x);
    z = Math.floor(z);
    const populated = (height, surface, building = null) => ({
      height,
      surface,
      waterLevel: height < LAKE ? LAKE : -1,
      biome: 'Lakeview Commons',
      clear: true,
      building,
    });
    // Submerged toe of the concrete launch. Its southern end meets the
    // existing ramp access plotted in the TRPA road layer.
    if (x <= 7963 && z >= 14990) return null;
    if (x >= 7954 && x <= 7960 && z >= 14970 && z < 14990)
      return populated(LAKE - 2 + Math.floor((z - 14969) / 4), BLOCK.CONCRETE);

    const row = z - front(x);
    const amphitheatre = x >= 7989 && x <= 8059;
    if (amphitheatre && row >= 0 && row < 12) {
      const tread = Math.floor(row / 2);
      const height = Math.min(plaza, LAKE + 2 + tread);
      const aisle = x >= 8012 && x <= 8014;
      if (aisle) {
        const rise = row % 2 === 0 && LAKE + 2 + tread <= plaza;
        const step = rise
          ? architectureVariant(BLOCK.CONCRETE_STAIRS, { rotation: 2 })
          : BLOCK.CONCRETE;
        return populated(height, step);
      }
      return populated(height, row % 2 === 0 ? BLOCK.GRANITE : BLOCK.STONE_BRICK);
    }
    // The upper public walk follows the stepped seating. Leave the
    // concession building and the highway outside its footprint.
    if (amphitheatre && row >= 12 && row <= 24) {
      const back = row > 21;
      const height = back ? Math.round(lerp(plaza, natural.height, (row - 21) / 4)) : plaza;
      const surface = back
        ? BLOCK.MEADOW_TURF
        : row === 12 || row === 21
          ? BLOCK.GRANITE
          : BLOCK.CONCRETE;
      return populated(height, surface, back ? null : seat(x, z, height));
    }
    const edge = beachEdge(x);
    const distance = z - edge;
    const topOfBeach = amphitheatre ? front(x) : edge + 12;
    if (z >= topOfBeach) return null;
    // The basin survey samples this shore every 32 m. Restore the sand shelf
    // to the photographed waterline and blend it into the lakebed at both ends.
    const inland = amphitheatre ? 1 : clamp((topOfBeach - z) / 8, 0, 1);
    const blend = clamp(Math.min((x - 7943) / 12, (8104 - x) / 16), 0, 1) * inland;
    if (blend <= 0) return null;
    if (distance < 0 && natural.waterLevel === LAKE && natural.height < LAKE) return null;
    const beach = distance < 0 ? LAKE - 1 : LAKE + Math.min(1, Math.floor(distance / 6));
    const height = Math.round(lerp(natural.height, beach, blend));
    return populated(height, BLOCK.SAND);
  }
  return { pin, column };
}
