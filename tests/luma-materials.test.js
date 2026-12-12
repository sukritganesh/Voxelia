import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK, MATERIALS, createTerrain, isEquippable } from '../src/terrain.js';
import { LUMA_MATERIALS } from '../src/luma-materials.js';
import { groups } from '../src/material-picker.js';
import { fixtureBoxes, placementCells, objectCells } from '../src/workshop.js';
import { nearbyLampSeeds } from '../src/lamp-light.js';
import { traceCells } from '../src/voxel-ray.js';
import { BlockStore } from '../src/voxel-mesh.js';

test('the new finishes and furnishings fit existing saves and each appears in one palette section', () => {
  for (const material of LUMA_MATERIALS) {
    assert.equal(MATERIALS[material.id], material);
    assert.ok(material.id < 256);
    const count = Object.values(groups).filter((items) => items.includes(material.id)).length;
    assert.equal(count, isEquippable(material.id) ? 1 : 0, material.name);
    if (material.fixture) {
      for (const { lo, hi, material: id } of fixtureBoxes(material.id)) {
        assert.ok(MATERIALS[id]);
        assert.ok(
          lo.every((n, i) => n >= 0 && n < hi[i] && hi[i] <= 1),
          material.fixture,
        );
      }
    }
  }
});

test('either half of a linen bed finds the other at every rotation, including across chunk seams', () => {
  const directions = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  for (let rotation = 0; rotation < 4; rotation++) {
    const [dx, dz] = directions[rotation];
    const [head, foot] = placementCells(15, 65, 0, BLOCK.BED, ((rotation - 2) * Math.PI) / 2);
    assert.equal(head.id, BLOCK.BED + rotation);
    assert.deepEqual(foot, { x: 15 + dx, y: 65, z: dz, id: BLOCK.BED_FOOT + rotation });
    assert.deepEqual(objectCells(foot.x, foot.y, foot.z, foot.id)[1], head);
  }
});

test('selection follows the actual furniture silhouette', () => {
  const store = { at: (x, y, z) => (x === 1 && y === 0 && z === 1 ? BLOCK.BED_FOOT : BLOCK.AIR) };
  const pick = (y) => traceCells(store, [1.5, y, 0], [0, 0, 1], 4, () => true);
  assert.equal(pick(0.85), null);
  assert.equal(pick(0.4).id, BLOCK.BED_FOOT);
});

test('generated quay lanterns light nearby cells and saved edits supersede each source', () => {
  const store = new BlockStore(
    createTerrain('luma-light', 'luma', {
      format: 2,
      survey: {
        generatedLights: true,
        bounds: { minX: 0, maxX: 95, minZ: 0, maxZ: 95 },
        seaLevel: 64,
        sample(x, z) {
          return {
            height: 65,
            surface: BLOCK.TERRAZZO,
            waterLevel: -1,
            clear: true,
            fixture: x === 15 && z === 18 ? BLOCK.QUAY_LANTERN : undefined,
          };
        },
      },
    }),
  );
  const position = [0, 64, 0];
  const seed = 15 + 18 * 64 + 2 * 4096;
  assert.deepEqual(nearbyLampSeeds(store, position), [[seed, 9]]);
  store.remember(15, 66, 18, BLOCK.TORCH);
  assert.deepEqual(nearbyLampSeeds(store, position), [[seed, 8]]);
  store.remember(15, 66, 18, BLOCK.AIR);
  assert.deepEqual(nearbyLampSeeds(store, position), []);
  store.replaceEdits({});
  assert.deepEqual(nearbyLampSeeds(store, position), [[seed, 9]]);
});
