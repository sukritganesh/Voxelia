import { savedPaint, spawnPaint } from './vehicle-paint.js';
import { crashEffects, updateCrashEffects, drawCrashEffects } from './aircraft-effects.js';
import { AircraftPayloads } from './aircraft-payloads.js';
import { MATERIALS } from './terrain.js';
import { fluidInfo } from './fluid-catalog.js';
import { overlapsPanel } from './airfield-materials.js';
import { traceCells } from './voxel-ray.js';
import {
  AIRCRAFT_TYPES,
  aircraftAxes,
  drawAircraft,
  wingSection,
  worldPoint,
} from './aircraft-models.js';
export { AIRCRAFT_TYPES };
const TAU = 2 * Math.PI,
  G = 9.81;
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
const approach = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));
const axis = (keys, plus, minus) => Number(keys.has(plus)) - Number(keys.has(minus));
const still = new Set();
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const exists = (type) => Object.hasOwn(AIRCRAFT_TYPES, type);

function makeAircraft(type, x, y, z, yaw, id) {
  return {
    type,
    id,
    x,
    y,
    z,
    yaw,
    pitch: 0,
    bank: 0,
    speed: 0,
    path: 0,
    throttle: 0,
    engine: 0,
    prop: 0,
    stickRoll: 0,
    stickPitch: 0,
    rudder: 0,
    mouseRoll: 0,
    mousePitch: 0,
    grounded: true,
    stall: false,
  };
}

function seat(a) {
  const d = AIRCRAFT_TYPES[a.type];
  return worldPoint(a, aircraftAxes(a), [0, d.eye, d.seatZ]);
}

// Sweep body, wing leading/trailing edges, and fixed gear in sub-voxel intervals.
// Landing is possible only on the wheels. A wingtip strike at the same descent
// speed is a crash. Gear contacts use the actual top face of thin apron plates.

function makeSensors(type) {
  const d = AIRCRAFT_TYPES[type],
    nose = -d.length * 0.43,
    tail = d.length * 0.57;
  const body = [];
  const wing = (height, width, z) => {
    for (let i = 0, n = Math.ceil(width / 0.72); i <= n; i++) {
      const x = width * (i / n - 0.5),
        chord = Math.abs(x) > width * 0.44 ? 0.56 : 0.82;
      body.push([x, height, z - chord], [x, height, z], [x, height, z + chord]);
    }
  };
  if (d.payload) {
    for (const side of [-1, 1]) {
      const n = Math.ceil(d.span / 1.3);
      for (let i = 0; i <= n; i++) {
        const t = i / n,
          { z, chord } = wingSection(d, t),
          x = (side * t * d.span) / 2;
        for (let k = 0, count = Math.ceil(chord / 0.7); k <= count; k++)
          body.push([x, d.wing, z + chord * (k / count - 0.5)]);
      }
      if (type === 'fortress') {
        for (const f of [0.28, 0.61]) body.push([side * d.span * 0.5 * f, -0.5, -2.35 + f]);
      }
      if (type === 'jet') body.push([side * 1.32, 2.05, tail - 1.9]);
    }
    body.push([0, d.eye + 0.31, d.seatZ], [0, type === 'fortress' ? 2.8 : 1.46, tail - 1.25]);
  } else wing(d.wing, d.span, type === 'biplane' ? -0.92 : -0.52);
  if (type === 'biplane') wing(-0.45, d.span * 0.93, -0.45);
  wing(
    0.22,
    d.payload ? d.span * (type === 'jet' ? 0.58 : 0.37) : 3.85,
    tail - (d.payload ? 1.3 : 0.86),
  );
  for (let z = nose; z < tail; z += 0.65) {
    const w =
      (type === 'fortress' ? 0.98 : type === 'jet' ? 0.85 : 0.45) *
      (z < 1.55 ? 1 : (tail - z) / (tail - 1.55));
    body.push([-w, -0.32, z], [w, -0.32, z], [0, 0.36, z]);
  }
  body.push([0, 1.13, tail - 0.4], [0, 0, nose - 0.4]);
  return {
    body,
    wheels: [
      [-(d.track ?? 1.22), -d.gear, d.mainZ],
      [d.track ?? 1.22, -d.gear, d.mainZ],
      [0, -d.gear + (d.tailwheel ? 0.56 : 0), d.tailwheel ? tail - 0.62 : nose + 0.67],
    ],
  };
}
const sensors = Object.fromEntries(
  Object.keys(AIRCRAFT_TYPES).map((type) => [type, makeSensors(type)]),
);

