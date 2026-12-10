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
  const reads = [];
  const fromDisk = async (url) => {
    reads.push(url.pathname.split('/').pop());
    return new Response(await readFile(url));
  };
  // Exercise a cold module even when the mesh tests ran in this process first.
  const { loadTahoeSurvey: openColdSurvey } = await import('../src/tahoe-terrain.js?cold-cache');
  const a = openColdSurvey(fromDisk),
    b = openColdSurvey(fromDisk);
  assert.equal(a, b);
  const survey = await a,
    { sample } = survey;
  const terrain = createTerrain('town-landings', 'tahoe', { format: 2, survey });
  assert.deepEqual(
    reads.sort(),
    [
      'basin.vtz',
      'emerald.vtz',
      'airport-horizon.vtz',
      'slt-cover.vtz',
      'slt-waterfront.vtz',
      'south-buildings.vtz',
      'slt-streets.vtz',
    ].sort(),
  );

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
  for (const { id, x, z } of TAHOE_LANDMARKS) {
    const column = terrain.getColumn(x, z);
    if (id === 'tahoe-keys-marina') {
      assert.ok(column.building.top > column.waterLevel);
      assert.ok(column.building.blockAt(column.building.top));
    } else assert.equal(column.waterLevel, -1, id);
  }

  assert.ok(sample(TAHOE_BOUNDS.maxX, TAHOE_BOUNDS.maxZ));
  assert.equal(sample(TAHOE_BOUNDS.maxX + 1, 0), null);
  assert.equal(sample(0, NaN), null);
});

test('survey lakes retain their own shore levels across the transition to procedural terrain', async () => {
  const survey = await loadTahoeSurvey(async (url) => new Response(await readFile(url)));
  const terrain = createTerrain('shore-test', 'tahoe', { format: 2, survey });
  for (const [x, z, dx, dz] of [
    [TAHOE_BOUNDS.maxX, 2112, 1, 0],
    [-8896, TAHOE_BOUNDS.minZ, 0, -1],
  ]) {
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
