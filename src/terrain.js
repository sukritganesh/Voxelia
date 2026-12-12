import { ARCHITECTURE_BLOCKS, architectureMaterials } from './architecture-catalog.js';
import { FENCE_BLOCKS, FENCE_MATERIALS } from './fence-catalog.js';
import { CAR_BLOCKS, CAR_MATERIALS } from './car-types.js';
import { LUMA_BLOCKS, LUMA_MATERIALS } from './luma-materials.js';
import { TOWN_BLOCKS, TOWN_MATERIALS } from './town-materials.js';
import { EXPEDITION_BLOCKS, EXPEDITION_MATERIALS } from './expedition-catalog.js';
import { RAIL_BLOCKS, RAIL_MATERIALS } from './rail-catalog.js';
import { ADVENTURE_BLOCKS, ADVENTURE_MATERIALS } from './adventure-catalog.js';
import { AIRFIELD_BLOCKS, AIRFIELD_MATERIALS } from './airfield-materials.js';
import { FLUID_BLOCKS, FLUID_MATERIALS } from './fluid-catalog.js';
import { WORKSHOP_BLOCKS, WORKSHOP_MATERIALS } from './workshop-catalog.js';
import { OUTDOOR_BLOCKS, OUTDOOR_MATERIALS } from './outdoor-catalog.js';
import { CoordinateFrame, floorDiv, LEGACY_HEIGHT, LEGACY_SIZE } from './world-coordinates.js';
export { WORLD_EXTENT } from './world-coordinates.js';

// All positions are in metres. A chunk is a full-height, 16 m square column.
// The numeric size is kept for callers generating first-generation saves.
export const WORLD_SIZE = LEGACY_SIZE;
export const WORLD_HEIGHT = 2048;
export const CHUNK_SIZE = 16;
export const SEA_LEVEL = 64;
export const MIN_SEA_LEVEL = 8;
export const MAX_SEA_LEVEL = 1760;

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
  ...OUTDOOR_BLOCKS,
  ...AIRFIELD_BLOCKS,
  ...ADVENTURE_BLOCKS,
  ...RAIL_BLOCKS,
  ...EXPEDITION_BLOCKS,
  ...TOWN_BLOCKS,
  ...CAR_BLOCKS,
  ...LUMA_BLOCKS,
  ...ARCHITECTURE_BLOCKS,
  ...FENCE_BLOCKS,
  FLOATPLANE: 445,
});

function material(id, name, color, solid = true, object = false, transparent = false) {
  return Object.freeze({ id, name, color, solid, object, transparent });
}

const existingMaterials = [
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
  ...OUTDOOR_MATERIALS,
  ...AIRFIELD_MATERIALS,
  ...ADVENTURE_MATERIALS,
  ...RAIL_MATERIALS,
  ...EXPEDITION_MATERIALS,
  ...TOWN_MATERIALS,
  ...CAR_MATERIALS,
  ...LUMA_MATERIALS,
];
export const MATERIALS = Object.freeze([
  ...existingMaterials,
  ...architectureMaterials(BLOCK, existingMaterials),
  ...FENCE_MATERIALS,
  Object.freeze({
    id: BLOCK.FLOATPLANE,
    name: 'Highwing 172 Floatplane',
    aircraft: 'floatplane',
    color: '#579393',
  }),
]);

// Derived flow levels and companion cells belong to the world, never the palette.
export function isEquippable(id) {
  return Number.isInteger(id) && id > BLOCK.AIR && !!MATERIALS[id] && !MATERIALS[id].hidden;
}

const CHUNK_AREA = CHUNK_SIZE * CHUNK_SIZE;
const TREE_GRID = 7;
const CANOPY_RADIUS = 3;
const EMPTY_CHUNK = Object.freeze({ get: () => BLOCK.AIR, minY: 0, maxY: -1, bands: [] });
const EMPTY_LEGACY_CHUNK = new Uint8Array(CHUNK_AREA * LEGACY_HEIGHT);
EMPTY_LEGACY_CHUNK.maxY = -1;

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

