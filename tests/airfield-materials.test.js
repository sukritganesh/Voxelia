import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK as B, MATERIALS, isEquippable } from '../src/terrain.js';
import { BlockStore, buildMesh } from '../src/voxel-mesh.js';
import { fixtureBoxes, placementCells } from '../src/workshop.js';
import { Game, traceBlock } from '../src/game.js';

function makeStore(edits = {}) {
  const empty = new Uint8Array(0);
  empty.maxY = -1;
  return new BlockStore({ getChunk: () => empty }, edits);
}

test('panels persist their facing and only collide with the strip they occupy', () => {
  for (const id of [B.GLASS_PANE, B.METAL_SHEET]) {
    for (let turn = -16; turn < 4; turn++) {
      const [placed] = placementCells(6, 8, 7, id, (turn * Math.PI) / 2);
      const store = makeStore({ '6,8,7': placed.id });
      const [{ lo, hi }] = fixtureBoxes(store.at(6, 8, 7));
      const axis = turn % 2 ? 0 : 2;
      assert.equal(hi[axis] - lo[axis], 1 / 16);
      assert.equal(MATERIALS[placed.id].thinAxis, axis);
      assert.equal(isEquippable(placed.id), turn % 2 === 0);
    }
    const game = Object.create(Game.prototype);
    game.store = makeStore({ '6,8,7': id });
    game.player = { x: 6.5, y: 8, z: 5.5 };
    assert.equal(game.collides({ x: 6.5, y: 8, z: 7.1 }), false);
    assert.equal(game.move('z', 4), false);
    assert.ok(game.player.z < 7.5);
    assert.equal(traceBlock(game.store, [5, 8.5, 7.2], [1, 0, 0]), null);
    assert.equal(traceBlock(game.store, [5, 8.5, 7.5], [1, 0, 0]).id, id);
    assert.equal(traceBlock(game.store, [6.5, 8.5, 5], [0, 0, 1]).distance, 2.46875);
  }
  const plate = makeStore({ '6,8,7': B.METAL_PLATE });
  assert.equal(traceBlock(plate, [6.5, 9, 7.5], [0, -1, 0]).distance, 0.875);
  assert.equal(traceBlock(plate, [6.5, 8.5, 5], [0, 0, 1]), null);
});

test('adjacent windows mesh as transparent exterior faces and visible airport lights follow edits', () => {
  for (const id of [B.GLASS, B.GLASS_PANE]) {
    const store = makeStore({ '15,2,7': id, '16,2,7': id, '13,2,7': B.STEEL });
    const left = buildMesh(store, 0, 0);
    const right = buildMesh(store, 1, 0);
    assert.equal(left.glassStart, 36);
    for (const mesh of [left, right]) {
      assert.equal(mesh.length / 8 - mesh.glassStart, 30);
      for (let i = mesh.glassStart * 8 + 6; i < mesh.length; i += 8) assert.equal(mesh[i], B.GLASS);
    }
  }
  const lampStore = makeStore({ '22,8,25': B.RUNWAY_LIGHT, '21,9,25': B.BEACON });
  assert.deepEqual(buildMesh(lampStore, 1, 1).signals, [
    [22.5, 8.54, 25.5, B.RUNWAY_LIGHT],
    [21.5, 9.73, 25.5, B.BEACON],
  ]);
  lampStore.remember(22, 8, 25, B.AIR);
  assert.deepEqual(buildMesh(lampStore, 1, 1).signals, [[21.5, 9.73, 25.5, B.BEACON]]);
});