function hit(store, x, y, z) {
  if (y < 0 || y >= store.height || (store.frame && !store.frame.contains(x, z))) return true;
  const cx = Math.floor(x),
    cy = Math.floor(y),
    cz = Math.floor(z);
  const id = store.at(cx, cy, cz),
    fluid = fluidInfo(id);
  return fluid
    ? y - cy < fluid.height
    : MATERIALS[id]?.solid &&
        overlapsPanel(MATERIALS[id], x - cx, z - cz, 0.025, y - cy - 0.025, y - cy + 0.025);
}

function wheelContact(store, point) {
  const [x, y, z] = point,
    cx = Math.floor(x),
    cz = Math.floor(z);
  for (const sample of [y + 0.08, y - 0.08]) {
    const cy = Math.floor(sample),
      id = store.at(cx, cy, cz),
      fluid = fluidInfo(id),
      mat = MATERIALS[id];
    if (fluid && y <= cy + fluid.height + 0.005)
      return {
        liquid: true,
      };
    if (!mat?.solid || !overlapsPanel(mat, x - cx, z - cz, 0.06, y - cy - 0.08, y - cy + 0.08))
      continue;
    const top = cy + (mat.thinAxis === 1 ? 0.125 : 1);
    if (y <= top + 0.08)
      return {
        offset: top - y,
      };
  }
  return null;
}

function bodyHits(store, a, axes) {
  for (const p of sensors[a.type].body) if (hit(store, ...worldPoint(a, axes, p))) return true;
  return false;
}

function clearPerson(store, x, y, z) {
  for (const dx of [-0.29, 0.29])
    for (const dz of [-0.29, 0.29])
      for (const dy of [0.01, 0.85, 1.75]) if (hit(store, x + dx, y + dy, z + dz)) return false;
  return true;
}

