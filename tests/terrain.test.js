import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTerrain,
  BLOCK,
  MATERIALS,
  SEA_LEVEL,
  WORLD_SIZE,
  WORLD_HEIGHT,
  CHUNK_SIZE,
} from '../src/terrain.js';

const center = WORLD_SIZE / 2;

test('identical seeds reproduce terrain regardless of chunk generation order', () => {
  const a = createTerrain('Alder Reach');
  const b = createTerrain('Alder Reach');
  const c = createTerrain('A different survey');
  const first = a.getChunk(126, 129),
    second = a.getChunk(127, 129);
  assert.deepEqual(b.getChunk(127, 129), second);
  assert.deepEqual(b.getChunk(126, 129), first);
  assert.notDeepEqual(c.getChunk(126, 129), first);
  assert.equal(first.length, a.height * CHUNK_SIZE ** 2);
});

test('each world has finite bounds, a solid floor and a waterway', () => {
  const world = createTerrain('envelope');
  for (const [x, y, z] of [
    [-1, 0, 0],
    [0, -1, 0],
    [0, 0, -1],
    [4096, 0, 0],
    [0, 256, 0],
    [0, 0, 4096],
  ]) {
    assert.equal(world.getBlock(x, y, z), BLOCK.AIR);
  }
  assert.equal(world.getBlock(0, 0, 0), BLOCK.STONE);
  assert.equal(world.getBlock(4095, 0, 4095), BLOCK.STONE);
  assert.equal(world.getBlock(center, SEA_LEVEL, center), BLOCK.WATER);
  assert.equal(world.getBlock(center, SEA_LEVEL + 1, center), BLOCK.AIR);
});

test('spawn positions have firm footing and headroom across all terrain presets', () => {
  for (const seed of ['0', 'Alder Reach', 'a-long-seed🌲', -1847, 42]) {
    for (const preset of ['highlands', 'alpine', 'mesa']) {
      const world = createTerrain(seed, preset);
      const spawn = world.getSpawn();
      const { x, y, z } = spawn;
      assert.ok(MATERIALS[world.getBlock(x, y - 1, z)].solid);
      assert.ok(y > SEA_LEVEL);
      assert.ok(!MATERIALS[world.getBlock(x, y, z)].solid);
      assert.ok(!MATERIALS[world.getBlock(x, y + 1, z)].solid);
      assert.ok(Math.abs(Math.hypot(spawn.lookX, spawn.lookZ) - 1) < 1e-9);
      assert.deepEqual(world.getSpawn(), spawn);
    }
  }
});

test('chunk sampling agrees with point sampling through ground and vegetation', () => {
  const world = createTerrain('sample');
  const found = new Set();
  for (let cz = 127; cz <= 129; cz++) {
    for (let cx = 129; cx <= 131; cx++) {
      const chunk = world.getChunk(cx, cz);
      assert.ok(chunk.maxY < WORLD_HEIGHT);
      for (let lz = 0; lz < 16; lz++) {
        for (let lx = 0; lx < 16; lx++) {
          const x = cx * 16 + lx,
            z = cz * 16 + lz;
          const { height, surface } = world.getColumn(x, z);
          assert.equal(world.getBlock(x, height, z), surface);
          for (let y = height + 1; y <= chunk.maxY + 1; y++) {
            const block = chunk[(y * 16 + lz) * 16 + lx];
            assert.equal(world.getBlock(x, y, z), block);
            found.add(block);
          }
        }
      }
    }
  }
  for (const block of [BLOCK.WOOD, BLOCK.LEAVES, BLOCK.FLOWER, BLOCK.FERN])
    assert.ok(found.has(block));
});

test('preset geology gives mesa strata and alpine snow', () => {
  const mesa = createTerrain('Amber', 'mesa');
  const alpine = createTerrain('Amber', 'alpine');
  const seen = new Set();
  for (let z = 0; z < 4096; z += 61) {
    for (let x = 0; x < 4096; x += 61) {
      seen.add(mesa.getColumn(x, z).surface);
      seen.add(alpine.getColumn(x, z).surface);
    }
  }
  for (const block of [BLOCK.OCHRE, BLOCK.TERRACOTTA, BLOCK.SNOW, BLOCK.SAND, BLOCK.GRAVEL])
    assert.ok(seen.has(block));
  const chunk = mesa.getChunk(120, 130);
  for (const block of [BLOCK.STONE, BLOCK.OCHRE, BLOCK.TERRACOTTA, BLOCK.SCRUB])
    assert.ok(chunk.includes(block));
});

