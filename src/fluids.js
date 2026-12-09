import { BLOCK, MATERIALS, CHUNK_SIZE, WORLD_SIZE, WORLD_HEIGHT } from './terrain.js';
import { FLUIDS, fluidInfo } from './fluid-catalog.js';

const SIDES = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];
const AREA = WORLD_SIZE * WORLD_SIZE;
const WORK_PER_TICK = 512;
const RESTORE_PER_FRAME = 64;
const REGION_COUNT = WORLD_SIZE / CHUNK_SIZE;
const ACTIVE_RADIUS = 4;
const regionKey = (cx, cz) => cz * REGION_COUNT + cx;

function supported(store, x, y, z) {
  if (y === 0) return true;
  const below = store.at(x, y - 1, z);
  return MATERIALS[below]?.solid || fluidInfo(below)?.source;
}

// A falling column travels vertically until it lands. Each lateral cell must
// be fed by a stronger, supported neighbour, so removing a source drains it.
function incoming(store, x, y, z, kind) {
  const liquid = FLUIDS[kind];
  if (fluidInfo(store.at(x, y + 1, z))?.kind === kind) return liquid.fall;
  let nearest = liquid.run;
  for (const [dx, dz] of SIDES) {
    const nx = x + dx,
      nz = z + dz;
    const from = fluidInfo(store.at(nx, y, nz));
    if (from?.kind === kind && from.level < nearest && supported(store, nx, y, nz)) {
      nearest = from.level;
    }
  }
  return nearest === liquid.run ? BLOCK.AIR : liquid.first + nearest;
}

function nextBlock(store, x, y, z, kind, id) {
  const old = fluidInfo(id);
  if (id !== BLOCK.AIR && !old) {
    if (MATERIALS[id]?.object && !MATERIALS[id].solid) return incoming(store, x, y, z, kind) || id;
    return id;
  }
  if (old?.kind === kind && old.source) return id;
  if (old && old.kind !== kind) {
    if (kind === 'water' && incoming(store, x, y, z, kind)) {
      return old.source ? BLOCK.OBSIDIAN : BLOCK.STONE;
    }
    // A lavafall plunging into a body of water leaves a basalt plug at its foot.
    if (kind === 'lava' && fluidInfo(store.at(x, y + 1, z))?.kind === 'lava') return BLOCK.BASALT;
    return id;
  }
  return incoming(store, x, y, z, kind);
}

export class FluidSimulation {
  constructor(store, write) {
    this.store = store;
    this.write = write;
    this.regions = new Map();
    this.restoring = new Map();
    this.visited = new Set();
    this.active = [];
    this.center = -1;
    this.elapsed = { water: 0, lava: 0 };
  }

  focus(player) {
    // BlockStore already indexes saves by chunk. Open each local edit iterator
    // on first approach and leave distant flow queues dormant until revisited.
    const cx = Math.floor(player.x / CHUNK_SIZE),
      cz = Math.floor(player.z / CHUNK_SIZE);
    const center = regionKey(cx, cz);
    if (center === this.center) return;
    this.center = center;
    this.active = [];
    for (
      let z = Math.max(0, cz - ACTIVE_RADIUS);
      z <= Math.min(REGION_COUNT - 1, cz + ACTIVE_RADIUS);
      z++
    ) {
      for (
        let x = Math.max(0, cx - ACTIVE_RADIUS);
        x <= Math.min(REGION_COUNT - 1, cx + ACTIVE_RADIUS);
        x++
      ) {
        const key = regionKey(x, z);
        this.active.push(key);
        if (this.visited.has(key)) continue;
        this.visited.add(key);
        const cells = this.store.editedCells?.(x, z);
        if (cells) this.restoring.set(key, cells);
      }
    }
  }