// Each noise lattice splits its origin into a large integer tile and a small
// remainder. The hot path hashes local numbers; crossing a tile mixes in the
// exact high digits. Both sides of a rebase evaluate the same lattice corners.
function noiseGrid(frame, scale) {
  const tile = 1048576;
  const axis = (origin) => {
    const cell = floorDiv(origin, BigInt(scale));
    const high = floorDiv(cell, BigInt(tile));
    return {
      high,
      low: Number(cell - high * BigInt(tile)),
      rem: Number(origin - cell * BigInt(scale)),
    };
  };
  const gx = axis(frame.x),
    gz = axis(frame.z);
  const salts = new Map();
  let lastTX, lastTZ, lastSalt;
  function lattice(seed, ix, iz) {
    ix += gx.low;
    iz += gz.low;
    const tx = Math.floor(ix / tile),
      tz = Math.floor(iz / tile);
    if (tx !== lastTX || tz !== lastTZ) {
      const index = tx + ',' + tz;
      lastSalt = salts.get(index);
      if (lastSalt === undefined) {
        lastSalt = seedNumber(gx.high + BigInt(tx) + '/' + (gz.high + BigInt(tz)));
        if (salts.size >= 32) salts.clear();
        salts.set(index, lastSalt);
      }
      lastTX = tx;
      lastTZ = tz;
    }
    return hash(seed ^ lastSalt, ix - tx * tile, iz - tz * tile);
  }
  // Consecutive voxel columns usually interpolate the same four lattice values.
  let lastSeed, lastX, lastZ, northwest, northeast, southwest, southeast;
  function sample(seed, x, z) {
    const px = x + gx.rem,
      pz = z + gz.rem;
    const ix = Math.floor(px / scale),
      iz = Math.floor(pz / scale);
    const tx = smooth((px - ix * scale) / scale),
      tz = smooth((pz - iz * scale) / scale);
    if (ix !== lastX || iz !== lastZ || seed !== lastSeed) {
      northwest = unit(lattice(seed, ix, iz));
      northeast = unit(lattice(seed, ix + 1, iz));
      southwest = unit(lattice(seed, ix, iz + 1));
      southeast = unit(lattice(seed, ix + 1, iz + 1));
      lastX = ix;
      lastZ = iz;
      lastSeed = seed;
    }
    return lerp(lerp(northwest, northeast, tx), lerp(southwest, southeast, tx), tz);
  }
  return { lattice, sample, shiftX: gx.rem, shiftZ: gz.rem };
}

