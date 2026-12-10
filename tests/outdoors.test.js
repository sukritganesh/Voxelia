import assert from 'node:assert/strict';
import test from 'node:test';
import { Game } from '../src/game.js';
import { BLOCK, MATERIALS, isEquippable } from '../src/terrain.js';
import { BlockStore } from '../src/voxel-mesh.js';
import { placementCells, fixtureBoxes } from '../src/workshop.js';

test('each light uses its clicked mounting face, with a persistent orientation independent of camera yaw', () => {
  const directions = [
    [0, 0, 1],
    [-1, 0, 0],
    [0, 0, -1],
    [1, 0, 0],
  ];
  const above = { x: 15, y: 11, z: 10 },
    below = { ...above, y: 9 };
  for (const yaw of [0, 1.4, Math.PI]) {
    const place = (id, target) => placementCells(15, 10, 10, id, yaw, target);
    assert.equal(place(BLOCK.TORCH, below)[0].id, BLOCK.TORCH);
    assert.equal(place(BLOCK.CAMPFIRE, below)[0].id, BLOCK.CAMPFIRE);
    assert.deepEqual(place(BLOCK.OIL_LAMP, below), []);
    for (const id of [BLOCK.TORCH, BLOCK.CAMPFIRE, BLOCK.OIL_LAMP])
      assert.deepEqual(place(id, above), []);
    for (const [rotation, [dx, dy, dz]] of directions.entries()) {
      const wall = { x: 15 + dx, y: 10 + dy, z: 10 + dz };
      assert.deepEqual(place(BLOCK.CAMPFIRE, wall), []);
      for (const [tool, base] of [
        [BLOCK.TORCH, BLOCK.WALL_TORCH],
        [BLOCK.OIL_LAMP, BLOCK.OIL_LAMP],
      ]) {
        const [cell] = place(tool, wall);
        assert.equal(cell.id, base + rotation);
        assert.deepEqual(MATERIALS[cell.id].support, [dx, dy, dz]);
        assert.ok(
          fixtureBoxes(cell.id).some(
            ({ lo, hi }) =>
              (dx === 1 && hi[0] === 1) ||
              (dx === -1 && lo[0] === 0) ||
              (dz === 1 && hi[2] === 1) ||
              (dz === -1 && lo[2] === 0),
          ),
        );
      }
    }
  }
});

test('fixtures require real support and detach across a chunk seam after reopening', () => {
  const empty = new Uint8Array(256 * 256);
  const stone = '16,20,16',
    lamp = '15,20,16',
    torch = '16,21,16',
    neighbor = '16,20,15';
  const saved = {
    [stone]: BLOCK.STONE,
    [lamp]: BLOCK.OIL_LAMP + 3,
    [torch]: BLOCK.TORCH,
    [neighbor]: BLOCK.WALL_TORCH + 2,
    '16,20,14': BLOCK.STONE,
  };
  const game = Object.create(Game.prototype);
  game.player = { x: 13, y: 15, z: 13 };
  game.store = new BlockStore({ getChunk: () => empty }, saved);
  game.editCell = (...args) => game.store.remember(...args);
  assert.equal(game.canPlace({ x: 17, y: 20, z: 16, id: BLOCK.OIL_LAMP + 1 }), true);
  assert.equal(game.canPlace({ x: 17, y: 20, z: 16, id: BLOCK.OIL_LAMP }), false);
  game.store.remember(17, 20, 16, BLOCK.WATER);
  assert.equal(game.canPlace({ x: 17, y: 20, z: 16, id: BLOCK.OIL_LAMP + 1 }), false);
  game.removeAt({ x: 16, y: 20, z: 16, id: BLOCK.STONE });
  for (const key of [stone, lamp, torch])
    assert.equal(game.store.at(...key.split(',').map(Number)), BLOCK.AIR);
  assert.equal(game.store.at(16, 20, 15), saved[neighbor]);
});

test('outdoor materials have separate cube and single-cell plant silhouettes, and flames use emissive geometry', () => {
  const cubes = [BLOCK.HEATHER, BLOCK.PINE_DUFF, BLOCK.MEADOW_TURF, BLOCK.WILLOW_FOLIAGE];
  for (const id of cubes)
    assert.ok(isEquippable(id) && MATERIALS[id].solid && !MATERIALS[id].fixture);
  const plants = [BLOCK.POPPY, BLOCK.CATTAILS, BLOCK.PINE_SAPLING, BLOCK.LUPINE];
  for (const id of [...plants, BLOCK.CAMPFIRE, BLOCK.TORCH, BLOCK.OIL_LAMP]) {
    assert.ok(isEquippable(id) && !MATERIALS[id].solid);
    const boxes = fixtureBoxes(id);
    for (const { lo, hi, material } of boxes) {
      assert.ok(MATERIALS[material]);
      assert.ok(lo.every((n, i) => n >= 0 && n < hi[i] && hi[i] <= 1));
    }
    assert.equal(
      boxes.some(({ material }) => MATERIALS[material].emissive),
      !!MATERIALS[id].light,
    );
    if (plants.includes(id)) assert.deepEqual(MATERIALS[id].support, [0, -1, 0]);
  }
  assert.ok(MATERIALS[BLOCK.OIL_LAMP].light.radius > MATERIALS[BLOCK.TORCH].light.radius);
});
