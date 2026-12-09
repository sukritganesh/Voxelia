import { FLUID_BLOCKS, FLUID_MATERIALS } from './fluid-catalog.js';
import { WORKSHOP_BLOCKS, WORKSHOP_MATERIALS } from './workshop-catalog.js';

// All positions are in metres. A chunk is a full-height, 16 m square column.
export const WORLD_SIZE = 4096;
export const WORLD_HEIGHT = 256;
export const CHUNK_SIZE = 16;
export const SEA_LEVEL = 64;

// IDs are stored in world edits and hotbars. Append new materials to preserve saves.
export const BLOCK = Object.freeze({
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  SAND: 4,
  GRAVEL: 5,
  WATER: 6,
  WOOD: 7,
  LEAVES: 8,
  FERN: 9,
  FLOWER: 10,
  SNOW: 11,
  PLANKS: 12,
  BRICK: 13,
  TERRACOTTA: 14,
  OCHRE: 15,
  SCRUB: 16,
  BASALT: 17,
  GRANITE: 18,
  LIMESTONE: 19,
  SLATE: 20,
  MARBLE: 21,
  SANDSTONE: 22,
  COBBLE: 23,
  STONE_BRICK: 24,
  BIRCH_WOOD: 25,
  WALNUT_PLANKS: 26,
  COPPER: 27,
  STEEL: 28,
  CERAMIC_TILE: 29,
  MOSS: 30,
  ...FLUID_BLOCKS,
  ...WORKSHOP_BLOCKS,
});

function material(id, name, color, solid = true, object = false, transparent = false) {
  return Object.freeze({ id, name, color, solid, object, transparent });
}

export const MATERIALS = Object.freeze([
  material(BLOCK.AIR, 'Air', '#d1dbce', false, false, true),
  material(BLOCK.GRASS, 'Grass', '#74974b'),
  material(BLOCK.DIRT, 'Soil', '#896848'),
  material(BLOCK.STONE, 'Stone', '#8b9188'),
  material(BLOCK.SAND, 'Sand', '#dbcc96'),
  material(BLOCK.GRAVEL, 'Gravel', '#979388'),
  material(BLOCK.WATER, 'Water', '#489899', false, false, true),
  material(BLOCK.WOOD, 'Timber', '#78593e'),
  material(BLOCK.LEAVES, 'Leaves', '#447545'),
  material(BLOCK.FERN, 'Fern', '#649348', false, true, true),
  material(BLOCK.FLOWER, 'Wildflower', '#f5cf72', false, true, true),
  material(BLOCK.SNOW, 'Snow', '#e2e8de'),
  material(BLOCK.PLANKS, 'Planks', '#bc9662'),
  material(BLOCK.BRICK, 'Brick', '#ad6853'),
  material(BLOCK.TERRACOTTA, 'Red clay', '#b66e49'),
  material(BLOCK.OCHRE, 'Ochre clay', '#cd965f'),
  material(BLOCK.SCRUB, 'Dry brush', '#977144', false, true, true),
  material(BLOCK.BASALT, 'Basalt', '#555b62'),
  material(BLOCK.GRANITE, 'Granite', '#ad8381'),
  material(BLOCK.LIMESTONE, 'Limestone', '#c8bda1'),
  material(BLOCK.SLATE, 'Slate', '#687d88'),
  material(BLOCK.MARBLE, 'Marble', '#dfded5'),
  material(BLOCK.SANDSTONE, 'Sandstone', '#d5af79'),
  material(BLOCK.COBBLE, 'Cobblestone', '#85877e'),
  material(BLOCK.STONE_BRICK, 'Stone brick', '#91958b'),
  material(BLOCK.BIRCH_WOOD, 'Birch log', '#d8d2b9'),
  material(BLOCK.WALNUT_PLANKS, 'Walnut planks', '#79543f'),
  material(BLOCK.COPPER, 'Copper plate', '#c17e54'),
  material(BLOCK.STEEL, 'Steel panel', '#8a9ca2'),
  material(BLOCK.CERAMIC_TILE, 'Seafoam tile', '#71aaa3'),
  material(BLOCK.MOSS, 'Mossy stone', '#819061'),
  ...FLUID_MATERIALS,
  ...WORKSHOP_MATERIALS,
]);

// Derived flow levels and companion cells belong to the world, never the palette.
export function isEquippable(id) {
  return Number.isInteger(id) && id > BLOCK.AIR && !!MATERIALS[id] && !MATERIALS[id].hidden;
}

const CENTER = WORLD_SIZE / 2;
const CHUNK_AREA = CHUNK_SIZE * CHUNK_SIZE;
const TREE_GRID = 7;
const CANOPY_RADIUS = 3;
const EMPTY_CHUNK = new Uint8Array(CHUNK_AREA * WORLD_HEIGHT);
EMPTY_CHUNK.maxY = -1;

