import { BLOCK } from './terrain.js';
import { TAHOE_SEA_LEVEL } from './tahoe-terrain.js';

export const KEYS_BOUNDS = Object.freeze({ x: 3850, z: 15250, width: 2450, height: 2550 });
const SEA = TAHOE_SEA_LEVEL;
const DOCK = SEA + 1;
const BRIDGE = SEA + 3;

// Approaches are part of the surveyed Venice Drive centerline. The gate underneath
// separates Lake Tallac and the Main Lagoon. It is a drain, not a third lake entrance.
function weirBridge(x, z) {
  if (x < 5058 || x > 5092 || z < 16936 || z > 16946) return null;
  const outer = z === 16936 || z === 16946;
  const abutment = x <= 5064 || x >= 5085;
  const gate = z === 16941 && !abutment;
  return {
    base: SEA - 3,
    top: BRIDGE + Number(outer),
    blockAt(y) {
      if (y === BRIDGE) return outer ? BLOCK.CONCRETE : BLOCK.ASPHALT;
      if (outer && y === BRIDGE + 1) return BLOCK.STEEL;
      if (y === BRIDGE - 1 || abutment) return BLOCK.CONCRETE;
      if (gate && y <= SEA + 1) return BLOCK.STEEL;
      return BLOCK.AIR;
    },
  };
}

function dockColumn(kind, floor) {
  const deck = Math.max(DOCK, floor + 1);
  const piling = kind === 3;
  return {
    base: floor,
    top: deck + Number(piling),
    blockAt(y) {
      if (y <= floor || y > deck + Number(piling)) return BLOCK.AIR;
      if (piling) return BLOCK.WOOD;
      if (y === deck) return kind === 2 ? BLOCK.WALNUT_PLANKS : BLOCK.PLANKS;
      return BLOCK.AIR;
    },
  };
}

export function createTownWaterfront(bytes) {
  const header = 16;
  const { x, z, width, height } = KEYS_BOUNDS;
  if (bytes.byteLength !== header + width * height)
    throw new Error('Incomplete Tahoe Keys waterfront survey.');
  const view = new DataView(bytes);
  if (
    view.getUint32(0) !== 0x544b5731 ||
    view.getInt32(4, true) !== x ||
    view.getInt32(8, true) !== z ||
    view.getUint16(12, true) !== width ||
    view.getUint16(14, true) !== height
  )
    throw new Error('Unrecognized Tahoe Keys waterfront survey.');
  const cells = new Uint8Array(bytes, header);
  function cell(wx, wz) {
    const ix = Math.floor(wx) - x,
      iz = Math.floor(wz) - z;
    return ix >= 0 && ix < width && iz >= 0 && iz < height ? cells[iz * width + ix] : 0;
  }
  function waterDepth(wx, wz) {
    const ground = cell(wx, wz) & 15;
    return ground >= 1 && ground <= 8 ? 1 + ((ground - 1) % 4) : 0;
  }
  function column(wx, wz, natural) {
    wx = Math.floor(wx);
    wz = Math.floor(wz);
    const code = cell(wx, wz);
    if (!code) return null;
    const ground = code & 15;
    const wet = ground >= 1 && ground <= 8;
    let floor;
    if (wet) {
      const depth = 1 + ((ground - 1) % 4);
      floor = SEA - depth;
      // Outside the channel mouths, retain deeper measured lakebed elevations.
      if (ground >= 5) floor = Math.min(floor, natural.height);
    } else if (ground === 9) floor = SEA;
    else if (ground === 10) floor = SEA + 1;
    else if (ground === 11) floor = Math.max(SEA + 1, Math.min(SEA + 3, natural.height));
    else floor = Math.max(SEA + 1, natural.height);
    const bridge = weirBridge(wx, wz);
    if (bridge) floor = Math.min(floor, SEA - 3);
    const building = bridge ?? (code >> 4 ? dockColumn(code >> 4, floor) : null);
    const beach = ground === 9;
    return {
      height: floor,
      surface: wet
        ? SEA - floor > 3
          ? BLOCK.GRAVEL
          : BLOCK.SAND
        : beach
          ? BLOCK.SAND
          : BLOCK.GRASS,
      waterLevel: wet || bridge ? SEA : -1,
      biome: 'Tahoe Keys',
      clear: true,
      building,
    };
  }
  return { bounds: KEYS_BOUNDS, waterDepth, column };
}

export async function loadTownWaterfront(fetcher = fetch) {
  const response = await fetcher(new URL('../assets/tahoe/slt-waterfront.vtz', import.meta.url));
  if (!response.ok) throw new Error('Could not open the Tahoe Keys waterfront survey.');
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  return createTownWaterfront(await new Response(stream).arrayBuffer());
}
