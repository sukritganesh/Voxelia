import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadTahoeSurvey } from '../src/tahoe-terrain.js';
import { createTerrain, BLOCK } from '../src/terrain.js';
import { BlockStore } from '../src/voxel-mesh.js';

test('the Tahoe preset contains editable town voxels, fixed parking bays and a tiled skyline', async () => {
  const survey = await loadTahoeSurvey(async (url) => new Response(await readFile(url)));
  const terrain = createTerrain('south-shore', 'tahoe', { format: 2, survey });
  const store = new BlockStore(terrain, {});
  const { town } = terrain;
  assert.equal(town.buildings.count, 8973);
  assert.equal(town.parked.length, 5);
  for (const car of town.parked) {
    const { x, y, z } = car;
    for (const dx of [-1, 0, 1])
      for (const dz of [-3, 0, 3]) {
        assert.equal(
          store.at(Math.floor(x) + dx, y - 1, Math.floor(z) + dz),
          BLOCK.ASPHALT,
          car.type,
        );
        assert.equal(store.at(Math.floor(x) + dx, y, Math.floor(z) + dz), BLOCK.AIR, car.type);
      }
  }
  const x = 5784,
    z = 16061,
    y = 559;
  assert.equal(store.at(x, y - 1, z), BLOCK.WATER);
  const dock = store.at(x, y, z);
  assert.ok(dock === BLOCK.PLANKS || dock === BLOCK.WALNUT_PLANKS);
  store.remember(x, y, z, BLOCK.AIR);
  assert.equal(store.at(x, y, z), BLOCK.AIR);
  assert.equal(store.at(x, y - 1, z), BLOCK.WATER);
  assert.equal(terrain.getColumn(10920, 13570).biome, 'Heavenly Village');
  assert.equal(terrain.getColumn(8011, 15015).biome, 'Lakeview Commons');
  const { mesh, tiles } = town.horizon;
  assert.ok(tiles.length > 1 && mesh.length > 0);
  assert.equal(
    tiles.reduce((n, t) => n + t.count, 0),
    mesh.length / 12,
  );
  assert.equal(tiles.at(-1).first + tiles.at(-1).count, mesh.length / 12);
  assert.equal(terrain.getColumn(-2700, 15192).biome, survey.sample(-2700, 15192).biome);
  assert.equal(createTerrain('other', 'highlands', { format: 2 }).town, undefined);
});