function aerodynamics(a, dt, keys) {
  const d = AIRCRAFT_TYPES[a.type];
  a.throttle = clamp(a.throttle + axis(keys, 'KeyW', 'KeyS') * dt * 0.52, 0, 1);
  a.stickPitch = approach(
    a.stickPitch,
    clamp(axis(keys, 'ArrowDown', 'ArrowUp') + a.mousePitch, -1, 1),
    6,
    dt,
  );
  a.stickRoll = approach(
    a.stickRoll,
    clamp(axis(keys, 'KeyD', 'KeyA') + a.mouseRoll, -1, 1),
    6,
    dt,
  );
  a.rudder = approach(a.rudder, axis(keys, 'ArrowRight', 'ArrowLeft'), 7, dt);
  a.mouseRoll *= Math.exp(-2.25 * dt);
  a.mousePitch *= Math.exp(-2.25 * dt);
  a.engine = d.spool ? approach(a.engine, a.throttle, d.spool, dt) : a.throttle;
  a.prop = (a.prop + dt * (7 + a.engine * 72)) % TAU;
  const effectiveness = clamp(a.speed / d.stall, 0.18, 1.28);
  if (a.grounded) {
    const brake = keys.has('Space') ? 6.3 : 0;
    a.speed = Math.max(
      0,
      a.speed +
        dt * (d.power * a.engine - 0.25 - brake - d.power * 0.8 * (a.speed / d.cruise) ** 2),
    );
    a.yaw += (a.rudder + 0.55 * a.stickRoll) * clamp(a.speed * 0.14, 0, 0.72) * dt;
    const trim = d.tailwheel ? 0.1 * (1 - clamp(a.speed / d.stall, 0, 1)) : 0;
    const rotation = clamp((a.speed / d.stall - 0.7) * 2.6, 0, 1);
    a.pitch = approach(a.pitch, trim + 0.21 * Math.max(0, a.stickPitch) * rotation, 4, dt);
    a.bank = approach(a.bank, 0, 7, dt);
    a.path = 0;
    // Rotation sets the incidence; lift still has to overcome aircraft weight.
    if (!brake && a.stickPitch > 0.16 && a.speed > d.stall * 1.02 && a.pitch > 0.075) {
      a.grounded = false;
      a.path = Math.min(a.pitch * 0.72, 0.13);
      a.y += 0.09;
    }
    a.stall = false;
  } else {
    const alpha = a.pitch - a.path;
    // Cambered wings make lift at zero geometric incidence. Beyond the critical
    // angle, lift rolls off and the nose drops until the airflow reattaches.
    const ratio = a.speed / d.stall;
    const cl =
      clamp((alpha + 0.052) / 0.29, -0.78, 1) *
      clamp(1 - Math.max(0, alpha - 0.245) * 2.5, 0.34, 1);
    const lift = G * ratio * ratio * cl;
    a.stall = alpha > 0.255 || (ratio < 0.92 && a.path < 0.01);
    const drag =
      d.power * (0.79 * (a.speed / d.cruise) ** 2 + 0.18 * cl * cl * ratio * ratio) +
      (a.stall ? 0.9 : 0);
    a.speed = clamp(
      a.speed + (d.power * a.engine - drag - G * Math.sin(a.path)) * dt,
      4,
      1.62 * d.cruise,
    );
    a.bank = clamp(
      a.bank +
        (d.rollRate * a.stickRoll * effectiveness - 0.31 * a.bank * (1 - Math.abs(a.stickRoll))) *
          dt,
      -1.4,
      1.4,
    );
    const neutralPitch = clamp(0.29 / Math.max(0.8, ratio * ratio) - 0.052, -0.025, 0.14);
    a.pitch = clamp(
      a.pitch +
        (d.pitchRate * a.stickPitch * effectiveness +
          (neutralPitch - a.pitch) * 0.35 -
          (a.stall ? 0.34 : 0)) *
          dt,
      -1.17,
      1.17,
    );
    a.path = clamp(
      a.path + ((lift * Math.cos(a.bank) - G * Math.cos(a.path)) / Math.max(11, a.speed)) * dt,
      -1.31,
      1.18,
    );
    a.yaw +=
      ((lift * Math.sin(a.bank)) / Math.max(12, a.speed * Math.cos(a.path)) +
        0.21 * a.rudder * effectiveness) *
      dt;
  }
  a.yaw %= TAU;
}

function advance(store, a, dt, keys, wind) {
  const old = [a.x, a.y, a.z];
  const wasGrounded = a.grounded;
  aerodynamics(a, dt, keys);
  const axes = aircraftAxes(a),
    track = a.speed * Math.cos(a.path) * dt;
  a.x += Math.sin(a.yaw) * track;
  a.y += a.speed * Math.sin(a.path) * dt;
  a.z -= Math.cos(a.yaw) * track;
  if (!a.grounded && wind?.enabled) {
    a.x += wind.x * dt;
    a.z += wind.z * dt;
  }
  let floor = -Infinity,
    liquid = false;
  for (const p of sensors[a.type].wheels) {
    const point = worldPoint(a, axes, p);
    if (
      point[1] < 0 ||
      point[1] >= store.height ||
      (store.frame && !store.frame.contains(point[0], point[2]))
    )
      return old;
    const contact = wheelContact(store, point);
    if (contact?.liquid) liquid = true;
    else if (contact) floor = Math.max(floor, contact.offset);
  }
  if (liquid || bodyHits(store, a, axes)) return old;
  if (floor !== -Infinity) {
    if (
      floor > 0.56 ||
      (!a.grounded &&
        (!wasGrounded || a.path < 0) &&
        (a.speed * Math.sin(a.path) < -3.8 ||
          Math.abs(a.bank) > 0.18 ||
          a.pitch < -0.105 ||
          a.pitch > 0.3))
    )
      return old;
    if (a.grounded || a.path <= 0) {
      a.y += floor;
      a.grounded = true;
      a.path = 0;
      a.stall = false;
    }
  } else if (a.grounded) {
    // Roll off a ledge or lose the runway under a resting wheel.
    a.grounded = false;
    a.path = 0;
  }
  // The world's ceiling smoothly arrests a climb before the cockpit leaves it.
  if (a.y > store.height - 3) {
    a.y = store.height - 3;
    a.pitch = Math.min(a.pitch, 0);
    a.path = Math.min(a.path, 0);
  }
  return null;
}
const fields = [
  'type',
  'paint',
  'id',
  'x',
  'y',
  'z',
  'yaw',
  'pitch',
  'bank',
  'speed',
  'path',
  'throttle',
  'engine',
  'prop',
  'grounded',
];

