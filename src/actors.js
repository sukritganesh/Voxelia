import { MATERIALS, CHUNK_SIZE, WORLD_SIZE, WORLD_HEIGHT } from './terrain.js';
import { COATS } from './actor-models.js';
import { ANIMALS } from './animal-traits.js';
import { animalHitDistance } from './actor-mesh.js';
import { fluidInfo } from './fluid-catalog.js';
export { ActorMesh } from './actor-mesh.js';

const WELCOME = ['cat', 'dog', 'sheep'];
const SPECIES = Object.keys(ANIMALS);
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
function footing(
  store,
  x,
  z,
  reference,
  drop,
  avoidAirfield,
  species = 'cat',
  yaw = 0,
  mounted = false,
) {
  const { radius, reach, height: animalHeight } = ANIMALS[species];
  const halfX = radius + Math.abs(Math.sin(yaw)) * reach;
  const halfZ = radius + Math.abs(Math.cos(yaw)) * reach;
  const left = Math.floor(x - halfX),
    right = Math.floor(x + halfX),
    back = Math.floor(z - halfZ),
    front = Math.floor(z + halfZ);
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
  const top = highest + (mounted ? ANIMALS[species].mount.seat + 1.76 : animalHeight);
  if (top > height) return null;
  for (let cx = left; cx <= right; cx++)
    for (let cz = back; cz <= front; cz++)
      for (let y = highest; y < top; y++) {
        const id = store.at(cx, y, cz);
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
  species = 'cat',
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
        const y = footing(store, px, pz, column.height + 1, 3, avoidAirfield, species);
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
    groundY: site.y,
    hop: null,
    tuck: 0,
    bob: 0,
    kickX: 0,
    kickZ: 0,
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
    a.heading =
      a.detour ??
      (far ? Math.atan2(a.homeX - a.x, a.z - a.homeZ) : a.yaw + (rng() - 0.5) * Math.PI * 1.8);
    a.detour = null;
  } else if (blocked) a.heading = a.yaw + (rng() < 0.5 ? -1 : 1) * (1 + rng());
}

function serializeAnimal({ id, species, x, groundY, z, homeX, homeZ, yaw, coat }) {
  return { id, species, x, y: groundY, z, homeX, homeZ, yaw, coat };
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
    Object.assign(a, site, { homeX: site.x, homeZ: site.z, groundY: site.y });
  }
  if (Number.isInteger(data.coat) && COATS[a.species][data.coat]) a.coat = data.coat;
  return a;
}

function bodyDistance(a, x, z) {
  const vx = Math.sin(a.yaw),
    vz = -Math.cos(a.yaw);
  const dx = x - a.x,
    dz = z - a.z;
  const along = clamp(dx * vx + dz * vz, -ANIMALS[a.species].reach, ANIMALS[a.species].reach);
  return Math.hypot(dx - along * vx, dz - along * vz);
}

function overlapsPlayer(a, p) {
  const { radius, height } = ANIMALS[a.species];
  return (
    p.y + 1.76 > a.y + 0.001 &&
    p.y < a.y + height - 0.001 &&
    bodyDistance(a, p.x, p.z) < radius + 0.29
  );
}

function overlapsAnimals(a, b) {
  const ta = ANIMALS[a.species],
    tb = ANIMALS[b.species];
  if (a.y + ta.height <= b.y || a.y >= b.y + tb.height) return false;
  const separation = ta.radius + tb.radius;
  if (Math.hypot(a.x - b.x, a.z - b.z) >= separation + ta.reach + tb.reach) return false;
  for (const [from, to] of [
    [a, b],
    [b, a],
  ]) {
    const reach = ANIMALS[from.species].reach;
    for (const d of [-reach, 0, reach])
      if (
        bodyDistance(to, from.x + Math.sin(from.yaw) * d, from.z - Math.cos(from.yaw) * d) <
        separation
      )
        return true;
  }
  return false;
}

