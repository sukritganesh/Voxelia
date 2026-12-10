import test from 'node:test';
import assert from 'node:assert/strict';
import { Boats, BOAT_TYPES } from '../src/boats.js';
import { BLOCK } from '../src/terrain.js';
import { ActorMesh } from '../src/actor-mesh.js';
import { CoordinateFrame } from '../src/world-coordinates.js';

function lake() {
  const cells = new Map();
  return {
    cells,
    terrain: { height: 256 },
    frame: new CoordinateFrame(true),
    at(x, y, z) {
      return (
        cells.get([x, y, z].join(',')) ?? (y > 8 ? BLOCK.AIR : y > 1 ? BLOCK.WATER : BLOCK.SAND)
      );
    },
  };
}

const water = { x: 21, y: 8, z: 20 };
const player = () => ({ x: 17.5, y: 9, z: 20.5, yaw: 0, pitch: 0 });
const idle = new Set();

function board(type) {
  const store = lake(),
    fleet = new Boats(store),
    p = player();
  const spec = BOAT_TYPES[type];
  const b = fleet.spawn(type, water, p);
  assert.ok(b);
  Object.assign(p, { x: b.x + spec.width / 2 + 0.35, z: b.z + spec.helm[1] });
  assert.ok(fleet.interact(p));
  assert.equal(fleet.aboard, b);
  assert.equal(fleet.atHelm, false);
  // Walk across the deck if boarding on the opposite side of the helm.
  if (!fleet.nearHelm()) fleet.step(0.24, p, new Set(['KeyA']));
  assert.ok(fleet.interact(p));
  assert.ok(fleet.atHelm);
  return { store, fleet, b, p };
}

test('the five open boats board, accelerate to distinct speed limits and animate while afloat', () => {
  const speeds = new Set();
  for (const type of Object.keys(BOAT_TYPES)) {
    const { fleet, b, p } = board(type);
    const mesh = new ActorMesh();
    fleet.appendMesh(mesh, [29, 15, 30]);
    assert.ok(mesh.used > 1000);
    assert.ok(mesh.buffer.subarray(0, mesh.used).every(Number.isFinite));
    const row = new Set(['KeyW']);
    for (let i = 0; i < 800; i++) fleet.step(0.01, p, row);
    assert.equal(b.speed, BOAT_TYPES[type].speed);
    speeds.add(b.speed);
    assert.ok(b.z < water.z - 3);
    assert.ok(Math.abs(b.bob) < 0.03);
    assert.ok(b.phase > 0);
    assert.ok(fleet.riderPose(p).leftLeg > 1);
    const yaw = b.yaw;
    fleet.step(0.03, p, new Set(['KeyW', 'KeyD']));
    assert.ok(b.yaw > yaw);
  }
  assert.equal(speeds.size, 5);
});

test('a released helm coasts independently while the player walks across the moving deck', () => {
  const { fleet, b, p } = board('launch');
  for (let i = 0; i < 300; i++) fleet.step(0.01, p, new Set(['KeyW']));
  const speed = b.speed,
    yaw = b.yaw,
    boatZ = b.z;
  assert.ok(fleet.interact(p));
  for (let i = 0; i < 80; i++) fleet.step(0.01, p, new Set(['KeyS', 'KeyA']));
  assert.ok(fleet.deck.z > 0.04);
  assert.equal(b.yaw, yaw);
  assert.ok(b.speed > 0 && b.speed < speed);
  assert.ok(b.z < boatZ);
  assert.ok(fleet.leave(p));
  assert.ok(Math.abs(p.x - b.x) > BOAT_TYPES.launch.width / 2);
  const feet = { ...p };
  assert.equal(fleet.step(0.01, p, idle), false);
  assert.deepEqual(p, feet);
});

test('boats need exposed navigable water across their footprint and stop before the quay', () => {
  const store = lake(),
    fleet = new Boats(store),
    p = player();
  store.cells.set('21,8,20', BLOCK.LAVA);
  assert.equal(fleet.spawn('kayak', water, p), null);
  store.cells.delete('21,8,20');
  store.cells.set('21,9,17', BLOCK.STONE);
  assert.equal(fleet.spawn('launch', water, p), null);
  store.cells.delete('21,9,17');
  const b = fleet.spawn('rowboat', water, p);
  assert.ok(b);
  assert.equal(fleet.spawn('skiff', water, p), null);
  for (let x = 17; x < 25; x++) store.cells.set(x + ',8,11', BLOCK.STONE);
  b.speed = BOAT_TYPES.rowboat.speed;
  b.driftZ = -40;
  for (let i = 0; i < 180; i++) fleet.step(0.01, p, idle);
  assert.ok(b.z < 19);
  assert.ok(b.z >= 12 + BOAT_TYPES.rowboat.length / 2 - 0.02);
  assert.equal(b.speed, 0);
});

test('the gunwale cannot be boarded through a solid wall', () => {
  const store = lake(),
    fleet = new Boats(store),
    p = player();
  const b = fleet.spawn('kayak', water, p);
  p.x = b.x - 1.9;
  assert.ok(fleet.boardingPoint(p));
  for (const y of [9, 10]) store.cells.set('20,' + y + ',20', BLOCK.STONE);
  assert.equal(fleet.interact(p), false);
});

test('floating objects receive outward impulses and a saved helmsman follows the exact world frame', () => {
  const { store, fleet, b, p } = board('skiff');
  const startX = b.x;
  fleet.scatter(b.x - 1, b.y, b.z, 4, 4);
  for (let i = 0; i < 20; i++) fleet.step(0.01, p, idle);
  assert.ok(b.x > startX + 0.2);
  const save = JSON.parse(JSON.stringify(fleet.snapshot()));
  store.frame.setOrigin({ x: 16, z: 0 });
  const restored = new Boats(store, save);
  assert.equal(restored.aboard.x, b.x - 16);
  assert.ok(restored.atHelm);
  restored.step(0.01, p, idle);
  assert.ok(p.x < 8);
  const shifted = restored.snapshot();
  store.frame.setOrigin({ x: '10000000000000000000', z: 0 });
  const far = new Boats(store, shifted);
  assert.equal(far.items.length, 0);
  store.frame.setOrigin({ x: 0, z: 0 });
  const returned = new Boats(store, far.snapshot());
  assert.equal(returned.items.length, 1);
  assert.equal(returned.items[0].x, b.x);
});