function pack(a, frame) {
  return {
    ...Object.fromEntries(fields.map((key) => [key, a[key]])),
    originX: String(frame?.x ?? 0),
    originZ: String(frame?.z ?? 0),
  };
}

function unpack(record, store) {
  if (
    !record ||
    !exists(record.type) ||
    !Number.isSafeInteger(record.id) ||
    record.id < 1 ||
    !['x', 'y', 'z', 'yaw'].every((key) => finite(record[key]))
  )
    return null;
  let dx, dz;
  try {
    dx = BigInt(record.originX ?? 0) - (store.frame?.x ?? 0n);
    dz = BigInt(record.originZ ?? 0) - (store.frame?.z ?? 0n);
  } catch {
    return null;
  }
  if (dx > 65536n || dx < -65536n || dz > 65536n || dz < -65536n)
    return {
      dormant: true,
    };
  const x = record.x + Number(dx),
    z = record.z + Number(dz);
  if (Math.abs(x) > 32768 || Math.abs(z) > 32768)
    return {
      dormant: true,
    };
  if (record.y < 0 || record.y >= store.height || (store.frame && !store.frame.contains(x, z)))
    return null;
  const a = makeAircraft(record.type, x, record.y, z, record.yaw, record.id);
  a.paint = savedPaint(a.type, record.paint);
  const bounds = {
    pitch: 1.17,
    bank: 1.4,
    speed: 1.62 * AIRCRAFT_TYPES[a.type].cruise,
    path: 1.31,
    throttle: 1,
    engine: 1,
    prop: TAU,
  };
  for (const [key, max] of Object.entries(bounds))
    if (finite(record[key]))
      a[key] = clamp(
        record[key],
        ['speed', 'throttle', 'engine', 'prop'].includes(key) ? 0 : -max,
        max,
      );
  if (!finite(record.engine)) a.engine = a.throttle;
  a.grounded = record.grounded !== false;
  return a;
}

export class AircraftFleet {
  constructor(store, saved) {
    this.store = store;
    this.planes = [];
    this.dormant = [];
    this.effects = [];
    this.payloads = new AircraftPayloads(store, saved?.payloads);
    this.pilot = null;
    this.nextId = 1;
    const seen = new Set();
    for (const record of Array.isArray(saved?.planes) ? saved.planes : []) {
      const a = unpack(record, store);
      if (!a || seen.has(record.id)) continue;
      seen.add(record.id);
      this.nextId = Math.max(this.nextId, record.id + 1);
      if (a.dormant) this.dormant.push(record);
      else {
        this.planes.push(a);
        if (saved.pilot === a.id) this.pilot = a;
      }
    }
  }

  spawn(type, cell, player) {
    if (!exists(type) || !cell || ![cell.x, cell.y, cell.z].every(Number.isInteger)) return null;
    const d = AIRCRAFT_TYPES[type],
      x = cell.x + 0.5,
      z = cell.z + 0.5;
    // In Voxelia the painted runway can be either full cubes or low deck plates.
    const floor = MATERIALS[this.store.at(cell.x, cell.y - 1, cell.z)];
    if (!floor?.solid) return null;
    const y = cell.y - (floor.thinAxis === 1 ? 0.875 : 0) + d.gear;
    if (
      this.planes.some(
        (b) =>
          Math.abs(b.y - y) < 3.5 &&
          Math.hypot(b.x - x, b.z - z) < (d.span + AIRCRAFT_TYPES[b.type].span) * 0.41,
      )
    )
      return null;
    const a = makeAircraft(type, x, y, z, player.yaw, this.nextId),
      axes = aircraftAxes(a);
    if (bodyHits(this.store, a, axes)) return null;
    for (const wheel of sensors[type].wheels.slice(0, 2)) {
      const contact = wheelContact(this.store, worldPoint(a, axes, wheel));
      if (!contact || contact.liquid || Math.abs(contact.offset) > 0.12) return null;
    }
    a.paint = spawnPaint(type);
    this.nextId++;
    this.planes.push(a);
    return a;
  }