function animate(a, dt, speed) {
  const gait = ANIMALS[a.species];
  a.travel += Math.abs(speed) * dt;
  a.gaitPhase = ((a.gaitPhase ?? 0) + Math.min(19.5, Math.abs(speed) * gait.cadence) * dt) % TAU;
  const swing = Math.sin(a.gaitPhase);
  const blend = Math.min(1, 14 * dt);
  a.stride += ((speed ? swing * gait.swing * (speed > 5 ? 1.8 : 1) : 0) - a.stride) * blend;
  a.bob = speed ? (1 - Math.abs(swing)) * gait.bob : 0;
  const gaze = a.species === 'giraffe' ? a.lookGoal * 0.28 : a.lookGoal;
  a.look += (gaze - a.look) * Math.min(1, 3 * dt);
  a.nod = 0.03 * Math.sin(a.phase * 1.7);
  a.wag = Math.sin(a.phase * gait.wag) * (a.species === 'dog' ? 0.45 : 0.17);
  switch (a.species) {
    case 'cow':
    case 'horse':
    case 'sheep':
      a.nod += speed
        ? 0.06 * swing
        : -(1 + Math.sin(a.phase * 0.8)) * (a.species === 'sheep' ? 0.13 : 0.24);
      break;
    case 'donkey':
      a.nod += speed ? 0.105 * swing : -0.08 * (1 + Math.sin(a.phase));
      break;
    case 'buffalo':
      a.nod -= 0.11 + 0.075 * (speed ? swing : Math.sin(a.phase * 0.7));
      a.lean = speed ? 0.025 * swing : 0;
      break;
    case 'coyote':
      a.nod += speed ? 0.055 * swing : 0.12 * Math.sin(a.phase * 2.1);
      a.wag *= speed ? 0.55 : 1.3;
      break;
    case 'cheetah':
      a.lean = speed > gait.speed ? -0.085 * swing : 0;
      a.wag += speed > gait.speed ? 0.085 * swing : 0;
      break;
    case 'ocelot':
      a.nod -= speed ? 0.07 + 0.025 * swing : 0.035 * Math.sin(a.phase * 2);
      a.wag *= 1.5;
      break;
    case 'giraffe':
      a.nod += 0.065 * Math.sin(speed ? a.travel * 2.9 : a.phase * 0.67);
      break;
    case 'gorilla':
      a.lean = speed ? -0.045 * (1 + swing) : 0;
      break;
    case 'pig':
      a.nod -= 0.15 * (1 + Math.sin(a.phase * (speed ? 2.7 : 4.4)));
      break;
  }
}

function headroom(store, a, mounted, lift) {
  const { radius, reach } = ANIMALS[a.species];
  const hx = radius + Math.abs(Math.sin(a.yaw)) * reach;
  const hz = radius + Math.abs(Math.cos(a.yaw)) * reach;
  const top = a.y + (mounted ? ANIMALS[a.species].mount.seat + 1.76 : ANIMALS[a.species].height);
  for (let x = Math.floor(a.x - hx); x <= Math.floor(a.x + hx); x++)
    for (let z = Math.floor(a.z - hz); z <= Math.floor(a.z + hz); z++)
      for (let y = Math.floor(top); y < top + lift; y++)
        if (y >= (store.terrain?.height ?? WORLD_HEIGHT) || MATERIALS[store.at(x, y, z)].solid)
          return false;
  return true;
}

function beginHop(store, a, mounted, height = 1.28) {
  if (a.hop || !headroom(store, a, mounted, height)) return false;
  a.hop = { base: a.y, time: 0, height };
  return true;
}

