import test from 'node:test';
import assert from 'node:assert/strict';
import { createTerrain, BLOCK } from '../src/terrain.js';
import { portoLuma, LUMA_LANDMARKS } from '../src/luma-world.js';
import { BlockStore } from '../src/voxel-mesh.js';
import { Boats } from '../src/boats.js';
import { Cars } from '../src/cars.js';
import { skyline } from '../src/skyline.js';

test('Porto Luma landmarks resolve on the world, with persistent, physical starter vehicles', () => {
  const survey = portoLuma(),
    terrain = createTerrain('Porto Luma', 'luma', { format: 2, survey });
  const store = new BlockStore(terrain);
  assert.equal(new Set(LUMA_LANDMARKS.map((p) => p.id)).size, LUMA_LANDMARKS.length);
  const spawn = terrain.getSpawn();
  assert.deepEqual([spawn.x, spawn.y, spawn.z], [51.5, 70, 28.5]);
  for (const pin of LUMA_LANDMARKS) {
    const ground = terrain.getColumn(pin.x, pin.z);
    assert.ok(ground.height >= ground.waterLevel || ground.building, pin.name + ' has a landing');
  }
  const { moored, parked } = survey.town;
  const boats = new Boats(store, null, moored),
    cars = new Cars(store, null, parked);
  assert.equal(boats.items.length, moored.length);
  assert.equal(cars.items.length, parked.length);
  for (const b of boats.items) assert.ok(boats.probe(b, b.x, b.y, b.z, b.yaw, 2)?.afloat, b.type);
  for (const c of cars.items)
    assert.equal(store.at(Math.floor(c.x), c.y - 1, Math.floor(c.z)), BLOCK.ASPHALT);
  const saved = boats.snapshot();
  saved.items[0].x += 10;
  const restored = new Boats(store, saved, moored);
  assert.deepEqual(restored.snapshot(), saved);
  assert.deepEqual(new Boats(store, { items: [] }, moored).items, []);
});

test('skyline culling locates roofs in western and southern tiles independently', () => {
  const model = skyline([
    {
      x0: -900,
      z0: 12,
      x1: -888,
      z1: 33,
      base: 69,
      top: 80,
      wall: BLOCK.BRICK,
      roof: BLOCK.COPPER,
    },
    {
      x0: 12,
      z0: -900,
      x1: 33,
      z1: -888,
      base: 69,
      top: 83,
      wall: BLOCK.BRICK,
      roof: BLOCK.COPPER,
    },
  ]);
  assert.deepEqual(
    model.tiles.map((t) => [t.x, t.z]),
    [
      [-768, 256],
      [256, -768],
    ],
  );
});
