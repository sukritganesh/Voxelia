import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK, MATERIALS, createTerrain } from '../src/terrain.js';
import { Boats } from '../src/boats.js';
import { Cars } from '../src/cars.js';
import {
  LUMA_BOUNDS,
  LUMA_GROUND,
  LUMA_SEA_LEVEL,
  lumaCoastColumn,
  lumaTreeAnchors,
} from '../src/luma-coast.js';

const survey = {
  bounds: LUMA_BOUNDS,
  seaLevel: LUMA_SEA_LEVEL,
  spawn: { x: 51, z: 28, lookX: -0.5, lookZ: -0.866 },
  sample: lumaCoastColumn,
};
function coastStore() {
  const terrain = createTerrain('Porto Luma', 'luma', { format: 2, survey });
  return { at: terrain.getBlock, frame: terrain.frame, height: terrain.height };
}

test('the eight-mile coast contains two miles of flat urban land, barrier islands, lagoons and a rural ridge', () => {
  for (const axis of ['X', 'Z'])
    assert.equal(LUMA_BOUNDS['max' + axis] - LUMA_BOUNDS['min' + axis] + 1, 12874);
  for (let x = -1609; x < 1609; x += 41)
    for (let z = -1609; z < 1609; z += 49) {
      const c = lumaCoastColumn(x, z);
      if (c.buildable) assert.equal(c.height, LUMA_GROUND);
    }
  assert.equal(lumaCoastColumn(1608, 510).biome, 'Seafront esplanade');
  assert.equal(lumaCoastColumn(1609, 510).waterLevel, LUMA_SEA_LEVEL);
  assert.equal(lumaCoastColumn(-1609, 42).buildable, true);
  assert.equal(lumaCoastColumn(-1610, 42).buildable, false);
  assert.equal(lumaCoastColumn(-3360, -676).waterLevel, LUMA_SEA_LEVEL);
  assert.equal(lumaCoastColumn(-2750, 3320).biome, 'Cacao groves');
  assert.equal(lumaCoastColumn(2936, 1472).biome, 'Coral beach');
  assert.equal(lumaCoastColumn(2600, 1472).biome, 'Fringing reef');
  assert.ok(lumaCoastColumn(-4560, 2170).height > LUMA_SEA_LEVEL + 160);
});

test('a car can cross the Grand Canal on a straight arched bridge and a motorboat can pass underneath', () => {
  const store = coastStore();
  const cars = new Cars(store, null, [{ id: 1, type: 'sedan', x: 2.5, z: 61.5, y: 70, yaw: 0 }]);
  const player = { x: 4.5, z: 61.5, y: 70, yaw: 0, pitch: 0 };
  assert.ok(cars.interact(player));
  const forward = new Set(['KeyW']);
  for (let i = 0; i < 290 && cars.rider.z > -51; i++) cars.step(0.05, player, forward);
  assert.ok(cars.rider.z < -51, 'drive continuously off the far abutment');
  assert.equal(cars.rider.x, 2.5);
  const boat = { id: 1, type: 'runabout', x: 0.5, z: 0.5, y: 65, yaw: Math.PI / 2 };
  const boats = new Boats(store, null, [boat]);
  assert.ok(boats.probe(boats.items[0], boat.x, boat.y, boat.z, boat.yaw, 2.5)?.afloat);
  for (let x = -1590; x <= 1710; x++) {
    const column = lumaCoastColumn(x, 0);
    assert.ok(column.waterLevel - column.height >= 3);
    if (column.building)
      for (let y = 65; y <= 68; y++) assert.equal(column.building.blockAt(y), BLOCK.AIR);
  }
});

test('stepped piers reach all three launch sites on foot and each boat can board and float there', () => {
  const store = coastStore();
  for (const [type, x, z, yaw, px, pz, bankX, bankZ] of [
    ['runabout', 51, 16, Math.PI / 2, 51.5, 18.5, 51.5, 25.5],
    ['rowboat', 569, -3360, 0, 567.5, -3359.5, 558.5, -3359.5],
    ['skiff', -3360, -185, Math.PI / 2, -3359.5, -182.5, -3359.5, -173.5],
  ]) {
    let last = LUMA_GROUND;
    const length = Math.hypot(px - bankX, pz - bankZ);
    for (let i = 0; i <= length; i++) {
      const c = lumaCoastColumn(
        bankX + ((px - bankX) * i) / length,
        bankZ + ((pz - bankZ) * i) / length,
      );
      const deck = c.building?.top ?? c.height;
      assert.ok(Math.abs(deck - last) <= 1, type + ' pier step');
      last = deck;
    }
    const boats = new Boats(store, null, [{ id: 1, type, x: x + 0.5, z: z + 0.5, y: 65, yaw }]);
    const b = boats.items[0];
    assert.ok(boats.probe(b, b.x, b.y, b.z, yaw, 2.5)?.afloat);
    assert.ok(boats.boardingPoint({ x: px, z: pz, y: last + 1 }));
  }
});

test('canal and village landings face uphill and limestone bridge steps stay on the sidewalks', () => {
  const store = coastStore();
  // Each flight meets a solid walkway on both ends; only the inner half of
  // the first tread on a city bridge rises into the deck.
  for (const [x, z, rotation] of [
    [51, 24, 2],
    [51, -24, 0],
    [204, 49, 1],
    [180, 49, 3],
    [559, -3360, 3],
    [-3360, -175, 2],
  ]) {
    const stair = MATERIALS[store.at(x, LUMA_GROUND, z)];
    assert.equal(stair.baseId, BLOCK.WALNUT_STAIRS);
    assert.equal(stair.rotation, rotation);
  }
  for (const z of [29, 35, 40, -29, -35, -40]) {
    const y = lumaCoastColumn(6, z).height;
    const stair = MATERIALS[store.at(6, y, z)];
    assert.equal(stair.baseId, BLOCK.LIMESTONE_STAIRS);
    assert.equal(stair.rotation, z > 0 ? 0 : 2);
    assert.equal(store.at(3, y, z), BLOCK.ASPHALT);
  }
});