// A 32-bit integer mixer keeps neighbouring cells decorrelated, including at x or z = 0.
function hash(seed, x, z) {
  let h = seed ^ Math.imul(x, 0x1f1f1f1f) ^ Math.imul(z, 0x6c8e9cf5);
  h = Math.imul(h ^ (h >>> 16), 0x21f0aaad);
  h = Math.imul(h ^ (h >>> 15), 0x735a2d97);
  return (h ^ (h >>> 15)) >>> 0;
}

function seedNumber(value) {
  let h = 2166136261;
  for (const char of String(value)) h = Math.imul(h ^ char.codePointAt(0), 16777619);
  return h >>> 0;
}

function unit(h) {
  return h / 0x100000000;
}
function smooth(t) {
  return t * t * (3 - 2 * t);
}
function clamp(t, lo, hi) {
  return Math.max(lo, Math.min(hi, t));
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}

function noise(seed, x, z, scale) {
  x /= scale;
  z /= scale;
  const ix = Math.floor(x),
    iz = Math.floor(z);
  const tx = smooth(x - ix),
    tz = smooth(z - iz);
  const a = lerp(unit(hash(seed, ix, iz)), unit(hash(seed, ix + 1, iz)), tx);
  const b = lerp(unit(hash(seed, ix, iz + 1)), unit(hash(seed, ix + 1, iz + 1)), tx);
  return lerp(a, b, tz);
}

function inWorld(x, z) {
  return x >= 0 && z >= 0 && x < WORLD_SIZE && z < WORLD_SIZE;
}

