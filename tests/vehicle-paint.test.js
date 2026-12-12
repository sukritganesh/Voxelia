import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ActorMesh } from '../src/actor-mesh.js';
import { BLOCK } from '../src/terrain.js';
import { Boats, BOAT_TYPES } from '../src/boats.js';
import { AircraftFleet, AIRCRAFT_TYPES } from '../src/aircraft.js';
import { Minecarts } from '../src/rails.js';
import { CAR_TYPES } from '../src/car-types.js';
import { Cars } from '../src/cars.js';
import { CART_TYPES, RAIL_BLOCKS } from '../src/rail-catalog.js';

const player = { x: 8, y: 21, z: 20.5, yaw: 0, pitch: 0 };
const hit = { x: 20, y: 20, z: 20 };
const templates = [
  {
    types: BOAT_TYPES,
    fleet: Boats,
    field: 'items',
    store: { at: (_x, y) => (y <= 20 ? BLOCK.WATER : BLOCK.AIR) },
  },
  {
    types: AIRCRAFT_TYPES,
    fleet: AircraftFleet,
    field: 'planes',
    store: { height: 256, at: (_x, y) => (y < 20 ? BLOCK.STONE : BLOCK.AIR) },
  },
  {
    types: CAR_TYPES,
    fleet: Cars,
    field: 'items',
    store: { height: 256, at: (_x, y) => (y <= 20 ? BLOCK.ASPHALT : BLOCK.AIR) },
  },
  {
    types: CART_TYPES,
    fleet: Minecarts,
    field: 'items',
    store: { at: (_x, y) => (y === 20 ? RAIL_BLOCKS.RAIL : y < 20 ? BLOCK.STONE : BLOCK.AIR) },
  },
];

function appearance(fleet) {
  const mesh = new ActorMesh();
  fleet.appendMesh(mesh, [29, 38, 45], [-0.48, 0.57, -0.66]);
  assert.ok(mesh.used > 0);
  return createHash('sha256')
    .update(Buffer.from(mesh.buffer.buffer, 0, mesh.used * 4))
    .digest('hex');
}

for (const { types, fleet: Fleet, field, store } of templates) {
  for (const type of Object.keys(types)) {
    test(`${type} renders its selected finish and retains it through a save`, (t) => {
      let draw = 0;
      t.mock.method(Math, 'random', () => draw);
      const finishes = new Set();
      const stockOnly =
        types === AIRCRAFT_TYPES && !['trainer', 'monoplane', 'floatplane'].includes(type);
      const surface =
        type === 'floatplane'
          ? { height: 256, at: (_x, y) => (y < 20 ? BLOCK.WATER : BLOCK.AIR) }
          : store;
      for (let index = 0; index < 4; index++) {
        draw = (index + 0.5) / 4;
        const fleet = new Fleet(surface);
        const item = fleet.spawn(type, hit, player);
        const expected = stockOnly ? 0 : index;
        assert.equal(item.paint, expected);
        const signature = appearance(fleet);
        finishes.add(signature);
        const save = JSON.parse(JSON.stringify(fleet.snapshot()));
        assert.equal(save[field][0].paint, expected);
        const restored = new Fleet(surface, save);
        assert.equal(restored[field][0].paint, expected);
        assert.equal(appearance(restored), signature);
        if (index === 0) {
          for (const legacyPaint of [undefined, -2, '1', 999]) {
            save[field][0].paint = legacyPaint;
            const old = new Fleet(surface, save);
            assert.equal(old[field][0].paint, 0);
            assert.equal(appearance(old), signature);
          }
        }
      }
      assert.equal(finishes.size, stockOnly ? 1 : 4);
    });
  }
}
