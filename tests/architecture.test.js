import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK, MATERIALS, createTerrain, isEquippable } from '../src/terrain.js';
import { architectureVariant } from '../src/architecture-catalog.js';
import { architectureCollisionBoxes } from '../src/architecture-shapes.js';
import { groups } from '../src/material-picker.js';
import { materialIcon } from '../src/material-icon.js';
import { fixtureBoxes, objectCells, placementCells } from '../src/workshop.js';
import { BlockStore, buildMesh } from '../src/voxel-mesh.js';
import { traceCells } from '../src/voxel-ray.js';

const compass = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
const architecture = MATERIALS.filter((m) => m.architecture);
const boxVolume = ({ lo, hi }) => hi.reduce((v, n, i) => v * (n - lo[i]), 1);

test('each architectural finish has one palette entry and all variants fit the owning cell', () => {
  const visible = architecture.filter((m) => isEquippable(m.id));
  assert.equal(visible.filter((m) => m.architecture === 'stairs').length, 22);
  assert.equal(visible.filter((m) => m.architecture === 'door').length, 5);
  assert.equal(visible.filter((m) => m.architecture === 'trapdoor').length, 3);
  for (const m of architecture) {
    assert.equal(
      Object.values(groups).filter((g) => g.includes(m.id)).length,
      Number(m.id === m.baseId),
    );
    assert.equal(architectureVariant(m.id), m.id);
    assert.equal(architectureVariant(m.id, { rotation: 0, open: false, upper: false }), m.baseId);
    const shape = fixtureBoxes(m.id);
    assert.ok(shape.length);
    for (const { material, lo, hi } of shape) {
      assert.ok(MATERIALS[material] && !MATERIALS[material].fixture);
      assert.ok(
        lo.every((v, i) => v >= 0 && v < hi[i] && hi[i] <= 1),
        m.name,
      );
    }
  }
  for (const m of visible) assert.match(materialIcon(m), /<polygon /);
  assert.equal(new Set(visible.map((m) => materialIcon(m))).size, visible.length);
});

test('stair placement faces uphill with two half-height treads using the original finish', () => {
  const at = (shape, x, z) =>
    Math.max(
      ...shape
        .filter(({ lo, hi }) => x >= lo[0] && x < hi[0] && z >= lo[2] && z < hi[2])
        .map(({ hi }) => hi[1]),
    );
  for (const [i, [dx, dz]] of compass.entries()) {
    const yaw = ((i - 4) * Math.PI) / 2;
    const [stair] = placementCells(8, 54, 3, BLOCK.BARREL_TILE_STAIRS, yaw, { x: 9, y: 54, z: 3 });
    const shape = fixtureBoxes(stair.id);
    assert.equal(MATERIALS[stair.id].rotation, i);
    assert.deepEqual(shape, architectureCollisionBoxes(stair.id));
    assert.ok(shape.every((box) => box.material === BLOCK.BARREL_TILE));
    assert.equal(at(shape, 0.5 + dx * 0.25, 0.5 + dz * 0.25), 1);
    assert.equal(at(shape, 0.5 - dx * 0.25, 0.5 - dz * 0.25), 0.5);
    assert.equal(
      shape.reduce((v, box) => v + boxVolume(box), 0),
      0.75,
    );
  }
});

test('door placement tracks the clicked edge; both halves share orientation and hinge state', () => {
  for (const [i, [dx, dz]] of compass.entries()) {
    const target = { x: 15, y: 14, z: 0, point: [15.5 + dx * 0.48, 15, 0.5 + dz * 0.48] };
    const [lower, upper] = placementCells(15, 15, 0, BLOCK.GLAZED_DOOR, 0, target);
    assert.equal(MATERIALS[lower.id].rotation, i);
    assert.equal(upper.y, 16);
    for (const open of [false, true]) {
      const a = { ...lower, id: architectureVariant(lower.id, { open }) };
      const b = { ...upper, id: architectureVariant(upper.id, { open }) };
      assert.deepEqual(objectCells(a.x, a.y, a.z, a.id), [a, b]);
      assert.deepEqual(objectCells(b.x, b.y, b.z, b.id), [b, a]);
      const { lo, hi } = architectureCollisionBoxes(a.id)[0];
      const axis = (i + Number(open)) % 2 ? 0 : 2;
      assert.equal(hi[axis] - lo[axis], 1 / 8);
      assert.equal(boxVolume({ lo, hi }), 1 / 8);
      assert.deepEqual(architectureCollisionBoxes(a.id), architectureCollisionBoxes(b.id));
    }
    const [side] = placementCells(15, 15, 0, BLOCK.GLAZED_DOOR, 0, { x: 15 + dx, y: 15, z: dz });
    assert.equal(MATERIALS[side.id].rotation, i);
    const [center] = placementCells(0, 1, 0, BLOCK.OAK_DOOR, (i * Math.PI) / 2, {
      x: 0,
      y: 0,
      z: 0,
      point: [0.5, 1, 0.5],
    });
    assert.equal(MATERIALS[center.id].rotation, (i + 2) % 4);
  }
});

test('hinges clear their openings while the visible leaf can still be selected', () => {
  let id = BLOCK.OAK_TRAPDOOR;
  const store = { at: (x, y, z) => (x === 0 && y === 0 && z === 0 ? id : BLOCK.AIR) };
  const ray = (origin, dir) => traceCells(store, origin, dir, 4, Boolean);
  assert.equal(ray([0.5, 2, 0.5], [0, -1, 0]).id, id);
  id = architectureVariant(id, { open: true });
  assert.equal(ray([0.5, 2, 0.5], [0, -1, 0]), null);
  assert.equal(ray([0.5, 0.5, 2], [0, 0, -1]).id, id);
  id = BLOCK.OAK_DOOR;
  assert.equal(ray([0.5, 0.5, 2], [0, 0, -1]).id, id);
  id = architectureVariant(id, { open: true });
  assert.equal(ray([0.5, 0.5, 2], [0, 0, -1]), null);
  assert.equal(ray([2, 0.5, 0.5], [-1, 0, 0]).id, id);
});

test('generated and saved stair IDs above one byte retain their half steps in the chunk mesh', () => {
  const id = architectureVariant(BLOCK.COPPER_STAIRS, { rotation: 2 });
  assert.ok(id > 255);
  const store = new BlockStore(
    createTerrain('high-ids', 'luma', {
      format: 2,
      survey: {
        bounds: { minX: 0, maxX: 127, minZ: 0, maxZ: 127 },
        seaLevel: 64,
        sample(x, z) {
          return {
            height: 65,
            surface: x === 15 && z === 4 ? id : BLOCK.STONE,
            waterLevel: -1,
            clear: true,
          };
        },
      },
    }),
    { '16,66,4': id },
  );
  for (const [x, y] of [
    [15, 65],
    [16, 66],
  ]) {
    assert.equal(store.at(x, y, 4), id);
    const mesh = buildMesh(store, Math.floor(x / 16), 0);
    let hasHalfStep = false;
    for (let i = 0; i < mesh.length; i += 8)
      if (mesh[i + 6] === BLOCK.COPPER && mesh[i + 1] === y + 0.5) hasHalfStep = true;
    assert.ok(hasHalfStep, 'expected a copper half-high tread at x=' + x);
  }
});
