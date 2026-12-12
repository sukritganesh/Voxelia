import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game.js';
import { BLOCK } from '../src/terrain.js';
import { architectureVariant } from '../src/architecture-catalog.js';
import { cameraView, viewBasis } from '../src/camera.js';

function scene(placed, player) {
  const game = Object.create(Game.prototype);
  return Object.assign(game, {
    player: { x: 10.5, y: 4, z: 14, yaw: 0, pitch: 0, ...player },
    keys: new Set(['KeyW']),
    grounded: true,
    velocity: 0,
    store: { at: (x, y, z) => placed(x, y, z) ?? (y < 4 ? BLOCK.STONE : BLOCK.AIR) },
  });
}

function advance(game, ticks = 100) {
  for (let i = 0; i < ticks; i++) game.step(0.01);
}

test('walk or sprint up and down five consecutive stairs in every orientation without jumping', () => {
  const directions = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  for (const sprint of [false, true])
    for (const [rotation, [dx, dz]] of directions.entries()) {
      const stairs = architectureVariant(BLOCK.OAK_STAIRS, { rotation });
      const game = scene(
        (x, y, z) => {
          const along = (x - 20) * dx + (z - 20) * dz;
          if (along >= 1 && along <= 5 && y === 3 + along) return stairs;
          if (along >= 6 && y === 8) return BLOCK.STONE;
        },
        { x: 20.5, z: 20.5, yaw: (rotation * Math.PI) / 2 },
      );
      if (sprint) game.keys.add('ShiftLeft');
      const ticks = sprint ? 100 : 153;
      const treads = new Set();
      for (let i = 0; i < ticks; i++) {
        game.step(0.01);
        assert.ok(game.grounded && !game.collides(game.player), 'feet must stay on the staircase');
        treads.add(Math.round(2 * game.player.y) / 2);
      }
      assert.equal(treads.size, 11);
      assert.ok(Math.abs(game.player.y - 9) < 0.001);
      game.keys.delete('KeyW');
      game.keys.add('KeyS');
      for (let i = 0; i < ticks; i++) {
        game.step(0.01);
        assert.ok(game.grounded && !game.collides(game.player), 'descend one tread at a time');
      }
      assert.ok(Math.abs(game.player.y - 4) < 0.001);
    }
});

test('a low ceiling or the full-height back of a stair blocks stepping', () => {
  for (const ceiling of [true, false]) {
    const game = scene((x, y, z) => {
      if (ceiling && y === 6) return BLOCK.STONE;
      if (z === 12 && y === 4)
        return architectureVariant(BLOCK.OAK_STAIRS, { rotation: ceiling ? 0 : 2 });
    });
    advance(game);
    assert.ok(game.player.z >= 13.28 && Math.abs(game.player.y - 4) < 0.001);
  }
});

test('closed doors block movement and the chase camera, while an open doorway admits both', () => {
  let open = false;
  const game = scene(
    (x, y, z) => {
      if (z !== 10 || y < 4 || y > 5) return;
      return x === 10 ? architectureVariant(BLOCK.OAK_DOOR, { open, upper: y === 5 }) : BLOCK.BRICK;
    },
    { z: 12 },
  );
  advance(game);
  assert.ok(game.player.z >= 10.41);
  const eyes = [10.25, 5.5, 8.5],
    basis = viewBasis(0, 0);
  const closedCam = cameraView(game.store, eyes, basis, true);
  assert.ok(closedCam.eye[2] < 10);
  open = true;
  const openCam = cameraView(game.store, eyes, basis, true);
  assert.ok(openCam.eye[2] > 11.9);
  advance(game);
  assert.ok(game.player.z < 9);
});

test('closed hatches support feet on the panel and opening one permits a fall through its centre', () => {
  let open = false;
  const game = scene(
    (x, y, z) =>
      x === 10 && z === 10 && y === 6
        ? architectureVariant(BLOCK.OAK_TRAPDOOR, { open })
        : undefined,
    { z: 10.5, y: 7 },
  );
  game.keys.clear();
  advance(game);
  assert.ok(Math.abs(game.player.y - 6.125) < 0.001 && game.grounded);
  open = true;
  advance(game);
  assert.ok(Math.abs(game.player.y - 4) < 0.001 && game.grounded);
});
