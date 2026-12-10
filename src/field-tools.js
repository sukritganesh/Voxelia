import { BLOCK, MATERIALS } from './terrain.js';
import { fluidInfo } from './fluid-catalog.js';
import { blastImpact } from './tnt.js';
import { traceCells } from './voxel-ray.js';
import { drawProjectile } from './projectile-mesh.js';
import { effectBox } from './effect-mesh.js';

import { animalHitDistance } from './actor-mesh.js';

const PROJECTILES = new Set(['frag', 'incendiary', 'rocket', 'dynamite', 'arrow']);
const SPARK = [2, 1.15, 0.32],
  SMOKE = [0.35, 0.34, 0.31];
const solid = (id) => MATERIALS[id]?.solid;
const MAX_SHOTS = 32;
export const THROW_SPEEDS = [6, 10, 14, 18, 22];

function localPosition(store, row) {
  return store.frame
    ? store.frame.toLocal(row.wx, row.wz)
    : { x: Number(row.wx), z: Number(row.wz) };
}

export class FieldTools {
  constructor(store, saved) {
    this.store = store;
    this.shots = [];
    this.distant = [];
    this.sparks = [];
    for (const row of Array.isArray(saved) ? saved : []) {
      if (
        !row ||
        !PROJECTILES.has(row.kind) ||
        ![row.x, row.y, row.z, row.vx, row.vy, row.vz, row.age].every(Number.isFinite) ||
        !/^-?\d{1,21}$/.test(row.wx) ||
        !/^-?\d{1,21}$/.test(row.wz)
      )
        continue;
      const local = localPosition(store, row);
      if (local && Math.abs(local.x) < 16000 && Math.abs(local.z) < 16000)
        this.shots.push({ ...row, x: local.x + row.x, z: local.z + row.z });
      else this.distant.push(row);
    }
  }

  snapshot() {
    return this.distant.concat(
      this.shots.map((shot) => {
        const x = Math.floor(shot.x),
          z = Math.floor(shot.z);
        const point = this.store.frame?.absolute(x, z) ?? { x, z };
        return { ...shot, wx: String(point.x), wz: String(point.z), x: shot.x - x, z: shot.z - z };
      }),
    );
  }

  crowded(x, z) {
    if (this.shots.length < MAX_SHOTS) return false;
    let nearby = 0;
    for (const shot of this.shots) {
      if (Math.hypot(shot.x - x, shot.z - z) <= 180 && ++nearby >= MAX_SHOTS) return true;
    }
    return false;
  }

  launch(kind, eyes, view, power) {
    if (!PROJECTILES.has(kind) || this.crowded(eyes[0], eyes[2])) return false;
    let ray = view.basis.forward;
    if (view.showAvatar) {
      const hit = traceCells(this.store, view.eye, ray, 70, solid);
      const distance = hit?.distance ?? 70;
      const direction = ray.map((v, i) => view.eye[i] + v * distance - eyes[i]);
      const length = Math.hypot(...direction) || 1;
      ray = direction.map((v) => v / length);
    }
    const speed =
      kind === 'arrow'
        ? 8 + 24 * Math.max(0, Math.min(1, power))
        : kind === 'rocket'
          ? 32
          : (THROW_SPEEDS[power] ?? THROW_SPEEDS[2]);
    this.shots.push({
      kind,
      x: eyes[0],
      y: eyes[1],
      z: eyes[2],
      vx: ray[0] * speed,
      vy: ray[1] * speed,
      vz: ray[2] * speed,
      age: 0,
      resting: false,
    });
    return true;
  }

  place(target) {
    if (!target?.previous || !MATERIALS[target.id]?.solid || this.crowded(target.x, target.z))
      return false;
    const { x, y, z } = target.previous;
    if (!this.store.contains(x, y, z) || fluidInfo(this.store.at(x, y, z))) return false;
    this.shots.push({
      kind: 'dynamite',
      x: x + 0.5 - 0.36 * (x - target.x),
      y: y + 0.4 - 0.37 * (y - target.y),
      z: z + 0.5 - 0.36 * (z - target.z),
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      resting: true,
      fuse: 1.4,
      contact: [target.x - x, target.y - y, target.z - z],
    });
    return true;
  }

  burst(x, y, z, kind) {
    const size = kind === 'frag' ? 30 : 22;
    for (let i = 0; i < size && this.sparks.length < 400; i++) {
      const angle = i * 2.39996,
        rise = 1 - (2 * (i + 0.5)) / size;
      const horizontal = Math.sqrt(1 - rise * rise);
      const speed = 2.2 + Math.random() * 3.1;
      this.sparks.push({
        x,
        y,
        z,
        vx: Math.cos(angle) * horizontal * speed,
        vy: rise * speed + 1.5,
        vz: Math.sin(angle) * horizontal * speed,
        life: 0.45 + Math.random() * 0.48,
        smoke: i % 4 === 0,
        size: 0.11 + Math.random() * 0.22,
      });
    }
  }