test('palm crowns, trunks and quay lamps occupy editable metre cells and survive a coordinate rebase', () => {
  const terrain = createTerrain('Porto Luma', 'luma', { format: 2, survey });
  const base = LUMA_GROUND + 1;
  assert.equal(terrain.getBlock(24, base, 29), BLOCK.PALM_TRUNK);
  let leaves = 0;
  for (let dx = -6; dx <= 6; dx++)
    for (let y = base + 5; y < base + 15; y++)
      leaves += terrain.getBlock(24 + dx, y, 29) === BLOCK.PALM_FRONDS;
  assert.ok(leaves >= 3);
  assert.equal(terrain.getBlock(7, base, 66), BLOCK.QUAY_LANTERN);
  terrain.setOrigin({ x: 32n, z: -16n });
  assert.equal(terrain.getBlock(24 - 32, base, 29 + 16), BLOCK.PALM_TRUNK);
});

test('each seafront street ends at a marked pedestrian crossing and a car stops before the quay', () => {
  for (let z = -1536; z <= 1536; z += 96) {
    if (z % 384 === 0) continue; // Canal mouths remain navigable.
    assert.equal(lumaCoastColumn(1600, z + 2).surface, BLOCK.WHITE_PAINT);
    assert.equal(lumaCoastColumn(1605, z + 2).fixture, BLOCK.BASALT);
    assert.equal(lumaCoastColumn(1605, z + 1).fixture, undefined);
    assert.equal(lumaCoastColumn(1609, z).waterLevel, LUMA_SEA_LEVEL);
  }
  const store = coastStore();
  const cars = new Cars(store, null, [
    { id: 1, type: 'sedan', x: 1579.5, z: 98.5, y: 70, yaw: Math.PI / 2 },
  ]);
  const p = { x: 1579.5, z: 100.5, y: 70, yaw: Math.PI / 2, pitch: 0 };
  assert.ok(cars.interact(p));
  const gas = new Set(['KeyW']);
  for (let i = 0; i < 200; i++) cars.step(0.05, p, gas);
  assert.ok(cars.rider.x > 1600 && cars.rider.x < 1604, 'front bumper reached the bollards');
  assert.equal(cars.rider.speed, 0);
  assert.equal(store.at(96, 70, 28), BLOCK.BASALT, 'unbridged Grand Canal street end');
  assert.equal(store.at(97, 70, 28), BLOCK.AIR, 'pedestrian gap beside bollard');
});

test('paved roads through three city gates reach all settlements with drivable clearance', () => {
  const paved = new Set([BLOCK.ASPHALT, BLOCK.WHITE_PAINT]);
  function check(x, z) {
    const cell = lumaCoastColumn(Math.round(x), Math.round(z));
    assert.ok(
      paved.has(cell.surface) &&
        !cell.fixture &&
        !cell.building &&
        cell.height === LUMA_GROUND &&
        cell.waterLevel < cell.height,
      'clear roadway at ' + x + ',' + z,
    );
  }
  for (let x = -3355; x < -1590; x++) check(x, 98);
  for (let z = -3355; z < -1590; z++) check(386, z);
  for (let z = 1590; z <= 3072; z++) {
    const t = Math.max(0, (z - 1609) / (3072 - 1609));
    check(-1152 - 220 * Math.sin(Math.PI * t) ** 2 + 2, z);
  }
  for (let x = -2879; x <= -1152; x++) check(x, 3074);
  for (let z = 96; z <= 3072; z++) {
    const t = Math.max(0, Math.min(1, (z - 210) / 2650));
    check(-2880 + 70 * Math.sin(2 * Math.PI * t) * Math.sin(Math.PI * t) ** 2 + 2, z);
  }
});

test('distant tropical tree anchors line up with the generated trunks in each habitat and adjoining tiles', () => {
  const types = new Set();
  const patches = [
    [-60, -60],
    [-3370, -1245],
    [-3200, 3320],
    [2880, 1430],
    [-2440, 1120],
  ];
  for (const [x, z] of patches) {
    const all = [...lumaTreeAnchors(x, z, x + 128, z + 128)];
    const halves = [
      ...lumaTreeAnchors(x, z, x + 64, z + 128),
      ...lumaTreeAnchors(x + 64, z, x + 128, z + 128),
    ];
    const keys = (trees) => trees.map((t) => t.x + ',' + t.z).sort();
    assert.deepEqual(keys(all), keys(halves));
    assert.equal(new Set(keys(all)).size, all.length);
    for (const tree of all) {
      const { x: tx, z: tz, base, type } = tree;
      assert.ok(tx >= x && tx < x + 128 && tz >= z && tz < z + 128);
      const generated = lumaCoastColumn(tx, tz);
      assert.equal(generated.height + 1, base);
      assert.equal(
        generated.building?.blockAt(base),
        type === 'palm' ? BLOCK.PALM_TRUNK : BLOCK.WOOD,
      );
      types.add(type);
    }
  }
  assert.deepEqual([...types].sort(), ['broadleaf', 'mangrove', 'orchard', 'palm']);
});