function advanceHop(a, dt) {
  if (!a.hop) {
    a.y = a.groundY;
    a.tuck = 0;
    return;
  }
  const hop = a.hop;
  hop.time += dt;
  if (hop.falling) {
    a.y = Math.max(a.groundY, hop.base - 11.5 * hop.time * hop.time);
    a.tuck = Math.min(0.35, 1.5 * hop.time);
    if (a.y <= a.groundY) {
      a.hop = null;
      a.tuck = 0;
    }
    return;
  }
  const t = Math.min(1, hop.time / 0.66);
  const arc = 4 * t * (1 - t);
  a.y = hop.base + arc * hop.height;
  a.tuck = arc * 0.55;
  if (t === 1 && a.y > a.groundY) {
    a.hop = { base: a.y, time: 0, falling: true };
  } else if (t >= 0.5 && a.y <= a.groundY + 0.001) {
    a.hop = null;
    a.y = a.groundY;
    a.tuck = 0;
  }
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
    this.ridden = null;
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
    const mount = this.placed.get(saved?.mountedId);
    if (
      ANIMALS[mount?.species]?.mount &&
      Math.hypot(mount.x - player.x, mount.z - player.z) < 1.25 &&
      Math.abs(mount.y + ANIMALS[mount.species].mount.seat - player.y) < 2
    )
      this.ridden = mount;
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
    WELCOME.forEach((species, i) => {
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
      mountedId: this.ridden?.id ?? null,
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
    const yaw = Math.atan2(player.x - site.x, site.z - player.z);
    const shape = { ...site, yaw, species };
    if (
      footing(this.store, site.x, site.z, site.y, 0, false, species, yaw) !== site.y ||
      overlapsPlayer(shape, player)
    )
      return null;
    if (this.animals.some((a) => overlapsAnimals(a, shape))) return null;
    let id;
    do {
      if (!Number.isSafeInteger(this.nextId)) this.nextId = 1;
      id = 'placed-' + this.nextId++;
    } while (this.placed.has(id));
    const rng = seeded(this.seed + '/' + id);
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
      if (a === this.ridden) continue;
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
    if (index < 0 || a === this.ridden) return false;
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
        const species = SPECIES[Math.floor(rng() * SPECIES.length)];
        const site =
          this.dismissed.has(id) ||
          this.welcome.some((a) => Math.hypot(a.homeX - x, a.homeZ - z) < 8)
            ? null
            : findSite(this.store, x, z, 3, null, [], !!this.store.terrain.airport, species);
        nearby.set(id, site ? animal(id, site, species, rng, rng() * TAU) : null);
      }
    this.regions = nearby;
  }

  blocksPlayer(player) {
    return this.animals.some((a) => a !== this.ridden && overlapsPlayer(a, player));
  }

  // Called for a real horizontal step, never during the player's collision probes.
  pushPlayerStep(player, axis, amount) {
    if (axis === 'y' || !amount) return;
    for (const a of this.animals) {
      if (a === this.ridden || !overlapsPlayer(a, player)) continue;
      this.translate(
        a,
        axis === 'x' ? amount : 0,
        axis === 'z' ? amount : 0,
        null,
        !this.placed.has(a.id) && !!this.store.terrain.airport,
        false,
      );
    }
  }

  scatter(x, y, z, radius, power) {
    for (const a of this.animals) {
      const dx = a.x - x,
        dz = a.z - z;
      const distance = Math.hypot(dx, a.y + 0.5 * ANIMALS[a.species].height - y, dz);
      if (distance >= radius) continue;
      const speed = power * (1 - distance / radius);
      const horizontal = Math.hypot(dx, dz);
      a.kickX += speed * (horizontal > 0.01 ? dx / horizontal : Math.sin(a.yaw));
      a.kickZ += speed * (horizontal > 0.01 ? dz / horizontal : -Math.cos(a.yaw));
      beginHop(this.store, a, a === this.ridden, Math.min(1.4, speed * 0.16));
    }
  }

  pester(a, source) {
    if (!a || !this.animals.includes(a) || a === this.ridden) return false;
    const dx = a.x - source.x,
      dz = a.z - source.z;
    const bearing = dx || dz ? Math.atan2(dx, -dz) : a.yaw;
    a.flee = { bearing, time: 1.65 + a.random() * 0.55, rethink: 0 };
    a.walk = true;
    a.lookGoal = 0;
    return true;
  }

  escapeHeading(a, player, avoidAirfield) {
    const preferred = a.flee.bearing;
    // Probe an entire footprint before committing to a turn. A diagonal or
    // lateral exit lets a fleeing animal follow the bank of a stream.
    for (const offset of [0, 0.64, -0.64, 1.18, -1.18, 1.6, -1.6, 2.25, -2.25, Math.PI]) {
      const yaw = preferred + offset;
      const x = a.x + Math.sin(yaw) * 0.92,
        z = a.z - Math.cos(yaw) * 0.92;
      const y = footing(this.store, x, z, a.groundY, 1, avoidAirfield, a.species, yaw);
      if (y === null) continue;
      const pose = { x, y, z, yaw, species: a.species };
      if (
        !overlapsPlayer(pose, player) &&
        !this.animals.some((b) => b !== a && overlapsAnimals(pose, b))
      )
        return yaw;
    }
    return a.yaw;
  }

  canMount(a, player) {
    return (
      !this.ridden &&
      !!ANIMALS[a?.species]?.mount &&
      this.animals.includes(a) &&
      Math.hypot(player.x - a.x, player.z - a.z) <= 3 &&
      Math.abs(a.y - player.y) <= 2 &&
      footing(this.store, a.x, a.z, a.groundY, 1, false, a.species, a.yaw, true) !== null
    );
  }

  mount(a, player) {
    if (!this.canMount(a, player)) return false;
    if (!this.placed.has(a.id)) {
      // Adopt roaming mounts into the persisted set before riding out of their home region.
      this.dismiss(a);
      a.id = 'placed-' + this.nextId++;
      a.homeX = a.x;
      a.homeZ = a.z;
      this.keepPlaced(a);
      this.animals.push(a);
    }
    this.ridden = a;
    a.flee = null;
    a.walk = false;
    a.rideSpeed = 0;
    a.jumpHeld = false;
    player.yaw = a.yaw;
    this.seatRider(player);
    return true;
  }

  seatRider(player) {
    const a = this.ridden;
    player.x = a.x;
    player.y = a.y + ANIMALS[a.species].mount.seat + a.bob * 0.6;
    player.z = a.z;
  }

  releaseRide() {
    const a = this.ridden;
    if (!a) return;
    a.heading = a.yaw;
    a.timer = 2;
    a.rideSpeed = 0;
    this.ridden = null;
  }

  dismount(player) {
    const a = this.ridden;
    if (!a) return false;
    for (const side of [1, -1, 0.5, -0.5, 1.5, -1.5, 0, 2]) {
      const angle = a.yaw + (side * Math.PI) / 2;
      const x = a.x + Math.sin(angle) * 1.55;
      const z = a.z - Math.cos(angle) * 1.55;
      // Check clearance for both the feet and head of the dismounting rider.
      const y = footing(this.store, x, z, a.groundY, 1, false);
      if (y === null) continue;
      let clear = true;
      for (let cx = Math.floor(x - 0.29); cx <= Math.floor(x + 0.29); cx++)
        for (let cz = Math.floor(z - 0.29); cz <= Math.floor(z + 0.29); cz++)
          if (MATERIALS[this.store.at(cx, y + 1, cz)].solid) clear = false;
      if (
        !clear ||
        !lineOfSight(this.store, a, { x, y, z }) ||
        this.animals.some((b) => overlapsPlayer(b, { x, y, z }))
      )
        continue;
      Object.assign(player, { x, y, z });
      this.releaseRide();
      return true;
    }
    return false;
  }

  // While mounted A/D steer independently of mouse look. W/S request forward
  // and backward speed; the horse takes time to accelerate into a canter.
  ride(dt, player, keys) {
    const a = this.ridden;
    if (!a) return false;
    const shift = keys.has('ShiftRight') || keys.has('ShiftLeft');
    const direction = Number(keys.has('KeyW')) - Number(keys.has('KeyS'));
    const handling = ANIMALS[a.species].mount;
    const target =
      direction < 0 ? -handling.reverse : direction * (shift ? handling.canter : handling.trot);
    a.rideSpeed ??= 0;
    a.rideSpeed += clamp(target - a.rideSpeed, -dt * 8, dt * handling.acceleration);
    const oldYaw = a.yaw;
    const turn = Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
    a.yaw += turn * dt * (Math.abs(a.rideSpeed) > 5 ? 1.2 : 1.95);
    let support = footing(this.store, a.x, a.z, a.groundY, 1, false, a.species, a.yaw, true);
    if (support === null) {
      a.yaw = oldYaw;
      support = footing(this.store, a.x, a.z, a.groundY, 16, false, a.species, a.yaw, true);
    }
    if (support !== null) {
      if (support < a.groundY && !a.hop) a.hop = { base: a.y, time: 0, falling: true };
      a.groundY = support;
    }
    player.yaw += a.yaw - oldYaw;
    a.heading = a.yaw;
    if (keys.has('Space') && !a.jumpHeld) beginHop(this.store, a, true);
    a.jumpHeld = keys.has('Space');
    advanceHop(a, dt);
    const dx = Math.sin(a.yaw) * a.rideSpeed * dt,
      dz = -Math.cos(a.yaw) * a.rideSpeed * dt;
    const moved = this.translate(a, dx, dz, null, false, true);
    this.applyImpulse(a, dt, null, false);
    if (!moved && !a.hop) a.rideSpeed = 0;
    a.phase += dt;
    animate(a, dt, moved ? a.rideSpeed : 0);
    const oldArea = Math.floor(a.homeX / CELL) + ',' + Math.floor(a.homeZ / CELL);
    const newArea = Math.floor(a.x / CELL) + ',' + Math.floor(a.z / CELL);
    a.homeX = a.x;
    a.homeZ = a.z;
    if (oldArea !== newArea) {
      const previous = this.placedAreas.get(oldArea);
      previous?.delete(a);
      if (!previous?.size) this.placedAreas.delete(oldArea);
      this.keepPlaced(a);
    }
    this.seatRider(player);
    return true;
  }

  applyImpulse(a, dt, player, avoidAirfield) {
    if (Math.abs(a.kickX) + Math.abs(a.kickZ) < 0.02) return;
    const steps = Math.max(1, Math.ceil((Math.hypot(a.kickX, a.kickZ) * dt) / 0.25));
    for (let i = 0; i < steps; i++) {
      if (
        !this.translate(
          a,
          (a.kickX * dt) / steps,
          (a.kickZ * dt) / steps,
          player,
          avoidAirfield,
          true,
        )
      )
        break;
    }
    const drag = Math.exp(-dt * 3.6);
    a.kickX *= drag;
    a.kickZ *= drag;
  }

  translate(a, dx, dz, player, avoidAirfield, hop) {
    if (!dx && !dz) return true;
    const x = a.x + dx,
      z = a.z + dz;
    const mounted = a === this.ridden;
    const next = footing(this.store, x, z, a.groundY, 1, avoidAirfield, a.species, a.yaw, mounted);
    if (next === null) return false;
    const dest = { x, z, y: Math.max(next, a.y), species: a.species, yaw: a.yaw };
    if (
      (player && overlapsPlayer(dest, player)) ||
      this.animals.some((b) => a !== b && overlapsAnimals(dest, b))
    )
      return false;
    if (a.hop && !a.hop.falling) {
      const apex = a.hop.base + a.hop.height;
      if (apex > next && !headroom(this.store, { ...dest, y: next }, mounted, apex - next))
        return false;
    }
    if (next > a.y + 0.001) {
      if (hop && !a.hop) beginHop(this.store, a, mounted);
      // Leave hooves on the near side until the jump clears the riser.
      return false;
    }
    if (next < a.groundY && !a.hop) {
      a.hop = { base: a.y, time: 0, falling: true };
    }
    a.x = x;
    a.z = z;
    a.groundY = next;
    if (!a.hop) a.y = next;
    return true;
  }

  update(dt, player) {
    this.populate(player);
    const visible = [];
    const step = (a, avoidAirfield) => {
      if (!a || Math.hypot(a.x - player.x, a.z - player.z) > 40) return;
      if (a === this.ridden) {
        visible.push(a);
        return;
      }
      const { store } = this;
      let support = footing(store, a.x, a.z, a.groundY, 1, avoidAirfield, a.species, a.yaw);
      if (support === null) {
        support = footing(store, a.x, a.z, a.groundY, 8, avoidAirfield, a.species, a.yaw);
        if (support === null) {
          const site = findSite(store, a.homeX, a.homeZ, 3, null, [], avoidAirfield, a.species);
          if (!site) return;
          Object.assign(a, site);
          support = site.y;
          a.hop = null;
        }
      }
      a.groundY = support;
      advanceHop(a, dt);
      a.timer -= dt;
      a.phase += dt;
      if (a.flee) {
        a.flee.time -= dt;
        a.flee.rethink -= dt;
        if (a.flee.time <= 0) {
          a.flee = null;
          chooseAction(a, true);
        } else if (a.flee.rethink <= 0) {
          a.heading = this.escapeHeading(a, player, avoidAirfield);
          a.flee.rethink = 0.22;
        }
      } else if (a.timer <= 0 && !a.hop) chooseAction(a);
      const oldYaw = a.yaw;
      const turning = (a.flee ? 8 : 2.8) * dt;
      a.yaw += clamp(difference(a.heading, a.yaw), -turning, turning);
      if (
        a.yaw !== oldYaw &&
        (overlapsPlayer(a, player) ||
          (ANIMALS[a.species].reach &&
            footing(store, a.x, a.z, a.groundY, 1, avoidAirfield, a.species, a.yaw) === null))
      )
        a.yaw = oldYaw;
      let speed = 0;
      if (a.walk && (!a.flee || Math.abs(difference(a.heading, a.yaw)) < 0.85)) {
        const gait = ANIMALS[a.species];
        speed = a.flee ? gait.run : gait.speed;
        const steps = Math.max(1, Math.ceil((speed * dt) / 0.28));
        const step = (speed * dt) / steps;
        let moved = false;
        for (let n = 0; n < steps; n++) {
          if (
            !this.translate(
              a,
              Math.sin(a.yaw) * step,
              -Math.cos(a.yaw) * step,
              player,
              avoidAirfield,
              true,
            )
          )
            break;
          moved = true;
        }
        if (!moved) {
          if (a.flee) {
            a.flee.rethink = 0;
          } else if (!a.hop) {
            chooseAction(a, true);
            // Test nearby bearings now, so a blocked wanderer finds a one-step exit.
            for (const turn of [0.8, -0.8, 1.6, -1.6, Math.PI]) {
              const angle = a.yaw + turn;
              const x = a.x + Math.sin(angle) * 0.8,
                z = a.z - Math.cos(angle) * 0.8;
              if (
                footing(store, x, z, a.groundY, 1, avoidAirfield, a.species, angle) === null ||
                overlapsPlayer({ ...a, x, z, yaw: angle }, player)
              )
                continue;
              a.detour = a.heading = angle;
              break;
            }
          }
          speed = 0;
        }
      }
      this.applyImpulse(a, dt, player, avoidAirfield);
      animate(a, dt, speed);
      visible.push(a);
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
    this.animals = visible;
  }
}
