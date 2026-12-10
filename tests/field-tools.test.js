import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK } from '../src/terrain.js';
import { BlockStore } from '../src/voxel-mesh.js';
import { viewBasis } from '../src/camera.js';
import { CoordinateFrame } from '../src/world-coordinates.js';
import { Game } from '../src/game.js';
import { Charges } from '../src/tnt.js';
import { Fires } from '../src/fires.js';
import { FieldTools } from '../src/field-tools.js';

function range() {
  const empty = new Uint8Array(0);
  const frame = new CoordinateFrame(true);
  const store = new BlockStore({ frame, height: 256, getChunk: () => empty });
  const fires = new Fires(store),
    tools = new FieldTools(store);
  const player = { x: 10.5, y: 5, z: 10.5 };
  const game = {
    player,
    store,
    fires,
    tools,
    knockback: { x: 0, y: 0, z: 0 },
    integrity: 100,
    applyBlast: Game.prototype.applyBlast,
    removeAt: Game.prototype.removeAt,
    editCell(x, y, z, id) {
      store.remember(x, y, z, id);
      fires.changed(x, y, z, id);
    },
  };
  return game;
}

function simulate(game, seconds) {
  for (let i = 0; i < Math.ceil(seconds * 100); i++) {
    game.tools.step(0.01, game);
    game.fires.update(0.01, game);
  }
}

test('direct grass burns to dirt while stone survives and grass never carries fire', () => {
  const g = range();
  [BLOCK.STONE, BLOCK.GRASS, BLOCK.LEAVES].forEach((id, i) => g.editCell(10 + i, 4, 10, id));
  g.fires.ignite(10, 4, 10);
  g.fires.ignite(11, 4, 10);
  simulate(g, 5);
  assert.equal(g.store.at(10, 4, 10), BLOCK.STONE);
  assert.equal(g.store.at(11, 4, 10), BLOCK.DIRT);
  assert.equal(g.store.at(12, 4, 10), BLOCK.LEAVES);
  assert.equal(g.fires.cells.size, 0);
});

test('flames can travel vertically, with a hard limit on generations and no diagonal spread', () => {
  const g = range();
  for (let y = 4; y < 9; y++) g.editCell(10, y, 10, BLOCK.PLANKS);
  g.editCell(11, 4, 11, BLOCK.WOOD);
  g.editCell(11, 4, 10, BLOCK.GRASS);
  assert.ok(g.fires.ignite(10, 4, 10));
  simulate(g, 35);
  assert.deepEqual(
    [4, 5, 6, 7, 8].map((y) => g.store.at(10, y, 10)),
    [0, 0, 0, BLOCK.PLANKS, BLOCK.PLANKS],
  );
  assert.equal(g.store.at(11, 4, 10), BLOCK.GRASS);
  assert.equal(g.store.at(11, 4, 11), BLOCK.WOOD);
});

test('lava ignites fuel from either edit order, and flowing water quenches it', () => {
  const g = range();
  g.editCell(10, 4, 10, BLOCK.WOOD);
  g.editCell(11, 4, 10, BLOCK.LAVA);
  g.editCell(12, 4, 10, BLOCK.WILLOW_FOLIAGE);
  g.editCell(11, 5, 10, BLOCK.MEADOW_TURF);
  assert.equal(g.fires.cells.size, 2);
  g.editCell(10, 5, 10, BLOCK.WATER_FLOW_1);
  simulate(g, 0.3);
  assert.equal(g.fires.cells.size, 1);
  simulate(g, 6);
  assert.equal(g.store.at(10, 4, 10), BLOCK.WOOD);
  assert.equal(g.store.at(12, 4, 10), BLOCK.AIR);
  assert.equal(g.store.at(11, 5, 10), BLOCK.MEADOW_TURF);
});

