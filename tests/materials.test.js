import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK, MATERIALS, isEquippable } from '../src/terrain.js';
import { materialIcon } from '../src/material-icon.js';
import { EQUIPPABLE_MATERIALS } from '../src/material-picker.js';
import { BlockStore } from '../src/voxel-mesh.js';

test('stored block IDs retain their meaning as the catalog grows', () => {
  const original = [
    'AIR',
    'GRASS',
    'DIRT',
    'STONE',
    'SAND',
    'GRAVEL',
    'WATER',
    'WOOD',
    'LEAVES',
    'FERN',
    'FLOWER',
    'SNOW',
    'PLANKS',
    'BRICK',
    'TERRACOTTA',
    'OCHRE',
    'SCRUB',
  ];
  original.forEach((name, id) => assert.equal(BLOCK[name], id));
  MATERIALS.forEach((material, id) => assert.equal(material.id, id));

  const saved = Object.fromEntries(EQUIPPABLE_MATERIALS.map((m) => [`1,${m.id},1`, m.id]));
  const emptyChunk = new Uint8Array(16 * 16 * 256);
  const store = new BlockStore({ getChunk: () => emptyChunk }, saved);
  for (const material of EQUIPPABLE_MATERIALS) {
    assert.equal(store.at(1, material.id, 1), material.id);
    assert.match(materialIcon(material), /^<svg\b/);
  }
  for (const invalid of [
    BLOCK.AIR,
    BLOCK.WATER_FALL,
    BLOCK.TABLE_END,
    -1,
    256,
    '3',
    null,
    undefined,
  ]) {
    assert.equal(isEquippable(invalid), false);
  }
});
