import { BLOCK, MATERIALS } from './terrain.js';
import { fluidInfo } from './fluid-catalog.js';
import { effectBox } from './effect-mesh.js';

const FACES = [
  [0, 1, 0],
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
  [0, -1, 0],
];
const MAX_FIRES = 96;
const ACTIVE_RADIUS = 112;
const OPPOSITE = [5, 2, 1, 4, 3, 0];
const FUELS = new Map();
for (const [seconds, ids] of [
  [3, [BLOCK.FERN, BLOCK.SCRUB, BLOCK.FLOWER, BLOCK.LUPINE, BLOCK.POPPY, BLOCK.CATTAILS]],
  [5, [BLOCK.LEAVES, BLOCK.WILLOW_FOLIAGE, BLOCK.PINE_SAPLING, BLOCK.HEATHER, BLOCK.PINE_DUFF]],
  [10, [BLOCK.PLANKS, BLOCK.WALNUT_PLANKS]],
  [16, [BLOCK.WOOD, BLOCK.BIRCH_WOOD]],
])
  for (const id of ids) FUELS.set(id, seconds);
for (const material of MATERIALS)
  if (material.fuel && !material.directBurnOnly) FUELS.set(material.id, material.fuel);
  else if (['table', 'tableEnd', 'chair', 'privy'].includes(material.fixture))
    FUELS.set(material.id, 10);

function grass(id) {
  return id === BLOCK.GRASS || id === BLOCK.MEADOW_TURF;
}
function duration(id) {
  return MATERIALS[id]?.fuel ?? FUELS.get(id) ?? (grass(id) ? 3 : 1.2);
}
const flame = [1.8, 0.55, 0.08],
  core = [2.1, 1.25, 0.26];

export class Fires {
  constructor(store, saved) {
    this.store = store;
    this.cells = new Map();
    // Fuel tile -> {id, contacts}. Only emergency/water-quenched lava contacts
    // need records; an ordinary fire on dry timber leaves no extra save state.
    this.quenched = new Map();
    this.revision = 0;
    this.time = 0;
    this.accumulator = 0;
    for (const f of Array.isArray(saved) ? saved : []) {
      if (!f || !/^-?\d{1,21},\d{1,4},-?\d{1,21}$/.test(f.key) || !MATERIALS[f.id]) continue;
      if (f.contacts) {
        if (
          FUELS.has(f.id) &&
          Array.isArray(f.contacts) &&
          f.contacts.length === FACES.length &&
          f.contacts.every((id) => id === 0 || fluidInfo(id)?.kind === 'lava')
        ) {
          this.quenched.set(f.key, { id: f.id, contacts: f.contacts.slice() });
        }
        continue;
      }
      if (
        !Number.isInteger(f.face) ||
        !FACES[f.face] ||
        !Number.isFinite(f.age) ||
        f.age < 0 ||
        f.age >= duration(f.id)
      )
        continue;
      this.cells.set(f.key, { ...f, depth: Math.max(0, Math.min(2, f.depth | 0)) });
    }
    this.rebase();
  }

  snapshot() {
    const burning = Array.from(this.cells.values(), ({ key, id, face, age, depth, spread }) => ({
      key,
      id,
      face,
      age,
      depth,
      spread,
    }));
    for (const [key, { id, contacts }] of this.quenched)
      burning.push({ key, id, contacts: contacts.slice() });
    return burning;
  }

  rebase() {
    for (const f of this.cells.values()) {
      const [wx, y, wz] = f.key.split(',');
      const local = this.store.frame
        ? this.store.frame.toLocal(wx, wz)
        : { x: Number(wx), z: Number(wz) };
      f.x = local?.x ?? Infinity;
      f.y = Number(y);
      f.z = local?.z ?? Infinity;
    }
    this.revision++;
  }

  wet(x, y, z) {
    return FACES.some(
      ([dx, dy, dz]) => fluidInfo(this.store.at(x + dx, y + dy, z + dz))?.kind === 'water',
    );
  }

  ignite(x, y, z, previous, depth = 0) {
    if (!this.store.contains(x, y, z)) return false;
    if (this.cells.size >= MAX_FIRES) {
      let nearby = 0;
      for (const f of this.cells.values())
        if (Math.hypot(f.x - x, f.y - y, f.z - z) <= ACTIVE_RADIUS && ++nearby >= MAX_FIRES)
          return false;
    }
    const key = this.store.key(x, y, z);
    const id = this.store.at(x, y, z);
    if (!id || fluidInfo(id) || this.cells.has(key) || this.wet(x, y, z)) return false;
    const exposed = ([dx, dy, dz]) => {
      const other = this.store.at(x + dx, y + dy, z + dz);
      return !MATERIALS[other]?.solid && !fluidInfo(other);
    };
    let face = previous
      ? FACES.findIndex(
          ([dx, dy, dz]) => x + dx === previous.x && y + dy === previous.y && z + dz === previous.z,
        )
      : -1;
    if (face < 0 || !exposed(FACES[face])) face = FACES.findIndex(exposed);
    if (face < 0) return false;
    this.quenched.delete(key);
    this.cells.set(key, { key, x, y, z, id, face, depth, age: 0, spread: false });
    this.revision++;
    return true;
  }

  igniteFuel(x, y, z) {
    return FUELS.has(this.store.at(x, y, z)) && this.ignite(x, y, z);
  }

  quench(f) {
    this.cells.delete(f.key);
    if (!FUELS.has(f.id)) return;
    const contacts = FACES.map(([dx, dy, dz]) => {
      const id = this.store.at(f.x + dx, f.y + dy, f.z + dz);
      return fluidInfo(id)?.kind === 'lava' ? id : 0;
    });
    if (contacts.some(Boolean)) this.quenched.set(f.key, { id: f.id, contacts });
  }