test('fire saves exact tile addresses, and emergency extinguishing respects the camera', () => {
  const g = range(),
    frame = g.store.frame;
  frame.setOrigin({ x: 10n ** 19n, z: 0n });
  for (const z of [5, 15]) {
    g.editCell(10, 4, z, BLOCK.WOOD);
    g.fires.ignite(10, 4, z);
  }
  const saved = g.fires.snapshot();
  frame.setOrigin({ x: 10n ** 19n + 16n, z: 0n });
  const fires = new Fires(g.store, saved);
  assert.equal(fires.extinguish({ eye: [-5.5, 5, 10.5], basis: viewBasis(0, 0) }, 1.5, 100), 1);
  assert.equal(fires.snapshot()[0].key, '10000000000000000010,4,15');
});

test('fragmentation pushes player, animals, and boats without changing health, terrain, or fires', () => {
  const g = range();
  let animalPush = 0,
    boatPush = 0;
  g.wildlife = {
    scatter() {
      animalPush++;
    },
  };
  g.boats = {
    scatter() {
      boatPush++;
    },
  };
  g.editCell(10, 4, 10, BLOCK.WOOD);
  g.tools.detonate({ x: 10, y: 5, z: 10, kind: 'frag' }, g);
  assert.ok(g.knockback.x > 0 && g.knockback.y > 0);
  assert.deepEqual([animalPush, boatPush, g.integrity, g.fires.cells.size], [1, 1, 100, 0]);
  assert.equal(g.store.at(10, 4, 10), BLOCK.WOOD);
  assert.ok(g.tools.sparks.length > 0);
  simulate(g, 1.5);
  assert.equal(g.tools.sparks.length, 0);
});

test('incendiary lights its impact face and adjacent fuel only; water suppresses ignition', () => {
  const g = range();
  for (let x = 9; x <= 11; x++) g.editCell(x, 4, 10, x === 9 ? BLOCK.GRASS : BLOCK.WOOD);
  const hit = { x: 10, y: 4, z: 10, previous: { x: 10, y: 5, z: 10 } };
  const shot = { kind: 'incendiary', x: 10.5, y: 5.02, z: 10.5 };
  g.tools.detonate(shot, g, hit);
  assert.equal(g.fires.cells.size, 2);
  g.fires.cells.clear();
  g.editCell(10, 5, 10, BLOCK.WATER);
  g.tools.detonate(shot, g, hit);
  assert.equal(g.fires.cells.size, 0);
});

test('rocket, dynamite and single TNT make successively larger craters', () => {
  const counts = [];
  for (const kind of ['rocket', 'dynamite', 'tnt']) {
    const g = range();
    for (let x = 6; x <= 14; x++)
      for (let y = 1; y <= 9; y++)
        for (let z = 6; z <= 14; z++) g.store.remember(x, y, z, BLOCK.STONE);
    const hit = { x: 10, y: 5, z: 10 };
    if (kind === 'tnt') new Charges().carve(g, { ...hit, power: 0 });
    else g.tools.detonate({ ...hit, kind }, g, hit);
    let n = 0;
    for (let x = 6; x <= 14; x++)
      for (let y = 1; y <= 9; y++) for (let z = 6; z <= 14; z++) if (g.store.at(x, y, z) === 0) n++;
    counts.push(n);
    assert.equal(g.fires.cells.size, 0);
  }
  assert.ok(counts[0] > 0 && counts[1] > counts[0] && counts[2] > counts[1]);
});

test('throw power alters range and rockets hit thin walls even across a long simulation step', () => {
  const z = [];
  for (const power of [0, 4]) {
    const g = range();
    g.tools.launch('frag', [10.5, 20, 10.5], { basis: viewBasis(0, 0) }, power);
    simulate(g, 0.4);
    z.push(g.tools.shots[0].z);
  }
  assert.ok(z[0] > z[1] + 4);
  const g = range();
  g.editCell(10, 6, 7, BLOCK.GLASS_PANE);
  g.tools.launch('rocket', [10.5, 6.5, 10.5], { basis: viewBasis(0, 0) }, 2);
  g.tools.step(0.15, g);
  assert.equal(g.store.at(10, 6, 7), BLOCK.AIR);
  assert.equal(g.tools.shots.length, 0);
});

