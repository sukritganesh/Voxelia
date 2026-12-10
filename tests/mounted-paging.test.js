import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game.js';
import { AircraftFleet } from '../src/aircraft.js';
import { BLOCK, createTerrain } from '../src/terrain.js';
import { BlockStore } from '../src/voxel-mesh.js';
import { Charges } from '../src/tnt.js';

function departure() {
  const game = Object.create(Game.prototype);
  let reads = 0;
  game.options = {
    format: 2,
    loadEdits: async () => {
      if (++reads === 1) throw Error('Temporary read failure');
      return { '600,1490,10': BLOCK.BRICK };
    },
  };
  game.terrain = createTerrain('paging', 'mesa', game.options);
  game.store = new BlockStore(game.terrain);
  game.charges = new Charges({}, game.store.frame);
  game.pendingEdits = new Map();
  game.travelId = game.pageRetry = game.velocity = 0;
  game.keys = new Set();
  game.player = { x: 513, y: 1500, z: 10, yaw: Math.PI / 2, pitch: 0 };
  game.aircraft = new AircraftFleet(game.store, {
    pilot: 1,
    planes: [{ ...game.player, type: 'trainer', id: 1, grounded: false, speed: 42, throttle: 1 }],
  });
  game.setLoadedRegion(0n, 0n);
  return game;
}

async function failPageRead(game) {
  game.updateRegion();
  assert.equal(game.loading, true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(game.pageRetry > performance.now());
  assert.equal(game.loadedRegion, '0,0');
}

test('mounted travel holds position after an unreadable page and resumes after the retry', async () => {
  const game = departure();
  await failPageRead(game);
  const plane = game.aircraft.pilot;
  const x = plane.x;
  for (let i = 0; i < 1000; i++) game.step(0.01);
  assert.equal(plane.x, x);
  assert.equal(game.player.x, x);

  game.pageRetry = performance.now() - 1;
  game.updateRegion();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(game.loadedRegion, '1,0');
  assert.equal(game.store.at(600, 1490, 10), BLOCK.BRICK);
  game.step(0.05);
  assert.ok(plane.x > x + 1);
  assert.ok(game.player.x > x + 1);
});

test('a rider can dismount and walk back into the loaded page during a failed read', async () => {
  const game = departure();
  await failPageRead(game);
  assert.ok(game.aircraft.interact(game.player));
  game.keys.add('KeyS');
  for (let i = 0; i < 100; i++) game.step(0.01);
  assert.ok(game.player.x < 512);
  game.updateRegion();
  assert.equal(game.pageRetry, 0);
  assert.equal(game.loading, false);
});
