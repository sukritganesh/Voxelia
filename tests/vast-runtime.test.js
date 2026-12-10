import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, HOTBAR } from '../src/game.js';
import { createTerrain, BLOCK } from '../src/terrain.js';
import { BlockStore, buildMesh } from '../src/voxel-mesh.js';
import { Wildlife } from '../src/actors.js';
import { Charges } from '../src/tnt.js';
import { WorldClock } from '../src/world-clock.js';
import { editRegionKey, nearbyRegions } from '../src/edit-regions.js';
import { cameraView, viewBasis } from '../src/camera.js';

const minimum = -(10n ** 20n) / 2n,
  maximum = -minimum - 1n;

function simulation() {
  const game = Object.create(Game.prototype);
  const records = new Map();
  const pages = new Map();
  let snapshot;
  game.options = {
    format: 2,
    seed: 'exact address',
    preset: 'mesa',
    onEdits: async (changes) => {
      for (const [key, id] of changes) {
        const [x, , z] = key.split(',');
        const region = editRegionKey(x, z);
        if (!pages.has(region)) pages.set(region, new Set());
        pages.get(region).add(key);
        records.set(key, id);
      }
    },
    loadEdits: async (x, z) =>
      Object.fromEntries(
        nearbyRegions(x, z).flatMap((region) =>
          Array.from(pages.get(region) ?? [], (key) => [key, records.get(key)]),
        ),
      ),
    onPlayerSave: (data) => {
      snapshot = structuredClone(data);
    },
  };
  game.terrain = createTerrain(game.options.seed, game.options.preset, game.options);
  game.player = { ...game.terrain.getSpawn(), yaw: 0, pitch: 0 };
  game.store = new BlockStore(game.terrain);
  game.charges = new Charges({}, game.store.frame);
  game.pendingEdits = new Map();
  game.wildlife = new Wildlife(game.store, game.options.seed, game.player, { welcome: [] });
  game.renderer = { resetWorld() {}, invalidate() {} };
  game.actorMesh = {};
  game.clock = new WorldClock();
  game.hotbar = HOTBAR;
  game.travelId = 0;
  return { game, records, snapshot: () => snapshot };
}

test('the chase camera crosses negative local axes and retracts at the true world edge', () => {
  const { game } = simulation();
  const basis = viewBasis(0, 0);
  const eyes = [-10.5, 1999, -10.5];
  assert.ok(cameraView(game.store, eyes, basis, true).showAvatar);
  game.terrain.setOrigin({ x: 0, z: maximum - 15n });
  assert.equal(cameraView(game.store, [1, 1999, 15.6], basis, true).showAvatar, false);
});

test('travel keeps adjacent outermost metres distinct, pages writes back, and preserves fractional animal positions', async () => {
  const { game, records, snapshot } = simulation();
  game.player.pitch = -1.5;
  await game.travelTo(maximum, minimum, 1);
  assert.equal(game.player.pitch, -0.14);
  assert.equal(game.player.yaw, 1);
  assert.deepEqual(game.worldPosition(), { x: String(maximum), z: String(minimum) });
  assert.equal(game.player.x, 15.5);
  assert.equal(game.player.z, 0.5);
  assert.equal(game.collides({ ...game.player, x: 15.8 }), true);
  assert.equal(game.collides({ ...game.player, z: 0.2 }), true);
  const y = 1981;
  game.writeCell(15, y, 0, BLOCK.STEEL);
  game.writeCell(14, y, 0, BLOCK.PLANKS);
  const animal = game.wildlife.spawn('cat', { x: 14, y: y + 1, z: 0 }, game.player);
  assert.ok(animal);
  animal.x = 14.4375;
  await game.travelTo(minimum, maximum);
  assert.deepEqual(game.worldPosition(), { x: String(minimum), z: String(maximum) });
  assert.equal(records.get(`${maximum},${y},${minimum}`), BLOCK.STEEL);
  assert.equal(records.get(`${maximum - 1n},${y},${minimum}`), BLOCK.PLANKS);
  assert.equal(game.store.edits.size, 0);
  assert.equal(snapshot().wildlife.placed.length, 1);
  assert.equal(
    game.wildlife.animals.some((a) => a.id === animal.id),
    false,
  );
  await game.travelTo(maximum, minimum);
  assert.equal(game.player.y, y + 1);
  assert.equal(game.store.at(14, y, 0), BLOCK.PLANKS);
  assert.equal(game.store.at(15, y, 0), BLOCK.STEEL);
  assert.equal(game.wildlife.placed.get(animal.id).x, 14.4375);
  assert.equal(BigInt(snapshot().originX) + BigInt(Math.floor(snapshot().x)), maximum);
  assert.equal(BigInt(snapshot().originZ) + BigInt(Math.floor(snapshot().z)), minimum);
  await assert.rejects(game.travelTo(maximum + 1n, 0), RangeError);
  await assert.rejects(game.travelTo(Number(maximum), 0), RangeError);
  assert.equal(game.worldPosition().x, String(maximum));
});

