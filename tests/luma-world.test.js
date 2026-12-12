import test from 'node:test';
import assert from 'node:assert/strict';
import { createTerrain, BLOCK } from '../src/terrain.js';
import { portoLuma, LUMA_LANDMARKS } from '../src/luma-world.js';
import { BlockStore } from '../src/voxel-mesh.js';
import { AircraftFleet } from '../src/aircraft.js';
import { Boats } from '../src/boats.js';
import { Cars } from '../src/cars.js';
import { skyline } from '../src/skyline.js';
import { Game } from '../src/game.js';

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

test('the Hibiscus Bay floatplane can be boarded from the pier and flown east into the bay', () => {
  const survey = portoLuma();
  const store = new BlockStore(createTerrain('Porto Luma', 'luma', { format: 2, survey }));
  const fleet = new AircraftFleet(store, { planes: survey.town.aircraft });
  const player = { x: 565.5, y: 66, z: -3356.75, yaw: 0, pitch: 0 };
  assert.ok(fleet.interact(player), 'cockpit within reach from the jetty');
  const plane = fleet.pilot;
  const rotate = new Set(['KeyW', 'ArrowDown']),
    climb = new Set(['KeyW']);
  for (let frame = 0; frame < 850; frame++)
    assert.equal(fleet.update(0.025, player, plane.grounded ? rotate : climb), null);
  assert.equal(plane.grounded, false);
  assert.ok(plane.x > 750 && plane.y > survey.seaLevel + 10);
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

test('a visitor can walk from the tower entrance through all seven flights to the belfry', () => {
  const game = Object.create(Game.prototype);
  const terrain = createTerrain('Porto Luma', 'luma', { format: 2, survey: portoLuma() });
  game.store = new BlockStore(terrain);
  game.player = { x: 32.5, y: 70, z: -32.5, yaw: 0, pitch: 0 };
  game.keys = new Set(['KeyW']);
  game.velocity = 0;
  game.grounded = true;
  game.options = {};
  game.editCell = (x, y, z, id) => game.store.remember(x, y, z, id);
  game.flushEdits = () => {};
  const atDoor = { x: 32, y: 70, z: -34 };
  game.toggleHinge({ ...atDoor, id: game.store.at(atDoor.x, atDoor.y, atDoor.z) });
  function walkTo(x, z) {
    const p = game.player;
    for (let frame = 0; frame < 300; frame++) {
      const dx = x - p.x,
        dz = z - p.z;
      if (Math.hypot(dx, dz) < 0.04) return;
      p.yaw = Math.atan2(dx, -dz);
      game.step(1 / 100);
    }
    assert.fail(`Route to ${x},${z} blocked at ${p.x},${p.y},${p.z}`);
  }
  walkTo(32.5, -37.5);
  walkTo(37.5, -37.5);
  for (let floor = 1; floor <= 7; floor++) {
    walkTo(37.5, -44.5);
    assert.ok(Math.abs(game.player.y - (70 + floor * 5)) < 0.001);
    walkTo(36.5, -44.5);
    if (floor < 7) {
      walkTo(36.5, -37.5);
      walkTo(37.5, -37.5);
    }
  }
});
