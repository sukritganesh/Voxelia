import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createTerrain } from '../src/terrain.js';
import {
  TAHOE_BOUNDS,
  TAHOE_DATUM,
  TAHOE_LANDMARKS,
  TAHOE_SEA_LEVEL,
  loadTahoeSurvey,
} from '../src/tahoe-terrain.js';

test('the packaged Tahoe survey aligns the lake, island, mountains and inland water', async () => {
  let reads = 0;
  const fromDisk = async (url) => {
    reads++;
    return new Response(await readFile(url));
  };
  // Exercise a cold module even when the mesh tests ran in this process first.
  const { loadTahoeSurvey: openColdSurvey } = await import('../src/tahoe-terrain.js?cold-cache');
  const a = openColdSurvey(fromDisk),
    b = openColdSurvey(fromDisk);
  assert.equal(a, b);
  const { sample } = await a;
  assert.equal(reads, 3); // Two survey grids and the airport horizon model.

  // Basin floor, Fannette Island and water immediately west of the island.
  const deep = sample(4288, -11008);
  assert.equal(deep.waterLevel, TAHOE_SEA_LEVEL);
  assert.equal(deep.waterLevel - deep.height, 499);
  const island = sample(-2739, 14321);
  assert.equal(island.waterLevel, -1);
  assert.ok(island.height >= TAHOE_SEA_LEVEL + 15);
  assert.equal(sample(-2892, 14315).waterLevel, TAHOE_SEA_LEVEL);

  // Lower Carson Valley stays dry. Fallen Leaf Lake sits above Tahoe.
  const valley = sample(21109, -2138);
  assert.ok(valley.height < TAHOE_SEA_LEVEL);
  assert.equal(valley.waterLevel, -1);
  assert.ok(sample(160, 20032).waterLevel > TAHOE_SEA_LEVEL + 40);
  const freel = TAHOE_LANDMARKS.find((place) => place.id === 'freel-peak');
  const summit = sample(freel.x, freel.z).height + TAHOE_DATUM;
  assert.ok(Math.abs(summit - 3317) < 16);
  for (const { x, z } of TAHOE_LANDMARKS) assert.equal(sample(x, z).waterLevel, -1);

  assert.ok(sample(TAHOE_BOUNDS.maxX, TAHOE_BOUNDS.maxZ));
  assert.equal(sample(TAHOE_BOUNDS.maxX + 1, 0), null);
  assert.equal(sample(0, NaN), null);
});

test('survey lakes retain their own shore levels across the transition to procedural terrain', async () => {
  const survey = await loadTahoeSurvey(async (url) => new Response(await readFile(url)));
  const terrain = createTerrain('shore-test', 'tahoe', { format: 2, survey });
  for (const [x, z, dx, dz] of [[TAHOE_BOUNDS.maxX, 2112, 1, 0], [-8896, TAHOE_BOUNDS.minZ, 0, -1]]) {
    const edge = terrain.getColumn(x, z);
    assert.ok(edge.waterLevel > edge.height && edge.waterLevel < TAHOE_SEA_LEVEL);
    for (let distance = 1; distance <= 1024; distance++) {
      const column = terrain.getColumn(x + dx * distance, z + dz * distance);
      const previous = terrain.getColumn(x + dx * (distance - 1), z + dz * (distance - 1));
      assert.ok(Math.abs(column.waterLevel - previous.waterLevel) <= 1);
      assert.equal(column.biome === 'Water', column.height < column.waterLevel);
    }
    assert.equal(terrain.getColumn(x + dx * 1024, z + dz * 1024).waterLevel, TAHOE_SEA_LEVEL);
  }
});
