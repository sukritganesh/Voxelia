import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK as B, MATERIALS } from '../src/terrain.js';
import { LUMA_GROUND as ground, lumaCoastColumn } from '../src/luma-coast.js';
import { createLumaBuildings, LUMA_SIGHTS } from '../src/luma-buildings.js';
import { objectCells } from '../src/workshop.js';
import { architectureVariant } from '../src/architecture-catalog.js';

const buildings = createLumaBuildings();
function sample(x, z) {
  const natural = lumaCoastColumn(x, z);
  return buildings.column(x, z, natural) ?? natural;
}
function at(x, h, z) {
  const col = sample(x, z);
  return h === 0 ? col.surface : (col.building?.blockAt(ground + h) ?? B.AIR);
}

// Cover the whole settlement plan. Any ambiguous footprint would also produce
// one building at ground level and a different silhouette when seen from afar.
test('Porto Luma parcels fit dry buildable land without overlapping neighbours', () => {
  const buckets = new Map(),
    roofMaterials = new Set(),
    wallMaterials = new Set();
  let rural = 0;
  for (const b of buildings.roofs()) {
    const { x0, z0, x1, z1 } = b;
    assert.ok(b.top > b.base && b.base >= ground && x1 > x0 && z1 > z0);
    if (b.base > ground) continue;
    roofMaterials.add(b.roof);
    wallMaterials.add(b.wall);
    if (x0 < -1609 || z0 < -1609 || x1 > 1609 || z1 > 1609) rural++;
    for (const x of [x0, x1 - 1])
      for (const z of [z0, z1 - 1]) {
        const land = lumaCoastColumn(x, z);
        assert.ok(land.buildable && land.height === ground && land.waterLevel < land.height);
      }
    for (let z = Math.floor(z0 / 32); z <= Math.floor((z1 - 1) / 32); z++) {
      for (let x = Math.floor(x0 / 32); x <= Math.floor((x1 - 1) / 32); x++) {
        const bucket = `${x},${z}`;
        const previous = buckets.get(bucket) ?? [];
        for (const p of previous) assert.ok(x1 <= p.x0 || x0 >= p.x1 || z1 <= p.z0 || z0 >= p.z1);
        previous.push(b);
        buckets.set(bucket, previous);
      }
    }
  }
  assert.ok(buildings.count > 5000 && rural > 60);
  assert.ok(roofMaterials.size >= 5 && wallMaterials.size >= 5);
});

test('atlas arrivals lead to each public entrance and its distinct interior', () => {
  for (const p of LUMA_SIGHTS) {
    let doors = 0;
    for (let step = 0; step < 6; step++) {
      const x = p.x + step * p.lookX,
        z = p.z + step * p.lookZ;
      assert.equal(sample(x, z).height, ground, p.name);
      const lower = at(x, 1, z),
        upper = at(x, 2, z);
      if (MATERIALS[lower].architecture === 'door') {
        doors++;
        assert.equal(MATERIALS[lower].upper, false);
        assert.equal(upper, architectureVariant(lower, { upper: true }), p.name);
      } else {
        assert.equal(lower, B.AIR, p.name);
        assert.equal(upper, B.AIR, p.name);
      }
    }
    assert.equal(doors, p.id === 'lantern-market' ? 0 : 1, p.name);
  }
  assert.equal(at(24, 4, 37), B.STRIPED_AWNING);
  assert.equal(at(24, 2, 35), B.QUAY_LANTERN);
  assert.equal(at(123, 1, 216), B.WATER);
  assert.equal(at(119, 1, 216), B.MARBLE);
  assert.equal(at(-152, 4, 42), B.PALM_TRUNK);
  assert.equal(at(-149, 6, 42), B.PALM_FRONDS);
  assert.equal(at(-220, 1, -149), B.WALNUT_PLANKS);
  // Palazzo Seta's upper loggia guards the canal-facing edge. A resident
  // can still reach it through the balcony door and walk behind the rail.
  assert.equal(at(66, 6, -34), B.BALUSTRADE);
  assert.equal(at(66, 6, -35), B.AIR);
  assert.equal(MATERIALS[at(66, 6, -37)].baseId, B.WALNUT_DOOR);
});

