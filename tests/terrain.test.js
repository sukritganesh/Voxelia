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
  assert.equal(first.length, WORLD_HEIGHT * CHUNK_SIZE ** 2);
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
