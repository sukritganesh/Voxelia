import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK } from '../src/terrain.js';
import { BlockStore } from '../src/voxel-mesh.js';
import { CoordinateFrame } from '../src/world-coordinates.js';
import { nearbyLampSeeds, floodLampLight } from '../src/lamp-light.js';

test('torch light crosses chunk boundaries, independent lamps win by strength, and sealed walls block light', () => {
  const store = new BlockStore({ getChunk: () => new Uint8Array(0) });
  const origin = [0, 0, 0],
    levels = new Int8Array(64 ** 3),
    pixels = new Uint8Array(64 ** 3);
  function flood() {
    floodLampLight(store, origin, nearbyLampSeeds(store, origin), levels, pixels);
  }
  const at = (x, y, z) => levels[x + z * 64 + y * 4096];
  store.remember(15, 15, 15, BLOCK.TORCH);
  flood();
  assert.equal(at(16, 15, 15), 7);
  assert.equal(at(23, 15, 15), 0);
  store.remember(18, 15, 15, BLOCK.OIL_LAMP + 2);
  flood();
  assert.equal(at(16, 15, 15), 10);
  store.remember(18, 15, 15, BLOCK.AIR);
  for (let y = 8; y < 24; y++) for (let z = 8; z < 24; z++) store.remember(16, y, z, BLOCK.STONE);
  flood();
  assert.equal(at(17, 15, 15), 0);
  store.remember(16, 15, 15, BLOCK.AIR);
  flood();
  assert.equal(at(17, 15, 15), 6);
});

test('saved lights follow exact chunk addresses when the coordinate frame moves', () => {
  const far = 10n ** 19n;
  const frame = new CoordinateFrame(true, { x: far, z: -far });
  const key = [far + 20n, 209, -far + 6n].join(',');
  const store = new BlockStore(
    { frame, getChunk: () => new Uint8Array(0) },
    { [key]: BLOCK.CAMPFIRE },
  );
  assert.deepEqual(nearbyLampSeeds(store, [0, 200, 0]), [[20 + 6 * 64 + 9 * 4096, 10]]);
  frame.setOrigin({ x: far + 16n, z: -far });
  assert.deepEqual(nearbyLampSeeds(store, [0, 200, 0]), [[4 + 6 * 64 + 9 * 4096, 10]]);
  store.replaceEdits({});
  assert.deepEqual(nearbyLampSeeds(store, [0, 200, 0]), []);
});
