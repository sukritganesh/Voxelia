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
  if (type === 'cruiser') {
    // Come aboard at the stern and take the outside steps to the flybridge.
    assert.ok(fleet.leave(p));
    Object.assign(p, { x: b.x, z: b.z + spec.length / 2 + 0.5 });
    assert.ok(fleet.interact(p));
    for (let i = 0; i < 210 && !fleet.nearHelm(); i++) fleet.step(0.02, p, new Set(['KeyW']));
  }
  if (!fleet.nearHelm()) fleet.step(0.24, p, new Set(['KeyA']));
  assert.ok(fleet.interact(p));
  assert.ok(fleet.atHelm);
  return { store, fleet, b, p };
}

test('all ten hulls board, accelerate to distinct speed limits and animate while afloat', () => {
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
  assert.equal(speeds.size, 10);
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

test('one shallow tile beneath a bow grounds a keelboat, and filling it refloats the hull', () => {
  const { store, fleet, b, p } = board('sailboat');
  const shoal = [Math.floor(b.x), 7, Math.floor(b.z - 5.9)].join(',');
  store.cells.set(shoal, BLOCK.SAND);
  const w = new Set(['KeyW']);
  for (let i = 0; i < 35; i++) fleet.step(0.02, p, w);
  assert.equal(b.grounded, true);
  assert.equal(b.speed, 0);
  assert.equal(b.z, water.z + 0.5);
  store.cells.delete(shoal);
  for (let i = 0; i < 40; i++) fleet.step(0.02, p, w);
  assert.equal(b.grounded, false);
  assert.ok(b.z < water.z + 0.5);
});

test('partial-height flowing water floats a jet ski but grounds a deeper speedboat', () => {
  for (const type of ['pwc', 'speedboat']) {
    const store = lake(),
      p = player(),
      fleet = new Boats(store);
    store.at = (_x, y) => (y > 8 ? BLOCK.AIR : y === 8 ? BLOCK.WATER_FLOW_4 : BLOCK.SAND);
    const b = fleet.spawn(type, water, p);
    assert.ok(b);
    assert.ok(Math.abs(b.y - (8 + 3 / 7)) < 1e-6);
    assert.equal(b.grounded, type === 'speedboat');
    p.x = b.x + BOAT_TYPES[type].width / 2 + 0.2;
    assert.ok(fleet.interact(p));
    assert.ok(fleet.interact(p));
    for (let i = 0; i < 40; i++) fleet.step(0.02, p, new Set(['KeyW']));
    assert.equal(b.z < water.z + 0.5, type === 'pwc');
  }
});

test('every hull spawns on flat land and only the three beachable types travel over it', () => {
  for (const [type, spec] of Object.entries(BOAT_TYPES)) {
    const { store, fleet, b, p } = board(type);
    const dry = (_x, y) => (y < 9 ? BLOCK.SAND : BLOCK.AIR);
    store.at = dry;
    const start = b.z;
    for (let i = 0; i < 90; i++) fleet.step(0.02, p, new Set(['KeyW']));
    assert.equal(b.grounded, true, type);
    assert.equal(b.z < start, !!spec.landSpeed, type);
    assert.equal(b.speed, spec.landSpeed || 0, type);
    const other = new Boats(store).spawn(type, water, player());
    assert.ok(other?.grounded, type);
  }
});

test('the airboat can cross from water to a bank and back under fan power', () => {
  const { store, fleet, b, p } = board('airboat');
  const lakeAt = store.at.bind(store);
  store.at = (x, y, z) => (z < 16 && y <= 8 ? BLOCK.SAND : lakeAt(x, y, z));
  for (let i = 0; i < 270; i++) fleet.step(0.02, p, new Set(['KeyW']));
  assert.equal(b.grounded, true);
  assert.ok(b.z + BOAT_TYPES.airboat.length / 2 < 16);
  assert.ok(b.y > 9.2);
  for (let i = 0; i < 1200 && b.grounded; i++) fleet.step(0.02, p, new Set(['KeyS']));
  assert.equal(b.grounded, false);
  assert.ok(b.y < 9.02);
});

test('sailboats alone make leeway and pick up speed with a following wind', () => {
  for (const type of ['sailboat', 'cruiser']) {
    const { fleet, b, p } = board(type),
      start = b.x;
    const wind = { enabled: true, x: 2.2, z: -2.8, speed: 3.56 };
    for (let i = 0; i < 700; i++) fleet.step(0.02, p, new Set(['KeyW']), wind);
    assert.equal(b.x > start, type === 'sailboat');
    assert.equal(b.speed > BOAT_TYPES[type].speed, type === 'sailboat');
    const before = b.x;
    for (let i = 0; i < 180; i++)
      fleet.step(0.02, p, new Set(['KeyW']), { ...wind, enabled: false });
    assert.equal(b.x, before);
    assert.equal(b.speed, BOAT_TYPES[type].speed);
  }
});

test('helm views fit the hull and retract at a wall; standing restores the player camera', () => {
  const { store, fleet, b, p } = board('sailboat');
  const helm = fleet.view(p, false),
    chase = fleet.view(p, true);
  assert.equal(helm.showAvatar, false);
  assert.ok(Math.abs(helm.eye[1] - b.y - BOAT_TYPES.sailboat.seat - 0.91) < 0.001);
  assert.equal(chase.showAvatar, true);
  assert.ok(chase.eye[2] - b.z > BOAT_TYPES.sailboat.length / 2);
  for (let y = 8; y < 26; y++)
    for (let x = water.x - 4; x <= water.x + 4; x++)
      store.cells.set([x, y, Math.ceil(helm.eye[2])].join(','), BLOCK.STONE);
  assert.deepEqual(fleet.view(p, true), helm);
  store.cells.clear();
  assert.ok(fleet.interact(p));
  assert.equal(fleet.view(p, true), null);
});

test('a twelve metre yacht can launch within normal placement reach without overlapping the player', () => {
  const p = { ...player(), x: water.x + 0.5, z: water.z + 3.4 };
  const fleet = new Boats(lake());
  const boat = fleet.spawn('sailboat', water, p);
  assert.ok(boat);
  assert.ok(boat.z + BOAT_TYPES.sailboat.length / 2 < p.z - 0.25);
  assert.ok(fleet.interact(p));
});

test('a low bridge clears a speedboat but stops the sailing yacht’s mast', () => {
  const store = lake();
  store.cells.set('21,15,19', BLOCK.PLANKS);
  const boats = new Boats(store);
  assert.equal(boats.spawn('sailboat', water, player()), null);
  assert.ok(boats.spawn('speedboat', water, player()));
});
