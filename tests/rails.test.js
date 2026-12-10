import test from 'node:test';
import assert from 'node:assert/strict';
import { Minecarts } from '../src/rails.js';
import {
  CART_TYPES,
  RAIL_BLOCKS as R,
  railBoxes,
  railPoint,
  railShape,
} from '../src/rail-catalog.js';

function yard() {
  const cells = new Map();
  return {
    at(x, y, z) {
      return cells.get([x, y, z].join(',')) ?? (y < 1 ? 3 : 0);
    },
    put(x, y, z, id = R.RAIL) {
      cells.set([x, y, z].join(','), id);
    },
  };
}
function rails(store, n, id = R.RAIL) {
  for (let x = 0; x < n; x++) store.put(x, 1, 0, id);
}
const east = { x: 0.5, y: 1, z: 1.5, yaw: Math.PI / 2, pitch: 0 };
function tick(system, seconds, player = { ...east }, keys = []) {
  const pressed = new Set(keys);
  for (let i = 0; i < Math.round(seconds * 60); i++) system.update(1 / 60, player, pressed);
}
const spawn = (system, x = 0, y = 1, z = 0) => system.spawn('tub', { x, y, z }, east);
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.001, a + ' versus ' + b);

test('all cart designs require an available rail, persist and share boarding controls', () => {
  const store = yard(),
    system = new Minecarts(store);
  rails(store, 5);
  assert.equal(spawn(system, 6), null);
  const carts = Object.keys(CART_TYPES).map((type, x) =>
    system.spawn(type, { x, y: 1, z: 0 }, east),
  );
  assert.ok(carts.every(Boolean));
  assert.equal(spawn(system), null);
  const player = { ...east };
  assert.equal(system.interact(player), true);
  assert.equal(system.rider, carts[0]);
  player.yaw += 2.8;
  tick(system, 0.1, player);
  near(player.yaw - carts[0].yaw, Math.PI / 2);
  const restored = new Minecarts(store, JSON.parse(JSON.stringify(system.snapshot())));
  assert.equal(restored.rider.id, carts[0].id);
  assert.deepEqual(
    restored.items.map((c) => c.type),
    Object.keys(CART_TYPES),
  );
  assert.equal(restored.interact(player), true);
  assert.equal(restored.rider, null);
  assert.ok(!restored.blocksPlayer(player));
});

test('visible quarter-circle and 45-degree grade meet the cart path and connect across cells', () => {
  const store = yard();
  for (let z = 0; z < 6; z++) store.put(0, 1, z);
  for (let x = 1; x < 5; x++) store.put(x, 1 + Math.min(x - 1, 2), 5);
  for (let x = 2; x < 5; x++) store.put(x, Math.min(x - 1, 2), 5, 3);
  const curve = railShape(store, 0, 1, 5);
  assert.ok(curve.turns);
  near(curve.length, Math.PI / 4);
  const [start, end] = [0, 1].map((t) => railPoint(curve, t));
  near(start.tx, 0);
  near(start.tz, 1);
  near(end.tx, 1);
  near(end.tz, 0);
  const ramp = railShape(store, 1, 1, 5);
  near(ramp.length, Math.SQRT2);
  const boxes = railBoxes(R.RAIL, store, 1, 1, 5);
  assert.ok(boxes.some((b) => b.hi[1] > 1));
  const system = new Minecarts(store),
    c = spawn(system, 0, 1, 2);
  const p = { ...east, x: 1.4, z: 2.5 };
  assert.ok(system.interact(p));
  const drive = c.yaw === 0 ? 'KeyS' : 'KeyW';
  let top = false;
  for (let i = 0; i < 800; i++) {
    tick(system, 1 / 60, p, [drive]);
    if (c.x > 3.45) {
      top = true;
      break;
    }
  }
  assert.ok(top);
  near(c.y, 3);
  near(c.z, 5.5);
  assert.ok(c.rail);
});

test('manual travel is symmetric, momentum coasts, and brake track requires input', () => {
  const speed = (key, id) => {
    const s = yard();
    rails(s, 110, id);
    const sys = new Minecarts(s),
      c = spawn(sys, 50),
      p = { ...east, x: 50.5 };
    sys.interact(p);
    tick(sys, 4, p, [key]);
    const active = c.speed * c.facing;
    tick(sys, 0.5, p);
    return [active, c.speed * c.facing];
  };
  const [forward, coast] = speed('KeyW', R.RAIL),
    [reverse] = speed('KeyS', R.RAIL);
  near(forward, -reverse);
  near(forward, 4);
  assert.ok(coast > 0 && coast < forward);
  const [braking, stopped] = speed('KeyW', R.BRAKE_RAIL);
  assert.ok(braking > 1 && braking < forward);
  near(stopped, 0);
});

test('successive powered rails accelerate empty carts faster and outrun gravity alone', () => {
  const store = yard();
  rails(store, 130, R.POWERED_RAIL);
  const powered = (loaded, time) => {
    const sys = new Minecarts(store),
      c = spawn(sys),
      p = { ...east };
    if (loaded) sys.interact(p);
    tick(sys, time, p);
    return Math.abs(c.speed);
  };
  assert.ok(powered(false, 0.5) > powered(true, 0.5));
  const limit = powered(true, 7);
  near(limit, 13);
  const downhill = yard(),
    sys = new Minecarts(downhill);
  for (let x = 0; x < 46; x++) {
    downhill.put(x, 46 - x, 0);
    downhill.put(x, 45 - x, 0, 3);
  }
  const c = spawn(sys, 1, 45);
  tick(sys, 4);
  assert.ok(c.x > 10);
  assert.ok(Math.abs(c.speed) > 8 && Math.abs(c.speed) < limit);
});

test('open ends derail, ground drag stops the cart, pushing cannot climb an off-track ledge', () => {
  const store = yard();
  rails(store, 4, R.POWERED_RAIL);
  const sys = new Minecarts(store),
    c = spawn(sys, 1);
  tick(sys, 3);
  assert.equal(c.rail, null);
  assert.ok(c.x > 4.2);
  near(c.vx, 0);
  const x = c.x;
  sys.pushPlayerStep({ x: x - 0.55, y: 1, z: c.z }, 'x', 0.1);
  assert.ok(c.x > x);
  const stop = Math.floor(c.x) + 1;
  store.put(stop, 1, 0, 3);
  for (let i = 0; i < 30; i++) sys.pushPlayerStep({ x: c.x - 0.55, y: 1, z: c.z }, 'x', 0.1);
  assert.ok(c.x + 0.33 < stop);
  near(c.y, 1);
});

test('removing a track derails its cart, and a frame switch preserves absolute rail addresses', () => {
  const store = yard();
  store.frame = { x: 10n ** 19n, z: -32n };
  rails(store, 8);
  const sys = new Minecarts(store);
  const c = spawn(sys, 3);
  const saved = sys.snapshot();
  store.frame.x += 16n;
  const nearFrame = new Minecarts(store, saved);
  assert.equal(nearFrame.items[0].rail.x, -13);
  near(nearFrame.items[0].x, c.x - 16);
  const shifted = nearFrame.snapshot();
  store.frame.x += 10n ** 17n;
  const far = new Minecarts(store, shifted);
  assert.equal(far.items.length, 0);
  assert.equal(far.dormant.length, 1);
  store.frame.x = 10n ** 19n;
  const back = new Minecarts(store, far.snapshot());
  near(back.items[0].x, c.x);
  store.put(3, 1, 0, 0);
  tick(back, 0.2);
  assert.equal(back.items[0].rail, null);
});
