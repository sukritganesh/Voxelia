import { BLOCK, MATERIALS, WORLD_SIZE, WORLD_HEIGHT } from './terrain.js';
export { ActorMesh } from './actor-mesh.js';

const SPECIES = ['cat', 'dog', 'sheep'];
const SPEED = { cat: 0.67, dog: 0.83, sheep: 0.48 };
const CELL = 24,
  TAU = Math.PI * 2;
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

function seeded(text) {
  let state = 2166136261;
  for (const c of text) state = Math.imul(state ^ c.charCodeAt(0), 16777619);
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// Check the footprint, including its downhill edge. One-block terraces are
// traversable; liquid, sheer drops and obstructed headroom turn an animal back.
function footing(store, x, z, reference, drop = 1) {
  const left = Math.floor(x - 0.37),
    right = Math.floor(x + 0.37),
    back = Math.floor(z - 0.37),
    front = Math.floor(z + 0.37);
  if (left < 0 || back < 0 || right >= WORLD_SIZE || front >= WORLD_SIZE) return null;
  let lowest = WORLD_HEIGHT,
    highest = -1;
  for (let cx = left; cx <= right; cx++)
    for (let cz = back; cz <= front; cz++) {
      let found = false;
      for (
        let y = Math.min(WORLD_HEIGHT - 1, reference + 1);
        y >= Math.max(1, reference - drop);
        y--
      ) {
        const floor = store.at(cx, y - 1, cz);
        if (!MATERIALS[floor].solid) continue;
        const air = store.at(cx, y, cz);
        if (MATERIALS[air].solid || air === BLOCK.WATER) continue;
        lowest = Math.min(lowest, y);
        highest = Math.max(highest, y);
        found = true;
        break;
      }
      if (!found || highest - lowest > 1) return null;
    }
  for (let cx = left; cx <= right; cx++)
    for (let cz = back; cz <= front; cz++) {
      const id = store.at(cx, highest, cz);
      if (MATERIALS[id].solid || id === BLOCK.WATER) return null;
    }
  return highest;
}

function lineOfSight(store, from, to) {
  const dx = to.x - from.x,
    dy = to.y + 0.45 - (from.y + 1.59),
    dz = to.z - from.z;
  const steps = Math.ceil(Math.hypot(dx, dy, dz) * 3);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (
      MATERIALS[
        store.at(
          Math.floor(from.x + dx * t),
          Math.floor(from.y + 1.59 + dy * t),
          Math.floor(from.z + dz * t),
        )
      ].solid
    )
      return false;
  }
  return true;
}

function findSite(store, x, z, radius, observer, used = []) {
  const cx = Math.floor(x),
    cz = Math.floor(z);
  let best = null,
    bestScore = Infinity;
  for (let r = 0; r <= radius; r++) {
    for (let dz = -r; dz <= r; dz++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const px = cx + dx + 0.5,
          pz = cz + dz + 0.5;
        if (px < 0.5 || pz < 0.5 || px > WORLD_SIZE - 0.5 || pz > WORLD_SIZE - 0.5) continue;
        if (used.some((a) => Math.hypot(a.x - px, a.z - pz) < 1.8)) continue;
        if (observer && Math.hypot(observer.x - px, observer.z - pz) < 2) continue;
        const height = store.terrain.getColumn(px, pz).height;
        const y = footing(store, px, pz, height + 1, 3);
        if (y === null) continue;
        const site = { x: px, y, z: pz };
        let score = dx * dx + dz * dz;
        if (observer) {
          const vx = px - observer.x,
            vz = pz - observer.z;
          const direction = difference(Math.atan2(vx, -vz), observer.yaw);
          const elevation = Math.atan2(y + 0.45 - observer.y - 1.59, Math.hypot(vx, vz));
          // Prefer the camera's near field over a steeper slope immediately below it.
          if (Math.abs(direction) > 0.72 || Math.abs(elevation - (observer.pitch ?? -0.14)) > 0.44)
            score += 185;
          if (!lineOfSight(store, observer, site)) score += 450;
        }
        if (score < bestScore) {
          bestScore = score;
          best = site;
        }
      }
    if (bestScore <= (r + 1) ** 2) break;
  }
  return best;
}

function animal(site, species, rng, yaw) {
  return {
    ...site,
    homeX: site.x,
    homeZ: site.z,
    species,
    model: species === 'cat' && rng() < 0.3 ? 'silverCat' : species,
    random: rng,
    yaw,
    heading: yaw,
    walk: false,
    timer: 1 + rng() * 3,
    phase: rng() * TAU,
    look: 0,
    lookGoal: rng() - 0.5,
    nod: 0,
    wag: 0,
    stride: 0,
    travel: 0,
  };
}
function difference(to, from) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}
function chooseAction(a, blocked = false) {
  const rng = a.random;
  a.walk = !blocked && !a.walk;
  a.timer = a.walk ? 1.4 + rng() * 3.8 : 0.8 + rng() * 2.8;
  a.lookGoal = (rng() - 0.5) * (a.walk ? 0.48 : 1.7);
  if (a.walk) {
    const far = Math.hypot(a.x - a.homeX, a.z - a.homeZ) > 4.5;
    a.heading = far
      ? Math.atan2(a.homeX - a.x, a.z - a.homeZ)
      : a.yaw + (rng() - 0.5) * Math.PI * 1.8;
  } else if (blocked) a.heading = a.yaw + (rng() < 0.5 ? -1 : 1) * (1 + rng());
}

