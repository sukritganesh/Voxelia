import assert from 'node:assert/strict';
import test from 'node:test';
import { BLOCK, MATERIALS, WORLD_HEIGHT } from '../src/terrain.js';
import { fixtureBoxes, placementCells, objectCells } from '../src/workshop.js';
import { Game } from '../src/game.js';
import { Charges } from '../src/tnt.js';

test('each orientation reserves the full footprint and either part leads back to its partner', () => {
  for (const id of [BLOCK.ANVIL, BLOCK.PRIVY, BLOCK.CHAIR, BLOCK.FURNACE, BLOCK.TABLE]) {
    for (let r = 0; r < 4; r++) {
      const cells = placementCells(15, 100, 15, id, (Math.PI * r) / 2);
      assert.equal(cells.length, id === BLOCK.FURNACE || id === BLOCK.TABLE ? 2 : 1);
      if (cells.length === 2) {
        const [first, last] = cells;
        assert.deepEqual(objectCells(last.x, last.y, last.z, last.id)[1], first);
        if (id === BLOCK.FURNACE) assert.equal(last.y, 101);
        else assert.equal(Math.abs(last.x - first.x) + Math.abs(last.z - first.z), 1);
      }
      for (const cell of cells)
        for (const box of fixtureBoxes(cell.id)) {
          assert.ok(MATERIALS[box.material]);
          assert.ok(box.lo.every((n, i) => n >= 0 && n < box.hi[i] && box.hi[i] <= 1));
        }
    }
  }
});
test('an occupied second cell and world edges block a fixture before either half is placed', () => {
  const game = Object.create(Game.prototype);
  game.player = { x: 9, y: 9, z: 9 };
  game.store = { at: (x, y, z) => (x === 14 && y === 7 && z === 15 ? BLOCK.BRICK : BLOCK.AIR) };
  assert.equal(
    placementCells(15, 7, 15, BLOCK.TABLE, 0).every((c) => game.canPlace(c)),
    false,
  );
  assert.equal(
    placementCells(15, WORLD_HEIGHT - 1, 15, BLOCK.FURNACE, 0).every((c) => game.canPlace(c)),
    false,
  );
});
test('reopened TNT completes its countdown, clears a whole fixture and primes adjacent TNT', () => {
  const game = Object.create(Game.prototype),
    changes = new Map();
  game.store = { at: (x, y, z) => changes.get([x, y, z].join(',')) ?? BLOCK.AIR };
  game.charges = new Charges({ '10,10,10': BLOCK.PRIMED_TNT });
  game.editCell = (x, y, z, id) => {
    changes.set([x, y, z].join(','), id);
    game.charges.track(x, y, z, id);
  };
  for (const [key, id] of [
    ['10,10,10', BLOCK.PRIMED_TNT],
    ['11,10,10', BLOCK.TNT],
    ['12,10,10', BLOCK.TABLE],
    ['13,10,10', BLOCK.TABLE_END],
    ['18,10,10', BLOCK.BRICK],
  ])
    changes.set(key, id);
  game.charges.update(0.4, game);
  assert.equal(game.store.at(10, 10, 10), BLOCK.PRIMED_TNT);
  game.charges.update(1.3, game);
  assert.equal(game.store.at(13, 10, 10), BLOCK.AIR);
  assert.equal(game.store.at(11, 10, 10), BLOCK.PRIMED_TNT);
  game.charges.update(1.7, game);
  assert.equal(game.store.at(11, 10, 10), BLOCK.AIR);
  assert.equal(game.store.at(18, 10, 10), BLOCK.BRICK);
});