  nearest(player) {
    const eye = [player.x, player.y + 1.59, player.z];
    let nearest = null,
      best = 5.0;
    for (const a of this.planes) {
      if (Math.abs(a.x - player.x) > 5 || Math.abs(a.z - player.z) > 5) continue;
      const target = seat(a),
        offset = target.map((v, i) => v - eye[i]),
        dist = Math.hypot(...offset);
      if (
        dist >= best ||
        (dist > 0.05 &&
          traceCells(
            this.store,
            eye,
            offset.map((v) => v / dist),
            dist - 0.05,
            (id) => MATERIALS[id].solid,
          ))
      )
        continue;
      nearest = a;
      best = dist;
    }
    return nearest;
  }

  hint(player) {
    const a = this.nearest(player);
    return a ? `G · Pilot ${AIRCRAFT_TYPES[a.type].name}` : '';
  }

  leaveForTravel() {
    this.pilot = null;
  }

  movePilot(player) {
    const a = this.pilot,
      [x, y, z] = seat(a);
    Object.assign(player, {
      x,
      y: y - 1.59,
      z,
      yaw: a.yaw,
      pitch: a.pitch,
      flying: false,
    });
  }

  interact(player) {
    if (this.pilot) {
      const a = this.pilot,
        axes = aircraftAxes(a),
        d = AIRCRAFT_TYPES[a.type];
      for (const side of [1, -1])
        for (const height of [0, 0.5, 1, 2]) {
          const [x, y, z] = worldPoint(a, axes, [1.55 * side, -d.gear + height + 0.02, d.seatZ]);
          if (!clearPerson(this.store, x, y, z)) continue;
          Object.assign(player, {
            x,
            y,
            z,
            pitch: 0,
            flying: false,
          });
          this.pilot = null;
          if (a.grounded) a.throttle = 0;
          return true;
        }
      return false;
    }
    const a = this.nearest(player);
    if (!a) return false;
    this.pilot = a;
    this.movePilot(player);
    return true;
  }

  look(dx, dy) {
    const a = this.pilot;
    if (!a) return;
    a.mousePitch = clamp(a.mousePitch + (dy || 0) * 0.008, -1, 1);
    a.mouseRoll = clamp(a.mouseRoll + (dx || 0) * 0.009, -1, 1);
  }

  snapshot() {
    return {
      pilot: this.pilot?.id ?? null,
      payloads: this.payloads.snapshot(),
      planes: [...this.dormant, ...this.planes.map((a) => pack(a, this.store.frame))],
    };
  }

  rebaseEffects(dx, dz, previous) {
    this.effects = previous.effects;
    for (const e of this.effects) {
      e.x -= dx;
      e.z -= dz;
    }
  }

  impact(a, old, player) {
    crashEffects(this.effects, a);
    if (a !== this.pilot) return null;
    this.pilot = null;
    const [x, y, z] = old,
      ceiling = this.store.height - 1.8;
    // Try above the last clear cockpit, then either side in a low-ceiling crash.
    const offsets = [
      [0, 0],
      [1.6, 0],
      [-1.6, 0],
      [0, 1.6],
      [0, -1.6],
    ];
    let escaped = false;
    for (const dy of [0.75, 1.75, 2.75, -0.4]) {
      for (const [dx, dz] of offsets) {
        const py = clamp(y + dy, 0.02, ceiling);
        if (!clearPerson(this.store, x + dx, py, z + dz)) continue;
        Object.assign(player, {
          x: x + dx,
          y: py,
          z: z + dz,
          pitch: -0.08,
          flying: false,
        });
        escaped = true;
        break;
      }
      if (escaped) break;
    }
    if (!escaped)
      Object.assign(player, {
        x,
        y: clamp(y, 0.02, ceiling),
        z,
        flying: false,
      });
    return {
      ejected: true,
      velocity: {
        x: Math.sin(a.yaw) * Math.min(a.speed * 0.32, 9),
        y: 2.8,
        z: -Math.cos(a.yaw) * Math.min(a.speed * 0.32, 9),
      },
    };
  }