  detonate(shot, game, hit) {
    const { x, y, z, kind } = shot;
    this.burst(x, y, z, kind);
    if (kind === 'frag') {
      const radius = 7;
      const p = game.player;
      const dx = p.x - x,
        dy = p.y + 0.8 - y,
        dz = p.z - z;
      const distance = Math.hypot(dx, dy, dz);
      if (distance < radius) {
        const strength = 11 * (1 - distance / radius);
        const scale = strength / Math.max(0.25, distance);
        game.applyBlast({
          x: dx * scale,
          y: Math.max(0, dy) * scale + strength * 0.48,
          z: dz * scale,
          damage: 0,
        });
      }
      game.wildlife?.scatter(x, y, z, radius, 9);
      game.boats?.scatter(x, y, z, radius, 4);
      return;
    }
    const cx = hit?.x ?? Math.floor(x),
      cy = hit?.y ?? Math.floor(y - 0.16),
      cz = hit?.z ?? Math.floor(z);
    if (kind === 'incendiary') {
      if (fluidInfo(this.store.at(Math.floor(x), Math.floor(y), Math.floor(z)))?.kind === 'water')
        return;
      game.fires.ignite(cx, cy, cz, hit?.previous);
      for (const [dx, dy, dz] of [
        [0, 1, 0],
        [0, -1, 0],
        [1, 0, 0],
        [-1, 0, 0],
        [0, 0, 1],
        [0, 0, -1],
      ])
        game.fires.igniteFuel(cx + dx, cy + dy, cz + dz);
      return;
    }
    // Deliberately small, discrete voxel footprints. Regular TNT reaches farther.
    const strength = kind === 'rocket' ? 0.45 : 0.7;
    game.applyBlast(blastImpact(this.store, game.player, cx, cy, cz, 0, strength));
    const radiusSquared = kind === 'rocket' ? 1 : 3;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          if (dx * dx + dy * dy + dz * dz > radiusSquared) continue;
          const bx = cx + dx,
            by = cy + dy,
            bz = cz + dz;
          if (!this.store.contains(bx, by, bz)) continue;
          const id = this.store.at(bx, by, bz);
          if (id === BLOCK.TNT)
            game.charges.primeFromBlast(game, bx, by, bz, Math.hypot(dx, dy, dz));
          else if (id !== BLOCK.AIR && id !== BLOCK.PRIMED_TNT && !fluidInfo(id))
            game.removeAt({ x: bx, y: by, z: bz, id });
        }
  }

  step(dt, game) {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      if (Math.hypot(s.x - game.player.x, s.z - game.player.z) > 180) {
        if (!s.resting) this.shots.splice(i, 1);
        continue;
      }
      s.age += dt;
      if (s.resting) {
        s.fuse -= dt;
        if (s.fuse > 0) continue;
        if (s.kind === 'arrow') {
          this.shots.splice(i, 1);
          continue;
        }
        const cell = { x: Math.floor(s.x), y: Math.floor(s.y), z: Math.floor(s.z) };
        const hit = s.contact
          ? {
              x: cell.x + s.contact[0],
              y: cell.y + s.contact[1],
              z: cell.z + s.contact[2],
              previous: cell,
            }
          : null;
        this.detonate(s, game, hit);
      } else {
        if (s.kind !== 'rocket') s.vy -= 13 * dt;
        const speed = Math.hypot(s.vx, s.vy, s.vz);
        const ray = [s.vx / speed, s.vy / speed, s.vz / speed];
        const hit = traceCells(this.store, [s.x, s.y, s.z], ray, speed * dt, solid);
        if (s.kind === 'arrow') {
          const origin = [s.x, s.y, s.z];
          let closest = hit?.distance ?? speed * dt,
            struck = null;
          for (const animal of game.wildlife?.animals ?? []) {
            const d = animalHitDistance(animal, origin, ray, closest);
            if (d < closest) {
              closest = d;
              struck = animal;
            }
          }
          if (struck) {
            game.wildlife.pester(struck, { x: s.x, z: s.z });
            this.shots.splice(i, 1);
            continue;
          }
        }
        const travel = hit ? Math.max(0, hit.distance - 0.025) : speed * dt;
        s.x += ray[0] * travel;
        s.y += ray[1] * travel;
        s.z += ray[2] * travel;
        if (hit) {
          if (s.kind === 'arrow') {
            s.resting = true;
            s.fuse = 15;
            continue;
          }
          if (s.kind === 'rocket') this.detonate(s, game, hit);
          else {
            // For wall hits a thrown item drops down the face to the ground.
            if (
              hit.previous &&
              hit.previous.y <= hit.y &&
              (Math.abs(s.vx) + Math.abs(s.vz) > 0.02 || s.vy > 0)
            ) {
              s.vx = 0;
              s.vz = 0;
              s.vy = Math.min(0, s.vy);
              continue;
            }
            s.resting = true;
            s.fuse = s.kind === 'dynamite' ? 1.4 : 0.55;
            s.contact = [hit.x - Math.floor(s.x), hit.y - Math.floor(s.y), hit.z - Math.floor(s.z)];
            continue;
          }
        } else if (s.age < (s.kind === 'rocket' ? 6 : 45) && this.store.contains(s.x, s.y, s.z))
          continue;
      }
      this.shots.splice(i, 1);
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const p = this.sparks[i];
      if ((p.life -= dt) <= 0) {
        this.sparks.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy += (p.smoke ? 0.4 : -4) * dt;
    }
  }

  appendMesh(mesh, eye, sunlight) {
    for (const shot of this.shots) drawProjectile(mesh, eye, shot, sunlight);
    for (const p of this.sparks) {
      const w = Math.max(0.01, Math.min(1, p.life * 3) * p.size);
      effectBox(mesh, eye, p.x, p.y, p.z, w, w, w, p.smoke ? SMOKE : SPARK);
    }
  }
}
