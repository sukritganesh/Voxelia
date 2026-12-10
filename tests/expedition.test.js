import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK, MATERIALS, createTerrain } from '../src/terrain.js';
import { EQUIPPABLE_MATERIALS, groups } from '../src/material-picker.js';
import { fixtureBoxes, placementCells } from '../src/workshop.js';
import { traceCells } from '../src/voxel-ray.js';
import { WorldWind } from '../src/wind.js';
import { signText, Signs } from '../src/signs.js';
import { FieldTools } from '../src/field-tools.js';

test('palette entries have exactly one home and flexible plants share rooted geometry', () => {
  const ids = Object.values(groups).flat();
  assert.equal(ids.length, new Set(ids).size);
  assert.deepEqual(new Set(ids), new Set(EQUIPPABLE_MATERIALS.map((m) => m.id)));
  const plants = MATERIALS.filter((m) => m.flora);
  assert.equal(plants.length, 16);
  assert.ok(plants.some((m) => m.sway) && plants.some((m) => !m.sway));
  for (const { id } of plants) {
    const boxes = fixtureBoxes(id);
    assert.ok(
      boxes.every(
        ({ lo, hi, material }) =>
          MATERIALS[material] && lo.every((n, i) => n >= 0 && n < hi[i] && (i === 1 || hi[i] <= 1)),
      ),
    );
  }
  assert.ok(fixtureBoxes(BLOCK.SUNFLOWER).some(({ hi }) => hi[1] > 1));
});

test('fence railings cross a chunk seam but gaps and post sides can be targeted through', () => {
  const store = {
    at: (x, y, z) => (y === 5 && z === 8 && (x === 15 || x === 16) ? BLOCK.FENCE : 0),
  };
  assert.equal(fixtureBoxes(BLOCK.FENCE, store, 15, 5, 8).length, 3);
  assert.equal(fixtureBoxes(BLOCK.FENCE, store, 16, 5, 8).length, 3);
  const aim = (x, y) => traceCells(store, [x, y, 6], [0, 0, 1], 5, () => true);
  assert.equal(aim(15.9, 5.55), null);
  assert.equal(aim(15.9, 5.35)?.id, BLOCK.FENCE);
  assert.equal(aim(15.5, 5.55)?.id, BLOCK.FENCE);
});

test('signs resolve floor or wall orientation and preserve multiline text at exact coordinates', () => {
  const key = '9007199254741234,45,-9007199254741777';
  const signs = new Signs();
  signs.set(key, 'Welcome!\n← North trail\n雪');
  assert.equal(new Signs(signs.snapshot()).text.get(key), 'Welcome!\n← North trail\n雪');
  assert.equal(signText('a'.repeat(25) + '\nb\nc\nd'), 'a'.repeat(20) + '\nb\nc');
  assert.equal(placementCells(4, 4, 4, BLOCK.SIGN, 0, { x: 4, y: 4, z: 5 })[0].id, BLOCK.WALL_SIGN);
  assert.equal(placementCells(4, 4, 4, BLOCK.SIGN, 0, { x: 4, y: 3, z: 4 })[0].id, BLOCK.SIGN + 2);
  assert.deepEqual(placementCells(4, 4, 4, BLOCK.SIGN, 0, { x: 4, y: 5, z: 4 }), []);
  signs.set(key, '');
  assert.deepEqual(signs.snapshot(), []);
});

test('wind is gradual, uniform, bounded, switchable and resumable', () => {
  const wind = new WorldWind('test'),
    speeds = [];
  for (let i = 0; i < 400; i++) {
    const { x, z } = wind;
    wind.advance(1);
    assert.ok(Math.hypot(wind.x - x, wind.z - z) < 0.2);
    assert.ok(wind.speed > 0.5 && wind.speed < 5);
    speeds.push(wind.speed);
  }
  assert.ok(Math.max(...speeds) - Math.min(...speeds) > 2);
  assert.deepEqual(new WorldWind('test', wind.snapshot()), wind);
  wind.enabled = false;
  wind.advance(0.5);
  assert.equal(Math.hypot(wind.x, wind.z), 0);
});

test('draw length changes arrow range and embedded arrows expire without blast effects', () => {
  const store = { at: (x, y, z) => (z === 2 ? BLOCK.STONE : 0), contains: () => true };
  const tools = new FieldTools(store),
    p = { x: 0, y: 5, z: 0 };
  const view = { basis: { forward: [0, 0, 1] } };
  tools.launch('arrow', [0, 5, 0], view, 0);
  tools.launch('arrow', [0, 5, 0], view, 1);
  assert.ok(tools.shots[1].vz > 2 * tools.shots[0].vz);
  for (let i = 0; i < 50; i++) tools.step(0.01, { player: p });
  assert.ok(tools.shots.every((s) => s.resting && s.z < 2));
  const restored = new FieldTools(store, tools.snapshot());
  for (let i = 0; i < 32; i++) restored.step(0.5, { player: p });
  assert.deepEqual(restored.shots, []);
  assert.deepEqual(restored.sparks, []);
});

test('new procedural gardens are deterministic and older saves keep their native cover', () => {
  const read = (world) => {
    const chunk = world.getChunk(-3, -3),
      plants = [];
    for (let y = chunk.minY; y <= chunk.maxY; y++)
      for (let i = 0; i < 256; i++) {
        const id = chunk.get(y * 256 + i);
        if (MATERIALS[id].flora) plants.push([y, i, id]);
      }
    return plants;
  };
  const options = { format: 2, garden: true };
  const garden = read(createTerrain('garden', 'highlands', options));
  assert.ok(new Set(garden.map((cell) => cell[2])).size >= 3);
  assert.deepEqual(read(createTerrain('garden', 'highlands', options)), garden);
  assert.deepEqual(read(createTerrain('garden', 'highlands', { format: 2 })), []);
});
