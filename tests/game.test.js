import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK, WORLD_HEIGHT, CHUNK_SIZE } from '../src/terrain.js';
import { BlockStore, buildMesh } from '../src/voxel-mesh.js';
import { Game, traceBlock } from '../src/game.js';

function emptyTerrain() {
  const empty = new Uint8Array(CHUNK_SIZE ** 2 * WORLD_HEIGHT);
  empty.maxY = -1;
  return { getChunk: () => empty };
}

test('edited blocks survive chunk eviction without changing generator-owned data', () => {
  const terrain = emptyTerrain();
  const store = new BlockStore(terrain, { '11,250,2': BLOCK.BRICK, '-1,260,2': BLOCK.GRASS });
  assert.equal(store.chunk(0, 0).maxY, 250);
  store.remember(11, 250, 2, BLOCK.FLOWER);
  store.trim(100, 100, 1);
  assert.equal(store.at(11, 250, 2), BLOCK.FLOWER);
  assert.equal(terrain.getChunk().some(Boolean), false);
  assert.equal(store.at(-1, 260, 2), BLOCK.AIR);
});

test('a solid across a chunk boundary hides precisely one face of each block', () => {
  const store = new BlockStore(emptyTerrain(), { '15,2,1': BLOCK.BRICK, '16,2,1': BLOCK.STONE });
  const verticesPerFace = 6,
    floatsPerVertex = 8;
  const faces = (mesh) => mesh.length / (verticesPerFace * floatsPerVertex);
  assert.equal(faces(buildMesh(store, 0, 0)), 5);
  assert.equal(faces(buildMesh(store, 1, 0)), 5);
  store.remember(16, 2, 1, BLOCK.AIR);
  assert.equal(faces(buildMesh(store, 0, 0)), 6);
  store.remember(16, 2, 1, BLOCK.FERN);
  assert.equal(faces(buildMesh(store, 1, 0)), 2);
});

test('ray targeting remembers the placement face on either side and passes through water', () => {
  const store = new BlockStore(emptyTerrain(), { '14,3,6': BLOCK.STONE, '15,3,6': BLOCK.WATER });
  const plus = traceBlock(store, [12.5, 3.6, 6.5], [1, 0, 0]);
  assert.deepEqual(plus.previous, { x: 13, y: 3, z: 6 });
  const minus = traceBlock(store, [17.2, 3.6, 6.5], [-1, 0, 0]);
  assert.deepEqual(minus.previous, { x: 15, y: 3, z: 6 });
  assert.equal(minus.id, BLOCK.STONE);
  assert.equal(traceBlock(store, [25, 3.6, 6.5], [-1, 0, 0]), null);
});

test('ground, walls and the upper world limit contain the player', () => {
  const game = Object.create(Game.prototype);
  game.player = { x: 10.5, y: 4, z: 10.5, yaw: 0, pitch: 0 };
  game.keys = new Set();
  game.store = new BlockStore(emptyTerrain(), { '10,3,10': BLOCK.STONE, '11,4,10': BLOCK.BRICK });
  game.velocity = 0;
  for (let i = 0; i < 60; i++) game.step(0.01);
  assert.equal(game.grounded, true);
  assert.ok(Math.abs(game.player.y - 4) < 0.001);
  game.keys.add('KeyD');
  for (let i = 0; i < 60; i++) game.step(0.01);
  assert.ok(game.player.x < 10.711);
  assert.ok(game.player.x > 10.7);
  game.player.y = WORLD_HEIGHT - 2;
  assert.equal(game.move('y', 1), false);
  assert.ok(game.player.y + 1.76 <= WORLD_HEIGHT);
});
