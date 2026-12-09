import assert from 'node:assert/strict';
import test from 'node:test';
import { BLOCK, CHUNK_SIZE, WORLD_HEIGHT } from '../src/terrain.js';
import { FLUIDS, fluidInfo } from '../src/fluid-catalog.js';
import { FluidSimulation, sampleFluid } from '../src/fluids.js';
import { BlockStore, buildMesh } from '../src/voxel-mesh.js';
import { Game } from '../src/game.js';

function sandbox(base = (_x, y) => (y === 0 ? BLOCK.STONE : BLOCK.AIR), saved = {}) {
  const edits = { ...saved };
  const store = {
    at: (x, y, z) => edits[`${x},${y},${z}`] ?? base(x, y, z),
    *editedCells(cx, cz) {
      for (const key of Object.keys(saved)) {
        const cell = key.split(',').map(Number);
        if (Math.floor(cell[0] / CHUNK_SIZE) === cx && Math.floor(cell[2] / CHUNK_SIZE) === cz)
          yield cell;
      }
    },
  };
  const write = (x, y, z, id) => {
    edits[`${x},${y},${z}`] = id;
  };
  const sim = new FluidSimulation(store, write);
  const place = (x, y, z, id) => {
    write(x, y, z, id);
    sim.changed(x, y, z);
  };
  const player = { x: 40, z: 40 };
  const step = (dt) => sim.update(dt, player);
  const settle = () => {
    step(0.14);
    for (let i = 0; i < 2000 && (sim.regions.size || sim.restoring.size); i++) step(0.14);
    assert.equal(sim.regions.size + sim.restoring.size, 0, 'flow should settle');
  };
  return { store, sim, step, edits, place, settle };
}

test('a raised source first falls, then spreads in six thinning steps and pushes swimmers', () => {
  const { store, step, place, settle } = sandbox();
  place(18, 4, 18, BLOCK.WATER);
  step(0.14);
  assert.equal(store.at(18, 3, 18), BLOCK.WATER_FALL);
  assert.equal(store.at(19, 4, 18), BLOCK.AIR);
  assert.equal(store.at(18, 2, 18), BLOCK.AIR);
  settle();
  assert.ok(sampleFluid(store, 18.5, 2.5, 18.5).currentY < 0);
  for (let d = 1; d <= 6; d++) {
    const info = fluidInfo(store.at(18 + d, 1, 18));
    assert.equal(info.level, d);
    assert.ok(
      info.height < 1 && (d === 1 || info.height < fluidInfo(store.at(17 + d, 1, 18)).height),
    );
    assert.ok(sampleFluid(store, 18.5 + d, 1.05, 18.5).currentX > 0);
    assert.equal(sampleFluid(store, 18.5 + d, 1.01 + info.height, 18.5), null);
  }
  assert.equal(store.at(25, 1, 18), BLOCK.AIR);
  place(18, 4, 18, BLOCK.AIR);
  settle();
  assert.equal(store.at(18, 2, 18), BLOCK.AIR);
  assert.equal(store.at(24, 1, 18), BLOCK.AIR);
});

test('a swimmer drifts without input and can walk upstream more slowly than downstream', () => {
  const { store, place, settle } = sandbox();
  place(18, 1, 18, BLOCK.WATER);
  settle();
  function displacement(keys) {
    const game = Object.create(Game.prototype);
    game.store = store;
    game.keys = new Set(keys);
    game.velocity = 0;
    game.player = { x: 20.5, y: 1, z: 18.5, yaw: 0, pitch: 0 };
    for (let n = 0; n < 8; n++) game.step(0.01);
    return game.player.x - 20.5;
  }
  const drift = displacement([]),
    upstream = displacement(['KeyA']),
    downstream = displacement(['KeyD']);
  assert.ok(drift > 0 && upstream < 0 && downstream > Math.abs(upstream));
});

test('lava advances more slowly, stops after three lateral cells, and water cools both kinds', () => {
  const { store, step, place, settle } = sandbox();
  place(40, 1, 40, BLOCK.LAVA);
  step(0.14);
  assert.equal(store.at(41, 1, 40), BLOCK.AIR);
  step(0.32);
  assert.equal(store.at(41, 1, 40), BLOCK.LAVA_FLOW_1);
  settle();
  assert.equal(store.at(43, 1, 40), BLOCK.LAVA_FLOW_3);
  assert.equal(store.at(44, 1, 40), BLOCK.AIR);
  place(43, 2, 40, BLOCK.WATER);
  step(0.14);
  assert.equal(store.at(43, 1, 40), BLOCK.STONE);
  place(40, 2, 40, BLOCK.WATER);
  step(0.14);
  assert.equal(store.at(40, 1, 40), BLOCK.OBSIDIAN);
  place(80, 1, 80, BLOCK.WATER);
  place(80, 2, 80, BLOCK.LAVA);
  settle();
  assert.equal(store.at(80, 1, 80), BLOCK.BASALT);
});

