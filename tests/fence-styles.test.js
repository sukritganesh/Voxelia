import assert from 'node:assert/strict';
import test from 'node:test';
import { BLOCK, MATERIALS } from '../src/terrain.js';
import { fixtureBoxes, placementCells } from '../src/workshop.js';
import { materialIcon } from '../src/material-icon.js';
import { traceCells } from '../src/voxel-ray.js';

test('all fence styles join different neighbors at a chunk seam and release rails when that neighbor disappears', () => {
  const ids = [BLOCK.FENCE, BLOCK.PICKET_FENCE, BLOCK.IRON_FENCE, BLOCK.BALUSTRADE];
  assert.equal(new Set(ids.map((id) => materialIcon(MATERIALS[id]))).size, ids.length);
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const cells = new Map([
      ['15,5,8', id],
      ['16,5,8', ids[(i + 1) % ids.length]],
    ]);
    const store = { at: (x, y, z) => cells.get([x, y, z].join(',')) ?? BLOCK.AIR };
    assert.equal(placementCells(15, 5, 8, id, 2.7)[0].id, id);
    const joined = fixtureBoxes(id, store, 15, 5, 8);
    assert.ok(joined.some((box) => box.hi[0] === 1));
    assert.ok(fixtureBoxes(store.at(16, 5, 8), store, 16, 5, 8).some((box) => box.lo[0] === 0));
    const ray = () => traceCells(store, [15.98, 5.73, 6], [0, 0, 1], 6, () => true);
    assert.equal(ray()?.id, id);
    cells.delete('16,5,8');
    assert.ok(fixtureBoxes(id, store, 15, 5, 8).every((box) => box.hi[0] < 1));
    assert.equal(ray(), null);
  }
});
