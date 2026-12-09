import assert from 'node:assert/strict';
import test from 'node:test';
import { ActorMesh, Wildlife } from '../src/actors.js';
import { BLOCK, createTerrain } from '../src/terrain.js';
import { BlockStore } from '../src/voxel-mesh.js';

const player = { x: 100.5, y: 11, z: 100.5, yaw: 0, pitch: -0.14 };

function meadow() {
  return {
    terrain: { getColumn: () => ({ height: 10 }) },
    at: (_x, y, _z) => (y <= 10 ? BLOCK.GRASS : BLOCK.AIR),
  };
}

test('all three species spawn on dry ground near the entry to each starter world', () => {
  for (const [preset, seed] of [
    ['highlands', '708241'],
    ['mesa', '320886'],
    ['alpine', '916054'],
  ]) {
    const terrain = createTerrain(seed, preset),
      store = new BlockStore(terrain),
      spawn = terrain.getSpawn();
    const observer = { ...spawn, yaw: Math.atan2(spawn.lookX, -spawn.lookZ), pitch: -0.14 };
    const wildlife = new Wildlife(store, seed, observer);
    assert.deepEqual(
      wildlife.welcome.map((a) => a.species),
      ['cat', 'dog', 'sheep'],
    );
    for (const a of wildlife.welcome) {
      assert.ok(Math.hypot(a.x - spawn.x, a.z - spawn.z) < 20);
      assert.notEqual(store.at(Math.floor(a.x), a.y, Math.floor(a.z)), BLOCK.WATER);
    }
  }
});

test('roaming animals alternate between walking and looking, avoid deep water and stay near home', () => {
  const store = meadow();
  store.at = (x, y) =>
    x >= 105
      ? y <= 6
        ? BLOCK.SAND
        : y <= 10
          ? BLOCK.WATER
          : BLOCK.AIR
      : y <= 10
        ? BLOCK.GRASS
        : BLOCK.AIR;
  const wildlife = new Wildlife(store, 'river', player),
    waiting = new Set(),
    moving = new Set();
  for (let i = 0; i < 1800; i++) {
    wildlife.update(1 / 30, player);
    for (const a of wildlife.welcome) {
      (a.walk ? moving : waiting).add(a.species);
      assert.ok(a.x + 0.37 < 105);
      assert.equal(a.y, 11);
      assert.ok(Math.hypot(a.x - a.homeX, a.z - a.homeZ) < 10);
    }
  }
  assert.equal(moving.size, 3);
  assert.equal(waiting.size, 3);
  assert.ok(wildlife.welcome.every((a) => a.travel > 1));
  const resident = wildlife.welcome[0];
  const px = Math.floor(resident.x),
    pz = Math.floor(resident.z),
    oldAt = store.at;
  store.at = (x, y, z) => (x === px && z === pz && y === 11 ? BLOCK.BRICK : oldAt(x, y, z));
  wildlife.update(0, player);
  assert.equal(resident.y, 12, 'an idle or walking animal responds to newly placed blocks');
  for (let x = 300; x <= 3900; x += 80) wildlife.update(0.03, { ...player, x });
  assert.ok(wildlife.regions.size <= 9);
  assert.ok(wildlife.animals.every((a) => Math.abs(a.x - 3900) <= 40));
});

test('posed animal meshes fit in one metre, and a standing avatar fits below two blocks', () => {
  const mesh = new ActorMesh(),
    eye = [2, 2, 2];
  function size(vertices) {
    const min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < vertices.length; i += 6)
      for (let j = 0; j < 3; j++) {
        min[j] = Math.min(min[j], vertices[i + j]);
        max[j] = Math.max(max[j], vertices[i + j]);
      }
    return max.map((v, i) => v - min[i]);
  }
  for (const model of ['cat', 'dog', 'sheep'])
    for (let i = 0; i < 24; i++) {
      const animal = {
        model,
        x: 0,
        y: 0,
        z: 0,
        yaw: i * 0.5,
        look: Math.sin(i) * 0.85,
        nod: 0.22,
        wag: Math.sin(i) * 0.45,
        stride: Math.cos(i) * 0.35,
      };
      assert.ok(
        size(mesh.build([animal], null, 0.016, eye)).every((d) => d > 0 && d < 1),
        model,
      );
    }
  const avatar = mesh.build([], { x: 0, y: 0, z: 0, yaw: 0 }, 0.016, eye);
  assert.ok(Math.abs(size(avatar)[1] - 1.76) < 0.001);
  assert.equal(mesh.build([], null, 0.016, eye).length, 0);
});