test('digging below generated river water starts a fall that resumes from ordinary saved edits', () => {
  const base = (x, y, z) => {
    if (x === 50 && z === 50) {
      if (y === 4) return BLOCK.WATER;
      if (y === 3) return BLOCK.STONE;
    }
    return y === 0 ? BLOCK.STONE : BLOCK.AIR;
  };
  const a = sandbox(base);
  a.place(50, 3, 50, BLOCK.AIR);
  a.step(0.14);
  assert.equal(a.store.at(50, 3, 50), BLOCK.WATER_FALL);
  const b = sandbox(base, a.edits);
  b.settle();
  a.settle();
  assert.deepEqual(b.edits, a.edits);
  assert.equal(b.store.at(56, 1, 50), BLOCK.WATER_FLOW_6);
  b.place(50, 3, 50, BLOCK.STONE);
  b.settle();
  assert.equal(b.store.at(50, 2, 50), BLOCK.AIR);
});

test('meshing emits a short exposed step and joins fluid sides across chunk edges', () => {
  const empty = new Uint8Array(CHUNK_SIZE ** 2 * WORLD_HEIGHT);
  empty.maxY = 0;
  const store = new BlockStore({ getChunk: () => empty });
  store.remember(15, 1, 3, BLOCK.WATER_FLOW_1);
  store.remember(16, 1, 3, BLOCK.WATER_FLOW_2);
  function boundary(cx, localX, face) {
    const data = buildMesh(store, cx, 0),
      ys = [];
    for (let i = 0; i < data.length; i += 8) {
      if (data[i] === localX && data[i + 5] === face && data[i + 6] === FLUIDS.water.source)
        ys.push(data[i + 1]);
    }
    return ys;
  }
  const ys = boundary(0, 16, 0);
  assert.equal(ys.length, 6);
  assert.ok(Math.abs(Math.max(...ys) - (1 + fluidInfo(BLOCK.WATER_FLOW_1).height)) < 1e-5);
  assert.ok(Math.abs(Math.min(...ys) - (1 + fluidInfo(BLOCK.WATER_FLOW_2).height)) < 1e-5);
  assert.equal(boundary(1, 0, 1).length, 0);
});

test('opening a save with thousands of remote edits only simulates near the player and resumes on return', () => {
  const edits = {};
  for (let cx = 64; cx < 128; cx++)
    for (let cz = 64; cz < 128; cz++) {
      edits[`${cx * CHUNK_SIZE},3,${cz * CHUNK_SIZE}`] = BLOCK.BRICK;
    }
  edits['20,4,20'] = BLOCK.WATER;
  edits['2001,5,2001'] = BLOCK.LAVA;
  const floor = new Uint8Array(CHUNK_SIZE ** 2 * WORLD_HEIGHT);
  floor.fill(BLOCK.STONE, 0, CHUNK_SIZE ** 2);
  floor.maxY = 0;
  const loaded = [];
  const store = new BlockStore(
    {
      getChunk: (cx, cz) => {
        loaded.push([cx, cz]);
        return floor;
      },
    },
    edits,
  );
  const sim = new FluidSimulation(store, (x, y, z, id) => store.remember(x, y, z, id));
  const near = { x: 20.5, z: 20.5 },
    far = { x: 2001.5, z: 2001.5 };
  assert.equal(loaded.length, 0);
  for (let i = 0; i < 55; i++) sim.update(0.15, near);
  assert.equal(store.at(26, 1, 20), BLOCK.WATER_FLOW_6);
  assert.ok(loaded.length < 12 && loaded.every(([cx, cz]) => cx < 6 && cz < 6));
  sim.update(0.46, far);
  assert.equal(store.at(2001, 4, 2001), BLOCK.LAVA_FALL);
  for (let i = 0; i < 50; i++) sim.update(0.15, near);
  assert.equal(store.at(2001, 3, 2001), BLOCK.AIR);
  for (let i = 0; i < 80; i++) sim.update(0.15, far);
  assert.equal(store.at(2004, 1, 2001), BLOCK.LAVA_FLOW_3);
});