// The chunk generator stamps every overlapping tree from its unique grid anchor.
// No generation state or neighbouring chunk needs to exist first.
export function createTerrain(seed, preset = 'highlands', options = {}) {
  const vast = options.format === 2;
  const frame = new CoordinateFrame(vast, options.origin);
  const heightLimit = vast ? WORLD_HEIGHT : LEGACY_HEIGHT;
  const survey = vast ? options.survey : null;
  const proceduralLevel =
    vast && Number.isInteger(options.seaLevel)
      ? clamp(options.seaLevel, MIN_SEA_LEVEL, MAX_SEA_LEVEL)
      : SEA_LEVEL;
  const level = survey?.seaLevel ?? proceduralLevel;
  const garden = options.garden === true && !survey;
  const meadowPlants = [
    BLOCK.DAISIES,
    BLOCK.BLUEBELLS,
    BLOCK.CONEFLOWER,
    BLOCK.GOLDENROD,
    BLOCK.BUNCHGRASS,
    BLOCK.SUNFLOWER,
    BLOCK.HUCKLEBERRY,
  ];
  const bankPlants = [BLOCK.MARIGOLD, BLOCK.IRIS, BLOCK.SEDGE, BLOCK.REEDS];
  const uplandPlants = [BLOCK.FIREWEED, BLOCK.JUNIPER, BLOCK.BLUEBELLS, BLOCK.BUNCHGRASS];
  const desertPlants = [BLOCK.AGAVE, BLOCK.SAGEBRUSH, BLOCK.PRICKLY_PEAR];
  const key = seedNumber(seed);
  const mesa = preset === 'mesa';
  const alpine = preset === 'alpine';
  const angle = unit(hash(key, 11, 4)) * Math.PI * 2;
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  const phase = unit(hash(key, 5, 17)) * Math.PI * 2;
  const chunks = new Map();
  const grids = new Map();
  let savedSpawn, center, treeGrid, meterGrid, riverX;
  function prepareFrame() {
    chunks.clear();
    grids.clear();
    savedSpawn = null;
    center = frame.toLocal(vast ? 0 : LEGACY_SIZE / 2, vast ? 0 : LEGACY_SIZE / 2);
    if (vast) {
      for (const scale of [1, 7, 17, 58, 69, 78, 136, 917, 4319])
        grids.set(scale, noiseGrid(frame, scale));
      treeGrid = grids.get(TREE_GRID);
      meterGrid = grids.get(1);
      riverX = Number(frame.x % 2400n);
    } else {
      const ox = Number(frame.x),
        oz = Number(frame.z);
      treeGrid = {
        shiftX: ox % TREE_GRID,
        shiftZ: oz % TREE_GRID,
        lattice: (seed, x, z) =>
          hash(seed, x + Math.floor(ox / TREE_GRID), z + Math.floor(oz / TREE_GRID)),
      };
      meterGrid = { lattice: (seed, x, z) => hash(seed, x + ox, z + oz) };
    }
  }
  prepareFrame();
  function terrainNoise(seed, x, z, scale) {
    return vast ? grids.get(scale).sample(seed, x, z) : noise(seed, x, z, scale);
  }
  function riverOffset(downstream) {
    const firstBend = Math.sin(downstream / 103 + phase) - Math.sin(phase);
    const nextBend = Math.sin(downstream / 39 - phase) + Math.sin(phase);
    return 31 * firstBend + 9 * nextBend;
  }

  const homeBend = vast ? noiseGrid({ x: 0n, z: 0n }, 917).sample(key + 21, 0, 0) : 0;

  function getColumn(x, z) {
    x = Math.floor(x);
    z = Math.floor(z);
    if (!frame.contains(x, z))
      return { height: -1, surface: BLOCK.AIR, biome: 'Boundary', waterLevel: -1 };
    // Convert to survey metres only inside its bounded neighbourhood.
    let edge = null,
      edgeDistance = 0;
    if (survey && center) {
      const tx = x - center.x,
        tz = z - center.z;
      const { minX, maxX, minZ, maxZ } = survey.bounds;
      const ex = clamp(tx, minX, maxX),
        ez = clamp(tz, minZ, maxZ);
      edgeDistance = Math.hypot(tx - ex, tz - ez);
      if (edgeDistance === 0) {
        const natural = survey.sample(tx, tz);
        return (
          survey.airport?.column(tx, tz, natural) ?? survey.town?.column(tx, tz, natural) ?? natural
        );
      }
      if (edgeDistance < 1024) edge = survey.sample(ex, ez);
    }
    let channel;
    if (vast) {
      // A valley meanders through aperiodic ridges. Wrapping this term before
      // taking its sine keeps adjacent metres distinct at the edge of the map.
      const bends = terrainNoise(key + 21, x, z, 917) - homeBend;
      const phaseX = (((x + riverX) % 2400) + 2400) % 2400;
      const fraction = phaseX / 2400 + 0.34 * bends;
      channel = Math.abs((Math.sin(Math.PI * fraction) * 2400) / Math.PI);
    } else {
      const dx = x - center.x,
        dz = z - center.z;
      const along = -dx * sin + dz * cos;
      channel = Math.abs(dx * cos + dz * sin - riverOffset(along));
      // Legacy interpolation and hashes use original map coordinates.
      x += Number(frame.x);
      z += Number(frame.z);
    }
    const land = terrainNoise(key, x, z, 136);
    const ridge = terrainNoise(key + 1, x, z, 58);
    const detail = terrainNoise(key + 2, x, z, 17) - 0.5;
    const climate = terrainNoise(key + 3, x, z, 78);
    const width = (mesa ? 3 : 6) + 7 * terrainNoise(key + 4, x, z, 69);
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

    if (vast) {
      const massif = Math.max(0, terrainNoise(key + 22, x, z, 4319) * 1.7 - 0.72);
      upland += Math.pow(massif, 2) * (alpine ? 1450 : mesa ? 350 : 700);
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
    let waterLevel = level;
    if (edge) {
      const t = smooth(edgeDistance / 1024);
      relief = lerp(edge.height - level, relief, t);
      // Some mapped lakes cross the survey edge hundreds of metres below Tahoe.
      // Blend their water surfaces along with their beds. Dry valleys start with
      // the local water table below ground, clear of the shoreline material band.
      const edgeWater = edge.waterLevel >= 0 ? edge.waterLevel : Math.min(level, edge.height - 2);
      waterLevel = Math.round(lerp(edgeWater, level, t));
    }
    const height = clamp(Math.floor(level + relief), 2, heightLimit - 20);
    let surface = BLOCK.GRASS;
    let biome = climate < 0.4 ? 'Meadow' : 'Forest';
    if (height <= waterLevel + 1) {
      surface = climate > 0.61 ? BLOCK.GRAVEL : BLOCK.SAND;
      biome = height < waterLevel ? 'Water' : 'Shore';
    } else if (mesa) {
      surface = height < level + 8 ? BLOCK.SAND : height % 9 < 3 ? BLOCK.OCHRE : BLOCK.TERRACOTTA;
      biome = 'Mesa';
    } else if (alpine && height > level + 7 + climate * 18) {
      surface = BLOCK.SNOW;
      biome = 'Summit';
    } else if (height > level + (alpine ? 45 : 16) && ridge + detail * 0.65 > 0.66) {
      surface = BLOCK.STONE;
      biome = 'Outcrop';
    }
    return { height, surface, biome, waterLevel };
  }

  function treeAt(cellX, cellZ) {
    const roll = treeGrid.lattice(key + 7, cellX, cellZ);
    const x = cellX * TREE_GRID - treeGrid.shiftX + 1 + ((roll >>> 5) % 5);
    const z = cellZ * TREE_GRID - treeGrid.shiftZ + 1 + ((roll >>> 12) % 5);
    const ground = getColumn(x, z);
    const snowForest = alpine && ground.surface === BLOCK.SNOW && ground.height < level + 45;
    if (ground.clear || (ground.surface !== BLOCK.GRASS && !snowForest)) return null;
    const density = ground.biome === 'Forest' || snowForest ? 0.64 : 0.13;
    if (unit(treeGrid.lattice(key + 8, cellX, cellZ)) > density) return null;
    return {
      x,
      z,
      y: ground.height + 1,
      tall: 5 + ((roll >>> 24) % 4),
      variety: (roll >>> 18) % 3,
      pine: !!survey || alpine || (roll & 3) !== 0,
    };
  }

  function generateChunk(cx, cz) {
    const x0 = cx * CHUNK_SIZE,
      z0 = cz * CHUNK_SIZE;
    // A column's deep rock, soil and water are intervals. Only trees and plants
    // need individual voxels. Memory per chunk is independent of its altitude.
    const heights = new Uint16Array(CHUNK_AREA);
    const surfaces = new Uint16Array(CHUNK_AREA);
    const soil = new Uint8Array(CHUNK_AREA);
    const water = new Int16Array(CHUNK_AREA);
    const decor = new Map();
    let cleared, lamps;
    let minGround = heightLimit,
      maxGround = 0,
      minWater = heightLimit,
      maxWater = -1;
    for (let z = 0; z < CHUNK_SIZE; z++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        const wx = x0 + x,
          wz = z0 + z;
        const index = z * CHUNK_SIZE + x;
        const column = getColumn(wx, wz);
        const { height, surface, waterLevel } = column;
        heights[index] = height;
        surfaces[index] = surface;
        soil[index] = 3 + (meterGrid.lattice(key + 6, wx, wz) & 1);
        water[index] = waterLevel;
        minGround = Math.min(minGround, height);
        maxGround = Math.max(maxGround, height);
        if (waterLevel > height) {
          minWater = Math.min(minWater, waterLevel);
          maxWater = Math.max(maxWater, waterLevel);
        }
        if (column.clear) {
          (cleared ??= new Uint8Array(CHUNK_AREA))[index] = 1;
          const place = (y, id) => {
            const address = y * CHUNK_AREA + index;
            decor.set(address, id);
            if (survey?.generatedLights && MATERIALS[id].light)
              (lamps ??= new Map()).set(address, MATERIALS[id].light.radius);
            maxGround = Math.max(maxGround, y);
          };
          if (column.fixture) place(height + 1, column.fixture);
          const building = column.building;
          if (building) {
            for (let y = height + 1; y <= building.top; y++) {
              const id = building.blockAt(y);
              if (id) place(y, id);
            }
          }
          continue;
        }
        const roll = meterGrid.lattice(key + 9, wx, wz);
        const plant = roll % 192;
        if (surface === BLOCK.GRASS && plant < 12) {
          let id = plant < 2 ? BLOCK.FLOWER : BLOCK.FERN;
          if (garden && plant < 2) {
            const patch = height < level + 3 ? bankPlants : alpine ? uplandPlants : meadowPlants;
            id = patch[(roll >>> 12) % patch.length];
          }
          decor.set((height + 1) * CHUNK_AREA + index, id);
          maxGround = Math.max(maxGround, height + 1);
        } else if (mesa && height > level + 1 && plant < 3) {
          const id =
            garden && plant === 0 ? desertPlants[(roll >>> 12) % desertPlants.length] : BLOCK.SCRUB;
          decor.set((height + 1) * CHUNK_AREA + index, id);
          maxGround = Math.max(maxGround, height + 1);
        }
      }
    }
    function get(index) {
      const column = index & 255;
      const y = Math.floor(index / CHUNK_AREA);
      const height = heights[column],
        surface = surfaces[column];
      if (y < 0) return BLOCK.AIR;
      if (y === height) return surface;
      if (y > height) return decor.get(index) ?? (y <= water[column] ? BLOCK.WATER : BLOCK.AIR);
      const bedrockTop = Math.max(0, height - soil[column]);
      if (y <= bedrockTop && (!mesa || y <= level - 7)) return BLOCK.STONE;
      if (mesa && (y <= bedrockTop || surface === BLOCK.OCHRE || surface === BLOCK.TERRACOTTA))
        return y % 9 < 3 ? BLOCK.OCHRE : BLOCK.TERRACOTTA;
      if (
        surface === BLOCK.SAND ||
        surface === BLOCK.GRAVEL ||
        surface === BLOCK.STONE ||
        surface === BLOCK.GRANITE ||
        surface === BLOCK.SLATE
      )
        return surface;
      return BLOCK.DIRT;
    }

    function stamp(x, y, z, id) {
      const lx = x - x0,
        lz = z - z0;
      if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || y >= heightLimit) return;
      if (cleared?.[lz * CHUNK_SIZE + lx]) return;
      const offset = y * CHUNK_AREA + lz * CHUNK_SIZE + lx;
      const previous = get(offset);
      if (
        previous === BLOCK.AIR ||
        MATERIALS[previous].object ||
        ((previous === BLOCK.LEAVES ||
          (previous >= BLOCK.CEDAR_LEAVES && previous <= BLOCK.MAPLE_LEAVES)) &&
          (id === BLOCK.WOOD || (id >= BLOCK.CEDAR_LOG && id <= BLOCK.MAPLE_LOG)))
      ) {
        decor.set(offset, id);
        maxGround = Math.max(maxGround, y);
      }
    }

    const treeX = x0 + treeGrid.shiftX,
      treeZ = z0 + treeGrid.shiftZ;
    const minX = Math.floor((treeX - CANOPY_RADIUS) / TREE_GRID);
    const maxX = Math.floor((treeX + CHUNK_SIZE - 1 + CANOPY_RADIUS) / TREE_GRID);
    const minZ = Math.floor((treeZ - CANOPY_RADIUS) / TREE_GRID);
    const maxZ = Math.floor((treeZ + CHUNK_SIZE - 1 + CANOPY_RADIUS) / TREE_GRID);
    for (let gridZ = minZ; gridZ <= maxZ; gridZ++) {
      for (let gridX = minX; gridX <= maxX; gridX++) {
        const tree = treeAt(gridX, gridZ);
        if (!tree) continue;
        const { x, y, z, tall, pine } = tree;
        const top = y + tall;
        const trunk = !garden
          ? BLOCK.WOOD
          : pine
            ? tree.variety
              ? BLOCK.PINE_LOG
              : BLOCK.CEDAR_LOG
            : tree.variety
              ? BLOCK.ASPEN_LOG
              : BLOCK.MAPLE_LOG;
        const crown = !garden ? BLOCK.LEAVES : BLOCK.CEDAR_LEAVES + (trunk - BLOCK.CEDAR_LOG);
        const radii = pine ? [0, 1, 1, 2, 1, 2] : [1, 2, 3, 2];
        for (let layer = 0; layer < radii.length; layer++) {
          const r = radii[layer];
          for (let dz = -r; dz <= r; dz++) {
            for (let dx = -r; dx <= r; dx++) {
              if (r > 0 && Math.abs(dx) + Math.abs(dz) > r + (r > 1 ? 1 : 0)) continue;
              stamp(x + dx, top - layer, z + dz, crown);
            }
          }
        }
        for (let ty = y; ty < top; ty++) stamp(x, ty, z, trunk);
      }
    }
    const bands = [[minGround, maxGround]];
    if (minWater <= maxWater) bands.push([minWater, maxWater]);
    const maxY = Math.max(maxGround, maxWater);
    if (vast) return { get, bands, minY: minGround, maxY, cleared, lamps };

    // The v0.3 meshing and test APIs also allow direct indexed byte access.
    const data = new Uint8Array(LEGACY_HEIGHT * CHUNK_AREA);
    for (let i = 0; i < (maxY + 1) * CHUNK_AREA; i++) data[i] = get(i);
    data.maxY = maxY;
    data.minY = minGround;
    data.bands = bands;
    data.cleared = cleared;
    return data;
  }

  function getChunk(cx, cz) {
    if (
      !Number.isInteger(cx) ||
      !Number.isInteger(cz) ||
      !frame.contains(cx * CHUNK_SIZE, cz * CHUNK_SIZE)
    )
      return vast ? EMPTY_CHUNK : EMPTY_LEGACY_CHUNK;
    const id = cx + ',' + cz;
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
    if (!frame.contains(x, z) || y < 0 || y >= heightLimit) return BLOCK.AIR;
    const data = getChunk(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE));
    const index = y * CHUNK_AREA + (z & 15) * CHUNK_SIZE + (x & 15);
    return vast ? data.get(index) : data[index];
  }

  function getSpawn() {
    if (savedSpawn) return { ...savedSpawn };
    let anchor = center;
    if (survey) {
      anchor = frame.toLocal(survey.spawn.x, survey.spawn.z);
      if (anchor && frame.contains(anchor.x, anchor.z) && Math.hypot(anchor.x, anchor.z) < 100000) {
        const { x, z } = anchor;
        const { height, waterLevel } = getColumn(x, z);
        let y = Math.max(height + 1, waterLevel + 1);
        while (MATERIALS[getBlock(x, y, z)].solid || MATERIALS[getBlock(x, y + 1, z)].solid) y++;
        savedSpawn = {
          x: x + 0.5,
          y,
          z: z + 0.5,
          lookX: survey.spawn.lookX,
          lookZ: survey.spawn.lookZ,
        };
        return { ...savedSpawn };
      }
    }
    if (!anchor || Math.hypot(anchor.x, anchor.z) > 100000) anchor = { x: 0, z: 0 };
    // Search from the riverbank outwards. Check for canopies at eye level.
    for (let reach = 0; reach <= 600; reach += 6) {
      for (let i = 0; i < 24; i++) {
        const a = angle + (i * Math.PI) / 12;
        const x = Math.floor(anchor.x + (30 + reach) * Math.cos(a));
        const z = Math.floor(anchor.z + (30 + reach) * Math.sin(a));
        const { height, surface, waterLevel } = getColumn(x, z);
        if (height < 0 || height < waterLevel || surface === BLOCK.STONE) continue;
        const y = height + 1;
        if ([0, 1, 2].some((dy) => MATERIALS[getBlock(x, y + dy, z)].solid)) continue;
        const lookLength = Math.hypot(anchor.x - x, anchor.z - z);
        const lookX = (anchor.x - x) / lookLength,
          lookZ = (anchor.z - z) / lookLength;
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
    if (!vast) {
      // Preserve the original fallback for a classic seed with an unusually wide river.
      for (let gz = 16; gz < LEGACY_SIZE; gz += 29) {
        for (let gx = 16; gx < LEGACY_SIZE; gx += 29) {
          const x = gx - Number(frame.x),
            z = gz - Number(frame.z);
          const { height } = getColumn(x, z);
          if (height < level) continue;
          const y = height + 1;
          if (MATERIALS[getBlock(x, y, z)].solid || MATERIALS[getBlock(x, y + 1, z)].solid)
            continue;
          savedSpawn = { x: x + 0.5, y, z: z + 0.5, lookX: -cos, lookZ: -sin };
          return { ...savedSpawn };
        }
      }
    }
    // Bound the fallback cost even when restoring in the middle of a deep lake.
    const x = anchor.x,
      z = anchor.z;
    const column = getColumn(x, z);
    let y = Math.max(column.height, column.waterLevel) + 1;
    while (MATERIALS[getBlock(x, y, z)].solid || MATERIALS[getBlock(x, y + 1, z)].solid) y++;
    savedSpawn = { x: x + 0.5, y, z: z + 0.5, lookX: -cos, lookZ: -sin };
    return { ...savedSpawn };
  }

  return {
    getBlock,
    getChunk,
    getColumn,
    getSpawn,
    frame,
    preset,
    airport: survey?.airport,
    town: survey?.town,
    generatedLights: !!survey?.generatedLights,
    height: heightLimit,
    seaLevel: level,
    inBounds: (x, y, z) => y >= 0 && y < heightLimit && frame.contains(x, z),
    setOrigin(origin) {
      frame.setOrigin(origin);
      prepareFrame();
    },
  };
}
