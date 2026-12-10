import assert from 'node:assert/strict';
import test from 'node:test';
import { Game, flightSpeed } from '../src/game.js';
import { BLOCK } from '../src/terrain.js';
import { Charges, blastImpact } from '../src/tnt.js';

function sandbox() {
  const game = Object.create(Game.prototype);
  const cells = new Map();
  game.player = { x: 20.5, y: 9, z: 20.5, yaw: 0, pitch: 0 };
  game.options = { flightSpeed: 11 };
  game.knockback = { x: 0, y: 0, z: 0 };
  game.integrity = 100;
  game.velocity = 0;
  game.keys = new Set();
  game.charges = new Charges();
  game.store = {
    at(x, y, z) {
      return cells.get([x, y, z].join(',')) ?? (y < 9 ? BLOCK.STONE : BLOCK.AIR);
    },
  };
  game.editCell = (x, y, z, id) => {
    cells.set([x, y, z].join(','), id);
    game.charges.track(x, y, z, id);
  };
  return game;
}

test('flight setting controls ascent and horizontal speed and respects thin walls', () => {
  assert.equal(flightSpeed(undefined), 11);
  assert.equal(flightSpeed(800), 80);
  assert.equal(flightSpeed(0), 2);
  const g = sandbox();
  g.flying = true;
  g.keys = new Set(['KeyD', 'Space']);
  g.options.flightSpeed = 2;
  g.step(0.01);
  assert.ok(Math.abs(Math.hypot(g.player.x - 20.5, g.player.y - 9) - 0.02) < 1e-9);
  g.options.flightSpeed = 80;
  g.step(0.01);
  assert.ok(Math.abs(Math.hypot(g.player.x - 20.5, g.player.y - 9) - 0.82) < 1e-9);
  g.editCell(22, 10, 20, BLOCK.STONE);
  assert.equal(g.move('x', 4), false);
  assert.ok(g.player.x < 21.72);
});

test('separate blasts stack momentum and suit damage, cover reduces both, and distant players are unaffected', () => {
  const g = sandbox();
  const impact = () => blastImpact(g.store, g.player, 17, 9, 20, 0);
  const first = impact();
  g.applyBlast(first);
  const initial = g.integrity;
  g.applyBlast(first);
  assert.equal(g.knockback.x, first.x * 2);
  assert.ok(g.integrity < initial && initial < 100);
  for (let i = 0; i < 12; i++) g.step(0.01);
  assert.ok(g.player.x > 21 && g.player.y > 9.5);
  g.player.x = 20.5;
  g.player.y = 9;
  g.editCell(19, 9, 20, BLOCK.STEEL);
  assert.ok(impact().damage < first.damage / 3);
  assert.ok(impact().x < first.x / 3);
  assert.equal(blastImpact(g.store, g.player, 40, 9, 20, 3), null);
  for (let i = 0; i < 2000; i++) g.step(0.01);
  assert.equal(g.integrity, 100);
});

test('a cluster cuts a wider crater, lights its neighbors and defers excess bursts', () => {
  const single = sandbox();
  const cluster = sandbox();
  for (const g of [single, cluster]) {
    g.editCell(14, 10, 20, BLOCK.PRIMED_TNT);
    g.editCell(16, 10, 22, BLOCK.GRANITE);
  }
  cluster.editCell(13, 10, 20, BLOCK.TNT);
  single.charges.update(2, single);
  cluster.charges.update(2, cluster);
  assert.equal(single.store.at(16, 10, 22), BLOCK.GRANITE);
  assert.equal(cluster.store.at(16, 10, 22), BLOCK.AIR);
  assert.equal(cluster.store.at(13, 10, 20), BLOCK.PRIMED_TNT);
  cluster.charges.update(0.3, cluster);
  assert.equal(cluster.store.at(13, 10, 20), BLOCK.AIR);
  assert.ok(cluster.integrity < single.integrity);
  for (let x = 25; x <= 50; x += 5) cluster.editCell(x, 10, 20, BLOCK.PRIMED_TNT);
  cluster.charges.update(2, cluster);
  assert.equal(cluster.charges.fuses.size, 2);
  cluster.charges.update(0.01, cluster);
  assert.equal(cluster.charges.fuses.size, 0);
});
