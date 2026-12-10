import test from 'node:test';
import assert from 'node:assert/strict';
import { atlasPoint, offsetPoint } from '../src/atlas-map.js';
import { openWorldStorage } from '../src/storage.js';

test('atlas pan and pick distinguish adjacent blocks at the limits of the world', () => {
  const origin = { x: '49999999999999999996', z: '-49999999999999999996' };
  assert.deepEqual(atlasPoint(' 0002 ', '-0'), { x: '2', z: '0' });
  assert.deepEqual(offsetPoint(origin, 1, -1, 1), {
    x: 49999999999999999997n,
    z: -49999999999999999997n,
  });
  assert.deepEqual(offsetPoint(origin, 128, -128, 100), {
    x: 49999999999999999999n,
    z: -50000000000000000000n,
  });
  assert.throws(() => atlasPoint('1.23', '0'));
  assert.throws(() => atlasPoint('50000000000000000000', '0'));
});

test('saved atlas points retain exact locations and stay isolated by world and pin', async () => {
  const store = await openWorldStorage();
  const point = { id: 'camp', name: 'Base camp', x: '49999999999999999998', z: '16514' };
  await store.putAtlasPoint('first', point);
  await store.putAtlasPoint('second', point);
  await store.putAtlasPoint('first', { ...point, name: 'Ridge camp', x: '49999999999999999999' });
  const [pin] = await store.listAtlasPoints('first');
  assert.deepEqual(pin, { ...point, name: 'Ridge camp', x: '49999999999999999999' });
  await store.removeAtlasPoint('first', point.id);
  assert.deepEqual(await store.listAtlasPoints('first'), []);
  assert.deepEqual(await store.listAtlasPoints('second'), [point]);
});
