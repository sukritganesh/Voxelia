import { BLOCK, MATERIALS } from './terrain.js';
import { inBounds } from './workshop.js';

const FUSE_SECONDS = 1.6;
const MAX_BURSTS_PER_TICK = 4;
const NEIGHBORS = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

// Arcade feedback in game metres. Sample the intact cover before editing the crater.
export function blastImpact(store, player, x, y, z, power, scale = 1) {
  if (!player) return null;
  const dx = player.x - (x + 0.5);
  const dy = player.y + 0.85 - (y + 0.5);
  const dz = player.z - (z + 0.5);
  const distance = Math.hypot(dx, dy, dz);
  const reach = (8 + power) * scale;
  if (distance >= reach) return null;
  let exposure = 1;
  const samples = Math.ceil(distance * 2);
  for (let i = 1; i < samples; i++) {
    const t = i / samples;
    const cx = Math.floor(x + 0.5 + dx * t);
    const cy = Math.floor(y + 0.5 + dy * t);
    const cz = Math.floor(z + 0.5 + dz * t);
    if (cx === x && cy === y && cz === z) continue;
    const id = store.at(cx, cy, cz);
    if (id !== BLOCK.TNT && id !== BLOCK.PRIMED_TNT && MATERIALS[id]?.solid) {
      exposure = 0.22;
      break;
    }
  }
  const falloff = (1 - distance / reach) * exposure * scale;
  const shove = falloff * (14 + 3 * power);
  const norm = Math.max(distance, 0.25);
  return {
    x: (shove * dx) / norm,
    y: shove * (0.66 + (0.9 * dy) / norm),
    z: (shove * dz) / norm,
    damage: falloff * (28 + 6 * power),
  };
}

function adjacentCharges(store, x, y, z) {
  let count = 0;
  for (const [dx, dy, dz] of NEIGHBORS) {
    const id = store.at(x + dx, y + dy, z + dz);
    if (id === BLOCK.TNT || id === BLOCK.PRIMED_TNT) count++;
  }
  return Math.min(3, count);
}

export class Charges {
  constructor(edits = {}, frame) {
    this.frame = frame;
    this.fuses = new Map();
    for (const key in edits) {
      if (edits[key] === BLOCK.PRIMED_TNT && /^-?\d{1,21},\d{1,4},-?\d{1,21}$/.test(key))
        this.fuses.set(key, FUSE_SECONDS);
    }
  }

  track(x, y, z, id) {
    const key = this.frame?.cellKey(x, y, z) ?? [x, y, z].join(',');
    if (id === BLOCK.PRIMED_TNT) this.fuses.set(key, FUSE_SECONDS);
    else this.fuses.delete(key);
  }

  update(dt, game) {
    if (!this.fuses.size) return;
    const bursts = [];
    // Resolve simultaneous impacts against the same intact terrain, then carve.
    // A large chain uses a bounded number of terrain edits per simulation tick.
    for (const [key, timer] of this.fuses) {
      const [wx, sy, wz] = key.split(',');
      const local = this.frame ? this.frame.toLocal(wx, wz) : { x: Number(wx), z: Number(wz) };
      if (
        !local ||
        (game.player && Math.hypot(local.x - game.player.x, local.z - game.player.z) > 96)
      )
        continue;
      if (timer > dt || bursts.length >= MAX_BURSTS_PER_TICK) {
        this.fuses.set(key, Math.max(0, timer - dt));
        continue;
      }
      this.fuses.delete(key);
      const { x, z } = local;
      const y = Number(sy);
      if (game.store.at(x, y, z) !== BLOCK.PRIMED_TNT) continue;
      const power = adjacentCharges(game.store, x, y, z);
      if (game.player) game.applyBlast(blastImpact(game.store, game.player, x, y, z, power));
      bursts.push({ x, y, z, power });
    }
    for (const burst of bursts) this.carve(game, burst);
  }

  primeFromBlast(game, x, y, z, distance) {
    game.editCell(x, y, z, BLOCK.PRIMED_TNT);
    const key = this.frame?.cellKey(x, y, z) ?? [x, y, z].join(',');
    this.fuses.set(key, 0.18 + distance * 0.07);
  }

  carve(game, { x, y, z, power }) {
    game.tools?.burst(x + 0.5, y + 0.5, z + 0.5, 'tnt');
    const radiusSquared = 6 + power * 2;
    const span = Math.floor(Math.sqrt(radiusSquared));
    for (let dy = -span; dy <= span; dy++)
      for (let dz = -span; dz <= span; dz++)
        for (let dx = -span; dx <= span; dx++) {
          if (dx * dx + dy * dy + dz * dz > radiusSquared) continue;
          const cell = { x: x + dx, y: y + dy, z: z + dz };
          if (!inBounds(cell, game.store)) continue;
          const id = game.store.at(cell.x, cell.y, cell.z);
          if (id === BLOCK.TNT) {
            this.primeFromBlast(game, cell.x, cell.y, cell.z, Math.hypot(dx, dy, dz));
          } else if (id !== BLOCK.AIR && (id !== BLOCK.PRIMED_TNT || (!dx && !dy && !dz))) {
            game.removeAt({ ...cell, id });
          }
        }
  }
}
