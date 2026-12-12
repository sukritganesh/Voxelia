import assert from 'node:assert/strict';
import test from 'node:test';
import { BLOCK, MATERIALS } from '../src/terrain.js';
import { Game } from '../src/game.js';
import { architectureVariant } from '../src/architecture-catalog.js';
import { BlockStore } from '../src/voxel-mesh.js';
import { objectCells } from '../src/workshop.js';

function doorway(edits = {}) {
  const game = Object.create(Game.prototype);
  const terrain = { getChunk: () => new Uint8Array(0) };
  game.store = new BlockStore(terrain, edits);
  game.player = { x: 12, y: 6, z: 12 };
  game.editCell = (x, y, z, id) => game.store.remember(x, y, z, id);
  game.options = {};
  game.flushEdits = () => {};
  return game;
}

test('both halves of a generated or placed door toggle and break together, including when its footing breaks', () => {
  const lower = architectureVariant(BLOCK.OAK_DOOR, { rotation: 1 });
  const initial = objectCells(15, 15, 4, lower);
  const game = doorway({ '15,14,4': BLOCK.BRICK });
  for (const cell of initial) game.editCell(cell.x, cell.y, cell.z, cell.id);
  game.toggleHinge(initial[1]);
  for (const cell of initial)
    assert.equal(
      game.store.at(cell.x, cell.y, cell.z),
      architectureVariant(cell.id, { open: true }),
    );
  game.toggleHinge({ ...initial[0], id: game.store.at(15, 15, 4) });
  assert.equal(game.store.at(15, 16, 4), initial[1].id);
  game.removeAt({ x: 15, y: 14, z: 4, id: BLOCK.BRICK });
  assert.equal(game.store.at(15, 15, 4), BLOCK.AIR);
  assert.equal(game.store.at(15, 16, 4), BLOCK.AIR);
});

test('a panel swings only into clear player space and never rewrites an edited companion cell', () => {
  const game = doorway();
  const door = objectCells(8, 5, 8, BLOCK.LOUVERED_DOOR);
  for (const cell of door) game.editCell(cell.x, cell.y, cell.z, cell.id);
  game.player = { x: 8.18, y: 5, z: 8.64 };
  game.toggleHinge(door[0]);
  assert.equal(game.store.at(8, 5, 8), door[0].id);
  game.player.x += 2;
  game.editCell(8, 6, 8, BLOCK.BRICK);
  game.toggleHinge(door[0]);
  assert.equal(game.store.at(8, 6, 8), BLOCK.BRICK);
  assert.equal(game.store.at(8, 5, 8), door[0].id);
  game.removeAt(door[0]);
  assert.equal(game.store.at(8, 6, 8), BLOCK.BRICK);
});

test('one-cell hatches retain their hinge direction and occupied hatches cannot close on the player', () => {
  const id = architectureVariant(BLOCK.STEEL_TRAPDOOR, { rotation: 2 });
  const game = doorway({ '8,5,8': id });
  const hatch = { x: 8, y: 5, z: 8, id };
  game.toggleHinge(hatch);
  const opened = game.store.at(8, 5, 8);
  assert.ok(MATERIALS[opened].open);
  assert.equal(MATERIALS[opened].rotation, 2);
  game.player = { x: 8.5, y: 5, z: 8.3 };
  game.toggleHinge({ ...hatch, id: opened });
  assert.equal(game.store.at(8, 5, 8), opened);
  game.player.y += 1;
  game.toggleHinge({ ...hatch, id: opened });
  assert.equal(game.store.at(8, 5, 8), id);
});

test('older edits to either half or the footing suppress a new generated door through reload', () => {
  const lower = BLOCK.WALNUT_DOOR,
    upper = architectureVariant(lower, { upper: true });
  const terrain = {
    getChunk: () => ({
      get: (index) => {
        if ((index & 255) !== 17) return BLOCK.AIR;
        const y = Math.floor(index / 256);
        return [BLOCK.STONE, lower, upper][y - 5] ?? BLOCK.AIR;
      },
    }),
  };
  for (const [removed, hidden] of [
    [5, 6],
    [5, 7],
    [6, 7],
    [7, 6],
  ]) {
    const store = new BlockStore(terrain, { [`1,${removed},1`]: BLOCK.AIR });
    assert.equal(store.at(1, hidden, 1), BLOCK.AIR);
    store.trim(10, 10, 1);
    assert.equal(store.at(1, hidden, 1), BLOCK.AIR);
  }
  const game = doorway();
  game.store = new BlockStore(terrain);
  game.removeAt({ x: 1, y: 5, z: 1, id: BLOCK.STONE });
  game.editCell(1, 5, 1, BLOCK.STONE);
  assert.equal(game.store.at(1, 6, 1), BLOCK.AIR);
  assert.equal(game.store.at(1, 7, 1), BLOCK.AIR);
});
