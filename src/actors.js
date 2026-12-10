import { MATERIALS, CHUNK_SIZE, WORLD_SIZE, WORLD_HEIGHT } from './terrain.js';
import { COATS } from './actor-models.js';
import { animalHitDistance } from './actor-mesh.js';
import { fluidInfo } from './fluid-catalog.js';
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

// The airport's graded turf shares the same material as nearby wild meadows.
// Use the surveyed, chunk-local footprint mask for natural wildlife.
function onAirfield(store, x, z) {
  const chunk = store.chunk(Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE));
  return !!chunk?.base.cleared?.[(x & (CHUNK_SIZE - 1)) + (z & (CHUNK_SIZE - 1)) * CHUNK_SIZE];
}

// Check the footprint, including its downhill edge. One-block terraces are
// traversable; liquid, sheer drops and obstructed headroom turn an animal back.
function footing(store, x, z, reference, drop, avoidAirfield) {
  const left = Math.floor(x - 0.37),
    right = Math.floor(x + 0.37),
    back = Math.floor(z - 0.37),
    front = Math.floor(z + 0.37);
  if (!withinMap(store, left + 0.5, back + 0.5) || !withinMap(store, right + 0.5, front + 0.5))
    return null;
  const height = store.terrain?.height ?? WORLD_HEIGHT;
  let lowest = height,
    highest = -1;
  for (let cx = left; cx <= right; cx++)
    for (let cz = back; cz <= front; cz++) {
      if (avoidAirfield && onAirfield(store, cx, cz)) return null;
      let found = false;
      for (let y = Math.min(height - 1, reference + 1); y >= Math.max(1, reference - drop); y--) {
        const floor = store.at(cx, y - 1, cz);
        if (!MATERIALS[floor].solid) continue;
        const air = store.at(cx, y, cz);
        if (MATERIALS[air].solid || fluidInfo(air)) continue;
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
      if (MATERIALS[id].solid || fluidInfo(id)) return null;
    }
  return highest;
}

// Visit every intersected cell, including thin diagonals at a corner.
function solidDistance(store, eye, ray, limit) {
  const cell = eye.map(Math.floor),
    step = ray.map(Math.sign);
  const delta = ray.map((v) => (v === 0 ? Infinity : Math.abs(1 / v)));
  const next = ray.map((v, i) => (v === 0 ? Infinity : (cell[i] + (v > 0 ? 1 : 0) - eye[i]) / v));
  for (let distance = 0; distance < limit; ) {
    if (MATERIALS[store.at(...cell)].solid) return distance;
    const i = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2;
    cell[i] += step[i];
    distance = next[i];
    next[i] += delta[i];
  }
  return Infinity;
}

function lineOfSight(store, from, to) {
  const eye = [from.x, from.y + 1.59, from.z];
  const offset = [to.x - eye[0], to.y + 0.45 - eye[1], to.z - eye[2]];
  const length = Math.hypot(...offset);
  return (
    length === 0 ||
    solidDistance(
      store,
      eye,
      offset.map((n) => n / length),
      length,
    ) === Infinity
  );
}

function findSite(
  store,
  x,
  z,
  radius,
  observer,
  used = [],
  avoidAirfield = !!store.terrain.airport,
) {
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
        if (!withinMap(store, px, pz)) continue;
        if (used.some((a) => Math.hypot(a.x - px, a.z - pz) < 1.8)) continue;
        if (observer && Math.hypot(observer.x - px, observer.z - pz) < 2) continue;
        const column = store.terrain.getColumn(px, pz);
        if (avoidAirfield && column.clear) continue;
        // Candidate sites are centered, so their entire footprint fits this column.
        const y = footing(store, px, pz, column.height + 1, 3, false);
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

function animal(id, site, species, rng, yaw) {
  return {
    ...site,
    homeX: site.x,
    homeZ: site.z,
    species,
    id,
    coat: Math.floor(rng() * COATS[species].length),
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

function serializeAnimal({ id, species, x, y, z, homeX, homeZ, yaw, coat }) {
  return { id, species, x, y, z, homeX, homeZ, yaw, coat };
}

function withinMap(store, x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (store.frame)
    return store.frame.contains(x - 0.37, z - 0.37) && store.frame.contains(x + 0.37, z + 0.37);
  return (
    Number.isFinite(x) &&
    x >= 0.37 &&
    x <= WORLD_SIZE - 0.37 &&
    Number.isFinite(z) &&
    z >= 0.37 &&
    z <= WORLD_SIZE - 0.37
  );
}

function restoreAnimal(store, seed, data, custom) {
  if (
    !data ||
    !SPECIES.includes(data.species) ||
    typeof data.id !== 'string' ||
    (custom ? !/^placed-[1-9][0-9]*$/.test(data.id) : data.id !== 'arrival-' + data.species) ||
    !withinMap(store, data.x, data.z) ||
    !withinMap(store, data.homeX, data.homeZ) ||
    !Number.isInteger(data.y) ||
    data.y < 1 ||
    data.y >= (store.terrain?.height ?? WORLD_HEIGHT) ||
    !Number.isFinite(data.yaw)
  )
    return null;
  const { x, y, z } = data;
  const a = animal(data.id, { x, y, z }, data.species, seeded(seed + '/' + data.id), data.yaw);
  a.homeX = data.homeX;
  a.homeZ = data.homeZ;
  // An older save can have a welcome animal on what is now a runway.
  if (
    !custom &&
    store.terrain.airport &&
    (onAirfield(store, Math.floor(x), Math.floor(z)) ||
      onAirfield(store, Math.floor(a.homeX), Math.floor(a.homeZ)))
  ) {
    const site = findSite(store, a.homeX, a.homeZ, 12);
    if (!site) return null;
    Object.assign(a, site, { homeX: site.x, homeZ: site.z });
  }
  if (Number.isInteger(data.coat) && COATS[a.species][data.coat]) a.coat = data.coat;
  return a;
}

export class Wildlife {
  constructor(store, seed, player, saved) {
    this.store = store;
    this.seed = String(seed);
    this.regions = new Map();
    this.animals = [];
    this.welcome = [];
    this.placed = new Map();
    this.placedAreas = new Map();
    this.dormant = { placed: [], welcome: [] };
    this.dismissed = new Set(
      Array.isArray(saved?.dismissed) ? saved.dismissed.filter((id) => typeof id === 'string') : [],
    );
    this.nextId = Number.isSafeInteger(saved?.nextId) && saved.nextId > 0 ? saved.nextId : 1;
    this.center = '';
    const restore = (items, group) => {
      for (const item of items ?? []) {
        if (!item || this.dismissed.has(item.id)) continue;
        let data = item;
        const frame = store.frame;
        if (frame && item.originX !== undefined && item.originZ !== undefined) {
          let dx, dz;
          try {
            dx = BigInt(item.originX) - frame.x;
            dz = BigInt(item.originZ) - frame.z;
          } catch {
            continue;
          }
          if (dx < -16384n || dx > 16384n || dz < -16384n || dz > 16384n) {
            this.dormant[group].push(item);
            continue;
          }
          data = {
            ...item,
            x: item.x + Number(dx),
            z: item.z + Number(dz),
            homeX: item.homeX + Number(dx),
            homeZ: item.homeZ + Number(dz),
          };
        }
        if (Math.abs(data.x - player.x) > 8192 || Math.abs(data.z - player.z) > 8192) {
          this.dormant[group].push(item);
          continue;
        }
        const a = restoreAnimal(store, this.seed, data, group === 'placed');
        if (a && group === 'placed') this.keepPlaced(a);
        else if (a) this.welcome.push(a);
      }
    };
    if (Array.isArray(saved?.placed)) restore(saved.placed, 'placed');
    if (Array.isArray(saved?.welcome)) restore(saved.welcome, 'welcome');
    else this.createWelcome(player);
    this.update(0, player);
  }

  continueMotion(previous, dx, dz) {
    const poses = new Map(previous.animals.map((a) => [a.id, a]));
    for (const a of this.animals) {
      const old = poses.get(a.id);
      if (old)
        Object.assign(a, old, {
          x: old.x - dx,
          z: old.z - dz,
          homeX: old.homeX - dx,
          homeZ: old.homeZ - dz,
        });
    }
  }

  keepPlaced(a) {
    this.placed.set(a.id, a);
    const key = Math.floor(a.homeX / CELL) + ',' + Math.floor(a.homeZ / CELL);
    if (!this.placedAreas.has(key)) this.placedAreas.set(key, new Set());
    this.placedAreas.get(key).add(a);
  }

  createWelcome(player) {
    const { store } = this;
    const sin = Math.sin(player.yaw),
      cos = Math.cos(player.yaw);
    SPECIES.forEach((species, i) => {
      const id = 'arrival-' + species;
      if (this.dismissed.has(id)) return;
      const depth = [4.15, 5.1, 6.4][i],
        side = [-1.8, 1.9, 0.15][i];
      const x = player.x + sin * depth + cos * side,
        z = player.z - cos * depth + sin * side;
      const site = findSite(store, x, z, 12, player, this.welcome);
      if (site) {
        const rng = seeded(`${this.seed}/arrival/${species}`);
        this.welcome.push(
          animal(
            id,
            site,
            species,
            rng,
            Math.atan2(player.x - site.x, site.z - player.z) + (rng() - 0.5) * 0.9,
          ),
        );
      }
    });
  }

  snapshot() {
    const frame = this.store.frame;
    const record = (a) => {
      const saved = serializeAnimal(a);
      if (frame) {
        saved.originX = String(frame.x);
        saved.originZ = String(frame.z);
      }
      return saved;
    };
    return {
      nextId: this.nextId,
      placed: [...this.dormant.placed, ...Array.from(this.placed.values(), record)],
      welcome: [...this.dormant.welcome, ...this.welcome.map(record)],
      dismissed: Array.from(this.dismissed),
    };
  }

  spawn(species, cell, player) {
    if (!SPECIES.includes(species) || !cell || ![cell.x, cell.y, cell.z].every(Number.isInteger))
      return null;
    const site = { x: cell.x + 0.5, y: cell.y, z: cell.z + 0.5 };
    if (
      !withinMap(this.store, site.x, site.z) ||
      site.y < 1 ||
      site.y >= (this.store.terrain?.height ?? WORLD_HEIGHT)
    )
      return null;
    const idAt = this.store.at(cell.x, cell.y, cell.z);
    if (
      MATERIALS[idAt].solid ||
      fluidInfo(idAt) ||
      !MATERIALS[this.store.at(cell.x, cell.y - 1, cell.z)].solid
    )
      return null;
    if (
      Math.hypot(player.x - site.x, player.z - site.z) < 0.66 &&
      player.y < site.y + 1 &&
      player.y + 1.76 > site.y
    )
      return null;
    if (
      this.animals.some(
        (a) => Math.hypot(a.x - site.x, a.z - site.z) < 0.74 && Math.abs(a.y - site.y) < 1,
      )
    )
      return null;
    let id;
    do {
      if (!Number.isSafeInteger(this.nextId)) this.nextId = 1;
      id = 'placed-' + this.nextId++;
    } while (this.placed.has(id));
    const rng = seeded(this.seed + '/' + id);
    const yaw = Math.atan2(player.x - site.x, site.z - player.z);
    const a = animal(id, site, species, rng, yaw);
    this.keepPlaced(a);
    this.animals.push(a);
    return a;
  }

  pick(eyes, view, maxCameraDistance = Infinity) {
    const ray = view.basis.forward,
      eye = view.eye;
    const chase = Math.hypot(eye[0] - eyes[0], eye[1] - eyes[1], eye[2] - eyes[2]);
    let nearest = Math.min(maxCameraDistance, 7 + chase);
    nearest = Math.min(nearest, solidDistance(this.store, eye, ray, nearest));
    let result = null;
    for (const a of this.animals) {
      const distance = animalHitDistance(a, eye, ray, nearest);
      if (distance >= nearest) continue;
      if (chase > 0) {
        const offset = eye.map((v, i) => v + distance * ray[i] - eyes[i]);
        const reach = Math.hypot(...offset);
        if (
          reach > 7 ||
          (reach > 0 &&
            solidDistance(
              this.store,
              eyes,
              offset.map((v) => v / reach),
              reach,
            ) < reach)
        )
          continue;
      }
      result = a;
      nearest = distance;
    }
    return result;
  }

  dismiss(a) {
    const index = this.animals.indexOf(a);
    if (index < 0) return false;
    this.animals.splice(index, 1);
    if (this.placed.delete(a.id)) {
      const key = Math.floor(a.homeX / CELL) + ',' + Math.floor(a.homeZ / CELL);
      const area = this.placedAreas.get(key);
      area.delete(a);
      if (!area.size) this.placedAreas.delete(key);
    } else {
      this.dismissed.add(a.id);
      const arrival = this.welcome.indexOf(a);
      if (arrival >= 0) this.welcome.splice(arrival, 1);
      else this.regions.set(a.id, null);
    }
    return true;
  }

  populate(player) {
    const ox = this.store.frame?.x ?? 0n,
      oz = this.store.frame?.z ?? 0n;
    const cellSize = BigInt(CELL);
    const phase = (n) => Number(((n % cellSize) + cellSize) % cellSize);
    const px = phase(ox),
      pz = phase(oz);
    const cx = Math.floor((player.x + px) / CELL),
      cz = Math.floor((player.z + pz) / CELL),
      key = `${cx},${cz}`;
    if (this.center === key) return;
    this.center = key;
    const nearby = new Map();
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const rx = cx + dx,
          rz = cz + dz,
          id = `${(ox - BigInt(px)) / cellSize + BigInt(rx)},${(oz - BigInt(pz)) / cellSize + BigInt(rz)}`;

        if (this.regions.has(id)) {
          nearby.set(id, this.regions.get(id));
          continue;
        }
        const rng = seeded(`${this.seed}/wildlife/${id}`);
        const x = (rx + 0.15 + rng() * 0.7) * CELL - px,
          z = (rz + 0.15 + rng() * 0.7) * CELL - pz;
        const site =
          this.dismissed.has(id) ||
          this.welcome.some((a) => Math.hypot(a.homeX - x, a.homeZ - z) < 8)
            ? null
            : findSite(this.store, x, z, 3);
        nearby.set(
          id,
          site ? animal(id, site, SPECIES[Math.floor(rng() * 3)], rng, rng() * TAU) : null,
        );
      }
    this.regions = nearby;
  }

  update(dt, player) {
    this.populate(player);
    this.animals.length = 0;
    const step = (a, avoidAirfield) => {
      if (!a || Math.hypot(a.x - player.x, a.z - player.z) > 40) return;
      const { store } = this;
      // Refresh support even while idle so digging or placing under a creature takes effect.
      let y = footing(store, a.x, a.z, a.y, 1, avoidAirfield);
      if (y === null) {
        y = footing(store, a.x, a.z, a.y, 8, avoidAirfield);
        if (y === null) {
          const site = findSite(store, a.homeX, a.homeZ, 3, null, [], avoidAirfield);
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
        const next = footing(store, x, z, a.y, 1, avoidAirfield);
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
    const cx = Math.floor(player.x / CELL),
      cz = Math.floor(player.z / CELL);
    for (let dz = -3; dz <= 3; dz++)
      for (let dx = -3; dx <= 3; dx++) {
        const residents = this.placedAreas.get(cx + dx + ',' + (cz + dz));
        if (residents) for (const a of residents) step(a, false);
      }
    const avoidAirfield = !!this.store.terrain.airport;
    for (const a of this.welcome) step(a, avoidAirfield);
    for (const a of this.regions.values()) step(a, avoidAirfield);
  }
}
