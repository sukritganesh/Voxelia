import test from 'node:test';
import assert from 'node:assert/strict';
import { AircraftFleet, AIRCRAFT_TYPES } from '../src/aircraft.js';
import { ActorMesh } from '../src/actor-mesh.js';
import { CoordinateFrame } from '../src/world-coordinates.js';
import { BLOCK } from '../src/terrain.js';

function runway(lake = false) {
  const extra = new Map();
  return {
    height: 2048,
    frame: new CoordinateFrame(true),
    extra,
    at(x, y, z) {
      return (
        extra.get([x, y, z].join(',')) ??
        (y < 30 ? (lake && y >= 26 ? BLOCK.WATER : BLOCK.STONE) : BLOCK.AIR)
      );
    },
  };
}

function scene(type = 'trainer') {
  const store = runway(type === 'floatplane');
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
  test(`${type} takes off, climbs, banks into a turn and trims`, () => {
    const { fleet, plane, player } = scene(type);
    let lift = false;
    for (let i = 0; i < (type === 'floatplane' ? 420 : 260); i++) {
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

test('floatplane completes a lake departure, approach, flare, splashdown and idle runout using pilot controls', () => {
  const { fleet, plane, player, store } = scene('floatplane');
  const d = AIRCRAFT_TYPES.floatplane;
  let departed = false,
    approach = false,
    landed = false;
  for (let i = 0; i < 2200 && !landed; i++) {
    const keys = new Set();
    if (!approach) {
      keys.add('KeyW');
      if (!departed) keys.add('ArrowDown');
      approach = plane.y > 43;
    } else {
      if (plane.throttle > 0.25) keys.add('KeyS');
      // Fly a shallow approach, then progressively round out over the water.
      const target = plane.y < 34.5 ? -0.024 : -0.065;
      const trim = 0.29 / (plane.speed / d.stall) ** 2 - 0.052;
      const pitch = Math.max(0.013, Math.min(0.205, trim + target + (target - plane.path) * 1.75));
      if (plane.pitch < pitch - 0.004) keys.add('ArrowDown');
      if (plane.pitch > pitch + 0.004) keys.add('ArrowUp');
    }
    assert.equal(fleet.update(0.024, player, keys), null);
    if (!plane.grounded) departed = true;
    else if (departed) landed = true;
  }
  assert.ok(approach && landed);
  for (let i = 0; i < 1400 && plane.speed > 0; i++)
    assert.equal(fleet.update(0.06, player, new Set(['Space'])), null);
  assert.equal(plane.speed, 0);
  assert.equal(plane.throttle, 0);
  assert.ok(Math.abs(plane.y - (30 + d.gear - d.draft)) < 0.01);
  const saved = fleet.snapshot();
  const loaded = new AircraftFleet(store, saved);
  assert.ok(loaded.pilot.grounded);
  assert.equal(loaded.pilot.y, plane.y);
  assert.equal(loaded.update(0.1, player), null);
  assert.ok(loaded.interact(player));
  assert.ok(player.y < 30 && player.y + 1.59 > 30, 'dismount in swimming position');
  assert.ok(loaded.interact(player), 'swim from the floats back to the cockpit');
});

test('both complete pontoons require navigable water, and a slow taxi stops at a shoal', () => {
  const player = { x: 3, y: 30, z: 1, yaw: 0 };
  const cell = { x: 0, y: 30, z: 0 };
  assert.equal(new AircraftFleet(runway()).spawn('floatplane', cell, player), null);
  for (const id of [BLOCK.WATER_FLOW_6, BLOCK.WATER_FALL, BLOCK.STONE, BLOCK.LAVA]) {
    const store = runway(true);
    store.extra.set('1,29,-1', id);
    store.extra.set('1,28,-1', BLOCK.STONE);
    assert.equal(new AircraftFleet(store).spawn('floatplane', cell, player), null);
  }
  const { store, plane, fleet } = scene('floatplane');
  for (let x = -8; x <= 8; x++) store.extra.set([x, 29, -8].join(','), BLOCK.SAND);
  plane.throttle = 0.15;
  let stopped = false;
  for (let i = 0; i < 400; i++) {
    assert.equal(fleet.update(0.05, player), null);
    if (plane.z < -3 && plane.speed === 0) stopped = true;
  }
  assert.ok(stopped && plane.grounded && fleet.planes.length === 1);
  assert.equal(fleet.effects.length, 0);
});

test('a pontoon landing rejects a steep descent, banked touchdown and dry runway', () => {
  for (const cause of ['sink', 'bank', 'land']) {
    const { store, plane, fleet, player } = scene('floatplane');
    Object.assign(plane, { y: 32.1, grounded: false, speed: 28, pitch: 0.08, path: -0.052 });
    if (cause === 'sink') plane.path = -0.28;
    if (cause === 'bank') plane.bank = 0.26;
    if (cause === 'land') store.at = (_, y) => (y < 30 ? BLOCK.STONE : BLOCK.AIR);
    let event = null;
    for (let i = 0; i < 100 && !event; i++) event = fleet.update(0.04, player);
    assert.ok(event?.ejected, cause);
    assert.equal(fleet.planes.length, 0);
  }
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

test('wind translates the airborne flight path in world axes without changing airspeed or taxiing', () => {
  const wind = { enabled: true, x: 2, z: -1, speed: Math.sqrt(5) };
  for (const grounded of [false, true]) {
    const baseline = scene('mustang'),
      windy = scene('mustang');
    for (const { plane } of [baseline, windy]) {
      if (!grounded) Object.assign(plane, { grounded, y: 120, speed: 54, throttle: 0.55 });
      plane.yaw = -0.71;
    }
    for (let i = 0; i < 30; i++) {
      baseline.fleet.update(0.04, baseline.player, new Set(), { ...wind, enabled: false });
      windy.fleet.update(0.04, windy.player, new Set(), wind);
    }
    assert.ok(Math.abs(windy.plane.x - baseline.plane.x - (grounded ? 0 : 2.4)) < 1e-7);
    assert.ok(Math.abs(windy.plane.z - baseline.plane.z - (grounded ? 0 : -1.2)) < 1e-7);
    assert.equal(windy.plane.speed, baseline.plane.speed);
  }
});

function testTerrainTool(type, button) {
  const { store, fleet, plane, player } = scene(type);
  store.contains = (x, y, z) => y >= 0 && y < store.height && store.frame.contains(x, z);
  const removed = [],
    bursts = [];
  const game = {
    store,
    player,
    tools: { burst: (...args) => bursts.push(args) },
    removeAt(cell) {
      removed.push(cell);
      store.extra.set([cell.x, cell.y, cell.z].join(','), BLOCK.AIR);
    },
  };
  Object.assign(plane, { y: 53, speed: 30, path: -0.19, pitch: -0.76, grounded: false });
  assert.equal(fleet.fire(button), button === 0);
  assert.equal(fleet.payloads.shots.length, 1);
  fleet.fire(button);
  assert.equal(fleet.payloads.shots.length, 1, 'immediate repeated clicks are rate limited');
  // The pilot can get out and the previously released tool still travels.
  fleet.leaveForTravel();
  fleet.planes.length = 0;
  for (let i = 0; i < 180 && fleet.payloads.shots.length; i++)
    fleet.update(0.05, player, undefined, undefined, game);
  assert.equal(fleet.payloads.shots.length, 0);
  return { removed, bursts };
}

test('cosmetic tracers have no world impact; each alternate tool carves its own bounded voxel footprint', () => {
  const tracer = testTerrainTool('mustang', 0);
  assert.deepEqual(tracer, { removed: [], bursts: [] });
  for (const [type, kind, radius] of [
    ['jet', 'missile', 4],
    ['mustang', 'rocket', 2],
    ['fortress', 'bomb', 3],
  ]) {
    const { removed, bursts } = testTerrainTool(type, 2);
    assert.equal(bursts.length, 1);
    assert.equal(bursts[0][3], kind);
    const [x, y, z] = bursts[0].slice(0, 3).map(Math.floor);
    assert.ok(removed.length > 5);
    const reach = Math.max(
      ...removed.map((cell) => Math.hypot(cell.x - x, cell.y - y, cell.z - z)),
    );
    assert.equal(reach, radius);
  }
  const old = scene('biplane');
  assert.equal(old.fleet.fire(2), false);
  assert.equal(old.fleet.payloads.shots.length, 0);
});

test('aircraft saves preserve high jet speed, unmoved payloads in a new coordinate frame and occupied cockpits', () => {
  const { plane, fleet, store } = scene('jet');
  Object.assign(plane, { y: 180, grounded: false, speed: 169, throttle: 1, engine: 0.98 });
  fleet.fire(2);
  const position = { ...fleet.payloads.shots[0] },
    data = fleet.snapshot();
  store.frame.setOrigin({ x: 4096n, z: -4096n });
  const loaded = new AircraftFleet(store, data);
  assert.equal(loaded.pilot.speed, 169);
  assert.equal(loaded.pilot.engine, 0.98);
  assert.equal(loaded.payloads.shots[0].x, position.x - 4096);
  assert.equal(loaded.payloads.shots[0].z, position.z + 4096);
  assert.equal(loaded.payloads.shots[0].vx, position.vx);
});

test('each airframe has its own staggered crash signature with flame, smoke, embers and tumbling material', () => {
  const signatures = new Set();
  for (const type of Object.keys(AIRCRAFT_TYPES)) {
    const { fleet, plane, player } = scene(type);
    fleet.impact(plane, [plane.x, plane.y, plane.z], player);
    const sources = new Set(fleet.effects.map((p) => [p.x, p.y, p.z].join(',')));
    assert.ok(sources.size >= 2);
    assert.ok(fleet.effects.some((p) => p.age < 0));
    assert.deepEqual(
      new Set(fleet.effects.map((p) => p.kind)),
      new Set(['fire', 'smoke', 'ember', 'debris']),
    );
    signatures.add([...sources].join(' '));
    for (let i = 0; i < 90; i++) fleet.update(0.05, player);
    assert.equal(fleet.effects.length, 0);
  }
  assert.equal(signatures.size, Object.keys(AIRCRAFT_TYPES).length);
});
