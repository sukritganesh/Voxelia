import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK } from '../src/terrain.js';
import { Cars } from '../src/cars.js';
import { CAR_TYPES } from '../src/car-types.js';
import { driverOffset } from '../src/car-models.js';
import { CoordinateFrame } from '../src/world-coordinates.js';

const forward = new Set(['KeyW']),
  backward = new Set(['KeyS']),
  brake = new Set(['Space']);
const idle = new Set();
const person = () => ({ x: 14, y: 11, z: 11.5, yaw: 0, pitch: 0 });
const hit = { x: 11, y: 10, z: 11 };

function terrain(floor = () => 10, top = BLOCK.ASPHALT) {
  const store = {
    height: 256,
    frame: new CoordinateFrame(true),
    obstacle: () => null,
    at(x, y, z) {
      const ground = floor(x, z);
      return this.obstacle(x, y, z) ?? (y === ground ? top : y < ground ? BLOCK.DIRT : BLOCK.AIR);
    },
  };
  return store;
}

function drive(type = 'sedan', store = terrain()) {
  const p = person(),
    cars = new Cars(store);
  const car = cars.spawn(type, hit, p);
  assert.ok(car);
  assert.equal(cars.interact(p), true);
  assert.equal(cars.rider, car);
  return { car, cars, p, store };
}

function advance({ cars, p }, seconds, keys, wildlife) {
  for (let i = 0; i < Math.round(seconds * 20); i++) cars.step(0.05, p, keys, wildlife);
}

test('all seven cars spawn, board, accelerate, animate, steer and provide both seating views', () => {
  const speeds = new Set();
  for (const type of Object.keys(CAR_TYPES)) {
    const run = drive(type),
      { car, cars, p } = run,
      t = CAR_TYPES[type];
    assert.match(cars.hint(p), /Space brake/);
    const cockpit = cars.view(p, false),
      offset = driverOffset(type);
    assert.equal(cockpit.showAvatar, false);
    assert.deepEqual(cockpit.eye, [car.x + offset[0], car.y + offset[1], car.z + offset[2]]);
    const chase = cars.view(p, true);
    assert.ok(chase.showAvatar && chase.eye[2] > car.z + t.length);
    assert.ok(cars.riderPose(p).leftLeg > 1);
    advance(run, 4, forward);
    assert.ok(car.speed > 4 && car.speed < t.max);
    assert.ok(car.z < hit.z - 10 && car.wheelAngle !== 0);
    speeds.add(car.speed);
    advance(run, 0.3, new Set(['KeyD', 'KeyW']));
    assert.ok(car.yaw > 0 && car.steer > 0 && car.x > hit.x + 0.5);
    assert.ok(Math.abs(car.yaw - p.yaw) < 1e-10);
    assert.equal(cars.interact(p), true);
    assert.equal(cars.view(p, true), null);
    assert.equal(car.speed, 0);
    assert.ok(!cars.blocksPlayer(p));
    assert.ok(cars.blocksPlayer({ x: car.x, y: car.y, z: car.z }));
  }
  assert.equal(speeds.size, 7);
});

test('S brakes forward motion before engaging reverse, steering reverses and Space holds the brakes', () => {
  const run = drive(),
    { car } = run;
  advance(run, 2, forward);
  const speed = car.speed;
  advance(run, 0.3, backward);
  assert.ok(car.speed > 0 && car.speed < speed);
  for (let i = 0; i < 30 && car.speed > 0; i++) run.cars.step(0.05, run.p, backward);
  assert.equal(car.speed, 0);
  advance(run, 1, backward);
  assert.ok(car.speed < -1);
  advance(run, 0.3, new Set(['KeyS', 'KeyD']));
  assert.ok(car.yaw < 0);
  advance(run, 1, brake);
  const z = car.z;
  advance(run, 0.5, new Set(['KeyW', 'Space']));
  assert.equal(car.speed, 0);
  assert.equal(car.z, z);
});

