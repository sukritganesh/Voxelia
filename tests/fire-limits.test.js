import test from 'node:test';
import assert from 'node:assert/strict';
import { Fires } from '../src/fires.js';
import { FluidSimulation } from '../src/fluids.js';
import { BLOCK } from '../src/terrain.js';
import { BlockStore } from '../src/voxel-mesh.js';
import { CoordinateFrame } from '../src/world-coordinates.js';
import { ActorMesh } from '../src/actor-mesh.js';
import { viewBasis } from '../src/camera.js';

function world() {
  const frame = new CoordinateFrame(true);
  return new BlockStore({ frame, height: 256, getChunk: () => new Uint8Array(0) });
}

test('dormant flames keep exact addresses without exhausting another area’s fire limit', () => {
  const store = world(),
    fires = new Fires(store);
  const fill = () => {
    for (let x = 0; x < 12; x++)
      for (let z = 0; z < 8; z++) {
        store.remember(x, 15, z, BLOCK.WOOD);
        assert.ok(fires.ignite(x, 15, z));
      }
    store.remember(12, 15, 0, BLOCK.WOOD);
    assert.equal(fires.ignite(12, 15, 0), false);
  };
  fill();
  store.frame.setOrigin({ x: 10n ** 19n, z: 0 });
  store.chunks.clear();
  fires.rebase();
  fill();
  const persisted = new Fires(store, JSON.parse(JSON.stringify(fires.snapshot())));
  assert.equal(persisted.cells.size, 192);
  assert.ok(persisted.cells.has('0,15,0'));
  assert.ok(persisted.cells.has('10000000000000000000,15,0'));
  assert.equal(persisted.ignite(12, 15, 0), false);
});

test('fire lit from below hangs below the ceiling and lights the open tile', () => {
  const store = world(),
    fires = new Fires(store);
  store.remember(4, 8, 4, BLOCK.WOOD);
  assert.ok(fires.ignite(4, 8, 4, { x: 4, y: 7, z: 4 }));
  const mesh = new ActorMesh();
  fires.appendMesh(mesh, [4.5, 5, 4.5]);
  const ys = mesh.buffer.subarray(0, mesh.used).filter((_, i) => i % 6 === 1);
  assert.ok(ys.length && Math.max(...ys) <= 8);
  assert.ok(Math.min(...ys) < 7.7);
  assert.deepEqual([...fires.lights()], [[4, 7, 4]]);
});

test('restoring unchanged lava contacts respects emergency suppression until a contact changes', () => {
  const store = world(),
    p = { x: 5, y: 5, z: 8 };
  let fires = (store.fires = new Fires(store));
  function change(x, id) {
    store.remember(x, 4, 4, id);
    fires.changed(x, 4, 4, id);
  }
  change(5, BLOCK.WOOD);
  change(4, BLOCK.LAVA);
  change(6, BLOCK.LAVA);
  const stop = () => fires.extinguish({ eye: [5.5, 5, 8], basis: viewBasis(0, 0) }, 1.5, 112);
  assert.equal(stop(), 1);
  fires = store.fires = new Fires(store, JSON.parse(JSON.stringify(fires.snapshot())));
  const fluids = new FluidSimulation(store, () => {});
  fluids.focus(p);
  fluids.restoreNearby();
  assert.equal(fires.cells.size, 0);
  change(4, BLOCK.AIR);
  fires.changed(6, 4, 4, BLOCK.LAVA);
  assert.equal(fires.cells.size, 0);
  change(4, BLOCK.LAVA);
  assert.equal(fires.cells.size, 1);
  assert.equal(stop(), 1);
  change(5, BLOCK.WALNUT_PLANKS);
  assert.equal(fires.cells.size, 1);
});

test('water-quenching remembers an unchanged lava contact after the water drains', () => {
  const store = world(),
    fires = new Fires(store);
  store.remember(3, 10, 4, BLOCK.WOOD);
  store.remember(4, 10, 4, BLOCK.LAVA);
  fires.changed(4, 10, 4, BLOCK.LAVA);
  assert.equal(fires.cells.size, 1);
  store.remember(2, 10, 4, BLOCK.WATER_FLOW_4);
  fires.update(0.21, { player: { x: 2, y: 10, z: 4 } });
  assert.equal(fires.cells.size, 0);
  store.remember(2, 10, 4, BLOCK.AIR);
  fires.changed(2, 10, 4, BLOCK.AIR);
  fires.changed(4, 10, 4, BLOCK.LAVA);
  assert.equal(fires.cells.size, 0);
  assert.ok(fires.ignite(3, 10, 4), 'manual ignition remains available');
});