test('vast worlds count every metre at either signed edge and cover 2048 vertical cells', () => {
  const edge = 5n * 10n ** 19n;
  const world = createTerrain('last metre', 'alpine', {
    format: 2,
    origin: { x: edge - 16n, z: -edge },
  });
  const frame = world.frame;
  assert.equal(frame.max - frame.min, 10n ** 20n);
  assert.equal(world.height, 2048);
  assert.equal(frame.cellKey(15.9, 2047, 0.1), '49999999999999999999,2047,-50000000000000000000');
  assert.equal(frame.cellKey(14, 2047, 0), '49999999999999999998,2047,-50000000000000000000');
  assert.deepEqual(frame.toLocal(edge - 1n, -edge), { x: 15, z: 0 });
  assert.equal(frame.toLocal(0, 0), null);
  assert.equal(world.inBounds(15, 2047, 0), true);
  assert.equal(world.inBounds(16, 2047, 0), false);
  assert.equal(world.inBounds(15, 2047, -1), false);
  assert.equal(world.inBounds(15, 2048, 0), false);
  assert.equal(world.getBlock(15, 0, 0), BLOCK.STONE);
  assert.equal(world.getBlock(16, 0, 0), BLOCK.AIR);
  assert.throws(() => world.setOrigin({ x: edge, z: 0 }));
  assert.throws(() => world.setOrigin({ x: Number(edge - 1024n), z: 0 }));
});

test('rebasing beyond double precision preserves each terrain, plant and tree voxel', () => {
  const world = createTerrain('far survey', 'highlands', {
    format: 2,
    origin: { x: '49999999999999939008', z: '-49999999999999981600' },
  });
  const origin = world.frame.snapshot();
  const before = world.getChunk(-4, 1);
  const key = world.frame.chunkKey(-4, 1);
  world.setOrigin({ x: BigInt(origin.x) - 64n, z: BigInt(origin.z) + 16n });
  assert.equal(world.frame.chunkKey(0, 0), key);
  const after = world.getChunk(0, 0);
  assert.deepEqual(after.bands, before.bands);
  for (let i = 0; i < CHUNK_SIZE ** 2 * (after.maxY + 2); i++) {
    assert.equal(after.get(i), before.get(i));
  }

  // Moving by 2^40 blocks would silently repeat 32-bit lattice inputs.
  const heights = () => [0, 70, 121, 809, 1905].map((x) => world.getColumn(x, -17).height);
  const first = heights();
  world.setOrigin({ x: world.frame.x - 2n ** 40n, z: world.frame.z });
  assert.notDeepEqual(heights(), first);
});

test('raising sea level shifts the stream and ground while retaining sparse deep layers', () => {
  const shallow = createTerrain('bedrock', 'mesa', { format: 2 });
  const deep = createTerrain('bedrock', 'mesa', { format: 2, seaLevel: 1600 });
  const delta = 1600 - shallow.seaLevel;
  assert.equal(deep.getColumn(0, 0).height - shallow.getColumn(0, 0).height, delta);
  assert.equal(deep.getBlock(0, 1600, 0), BLOCK.WATER);
  assert.equal(deep.getBlock(0, 100, 0), BLOCK.STONE);
  assert.equal(deep.getBlock(0, 1601, 0), BLOCK.AIR);
  const chunk = deep.getChunk(0, 0);
  assert.ok(chunk.minY > 1500);
  assert.ok(chunk.bands.every(([low, high]) => high - low < 64));
  assert.equal(chunk.length, undefined);
});

test('survey lakebed, water plane and low dry ground retain their own elevations', () => {
  const survey = {
    bounds: { minX: -64, minZ: -64, maxX: 64, maxZ: 64 },
    spawn: { x: 0, z: 16, lookX: 0, lookZ: -1 },
    seaLevel: 558,
    sample(x, z) {
      return z < 0
        ? { height: 58, surface: BLOCK.GRAVEL, biome: 'Lake', waterLevel: 558 }
        : { height: 510, surface: BLOCK.GRANITE, biome: 'Granite', waterLevel: -1 };
    },
  };
  const world = createTerrain('basin', 'tahoe', { format: 2, survey });
  const bed = world.getChunk(0, -1);
  assert.deepEqual(bed.bands, [
    [58, 58],
    [558, 558],
  ]);
  assert.equal(world.getBlock(0, 559, -4), BLOCK.AIR);
  assert.equal(world.getBlock(0, 558, -4), BLOCK.WATER);
  assert.equal(world.getBlock(0, 59, -4), BLOCK.WATER);
  assert.equal(world.getBlock(0, 58, -4), BLOCK.GRAVEL);
  assert.equal(world.getBlock(0, 511, 4), BLOCK.AIR);
  assert.equal(world.getSpawn().y, 511);
  assert.ok(Math.abs(world.getColumn(65, 4).height - 510) <= 1);
  world.setOrigin({ x: -32, z: 16 });
  assert.equal(world.getBlock(32, 558, -20), BLOCK.WATER);
});