test('asphalt, soft ground and one-block grades change driving performance', () => {
  const road = drive(),
    dirt = drive(
      'sedan',
      terrain(() => 10, BLOCK.GRASS),
    );
  advance(road, 6, forward);
  advance(dirt, 6, forward);
  assert.ok(road.car.speed > dirt.car.speed * 1.3);
  const initial = road.car.speed;
  advance(road, 1, idle);
  assert.ok(road.car.speed > 0 && road.car.speed < initial);
  const uphill = drive(
    'sedan',
    terrain((x, z) => (z < 6 ? 11 : 10)),
  );
  let pitched = false;
  for (let i = 0; i < 70; i++) {
    uphill.cars.step(0.05, uphill.p, forward);
    if (uphill.car.pitch > 0.1) pitched = true;
  }
  assert.ok(pitched);
  assert.equal(uphill.car.y, 12);
  assert.equal(uphill.car.pitch, 0);
});

test('a missing tire contact, liquid, low beam or parked car stops placement', () => {
  const p = person(),
    store = terrain(),
    cars = new Cars(store);
  // Remove just the front-right wheel patch; the other three still have support.
  store.obstacle = (x, y, z) => (x === 12 && z === 10 ? BLOCK.AIR : null);
  assert.equal(cars.spawn('sedan', hit, p), null);
  store.obstacle = (x, y, z) => (x === 12 && z === 10 && y === 11 ? BLOCK.WATER : null);
  assert.equal(cars.spawn('sedan', hit, p), null);
  store.obstacle = (x, y, z) => (x === 11 && z === 11 && y === 12 ? BLOCK.BRICK : null);
  assert.equal(cars.spawn('sedan', hit, p), null);
  store.obstacle = () => null;
  assert.ok(cars.spawn('sedan', hit, p));
  assert.equal(cars.spawn('shuttle', hit, p), null);
});

test('asphalt stairs support tires on both half-treads and keep the paved traction', () => {
  const store = terrain((x, z) => (z <= 4 ? 11 : 10));
  store.obstacle = (x, y, z) => (z === 5 && y === 11 ? BLOCK.ASPHALT_STAIRS : null);
  const { cars, car, p } = drive('sedan', store);
  let firstTread = false,
    secondTread = false;
  for (let n = 0; n < 120; n++) {
    cars.step(0.04, p, forward);
    firstTread ||= car.y === 11.25;
    secondTread ||= car.y === 11.5;
    assert.equal(car.grip, 1);
  }
  assert.ok(firstTread && secondTread);
  assert.equal(car.y, 12);
});

test('substepping catches narrow walls and animals at full speed and holds the wheels at cliff and water edges', () => {
  const wall = drive();
  wall.car.speed = 32;
  wall.store.obstacle = (x, y, z) => (x === 11 && z === 5 && y > 10 && y < 14 ? BLOCK.STONE : null);
  wall.cars.step(0.3, wall.p, forward);
  assert.equal(wall.car.speed, 0);
  assert.ok(wall.car.z >= 6 + CAR_TYPES.sedan.length / 2);
  const animal = drive();
  animal.car.speed = 32;
  animal.cars.step(0.3, animal.p, forward, {
    animals: [{ species: 'cat', x: 11.5, y: 11, z: 5.5 }],
  });
  assert.equal(animal.car.speed, 0);
  assert.ok(animal.car.z > 7.5);
  for (const wet of [false, true]) {
    const s = terrain((x, z) => (z < 6 ? 5 : 10)),
      edge = drive('sedan', s);
    if (wet) s.obstacle = (x, y, z) => (z < 6 && y >= 6 && y <= 10 ? BLOCK.WATER : null);
    edge.car.speed = 32;
    edge.cars.step(0.3, edge.p, forward);
    assert.equal(edge.car.speed, 0);
    assert.ok(edge.car.z >= 6 + CAR_TYPES.sedan.wheelbase / 2);
    assert.equal(edge.car.y, 11);
  }
});

