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

test('placed animals keep their unique coat and position, and dismissed wildlife stays away', () => {
  const world = new Wildlife(meadow(), 'coat choices', player);
  const variants = new Map();
  for (const [row, species] of ['sheep', 'dog', 'cat'].entries()) {
    const coats = new Set();
    for (let n = 0; n < 12; n++) {
      const a = world.spawn(species, { x: 101 + n, y: 11, z: 105 + row }, player);
      assert.ok(a);
      coats.add(a.coat);
      variants.set(a.id, a.coat);
    }
    assert.ok(coats.size >= 2, species + ' has distinct coats');
  }
  const custom = Array.from(world.placed.values())[0];
  const arrival = world.welcome[0];
  const regional = [...world.regions.values()].find(Boolean);
  for (const a of [custom, arrival, regional]) {
    assert.equal(world.dismiss(a), true);
    assert.equal(world.dismiss(a), false);
  }
  for (let i = 0; i < 100; i++) world.update(0.03, player);
  const saved = JSON.parse(JSON.stringify(world.snapshot()));
  const restored = new Wildlife(meadow(), 'coat choices', player, saved);
  for (const a of restored.placed.values()) {
    assert.equal(a.coat, variants.get(a.id));
    const { x, y, z } = world.placed.get(a.id);
    assert.deepEqual([a.x, a.y, a.z], [x, y, z]);
  }
  restored.update(0, { ...player, x: 800 });
  restored.update(0, player);
  for (const a of [custom, arrival, regional])
    assert.ok(!restored.animals.some((b) => a.id === b.id));
  assert.equal(restored.placed.size, 35);
});

test('animal picking follows the model silhouette and honors range and obstructed views', () => {
  const store = meadow();
  const wildlife = new Wildlife(store, 'pick', player);
  const a = wildlife.spawn('dog', { x: 100, y: 11, z: 103 }, player);
  const aim = (eye, point) => {
    const delta = point.map((p, i) => p - eye[i]);
    return { eye, basis: { forward: delta.map((n) => n / Math.hypot(...delta)) } };
  };
  const eyes = [100.5, 12.59, 100.5],
    body = [a.x, a.y + 0.39, a.z];
  const straight = aim(eyes, body);
  assert.equal(wildlife.pick(eyes, straight), a);
  assert.equal(wildlife.pick(eyes, straight, 1), null);
  assert.equal(wildlife.pick(eyes, aim(eyes, [a.x + 0.5, a.y + 0.9, a.z])), null);
  assert.equal(wildlife.pick([100.5, 12.59, 95], aim([100.5, 12.59, 95], body)), null);
  // The shoulder camera has a clear line past the wall but the player does not.
  const chase = aim([103, 12.59, 101.5], body);
  assert.equal(wildlife.pick(eyes, chase), a);
  const floor = store.at;
  store.at = (x, y, z) =>
    x === 100 && z === 101 && y >= 11 && y <= 13 ? BLOCK.STONE : floor(x, y, z);
  assert.equal(wildlife.pick(eyes, straight), null);
  assert.equal(wildlife.pick(eyes, chase), null);
});

test('an animal requires dry, supported ground and space separate from its neighbors', () => {
  const store = meadow();
  const wildlife = new Wildlife(store, 'shore', player);
  const cell = { x: 102, y: 11, z: 102 };
  assert.equal(wildlife.spawn('cat', { ...cell, y: 15 }, player), null);
  assert.equal(wildlife.spawn('cat', { ...cell, x: 100, z: 100 }, player), null);
  const floor = store.at;
  store.at = (x, y, z) => (x === 102 && z === 102 && y === 11 ? BLOCK.WATER : floor(x, y, z));
  assert.equal(wildlife.spawn('cat', cell, player), null);
  store.at = floor;
  assert.ok(wildlife.spawn('cat', cell, player));
  assert.equal(wildlife.spawn('cat', cell, player), null);
});

test('the surveyor tucks a leg in a jump, opens both arms in flight, and settles after landing', () => {
  const mesh = new ActorMesh();
  const idle = mesh.playerPose(player, 0.1, { grounded: true });
  const jump = mesh.playerPose(player, 0.3, { grounded: false, velocity: 6 });
  assert.ok(jump.leftLeg > 0.6 && jump.rightLeg < -0.25);
  assert.ok(jump.rightArm > jump.leftArm + 0.7);
  const landing = mesh.playerPose(player, 0.02, { grounded: true });
  assert.ok(landing.y < idle.y);
  for (let i = 0; i < 40; i++) mesh.playerPose(player, 0.05, { grounded: true });
  let fly = {};
  for (let i = 0; i < 12; i++)
    fly = mesh.playerPose({ ...player, z: player.z - i * 0.2 }, 0.04, { flying: true });
  assert.ok(fly.spread > 0.8 && fly.lean < -0.55);
  assert.ok(fly.leftLeg < 0 && fly.rightLeg < 0);
});

test('natural wildlife stays off the airport footprint while manually placed animals can use pavement', () => {
  const store = meadow();
  store.terrain.airport = {};
  const boundary = 104;
  store.terrain.getColumn = (x) => ({ height: 10, clear: x >= boundary });
  // Include both visually grassy graded land and actual tarmac in the cleared mask.
  store.at = (x, y) => (y <= 10 ? (x > boundary + 4 ? BLOCK.ASPHALT : BLOCK.GRASS) : BLOCK.AIR);
  const masks = new Map();
  store.chunk = (cx) => {
    if (!masks.has(cx)) {
      const cleared = Uint8Array.from({ length: 256 }, (_, i) => +(cx * 16 + (i % 16) >= boundary));
      masks.set(cx, { base: { cleared } });
    }
    return masks.get(cx);
  };
  const apron = { ...player, x: 240.5 };
  const inland = new Wildlife(store, 'airfield', apron);
  assert.equal(inland.animals.length, 0);
  const pet = inland.spawn('cat', { x: 244, y: 11, z: 100 }, apron);
  assert.ok(pet);
  const loaded = new Wildlife(store, 'airfield', apron, inland.snapshot());
  for (let n = 0; n < 200; n++) loaded.update(0.04, apron);
  assert.deepEqual(
    loaded.animals.map((a) => a.id),
    [pet.id],
  );
  assert.ok(loaded.animals[0].travel > 0.1);

  const border = new Wildlife(store, 'verge', player);
  assert.equal(border.welcome.length, 3);
  // Give one animal a direct route toward the graded strip and check every hoof stays off it.
  Object.assign(border.welcome[0], {
    x: 103.5,
    z: 100,
    yaw: Math.PI / 2,
    heading: Math.PI / 2,
    walk: true,
    timer: 5,
  });
  for (let n = 0; n < 200; n++) {
    border.update(0.04, player);
    assert.ok(border.animals.every((a) => a.x + 0.37 < boundary));
  }
  const old = border.snapshot();
  Object.assign(old.welcome[0], { x: boundary + 0.5, homeX: boundary + 0.5 });
  const migrated = new Wildlife(store, 'verge', player, old);
  assert.ok(migrated.welcome.length === 3 && migrated.welcome.every((a) => a.x + 0.37 < boundary));
});
