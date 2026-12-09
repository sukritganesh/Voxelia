import test from 'node:test';
import assert from 'node:assert/strict';
import { openWorldStorage } from '../src/storage.js';

test('temporary storage isolates catalogue entries and snapshots from later mutations', async () => {
  const store = await openWorldStorage();
  assert.equal(store.persistent, false);
  const world = { id: 'test-map', name: 'Valley', seed: '182', preset: 'highlands' };
  await store.addWorld(world);
  await assert.rejects(store.addWorld(world), { name: 'ConstraintError' });
  world.name = 'changed elsewhere';
  const [entry] = await store.listWorlds();
  assert.equal(entry.name, 'Valley');
  entry.name = 'changed in listing';
  assert.equal((await store.listWorlds())[0].name, 'Valley');
  const player = { x: 2002, y: 87, z: 1950, selected: 2 };
  await store.savePlayer(world.id, player);
  player.x = -1;
  assert.equal((await store.loadSession(world.id)).player.x, 2002);
});

test('air edits survive overwrites and concurrent writes remain isolated per world', async () => {
  const store = await openWorldStorage();
  assert.deepEqual(await store.loadSession('a'), { edits: {}, player: null });
  await Promise.all([
    store.saveEdit('a', '10,20,30', 5),
    store.saveEdit('b', '10,20,30', 4),
    store.saveEdit('a', '10,20,31', 9),
    store.saveEdit('a', '10,20,30', 0),
  ]);
  assert.deepEqual((await store.loadSession('a')).edits, { '10,20,30': 0, '10,20,31': 9 });
  assert.deepEqual((await store.loadSession('b')).edits, { '10,20,30': 4 });
});

test('edit paging distinguishes neighbouring metres and signed regions at the world boundary', async () => {
  const store = await openWorldStorage();
  const edge = '49999999999999999999',
    adjacent = '49999999999999999998';
  const changes = [
    [edge + ',2039,-513', 13],
    [adjacent + ',2039,-513', 0],
    ['0,20,0', 4],
  ];
  await store.saveEdits('atlas', changes);
  assert.deepEqual(
    await store.loadNearbyEdits('atlas', edge, '-512'),
    Object.fromEntries(changes.slice(0, 2)),
  );
  assert.deepEqual(await store.loadNearbyEdits('atlas', 0, 0), { '0,20,0': 4 });
  assert.deepEqual(await store.loadNearbyEdits('another-world', edge, '-512'), {});
  await store.savePlayer('atlas', { originX: adjacent });
  assert.equal((await store.loadPlayer('atlas')).originX, adjacent);
});