test('an outstanding save completes before a new page is read and stale travels cannot replace the latest one', async () => {
  const { game } = simulation();
  let finish;
  const saved = game.options.onEdits;
  game.options.onEdits = async (batch) => {
    await new Promise((r) => {
      finish = r;
    });
    await saved(batch);
  };
  game.writeCell(1, 1900, 1, BLOCK.BRICK);
  const write = game.flushEdits();
  const pendingReads = new Map();
  game.options.loadEdits = (x) => new Promise((resolve) => pendingReads.set(x, resolve));
  const first = game.travelTo(maximum, 0);
  const second = game.travelTo(minimum, 0);
  await new Promise((r) => setImmediate(r));
  assert.equal(pendingReads.size, 0);
  finish();
  await write;
  await new Promise((r) => setImmediate(r));
  pendingReads.get(String(minimum))({});
  await second;
  pendingReads.get(String(maximum))({});
  await first;
  assert.deepEqual(game.worldPosition(), { x: String(minimum), z: '0' });
  assert.equal(game.loading, false);
});

test('a walking rebase preserves fractional movement, edits, and a pending charge at a large origin', async () => {
  const { game } = simulation();
  const start = 2n ** 60n;
  await game.travelTo(start, -start);
  game.options.loadEdits = null;
  const key = game.store.key(-4100, 1900, 4);
  game.writeCell(-4100, 1900, 4, BLOCK.PRIMED_TNT);
  game.player.x = -4097.25;
  game.player.z = 3.875;
  const absolute = game.worldPosition();
  game.updateRegion();
  assert.deepEqual(game.worldPosition(), absolute);
  assert.equal(game.player.x, 14.75);
  assert.equal(game.player.z, 3.875);
  assert.equal(game.charges.fuses.has(key), true);
  assert.equal(game.store.at(12, 1900, 4), BLOCK.PRIMED_TNT);
});

test('high-altitude terrain, an underwater bed and deep edits mesh within a fixed section budget', () => {
  let samples = 0;
  const terrain = {
    height: 2048,
    getChunk() {
      return {
        minY: 1198,
        maxY: 1740,
        bands: [
          [1198, 1198],
          [1740, 1740],
        ],
        get(index) {
          samples++;
          const y = Math.floor(index / 256);
          return y <= 1198 ? BLOCK.STONE : y <= 1740 ? BLOCK.WATER : BLOCK.AIR;
        },
      };
    },
  };
  const store = new BlockStore(terrain);
  store.remember(20, 8, 20, BLOCK.AIR);
  const mesh = buildMesh(store, 1, 1);
  assert.ok(samples < 45000, `${samples} sampled cells`);
  const ys = [];
  for (let i = 1; i < mesh.length; i += 8) ys.push(mesh[i]);
  assert.ok(ys.includes(8) && ys.includes(1199) && ys.includes(1741));
});

test('leaving a world drains writes made during an earlier commit, retaining failed edits for retry', async () => {
  const { game, records } = simulation();
  const commit = game.options.onEdits;
  let finish;
  game.options.onEdits = async (batch) => {
    await new Promise((r) => {
      finish = r;
    });
    await commit(batch);
  };
  game.writeCell(3, 1800, 3, BLOCK.TNT);
  const first = game.flushEdits();
  await new Promise((r) => setImmediate(r));
  game.writeCell(3, 1800, 3, BLOCK.BRICK);
  game.options.onEdits = async () => {
    throw Error('quota');
  };
  const leaving = game.save(true);
  finish();
  assert.equal(await first, true);
  assert.equal(await leaving, false);
  assert.equal(records.get('3,1800,3'), BLOCK.TNT);
  assert.equal(game.pendingEdits.get('3,1800,3'), BLOCK.BRICK);
  game.options.onEdits = commit;
  assert.equal(await game.save(true), true);
  assert.equal(records.get('3,1800,3'), BLOCK.BRICK);
});

test('overlapping save windows retain unchanged chunks and point out external edits', () => {
  const t = createTerrain('pages', 'highlands', { format: 2 }),
    s = new BlockStore(t, { '0,2000,-1': BLOCK.BRICK });
  const c = s.chunk(0, -1),
    visible = [];
  s.replaceEdits({ '0,2000,-1': BLOCK.BRICK, '800,900,0': BLOCK.STEEL }, (...pos) =>
    visible.push(pos),
  );
  assert.equal(s.chunk(0, -1), c);
  assert.deepEqual(visible, []);
  s.replaceEdits({ '0,2001,-1': BLOCK.STEEL }, (...pos) => visible.push(pos));
  assert.deepEqual(visible, [
    [0, 2001, -1],
    [0, 2000, -1],
  ]);
  assert.equal(s.at(0, 2001, -1), BLOCK.STEEL);
  assert.equal(s.at(0, 2000, -1), BLOCK.AIR);
});
