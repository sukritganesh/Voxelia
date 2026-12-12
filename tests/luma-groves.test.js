import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK } from '../src/terrain.js';
import { lumaTreeAnchors } from '../src/luma-coast.js';
import { groveGeometry, groveTile } from '../src/luma-groves.js';

test('distant tree groups reproduce their generator anchors, respect felling and ignore unrelated edits', () => {
  const [tx, tz] = [16, 7];
  const trees = Array.from(lumaTreeAnchors(tx * 192, tz * 192, (tx + 1) * 192, (tz + 1) * 192));
  const tree = trees.find(({ type }) => type === 'palm');
  assert.ok(tree);
  const { x, z, base } = tree;
  const edit = new Map();
  const changes = new Map([[Math.floor(x / 16) + ',' + Math.floor(z / 16), edit]]);
  const ground = (x & 15) + ((z & 15) << 4) + (base - 1) * 256;
  const original = groveTile(tx, tz, new Map());
  assert.deepEqual(original, groveGeometry(trees));
  edit.set(ground, BLOCK.BRICK);
  assert.deepEqual(groveTile(tx, tz, changes), original);
  edit.set(ground + 256, BLOCK.AIR);
  assert.deepEqual(
    groveTile(tx, tz, changes),
    groveGeometry(trees.filter((item) => item !== tree)),
  );
  edit.set(ground + 256, BLOCK.PALM_TRUNK);
  assert.deepEqual(groveTile(tx, tz, changes), original);
});
