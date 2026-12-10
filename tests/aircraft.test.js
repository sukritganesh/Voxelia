import test from 'node:test';
import assert from 'node:assert/strict';
import { AircraftFleet, AIRCRAFT_TYPES } from '../src/aircraft.js';
import { ActorMesh } from '../src/actor-mesh.js';
import { CoordinateFrame } from '../src/world-coordinates.js';
import { BLOCK } from '../src/terrain.js';

function runway() {
  const extra = new Map();
  return {
    height: 2048,
    frame: new CoordinateFrame(true),
    extra,
    at(x, y, z) {
      return extra.get([x, y, z].join(',')) ?? (y < 30 ? BLOCK.STONE : BLOCK.AIR);
    },
  };
}

function scene(type = 'trainer') {
  const store = runway();
  const player = {
    x: 3,
    y: 30,
    z: 1,
    yaw: 0,
    pitch: 0,
  };
  const fleet = new AircraftFleet(store);
  const plane = fleet.spawn(
    type,
    {
      x: 0,
      y: 30,
      z: 0,
    },
    player,
  );
  assert.ok(plane);
  assert.ok(fleet.interact(player));
  return {
    store,
    player,
    fleet,
    plane,
  };
}
for (const type of Object.keys(AIRCRAFT_TYPES)) {
  test(`${type} rotates off a runway, climbs, banks into a turn and trims`, () => {
    const { fleet, plane, player } = scene(type);
    let lift = false;
    for (let i = 0; i < 260; i++) {
      const keys = new Set(['KeyW']);
      if (!lift) keys.add('ArrowDown');
      assert.equal(fleet.update(0.06, player, keys), null);
      if (!plane.grounded) lift = true;
    }
    assert.ok(lift && !plane.grounded);
    assert.ok(plane.speed > AIRCRAFT_TYPES[type].stall * 1.5);
    assert.ok(plane.y > 37);
    fleet.look(80, 0);
    for (let i = 0; i < 20; i++) fleet.update(0.045, player, new Set(['KeyD']));
    assert.ok(plane.bank > 0.3 && plane.yaw > 0.015);
    const cockpit = fleet.view(false),
      chase = fleet.view(true);
    assert.ok(chase.eye[2] > cockpit.eye[2] + 4);
    assert.ok(cockpit.basis.right[1] < -0.1);
    const mesh = new ActorMesh();
    fleet.appendMesh(mesh, chase.eye);
    assert.ok(mesh.used > 600 && mesh.buffer.subarray(0, mesh.used).every(Number.isFinite));
  });
}

test('wheels accept a shallow, level touchdown and brake to a stop', () => {
  const { fleet, plane, player } = scene();
  Object.assign(plane, {
    grounded: false,
    y: 31.37,
    speed: 27,
    path: -0.04,
    pitch: 0.08,
  });
  for (let i = 0; i < 160; i++) assert.equal(fleet.update(0.04, player, new Set(['Space'])), null);
  assert.ok(plane.grounded);
  assert.equal(plane.speed, 0);
  assert.ok(fleet.interact(player));
  assert.equal(fleet.pilot, null);
  assert.ok(player.y >= 30 && player.y < 31);
});

test('nose-first, banked and wingtip impacts eject the pilot and leave terrain untouched', () => {
  for (const cause of ['descent', 'bank', 'wingtip']) {
    const { fleet, plane, store, player } = scene();
    Object.assign(plane, {
      grounded: false,
      y: 31.37,
      speed: 30,
      pitch: 0.07,
      path: -0.04,
    });
    if (cause === 'descent')
      Object.assign(plane, {
        pitch: -0.25,
        path: -0.47,
      });
    if (cause === 'bank') plane.bank = 0.34;
    if (cause === 'wingtip') {
      Object.assign(plane, {
        pitch: 0,
        path: 0,
        speed: 87,
        y: 66,
      });
      store.extra.set('5,67,-8', BLOCK.WOOD);
    }
    const original = [...store.extra];
    let event;
    for (let i = 0; i < 30 && !event; i++) event = fleet.update(0.045, player);
    assert.ok(event?.ejected, cause);
    assert.equal(fleet.pilot, null);
    assert.equal(fleet.planes.length, 0);
    assert.ok(fleet.effects.some((e) => !e.flame) && fleet.effects.some((e) => e.flame));
    for (let i = 0; i < 60; i++) fleet.update(0.06, player);
    assert.equal(fleet.effects.length, 0);
    assert.deepEqual([...store.extra], original);
  }
});

test('cannot spawn on water or under a wing obstruction, or board the cockpit through a wall', () => {
  const store = runway(),
    fleet = new AircraftFleet(store),
    player = {
      x: 4.2,
      y: 30,
      z: 0.5,
      yaw: 0,
    };
  const cell = {
    x: 0,
    y: 30,
    z: 0,
  };
  store.extra.set('0,29,0', BLOCK.WATER);
  assert.equal(fleet.spawn('trainer', cell, player), null);
  store.extra.clear();
  store.extra.set('4,32,-1', BLOCK.WOOD);
  assert.equal(fleet.spawn('trainer', cell, player), null);
  store.extra.clear();
  assert.ok(fleet.spawn('trainer', cell, player));
  for (const y of [30, 31, 32])
    for (const z of [-1, 0]) store.extra.set([2, y, z].join(','), BLOCK.WOOD);
  assert.equal(fleet.interact(player), false);
  store.extra.clear();
  assert.match(fleet.hint(player), /Pilot/);
  assert.ok(fleet.interact(player));
});

test('saving, crossing origin boundaries and distant atlas travel preserve the plane and controls', () => {
  const { fleet, plane, store, player } = scene();
  Object.assign(plane, {
    grounded: false,
    y: 86,
    speed: 43,
    path: 0.02,
    throttle: 0.78,
    pitch: 0.11,
    bank: 0.13,
  });
  const data = fleet.snapshot();
  store.frame.setOrigin({
    x: 4096n,
    z: -4096n,
  });
  const moved = new AircraftFleet(store, data);
  assert.equal(moved.pilot.x, plane.x - 4096);
  assert.equal(moved.pilot.z, plane.z + 4096);
  assert.equal(moved.pilot.pitch, plane.pitch);
  moved.update(0.01, player);
  moved.leaveForTravel();
  const departing = moved.snapshot();
  store.frame.setOrigin({
    x: 800000000000000000n,
    z: 0,
  });
  const away = new AircraftFleet(store, departing);
  assert.equal(away.planes.length, 0);
  const far = away.snapshot();
  store.frame.setOrigin({
    x: 0,
    z: 0,
  });
  const back = new AircraftFleet(store, far);
  assert.ok(Math.abs(back.planes[0].x - plane.x) < 1);
  assert.equal(back.pilot, null);
});

test('an excessive angle of attack stalls the wing, and releasing the stick lets it recover', () => {
  const { fleet, plane, player } = scene();
  Object.assign(plane, {
    grounded: false,
    y: 300,
    speed: 13,
    pitch: 0.47,
    path: 0.04,
    throttle: 1,
  });
  fleet.update(0.01, player);
  assert.ok(plane.stall);
  const startHeight = plane.y;
  for (let i = 0; i < 180; i++) fleet.update(0.04, player);
  assert.equal(fleet.pilot, plane);
  assert.ok(!plane.stall && plane.speed > AIRCRAFT_TYPES.trainer.stall);
  assert.ok(plane.y < startHeight);
});