  // The fluid simulation also announces saved lava when an area is reloaded.
  // Reobserving the same contact cannot rekindle a quenched tile. New contacts
  // and replacements of either the fuel or the lava can ignite it again.
  changed(x, y, z, id) {
    const key = this.store.key(x, y, z);
    this.quenched.delete(key);
    if (this.cells.delete(key)) this.revision++;
    const lava = fluidInfo(id)?.kind === 'lava';
    if (lava || this.quenched.size) {
      for (let i = 0; i < FACES.length; i++) {
        const [dx, dy, dz] = FACES[i];
        const nx = x + dx,
          ny = y + dy,
          nz = z + dz;
        const fuelKey = this.store.key(nx, ny, nz);
        const quiet = this.quenched.get(fuelKey);
        const side = OPPOSITE[i];
        if (quiet?.contacts[side]) {
          if (quiet.contacts[side] === id && quiet.id === this.store.at(nx, ny, nz)) continue;
          quiet.contacts[side] = 0;
          if (!quiet.contacts.some(Boolean)) this.quenched.delete(fuelKey);
        }
        if (lava) this.igniteFuel(nx, ny, nz);
      }
    }
    if (
      FUELS.has(id) &&
      FACES.some(
        ([dx, dy, dz]) => fluidInfo(this.store.at(x + dx, y + dy, z + dz))?.kind === 'lava',
      )
    ) {
      this.ignite(x, y, z);
    }
  }

  update(dt, game) {
    this.time += dt;
    if (!this.cells.size) return;
    this.accumulator += dt;
    if (this.accumulator < 0.2) return;
    const elapsed = this.accumulator;
    this.accumulator = 0;
    // Each flame may light one face-neighbour once, for at most two generations.
    for (const f of [...this.cells.values()]) {
      const { x, y, z, id, key } = f;
      if (Math.hypot(x - game.player.x, y - game.player.y, z - game.player.z) > ACTIVE_RADIUS)
        continue;
      if (this.store.at(x, y, z) !== id) {
        this.cells.delete(key);
        this.revision++;
        continue;
      }
      if (this.wet(x, y, z)) {
        this.quench(f);
        this.revision++;
        continue;
      }
      f.age += elapsed;
      if (FUELS.has(id) && f.depth < 2 && !f.spread && f.age >= duration(id) * 0.65) {
        f.spread = true;
        // Vary the preferred direction between cells with the same fuel.
        const start = Math.abs((x * 31 + y * 13 + z * 7) % 6);
        for (let i = 0; i < FACES.length; i++) {
          const [dx, dy, dz] = FACES[(start + i) % 6];
          if (
            FUELS.has(this.store.at(x + dx, y + dy, z + dz)) &&
            this.ignite(x + dx, y + dy, z + dz, null, f.depth + 1)
          )
            break;
        }
      }
      if (f.age >= duration(id)) {
        this.cells.delete(key);
        this.revision++;
        if (grass(id)) game.editCell(x, y, z, BLOCK.DIRT);
        else if (FUELS.has(id) || MATERIALS[id]?.directBurnOnly) game.removeAt({ x, y, z, id });
      }
    }
  }

  extinguish(view, aspect, reach) {
    let count = 0;
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    for (const f of this.cells.values()) {
      const d = [f.x + 0.5 - view.eye[0], f.y + 0.7 - view.eye[1], f.z + 0.5 - view.eye[2]];
      if (Math.hypot(...d) > reach) continue;
      const depth = dot(d, view.basis.forward);
      const halfHeight = Math.max(0, depth) * Math.tan(Math.PI / 5);
      if (
        depth < -0.9 ||
        Math.abs(dot(d, view.basis.right)) > halfHeight * aspect + 0.9 ||
        Math.abs(dot(d, view.basis.up)) > halfHeight + 0.9
      )
        continue;
      this.quench(f);
      count++;
    }
    if (count) this.revision++;
    return count;
  }

  appendMesh(mesh, eye) {
    for (const f of this.cells.values()) {
      if (Math.hypot(f.x - eye[0], f.y - eye[1], f.z - eye[2]) > ACTIVE_RADIUS) continue;
      const [dx, dy, dz] = FACES[f.face];
      const x = f.x + 0.5 + dx * 0.53,
        z = f.z + 0.5 + dz * 0.53;
      const y = f.y + 0.5 + dy * 0.51 - (MATERIALS[f.id].object && dy === 1 ? 0.55 : 0);
      const outward = dy < 0 ? -1 : 1;
      for (let i = -1; i <= 1; i++) {
        const wave = Math.sin(8 * this.time + f.x * 1.7 + f.z + i * 2);
        const h = 0.43 + 0.13 * wave - 0.08 * Math.abs(i);
        const fx = x + (dx ? 0 : i * 0.22),
          fz = z + (dx ? i * 0.22 : 0.055 * wave);
        effectBox(
          mesh,
          eye,
          fx,
          y + (outward * h) / 2,
          fz,
          dx ? 0.1 : 0.21,
          h,
          dz ? 0.1 : 0.2,
          flame,
        );
        effectBox(
          mesh,
          eye,
          fx + dx * 0.03,
          y + outward * h * 0.19,
          fz + dz * 0.03,
          dx ? 0.1 : 0.23,
          h * 0.4,
          dz ? 0.1 : 0.22,
          core,
        );
      }
    }
  }

  *lights() {
    for (const f of this.cells.values()) {
      const [dx, dy, dz] = FACES[f.face];
      yield [f.x + dx, f.y + dy, f.z + dz];
    }
  }
}