test('campanile stairs reach the open belfry with headroom on every flight', () => {
  // The tower's doorway faces south. Each five-metre flight rises to a common
  // landing with a return aisle to the first tread of the next flight.
  const local = (u, h, v) => at(39 - u, h, -34 - v);
  for (let floor = 0; floor < 7; floor++) {
    const base = floor * 5;
    for (let step = 1; step <= 5; step++) {
      assert.equal(local(2, base + step, 4 + step), B.MARBLE_STAIRS);
      assert.equal(local(2, base + step + 1, 4 + step), B.AIR);
      assert.equal(local(2, base + step + 2, 4 + step), B.AIR);
    }
    assert.equal(local(2, base + 5, 10), B.TERRAZZO);
    for (let v = 4; v <= 9; v++) {
      assert.equal(local(3, base + 5, v), B.TERRAZZO);
      assert.equal(local(3, base + 6, v), B.AIR);
      assert.equal(local(3, base + 7, v), B.AIR);
    }
  }
  assert.equal(local(5, 37, 8), B.COPPER);
  assert.equal(MATERIALS[local(10, 36, 8)].baseId, B.STEEL_TRAPDOOR);
  assert.equal(local(10, 35, 8), B.AIR);
  assert.equal(local(10, 37, 8), B.AIR);
  for (let h = 42; h <= 51; h++) assert.equal(local(7, h, 8), B.COPPER);
  const cap = [...buildings.roofs()].filter((b) => b.base > ground);
  for (let i = 1; i < cap.length; i++) assert.equal(cap[i - 1].top, cap[i].base);
  assert.equal(cap.at(-1).top, ground + 51);
});

test('upper-storey units have bedrooms, working furniture footprints and connected rooms', () => {
  // Two-storey shop behind the market, with its flat facing south. Examine
  // what the voxel sampler actually places, including the rotated companions.
  const found = new Set();
  for (let x = 17; x < 39; x++)
    for (let z = 65; z < 84; z++) {
      const id = at(x, 6, z),
        m = MATERIALS[id];
      if (!m.fixture) continue;
      found.add(m.fixture);
      if (['bed', 'bedFoot', 'table', 'tableEnd'].includes(m.fixture)) {
        for (const part of objectCells(x, 6, z, id))
          assert.equal(at(part.x, part.y, part.z), part.id);
      }
    }
  for (const fixture of [
    'bed',
    'porcelainToilet',
    'bookcase',
    'kitchenSink',
    'stove',
    'icebox',
    'sofa',
    'chair',
    'quayLantern',
  ])
    assert.ok(found.has(fixture), fixture);
  // Find the entrance on the ground floor and follow a two-block-tall path
  // across the stair landing into the furnished apartment and bathroom.
  const local = (u, h, v) => at(38 - u, h, 83 - v);
  assert.equal(MATERIALS[local(11, 1, 3)].baseId, B.GLAZED_DOOR);
  assert.equal(MATERIALS[local(5, 6, 10)].baseId, B.OAK_DOOR);
  assert.equal(MATERIALS[local(19, 6, 10)].baseId, B.LOUVERED_DOOR);
  assert.equal(MATERIALS[local(4, 6, 15)].baseId, B.OAK_TRAPDOOR);
  assert.equal(local(4, 5, 15), B.AIR);
  const visited = new Set();
  const queue = [[11, 1, 3]];
  const passable = (id) => !MATERIALS[id].solid || MATERIALS[id].architecture === 'door';
  const walkable = (x, h, z) =>
    x >= 0 &&
    x < 22 &&
    z >= 0 &&
    z < 19 &&
    h >= 1 &&
    h <= 8 &&
    passable(local(x, h, z)) &&
    passable(local(x, h + 1, z)) &&
    MATERIALS[local(x, h - 1, z)].solid;
  for (let i = 0; i < queue.length; i++) {
    const [x, h, z] = queue[i];
    for (const [dx, dz] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ])
      for (const dh of [0, 1, -1]) {
        const next = [x + dx, h + dh, z + dz],
          key = next.join(',');
        if (visited.has(key) || !walkable(...next)) continue;
        visited.add(key);
        queue.push(next);
      }
  }
  for (const point of [
    [2, 6, 9],
    [5, 6, 13],
    [19, 6, 15],
  ])
    assert.ok(visited.has(point.join(',')), point.join(','));
});

test('terracotta eaves and the campanile copper cap rise toward the ridge on each face', () => {
  const roof = [...buildings.roofs()].find(
    (b) => b.roof === B.BARREL_TILE && b.pitch > 0 && b.x0 < -1609,
  );
  const x = Math.floor((roof.x0 + roof.x1) / 2),
    z = Math.floor((roof.z0 + roof.z1) / 2);
  for (const [edgeX, edgeZ, rotation] of [
    [x, roof.z0, 2],
    [x, roof.z1 - 1, 0],
    [roof.x0, z, 1],
    [roof.x1 - 1, z, 3],
  ]) {
    const h = roof.top - ground - roof.pitch + 1;
    assert.equal(at(edgeX, h, edgeZ), architectureVariant(B.BARREL_TILE_STAIRS, { rotation }));
  }
  assert.equal(at(32, 42, -34), B.COPPER_STAIRS);
});
