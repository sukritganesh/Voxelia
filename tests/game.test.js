import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK, WORLD_HEIGHT, CHUNK_SIZE } from '../src/terrain.js';
import { BlockStore, buildMesh } from '../src/voxel-mesh.js';
import { cameraView, viewBasis } from '../src/camera.js';
import { Game, traceBlock, pickBlock, restoreHotbar, HOTBAR } from '../src/game.js';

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

function swimTowardBank(bankHeight, ceiling = false) {
  const game = Object.create(Game.prototype);
  game.player = { x: 10.5, y: 2, z: 10, yaw: 0, pitch: 0 };
  game.velocity = 0;
  game.keys = new Set(['Space', 'KeyW']);
  game.store = {
    at(x, y, z) {
      if (ceiling && y === 5) return BLOCK.STONE;
      if (y <= 0 || (z < 8 && y < bankHeight)) return BLOCK.STONE;
      return y < 4 ? BLOCK.WATER : BLOCK.AIR;
    },
  };
  for (let i = 0; i < 160; i++) game.step(0.01);
  return game.player;
}

test('swimming into a one-metre bank while jumping clears the lip and lands on it', () => {
  const p = swimTowardBank(5);
  assert.ok(p.z < 7.7, `still in the pool at z=${p.z}`);
  assert.ok(Math.abs(p.y - 5) < 0.001);
});

test('a water exit still respects ceilings and two-metre walls', () => {
  assert.ok(swimTowardBank(6).z >= 8.28);
  const p = swimTowardBank(5, true);
  assert.ok(p.z >= 8.28 && p.y + 1.76 <= 5.001);
});

test('the chase camera retracts before solid blocks and returns to the eyes in tight spaces', () => {
  const eyes = [10.5, 4.6, 10.5];
  const basis = viewBasis(0, 0);
  const wall = (z) => ({ at: (x, y, cz) => (cz >= z ? BLOCK.STONE : BLOCK.AIR) });
  const free = cameraView(wall(40), eyes, basis, true);
  assert.ok(free.showAvatar && free.eye[2] > 13);
  const near = cameraView(wall(13), eyes, basis, true);
  assert.ok(near.showAvatar && near.eye[2] < 12.87);
  assert.deepEqual(cameraView(wall(11), eyes, basis, true), {
    eye: eyes,
    basis,
    showAvatar: false,
  });
});

test('third-person building rejects blocks beyond reach or hidden from the player', () => {
  const store = new BlockStore(emptyTerrain(), { '6,4,5': BLOCK.BRICK });
  const view = { eye: [6.5, 4.5, 10.5], basis: viewBasis(0, 0), showAvatar: true };
  assert.equal(pickBlock(store, [6.5, 4.5, 8.5], view).id, BLOCK.BRICK);
  assert.equal(pickBlock(store, [6.5, 4.5, 15.5], view), null);
  store.remember(7, 4, 7, BLOCK.STONE);
  assert.equal(pickBlock(store, [8.5, 4.5, 9.5], view), null);
});

test('third-person placement uses the face under the crosshair when the eyes see another side', () => {
  const store = new BlockStore(emptyTerrain(), { '11,8,10': BLOCK.BRICK });
  const eyes = [10.5, 8.59, 10.5];
  const view = cameraView(store, eyes, viewBasis(-0.35, 0), true);
  assert.ok(view.showAvatar);
  assert.deepEqual(pickBlock(store, eyes, view).previous, { x: 11, y: 8, z: 11 });
});

test('loadouts restore valid new IDs and repair removed, derived, or missing slots', () => {
  const slots = restoreHotbar([BLOCK.COPPER, BLOCK.AIR, 65535, BLOCK.WATER_FLOW_1]);
  assert.equal(slots[0].id, BLOCK.COPPER);
  assert.deepEqual(slots.slice(1), HOTBAR.slice(1));
  assert.deepEqual(restoreHotbar(), HOTBAR);
});