export class Wildlife {
  constructor(store, seed, player) {
    this.store = store;
    this.seed = String(seed);
    this.regions = new Map();
    this.animals = [];
    this.welcome = [];
    this.center = '';
    // Place the first group on dry, visible ground near the entry direction.
    // Subsequent populations belong to seeded map cells, independent of visit order.
    const sin = Math.sin(player.yaw),
      cos = Math.cos(player.yaw);
    SPECIES.forEach((species, i) => {
      const depth = [4.15, 5.1, 6.4][i],
        side = [-1.8, 1.9, 0.15][i];
      const x = player.x + sin * depth + cos * side,
        z = player.z - cos * depth + sin * side;
      const site = findSite(store, x, z, 12, player, this.welcome);
      if (site) {
        const rng = seeded(`${this.seed}/arrival/${species}`);
        this.welcome.push(
          animal(
            site,
            species,
            rng,
            Math.atan2(player.x - site.x, site.z - player.z) + (rng() - 0.5) * 0.9,
          ),
        );
      }
    });
    this.update(0, player);
  }

  populate(player) {
    const cx = Math.floor(player.x / CELL),
      cz = Math.floor(player.z / CELL),
      key = `${cx},${cz}`;
    if (this.center === key) return;
    this.center = key;
    const nearby = new Map();
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const rx = cx + dx,
          rz = cz + dz,
          id = `${rx},${rz}`;
        if (rx < 0 || rz < 0 || rx * CELL >= WORLD_SIZE || rz * CELL >= WORLD_SIZE) continue;
        if (this.regions.has(id)) {
          nearby.set(id, this.regions.get(id));
          continue;
        }
        const rng = seeded(`${this.seed}/wildlife/${id}`);
        const x = (rx + 0.15 + rng() * 0.7) * CELL,
          z = (rz + 0.15 + rng() * 0.7) * CELL;
        const site = this.welcome.some((a) => Math.hypot(a.homeX - x, a.homeZ - z) < 8)
          ? null
          : findSite(this.store, x, z, 3);
        nearby.set(
          id,
          site ? animal(site, SPECIES[Math.floor(rng() * 3)], rng, rng() * TAU) : null,
        );
      }
    this.regions = nearby;
  }

  update(dt, player) {
    this.populate(player);
    this.animals.length = 0;
    const step = (a) => {
      if (!a || Math.hypot(a.x - player.x, a.z - player.z) > 40) return;
      const { store } = this;
      // Refresh support even while idle so digging or placing under a creature takes effect.
      let y = footing(store, a.x, a.z, a.y);
      if (y === null) {
        y = footing(store, a.x, a.z, a.y, 8);
        if (y === null) {
          const site = findSite(store, a.homeX, a.homeZ, 3);
          if (!site) return;
          Object.assign(a, site);
          y = site.y;
        }
      }
      a.y = y;
      a.timer -= dt;
      a.phase += dt;
      if (a.timer <= 0) chooseAction(a);
      a.yaw += clamp(difference(a.heading, a.yaw), -dt * 2.8, dt * 2.8);
      let speed = 0;
      if (a.walk) {
        speed = SPEED[a.species];
        const x = a.x + Math.sin(a.yaw) * speed * dt,
          z = a.z - Math.cos(a.yaw) * speed * dt;
        const next = footing(store, x, z, a.y);
        if (
          next === null ||
          this.animals.some(
            (b) => Math.hypot(x - b.x, z - b.z) < 0.72 && Math.abs(a.y - b.y) < 1,
          ) ||
          (Math.hypot(x - player.x, z - player.z) < 0.72 && Math.abs(a.y - player.y) < 1.8)
        ) {
          chooseAction(a, true);
          speed = 0;
        } else {
          a.x = x;
          a.z = z;
          a.y = next;
          a.travel += speed * dt;
        }
      }
      a.look += (a.lookGoal - a.look) * Math.min(1, 3 * dt);
      a.nod =
        Math.sin(a.phase * 1.7) * 0.035 +
        (a.species === 'sheep' && !a.walk ? 0.11 + 0.12 * Math.sin(a.phase * 0.9) : 0);
      a.wag =
        Math.sin(a.phase * (a.species === 'dog' ? 5.7 : 1.8)) * (a.species === 'dog' ? 0.45 : 0.15);
      a.stride += ((speed ? Math.sin(a.travel * 10) * 0.35 : 0) - a.stride) * Math.min(1, 16 * dt);
      this.animals.push(a);
    };
    for (const a of this.welcome) step(a);
    for (const a of this.regions.values()) step(a);
  }
}
