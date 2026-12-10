import { BLOCK } from './terrain.js';
import { inBounds } from './workshop.js';

const FUSE_SECONDS = 1.6;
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
    // Advance the fuses present at the start of this tick. Nearby charges
    // start their own countdown when the first one clears the terrain.
    for (const [key, timer] of [...this.fuses]) {
      if (!this.fuses.has(key)) continue;
      const [wx, sy, wz] = key.split(',');
      const local = this.frame ? this.frame.toLocal(wx, wz) : { x: Number(wx), z: Number(wz) };
      if (
        !local ||
        (game.player && Math.hypot(local.x - game.player.x, local.z - game.player.z) > 96)
      )
        continue;
      if (timer > dt) {
        this.fuses.set(key, timer - dt);
        continue;
      }
      this.fuses.delete(key);
      const { x, z } = local,
        y = Number(sy);
      if (game.store.at(x, y, z) !== BLOCK.PRIMED_TNT) continue;
      for (let dy = -2; dy <= 2; dy++)
        for (let dz = -2; dz <= 2; dz++)
          for (let dx = -2; dx <= 2; dx++) {
            if (dx * dx + dy * dy + dz * dz > 6) continue;
            const cell = { x: x + dx, y: y + dy, z: z + dz };
            if (!inBounds(cell, game.store)) continue;
            const id = game.store.at(cell.x, cell.y, cell.z);
            if (id === BLOCK.TNT) game.editCell(cell.x, cell.y, cell.z, BLOCK.PRIMED_TNT);
            else if (id !== BLOCK.AIR && (id !== BLOCK.PRIMED_TNT || (!dx && !dy && !dz)))
              game.removeAt({ ...cell, id });
          }
    }
  }
}