  restoreNearby() {
    let remaining = RESTORE_PER_FRAME;
    for (const key of this.active) {
      const cells = this.restoring.get(key);
      if (!cells) continue;
      while (remaining > 0) {
        const next = cells.next();
        if (next.done) {
          this.restoring.delete(key);
          break;
        }
        this.changed(...next.value);
        remaining--;
      }
      if (!remaining) break;
    }
  }

  enqueue(x, y, z) {
    if (x < 0 || x >= WORLD_SIZE || z < 0 || z >= WORLD_SIZE || y < 0 || y >= WORLD_HEIGHT) return;
    const region = regionKey(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE));
    let queue = this.regions.get(region);
    if (!queue) {
      queue = { water: new Set(), lava: new Set() };
      this.regions.set(region, queue);
    }
    const key = y * AREA + z * WORLD_SIZE + x;
    queue.water.add(key);
    queue.lava.add(key);
  }

  changed(x, y, z) {
    this.enqueue(x, y, z);
    this.enqueue(x, y - 1, z);
    this.enqueue(x, y + 1, z);
    for (const [dx, dz] of SIDES) {
      this.enqueue(x + dx, y, z + dz);
      // Removing support changes whether the fluid overhead can feed its sides.
      this.enqueue(x + dx, y + 1, z + dz);
    }
  }

  tick(kind) {
    const busy = this.active.filter((key) => this.regions.get(key)?.[kind].size);
    if (!busy.length) return;
    const changes = [];
    let remaining = WORK_PER_TICK;
    for (const [index, region] of busy.entries()) {
      const queue = this.regions.get(region),
        pending = queue[kind];
      let allowance = Math.ceil(remaining / (busy.length - index));
      for (const key of pending) {
        pending.delete(key);
        const y = Math.floor(key / AREA);
        const z = Math.floor(key / WORLD_SIZE) % WORLD_SIZE;
        const x = key % WORLD_SIZE;
        const id = this.store.at(x, y, z);
        const next = nextBlock(this.store, x, y, z, kind, id);
        if (next !== id) changes.push([x, y, z, next]);
        remaining--;
        if (--allowance === 0) break;
      }
      if (!queue.water.size && !queue.lava.size) this.regions.delete(region);
    }
    // Sample one wavefront before writing it so an update travels one cell per tick.
    for (const [x, y, z, id] of changes) {
      this.write(x, y, z, id);
      this.changed(x, y, z);
    }
  }

  update(seconds, player) {
    this.focus(player);
    if (this.restoring.size) this.restoreNearby();
    if (!this.regions.size) return;
    for (const kind of ['water', 'lava']) {
      this.elapsed[kind] += seconds;
      const interval = FLUIDS[kind].interval;
      if (this.elapsed[kind] >= interval) {
        this.elapsed[kind] %= interval;
        this.tick(kind);
      }
    }
  }
}

// Sample at the feet for drift or at the eyes for submersion. Currents are in
// metres per second so the same movement/collision code handles a swimmer or bank.
export function sampleFluid(store, x, y, z) {
  const cx = Math.floor(x),
    cy = Math.floor(y),
    cz = Math.floor(z);
  const info = fluidInfo(store.at(cx, cy, cz));
  if (!info || y - cy >= info.height) return null;
  const speed = FLUIDS[info.kind].speed;
  let vx = 0,
    vz = 0,
    vy = 0;
  if (info.falling || !supported(store, cx, cy, cz)) vy = -speed;
  if (!info.source && !info.falling) {
    for (const [dx, dz] of SIDES) {
      const from = fluidInfo(store.at(cx + dx, cy, cz + dz));
      if (
        from?.kind === info.kind &&
        from.level < info.level &&
        supported(store, cx + dx, cy, cz + dz)
      ) {
        vx -= dx;
        vz -= dz;
      }
    }
  }
  const horizontal = Math.hypot(vx, vz) || 1;
  return {
    kind: info.kind,
    height: info.height,
    currentX: (speed * vx) / horizontal,
    currentZ: (speed * vz) / horizontal,
    currentY: vy,
  };
}