test('chase camera retracts from walls and dismount chooses a supported empty side', () => {
  const run = drive(),
    { car, cars, p, store } = run;
  const full = cars.view(p, true);
  store.obstacle = (x, y, z) => (z === 15 && y > 10 && y < 18 ? BLOCK.STONE : null);
  const clipped = cars.view(p, true);
  assert.ok(clipped.eye[2] < full.eye[2] && clipped.eye[2] < 15);
  store.obstacle = (x, y, z) => (x < 11 && y > 10 && y < 14 ? BLOCK.BRICK : null);
  assert.ok(cars.interact(p));
  assert.ok(p.x > car.x + CAR_TYPES.sedan.width / 2 && p.y === 11);
  assert.ok(!cars.blocksPlayer(p));
  assert.ok(cars.interact(p));
  store.obstacle = (x, y, z) =>
    (x < 11 || x > 11 || z < 10 || z > 12) && y > 10 && y < 14 ? BLOCK.STONE : null;
  assert.equal(cars.interact(p), false);
  assert.equal(cars.rider, car);
  cars.leaveForTravel();
  assert.equal(cars.rider, null);
});

test('a shuttle fits at normal click range without overlapping the player and cannot board through walls', () => {
  const store = terrain(),
    cars = new Cars(store);
  const p = { ...person(), x: hit.x + 0.5, z: hit.z + 3.5 };
  const car = cars.spawn('shuttle', hit, p);
  assert.ok(car && !cars.blocksPlayer(p));
  assert.ok(Math.abs(hit.z + 0.5 - car.z) < CAR_TYPES.shuttle.length / 2);
  Object.assign(p, { x: car.x + 2.8, z: car.z });
  store.obstacle = (x, y, z) => (x === 13 && y > 10 && y < 15 ? BLOCK.STONE : null);
  assert.equal(cars.interact(p), false);
});

test('parked cars seed once, new ones keep distinct IDs and paint, and distant mixed-frame saves return exactly', () => {
  const store = terrain(),
    parked = [{ id: 5, type: 'wagon', x: -12.25, y: 11, z: -83.75, yaw: 0.25 }];
  const base = '1000000000000000000';
  store.frame = new CoordinateFrame(true, { x: base, z: base });
  const cars = new Cars(store, null, parked),
    p = person();
  assert.equal(cars.items.length, 0);
  assert.equal(cars.distant.length, 1);
  const car = cars.spawn('sedan', hit, p);
  assert.equal(car.id, 16);
  assert.ok(Number.isInteger(car.paint) && car.paint >= 0 && car.paint < 4);
  assert.ok(cars.interact(p));
  advance({ cars, p }, 0.5, forward);
  const state = JSON.parse(JSON.stringify(cars.snapshot()));
  store.frame.setOrigin({ x: BigInt(base) + 16n, z: BigInt(base) - 32n });
  const near = new Cars(store, state, parked);
  assert.equal(near.rider.id, 16);
  assert.equal(near.rider.x, car.x - 16);
  assert.equal(near.rider.z, car.z + 32);
  assert.equal(near.rider.paint, car.paint);
  assert.equal(near.rider.speed, car.speed);
  near.leaveForTravel();
  const moved = near.snapshot();
  store.frame.setOrigin({ x: 0, z: 0 });
  const home = new Cars(store, moved, parked);
  assert.equal(home.items.length, 1);
  assert.equal(home.items[0].paint, 1);
  assert.equal(home.items[0].x, -12.25);
  assert.equal(home.items[0].z, -83.75);
  assert.equal(home.distant.length, 1);
  assert.equal(home.rider, null);
  assert.equal(new Cars(store, { items: [] }, parked).items.length, 0);
  assert.equal(new Cars(store, { items: parked }, parked).items[0].paint, 0);
});
