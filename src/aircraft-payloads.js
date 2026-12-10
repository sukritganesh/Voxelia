import { AIRCRAFT_TYPES, aircraftAxes, meshBox, worldPoint } from './aircraft-models.js';
import { BLOCK, MATERIALS } from './terrain.js';
import { fluidInfo } from './fluid-catalog.js';
import { EDIT_REGION_SIZE } from './edit-regions.js';
import { traceCells } from './voxel-ray.js';

const tools = {
  tracer: { color: [1.9, 1.32, 0.42], half: [0.055, 0.055, 0.77], life: 0.64 },
  missile: { color: [0.87, 0.9, 1.18], half: [0.21, 0.21, 0.56], life: 4, radius: 4 },
  rocket: { color: [1.1, 0.68, 0.28], half: [0.17, 0.17, 0.45], life: 4, radius: 2 },
  bomb: { color: [0.84, 0.7, 0.34], half: [0.32, 0.32, 0.43], life: 30, radius: 3 },
};
const VISIBLE = (id) => MATERIALS[id]?.solid || !!fluidInfo(id);
const LIMIT = 24;

function restore(row, store) {
  if (
    !row ||
    !Object.hasOwn(tools, row.kind) ||
    row.kind === 'tracer' ||
    ![row.x, row.y, row.z, row.vx, row.vy, row.vz, row.age].every(Number.isFinite) ||
    row.age < 0 ||
    row.age >= tools[row.kind].life ||
    Math.hypot(row.vx, row.vy, row.vz) > 1000
  )
    return null;
  if (row.x < 0 || row.x >= 1 || row.z < 0 || row.z >= 1) return null;
  if (!/^-?\d{1,21}$/.test(row.wx) || !/^-?\d{1,21}$/.test(row.wz)) return null;
  const p = store.frame
    ? store.frame.toLocal(row.wx, row.wz)
    : { x: Number(row.wx), z: Number(row.wz) };
  if (!p || Math.abs(p.x) > 32768 || Math.abs(p.z) > 32768) return null;
  return { ...row, x: p.x + row.x, z: p.z + row.z };
}

function excavate(game, cell, radius) {
  const { store, pageBounds } = game;
  // A shot can outfly the area whose saved edits have been loaded for this player.
  if (pageBounds) {
    const region = Number(EDIT_REGION_SIZE);
    if (
      [
        ['x', cell.x],
        ['z', cell.z],
      ].some(
        ([axis, n]) =>
          n - radius < pageBounds[axis] - region || n + radius >= pageBounds[axis] + 2 * region,
      )
    )
      return;
  }
  for (let dy = -radius; dy <= radius; dy++)
    for (let dz = -radius; dz <= radius; dz++)
      for (let dx = -radius; dx <= radius; dx++) {
        const distance = Math.hypot(dx, dy, dz);
        if (distance > radius) continue;
        const x = cell.x + dx,
          y = cell.y + dy,
          z = cell.z + dz;
        if (!store.contains(x, y, z)) continue;
        const id = store.at(x, y, z);
        if (id === BLOCK.TNT) game.charges.primeFromBlast(game, x, y, z, distance);
        else if (id !== BLOCK.AIR && id !== BLOCK.PRIMED_TNT && !fluidInfo(id))
          game.removeAt({ x, y, z, id });
      }
}

export class AircraftPayloads {
  constructor(store, saved) {
    this.store = store;
    this.shots = [];
    this.primaryWait = 0;
    this.secondaryWait = 0;
    this.side = 1;
    for (const row of Array.isArray(saved) ? saved.slice(0, LIMIT) : []) {
      const shot = restore(row, store);
      if (shot) this.shots.push(shot);
    }
  }

  snapshot() {
    return this.shots
      .filter((s) => s.kind !== 'tracer')
      .map((s) => {
        const x = Math.floor(s.x),
          z = Math.floor(s.z);
        const absolute = this.store.frame?.absolute(x, z) ?? { x, z };
        return { ...s, x: s.x - x, z: s.z - z, wx: String(absolute.x), wz: String(absolute.z) };
      });
  }

  fire(a, button) {
    const d = a && AIRCRAFT_TYPES[a.type];
    if (!d?.payload || (button !== 0 && button !== 2)) return false;
    const primary = button === 0;
    if ((primary ? this.primaryWait : this.secondaryWait) > 0 || this.shots.length >= LIMIT)
      return primary;
    const axes = aircraftAxes(a),
      kind = primary ? 'tracer' : d.payload;
    const drop = kind === 'bomb';
    const local = drop ? [0, -0.92, 0.36] : [this.side * 1.36, -0.14, -d.length * 0.36];
    const [x, y, z] = worldPoint(a, axes, local);
    // The terrain tools use short, straight arcade paths in voxel coordinates.
    const kick = primary ? 82 : drop ? 0 : 42;
    const groundSpeed = a.speed * Math.cos(a.path);
    this.shots.push({
      x,
      y,
      z,
      kind,
      age: 0,
      vx: Math.sin(a.yaw) * groundSpeed - axes[2][0] * kick,
      vy: a.speed * Math.sin(a.path) - axes[2][1] * kick - (drop ? 2 : 0),
      vz: -Math.cos(a.yaw) * groundSpeed - axes[2][2] * kick,
    });
    if (primary) {
      this.primaryWait = 0.09;
      this.side *= -1;
    } else this.secondaryWait = 0.72;
    return primary;
  }

  update(dt, game) {
    this.primaryWait = Math.max(0, this.primaryWait - dt);
    this.secondaryWait = Math.max(0, this.secondaryWait - dt);
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      const d = tools[s.kind];
      s.age += dt;
      if (s.kind === 'bomb') s.vy -= 12 * dt;
      const speed = Math.hypot(s.vx, s.vy, s.vz) || 1;
      const ray = [s.vx / speed, s.vy / speed, s.vz / speed];
      const hit = traceCells(this.store, [s.x, s.y, s.z], ray, dt * speed, VISIBLE);
      if (hit) {
        if (d.radius && game) {
          game.tools?.burst(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, s.kind);
          if (!fluidInfo(hit.id)) excavate(game, hit, d.radius);
        }
      } else {
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        if (
          s.age < d.life &&
          s.y > 0 &&
          s.y < this.store.height &&
          (!this.store.frame || this.store.frame.contains(s.x, s.z))
        )
          continue;
      }
      this.shots.splice(i, 1);
    }
  }

  appendMesh(mesh, eye, sun) {
    for (const s of this.shots) {
      const d = tools[s.kind],
        yaw = Math.atan2(s.vx, -s.vz),
        pitch = Math.atan2(s.vy, Math.hypot(s.vx, s.vz));
      const axes = aircraftAxes({ yaw, pitch, bank: 0 });
      meshBox(mesh, eye, sun, [s.x, s.y, s.z], axes, d.half, d.color);
      if (s.kind !== 'tracer' && s.kind !== 'bomb')
        meshBox(
          mesh,
          eye,
          sun,
          worldPoint(s, axes, [0, 0, d.half[2] + 0.22]),
          axes,
          [0.13, 0.13, 0.22 + 0.09 * Math.sin(s.age * 30)],
          [1.65, 0.92, 0.29],
        );
    }
  }
}