// The chunk generator stamps every overlapping tree from its unique grid anchor.
// No generation state or neighbouring chunk needs to exist first.
export function createTerrain(seed, preset = 'highlands') {
  const key = seedNumber(seed);
  const mesa = preset === 'mesa';
  const alpine = preset === 'alpine';
  const angle = unit(hash(key, 11, 4)) * Math.PI * 2;
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  const phase = unit(hash(key, 5, 17)) * Math.PI * 2;
  const chunks = new Map();
  let savedSpawn;

  function riverOffset(downstream) {
    const firstBend = Math.sin(downstream / 103 + phase) - Math.sin(phase);
    const nextBend = Math.sin(downstream / 39 - phase) + Math.sin(phase);
    return 31 * firstBend + 9 * nextBend;
  }

  function getColumn(x, z) {
    x = Math.floor(x);
    z = Math.floor(z);
    if (!inWorld(x, z)) return { height: -1, surface: BLOCK.AIR, biome: 'Boundary' };
    const dx = x - CENTER,
      dz = z - CENTER;
    const along = -dx * sin + dz * cos;
    const cross = dx * cos + dz * sin;
    const channel = Math.abs(cross - riverOffset(along));
    const land = noise(key, x, z, 136);
    const ridge = noise(key + 1, x, z, 58);
    const detail = noise(key + 2, x, z, 17) - 0.5;
    const climate = noise(key + 3, x, z, 78);
    const width = (mesa ? 3 : 6) + 7 * noise(key + 4, x, z, 69);
    const banks = smooth(clamp((channel - width * 0.45) / (width + 30), 0, 1));
    let upland;
    if (mesa) {
      const relief = 0.49 * land + 0.51 * ridge + 0.09 * detail;
      // Abrupt, broad benches expose alternating layers in eroded canyon walls.
      const lowerBench = smooth(clamp((relief - 0.38) / 0.09, 0, 1));
      const upperBench = smooth(clamp((relief - 0.58) / 0.06, 0, 1));
      upland = 4 + 21 * lowerBench + 16 * upperBench + 5 * detail;
    } else {
      const mountains = Math.pow(Math.max(0, land * 1.4 - 0.29), 1.8);
      upland = 4 + (alpine ? 83 : 47) * mountains + (alpine ? 30 : 18) * ridge + 7 * detail;
    }

    // A sloping bed and a smooth floodplain make both shallow banks and deep water.
    const bed = -4.5 + 2.2 * detail + Math.min(channel / width, 1) * 2.2;
    let relief = lerp(bed, upland, banks);
    if (!alpine && !mesa) {
      // High ground recedes from the river to leave a walkable floodplain.
      // Vary its grade along the banks instead of cutting a uniform trench.
      const bankRise = (channel - width) * (0.3 + 0.3 * ridge) + detail * 3;
      relief = Math.min(relief, Math.max(bed, bankRise));
    }
    const height = clamp(Math.floor(SEA_LEVEL + relief), 2, WORLD_HEIGHT - 20);
    let surface = BLOCK.GRASS;
    let biome = climate < 0.4 ? 'Meadow' : 'Forest';
    if (height <= SEA_LEVEL + 1) {
      surface = climate > 0.61 ? BLOCK.GRAVEL : BLOCK.SAND;
      biome = height < SEA_LEVEL ? 'Water' : 'Shore';
    } else if (mesa) {
      surface =
        height < SEA_LEVEL + 8 ? BLOCK.SAND : height % 9 < 3 ? BLOCK.OCHRE : BLOCK.TERRACOTTA;
      biome = 'Mesa';
    } else if (alpine && height > SEA_LEVEL + 7 + climate * 18) {
      surface = BLOCK.SNOW;
      biome = 'Summit';
    } else if (height > SEA_LEVEL + (alpine ? 45 : 16) && ridge + detail * 0.65 > 0.66) {
      surface = BLOCK.STONE;
      biome = 'Outcrop';
    }
    return { height, surface, biome };
  }

  function treeAt(cellX, cellZ) {
    const roll = hash(key + 7, cellX, cellZ);
    const x = cellX * TREE_GRID + 1 + ((roll >>> 5) % 5);
    const z = cellZ * TREE_GRID + 1 + ((roll >>> 12) % 5);
    const ground = getColumn(x, z);
    const snowForest = alpine && ground.surface === BLOCK.SNOW && ground.height < SEA_LEVEL + 45;
    if (ground.surface !== BLOCK.GRASS && !snowForest) return null;
    const density = ground.biome === 'Forest' || snowForest ? 0.64 : 0.13;
    if (unit(hash(key + 8, cellX, cellZ)) > density) return null;
    return {
      x,
      z,
      y: ground.height + 1,
      tall: 5 + ((roll >>> 24) % 4),
      pine: alpine || (roll & 3) !== 0,
    };
  }

  function generateChunk(cx, cz) {
    const x0 = cx * CHUNK_SIZE,
      z0 = cz * CHUNK_SIZE;
    const data = new Uint8Array(CHUNK_AREA * WORLD_HEIGHT);
    let maxY = SEA_LEVEL;
    for (let z = 0; z < CHUNK_SIZE; z++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        const wx = x0 + x,
          wz = z0 + z;
        const index = z * CHUNK_SIZE + x;
        const { height, surface } = getColumn(wx, wz);
        const subsoil = surface === BLOCK.SAND || surface === BLOCK.GRAVEL ? surface : BLOCK.DIRT;
        const bedrockTop = Math.max(0, height - 3 - (hash(key + 6, wx, wz) & 1));
        let y = 0;
        const stoneTop = mesa ? Math.min(bedrockTop, SEA_LEVEL - 7) : bedrockTop;
        for (; y <= stoneTop; y++) data[y * CHUNK_AREA + index] = BLOCK.STONE;
        for (; y <= bedrockTop; y++)
          data[y * CHUNK_AREA + index] = y % 9 < 3 ? BLOCK.OCHRE : BLOCK.TERRACOTTA;
        const clay = surface === BLOCK.OCHRE || surface === BLOCK.TERRACOTTA;
        for (; y < height; y++) {
          data[y * CHUNK_AREA + index] = clay
            ? y % 9 < 3
              ? BLOCK.OCHRE
              : BLOCK.TERRACOTTA
            : surface === BLOCK.STONE
              ? BLOCK.STONE
              : subsoil;
        }
        data[height * CHUNK_AREA + index] = surface;
        for (y = height + 1; y <= SEA_LEVEL; y++) data[y * CHUNK_AREA + index] = BLOCK.WATER;
        const plant = hash(key + 9, wx, wz) % 192;
        if (surface === BLOCK.GRASS && plant < 12) {
          data[(height + 1) * CHUNK_AREA + index] = plant < 2 ? BLOCK.FLOWER : BLOCK.FERN;
          maxY = Math.max(maxY, height + 1);
        } else if (mesa && height > SEA_LEVEL + 1 && plant < 3) {
          data[(height + 1) * CHUNK_AREA + index] = BLOCK.SCRUB;
          maxY = Math.max(maxY, height + 1);
        }
        maxY = Math.max(maxY, height);
      }
    }

    function stamp(x, y, z, id) {
      const lx = x - x0,
        lz = z - z0;
      if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) return;
      const offset = y * CHUNK_AREA + lz * CHUNK_SIZE + lx;
      if (
        data[offset] === BLOCK.AIR ||
        MATERIALS[data[offset]].object ||
        (data[offset] === BLOCK.LEAVES && id === BLOCK.WOOD)
      ) {
        data[offset] = id;
        maxY = Math.max(maxY, y);
      }
    }

    const minX = Math.floor((x0 - CANOPY_RADIUS) / TREE_GRID);
    const maxX = Math.floor((x0 + CHUNK_SIZE - 1 + CANOPY_RADIUS) / TREE_GRID);
    const minZ = Math.floor((z0 - CANOPY_RADIUS) / TREE_GRID);
    const maxZ = Math.floor((z0 + CHUNK_SIZE - 1 + CANOPY_RADIUS) / TREE_GRID);
    for (let gridZ = minZ; gridZ <= maxZ; gridZ++) {
      for (let gridX = minX; gridX <= maxX; gridX++) {
        const tree = treeAt(gridX, gridZ);
        if (!tree) continue;
        const { x, y, z, tall, pine } = tree;
        const top = y + tall;
        const radii = pine ? [0, 1, 1, 2, 1, 2] : [1, 2, 3, 2];
        for (let layer = 0; layer < radii.length; layer++) {
          const r = radii[layer];
          for (let dz = -r; dz <= r; dz++) {
            for (let dx = -r; dx <= r; dx++) {
              if (r > 0 && Math.abs(dx) + Math.abs(dz) > r + (r > 1 ? 1 : 0)) continue;
              stamp(x + dx, top - layer, z + dz, BLOCK.LEAVES);
            }
          }
        }
        for (let ty = y; ty < top; ty++) stamp(x, ty, z, BLOCK.WOOD);
      }
    }
    data.maxY = maxY;
    return data;
  }

  function getChunk(cx, cz) {
    if (
      !Number.isInteger(cx) ||
      !Number.isInteger(cz) ||
      !inWorld(cx * CHUNK_SIZE, cz * CHUNK_SIZE)
    )
      return EMPTY_CHUNK;
    const id = cz * (WORLD_SIZE / CHUNK_SIZE) + cx;
    let chunk = chunks.get(id);
    if (!chunk) {
      chunk = generateChunk(cx, cz);
      if (chunks.size >= 192) chunks.delete(chunks.keys().next().value);
      chunks.set(id, chunk);
    }
    return chunk;
  }

  function getBlock(x, y, z) {
    x = Math.floor(x);
    y = Math.floor(y);
    z = Math.floor(z);
    if (!inWorld(x, z) || y < 0 || y >= WORLD_HEIGHT) return BLOCK.AIR;
    const data = getChunk(x >> 4, z >> 4);
    return data[y * CHUNK_AREA + (z & 15) * CHUNK_SIZE + (x & 15)];
  }

  function getSpawn() {
    if (savedSpawn) return { ...savedSpawn };
    // Search from the sunlit riverbank outwards. Test nearby feet/head voxels
    // so a neighbouring canopy cannot trap the player on arrival.
    for (let reach = 0; reach <= 600; reach += 6) {
      for (let i = 0; i < 24; i++) {
        const a = angle + (i * Math.PI) / 12;
        const x = Math.floor(CENTER + (30 + reach) * Math.cos(a));
        const z = Math.floor(CENTER + (30 + reach) * Math.sin(a));
        const { height, surface } = getColumn(x, z);
        if (height < SEA_LEVEL || surface === BLOCK.STONE) continue;
        const y = height + 1;
        if ([0, 1, 2].some((dy) => MATERIALS[getBlock(x, y + dy, z)].solid)) continue;
        const lookLength = Math.hypot(CENTER - x, CENTER - z);
        const lookX = (CENTER - x) / lookLength,
          lookZ = (CENTER - z) / lookLength;
        const obscured = [1, 2, 3, 4, 5, 6].some(
          (distance) =>
            MATERIALS[getBlock(x + 0.5 + lookX * distance, y + 1.5, z + 0.5 + lookZ * distance)]
              .solid,
        );
        if (obscured) continue;
        savedSpawn = { x: x + 0.5, y, z: z + 0.5, lookX, lookZ };
        return { ...savedSpawn };
      }
    }
    // For an unusually long submerged stretch, search the wider map.
    for (let z = 16; z < WORLD_SIZE; z += 29) {
      for (let x = 16; x < WORLD_SIZE; x += 29) {
        const { height } = getColumn(x, z);
        if (height < SEA_LEVEL) continue;
        const y = height + 1;
        if (MATERIALS[getBlock(x, y, z)].solid || MATERIALS[getBlock(x, y + 1, z)].solid) continue;
        savedSpawn = { x: x + 0.5, y, z: z + 0.5, lookX: -cos, lookZ: -sin };
        return { ...savedSpawn };
      }
    }
    throw new Error('Could not locate a land spawn for this seed.');
  }

  return { getBlock, getChunk, getColumn, getSpawn };
}