test('placed dynamite has a visible fuse and detonates after a saved-world rebase', () => {
  const g = range();
  g.editCell(10, 4, 10, BLOCK.STONE);
  assert.ok(
    g.tools.place({ x: 10, y: 4, z: 10, id: BLOCK.STONE, previous: { x: 10, y: 5, z: 10 } }),
  );
  simulate(g, 0.4);
  assert.equal(g.store.at(10, 4, 10), BLOCK.STONE);
  const shots = g.tools.snapshot();
  g.store.frame.setOrigin({ x: 16n, z: 0n });
  g.store.chunks.clear();
  g.tools = new FieldTools(g.store, shots);
  simulate(g, 1.2);
  assert.equal(g.store.at(-6, 4, 10), BLOCK.AIR);
});

test('a thrown dynamite item drops down a wall and starts its fuse on the floor', () => {
  const g = range();
  for (let y = 4; y <= 15; y++) g.editCell(10, y, 6, BLOCK.STONE);
  for (let z = 6; z <= 11; z++) g.editCell(10, 3, z, BLOCK.STONE);
  g.tools.launch('dynamite', [10.5, 10, 10.5], { basis: viewBasis(0, 0) }, 2);
  simulate(g, 1.2);
  const shot = g.tools.shots[0];
  assert.ok(shot?.resting && shot.y < 4.1);
  simulate(g, 1.5);
  assert.equal(g.store.at(10, 3, 7), BLOCK.AIR);
});

test('smaller blasts shove the player, scale suit damage and light adjacent TNT fuses', () => {
  const damage = [];
  for (const kind of ['rocket', 'dynamite']) {
    const g = range();
    g.charges = new Charges({}, g.store.frame);
    g.editCell(10, 4, 10, BLOCK.STONE);
    g.editCell(11, 4, 10, BLOCK.TNT);
    g.tools.detonate({ kind, x: 10.5, y: 5, z: 10.5 }, g, { x: 10, y: 4, z: 10 });
    damage.push(100 - g.integrity);
    assert.ok(g.knockback.y > 0);
    assert.equal(g.store.at(11, 4, 10), BLOCK.PRIMED_TNT);
    assert.ok(g.charges.fuses.has('11,4,10'));
  }
  assert.ok(damage[0] > 0 && damage[0] < damage[1] && damage[1] < 28);
});

test('distant fused items survive travel without consuming the local throw budget', () => {
  const g = range();
  const hit = { x: 10, y: 4, z: 10, id: BLOCK.STONE, previous: { x: 10, y: 5, z: 10 } };
  for (let i = 0; i < 32; i++) assert.ok(g.tools.place(hit));
  assert.equal(g.tools.place(hit), false);
  const saved = g.tools.snapshot();
  g.store.frame.setOrigin({ x: 10n ** 19n, z: 0n });
  g.tools = new FieldTools(g.store, saved);
  assert.ok(g.tools.place(hit));
  assert.equal(g.tools.snapshot().length, 33);
  assert.equal(new FieldTools(g.store, g.tools.snapshot()).snapshot().length, 33);
});

test('grass tufts burn only when directly lit and keep neighboring shrubs safe', () => {
  const g = range();
  g.editCell(10, 4, 10, BLOCK.BUNCHGRASS);
  g.editCell(11, 4, 10, BLOCK.SAGEBRUSH);
  assert.equal(g.fires.igniteFuel(10, 4, 10), false);
  assert.ok(g.fires.ignite(10, 4, 10));
  simulate(g, 6);
  assert.equal(g.store.at(10, 4, 10), BLOCK.AIR);
  assert.equal(g.store.at(11, 4, 10), BLOCK.SAGEBRUSH);
});