  fire(button) {
    return this.payloads.fire(this.pilot, button);
  }

  update(dt, player, keys = still, wind, game) {
    let event = null;
    for (let i = this.planes.length - 1; i >= 0; i--) {
      const a = this.planes[i],
        occupied = a === this.pilot;
      if (
        !occupied &&
        ((a.grounded && a.speed === 0 && a.throttle === 0) ||
          Math.hypot(a.x - player.x, a.z - player.z) > 240)
      )
        continue;
      // Keep the collision sweep below half a cell even at dive speed.
      let remaining = Math.min(0.15, dt);
      while (remaining > 1e-7) {
        const step = Math.min(remaining, 0.014, 0.45 / Math.max(1, a.speed));
        const crash = advance(this.store, a, step, occupied ? keys : still, wind);
        if (crash) {
          const outcome = this.impact(a, crash, player);
          if (outcome) event = outcome;
          this.planes.splice(i, 1);
          break;
        }
        remaining -= step;
      }
    }
    if (this.pilot) this.movePilot(player);
    updateCrashEffects(this.effects, dt);
    this.payloads.update(dt, game);
    return event;
  }

  view(thirdPerson) {
    const a = this.pilot;
    if (!a) return null;
    const axes = aircraftAxes(a),
      d = AIRCRAFT_TYPES[a.type];
    const eye = seat(a),
      basis = {
        right: axes[0],
        up: axes[1],
        forward: axes[2].map((v) => -v),
      };
    this.drawPilot = thirdPerson;
    if (!thirdPerson)
      return {
        eye,
        basis,
        showAvatar: false,
      };
    // A wider chase view keeps the entire wingspan and the runway visible.
    const chase = worldPoint(a, axes, [1.2, 4.65, d.length * 1.38]),
      offset = chase.map((v, i) => v - eye[i]);
    const distance = Math.hypot(...offset),
      ray = offset.map((v) => v / distance);
    const obstruction = traceCells(this.store, eye, ray, distance, (id) => MATERIALS[id].solid);
    const length = obstruction ? Math.max(0, obstruction.distance - 0.26) : distance;
    if (length < 1.8) {
      this.drawPilot = false;
      return {
        eye,
        basis,
        showAvatar: false,
      };
    }
    const from = eye.map((v, i) => v + ray[i] * length);
    const focus = worldPoint(a, axes, [0, 0.1, -1.8]),
      direction = focus.map((v, i) => v - from[i]);
    const forward = direction.map((v) => v / Math.hypot(...direction));
    const [fx, fy, fz] = forward,
      [ux, uy, uz] = axes[1];
    const cross = [fy * uz - fz * uy, fz * ux - fx * uz, fx * uy - fy * ux];
    const right = cross.map((v) => v / Math.hypot(...cross)),
      [rx, ry, rz] = right;
    return {
      eye: from,
      basis: {
        right,
        forward,
        up: [ry * fz - rz * fy, rz * fx - rx * fz, rx * fy - ry * fx],
      },
      showAvatar: false,
    };
  }

  appendMesh(mesh, eye, sun = [-0.48, 0.57, -0.66]) {
    for (const a of this.planes)
      if (Math.hypot(a.x - eye[0], a.y - eye[1], a.z - eye[2]) < 280)
        drawAircraft(mesh, a, eye, sun, a === this.pilot && this.drawPilot);
    drawCrashEffects(this.effects, mesh, eye, sun);
    this.payloads.appendMesh(mesh, eye, sun);
  }
}
