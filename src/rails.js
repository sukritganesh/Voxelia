import { savedPaint, spawnPaint } from './vehicle-paint.js';
import { MATERIALS, WORLD_HEIGHT } from './terrain.js';
import { traceCells } from './voxel-ray.js';
import { exactInteger } from './world-coordinates.js';
import { CART_TYPES, RAIL_BLOCKS, isRail, opposite, railPoint, railShape } from './rail-catalog.js';
import { drawMinecart } from './minecart-models.js';

const poweredMax = 13,
  gravityMax = 10,
  manualMax = 4,
  headLimit = Math.PI / 2;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const approach = (value, goal, delta) => value + clamp(goal - value, -delta, delta);
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const bounded = (value, lo, hi) => (Number.isFinite(value) ? clamp(value, lo, hi) : 0);

function solid(store, x, y, z) {
  return !!MATERIALS[store.at(Math.floor(x), Math.floor(y), Math.floor(z))]?.solid;
}

function clear(store, x, y, z, radius, height) {
  for (const dx of [-radius, radius])
    for (const dz of [-radius, radius]) {
      if (store.contains && !store.contains(Math.floor(x + dx), Math.floor(y), Math.floor(z + dz)))
        return false;
      for (let by = Math.floor(y + 0.001); by <= Math.floor(y + height - 0.001); by++)
        if (solid(store, x + dx, by, z + dz)) return false;
    }
  return true;
}

function reachable(store, p, x, y, z) {
  const eye = [p.x, p.y + 1.4, p.z],
    d = [x - eye[0], y - eye[1], z - eye[2]];
  const length = Math.hypot(...d);
  return (
    length < 0.01 ||
    !traceCells(
      store,
      eye,
      d.map((v) => v / length),
      length - 0.01,
      (id) => !!MATERIALS[id]?.solid,
    )
  );
}

function shell(id, type) {
  return {
    id,
    type,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    pitch: 0,
    bank: 0,
    rail: null,
    t: 0.5,
    facing: 1,
    speed: 0,
    vx: 0,
    vy: 0,
    vz: 0,
  };
}

function placeOnRail(cart, shape) {
  const p = railPoint(shape, cart.t),
    sign = cart.facing;
  cart.x = cart.rail.x + p.x;
  cart.y = cart.rail.y + p.y;
  cart.z = cart.rail.z + p.z;
  cart.yaw = Math.atan2(p.tx * sign, -p.tz * sign);
  cart.pitch = Math.asin(((shape.rise[1] - shape.rise[0]) * sign) / shape.length);
}

function detach(cart) {
  const v = cart.speed * cart.facing,
    flat = v * Math.cos(cart.pitch);
  cart.vx = Math.sin(cart.yaw) * flat;
  cart.vz = -Math.cos(cart.yaw) * flat;
  cart.vy = Math.sin(cart.pitch) * v;
  cart.rail = null;
  cart.speed = 0;
  cart.pitch = 0;
}

function overlaps(cart, p) {
  return (
    p.y < cart.y + 0.78 &&
    p.y + 1.7 > cart.y + 0.05 &&
    Math.abs(p.x - cart.x) < 0.68 &&
    Math.abs(p.z - cart.z) < 0.68
  );
}

function railSpeed(cart, id, shape, input, occupied, dt) {
  const mass = CART_TYPES[cart.type].mass + (occupied ? 0.62 : 0);
  const grade = (shape.rise[1] - shape.rise[0]) / shape.length;
  if (id === RAIL_BLOCKS.BRAKE_RAIL)
    return input ? approach(cart.speed, input * 1.85, (dt * 8) / mass) : 0;

  // Gravity cannot add energy above its own speed ceiling. Preserve momentum
  // gained on powered rails when crossing onto a lower-speed section.
  let speed = cart.speed;
  const downhill = -Math.sign(grade);
  if (Math.sign(speed) !== downhill || Math.abs(speed) < gravityMax) {
    const after = speed - grade * 6.3 * dt;
    speed =
      downhill && Math.sign(after) === downhill ? clamp(after, -gravityMax, gravityMax) : after;
  }
  speed = approach(speed, 0, (0.28 + Math.abs(speed) * 0.025) * dt);
  if (input) {
    const cap = input * grade > 0 ? manualMax * (1 - 0.57 * Math.abs(grade)) : manualMax;
    if (speed * input < cap) {
      // Hand propulsion has enough leverage to restart a loaded cart on a grade.
      const effort = 2.8 / mass + Math.max(0, grade * input * 6.3);
      speed += input * Math.min(cap - speed * input, effort * dt);
    }
  }
  if (id === RAIL_BLOCKS.POWERED_RAIL) {
    const direction = input || Math.sign(speed) || cart.facing;
    speed = approach(
      speed,
      direction * poweredMax,
      dt * (4.8 / mass + Math.max(0, grade * direction * 6.3)),
    );
  }
  return clamp(speed, -poweredMax, poweredMax);
}

export class Minecarts {
  constructor(store, saved) {
    this.store = store;
    this.items = [];
    this.dormant = [];
    this.rider = null;
    this.nextId = Number.isSafeInteger(saved?.nextId) && saved.nextId > 0 ? saved.nextId : 1;
    const seen = new Set();
    for (const raw of Array.isArray(saved?.items) ? saved.items : []) {
      if (
        !raw ||
        !Object.hasOwn(CART_TYPES, raw.type) ||
        !Number.isSafeInteger(raw.id) ||
        raw.id < 1 ||
        seen.has(raw.id) ||
        ![raw.x, raw.y, raw.z, raw.yaw].every(Number.isFinite) ||
        raw.y < 0 ||
        raw.y >= (store.height ?? WORLD_HEIGHT)
      )
        continue;
      seen.add(raw.id);
      let dx = 0n,
        dz = 0n;
      if (store.frame && raw.originX !== undefined) {
        try {
          dx = exactInteger(raw.originX) - store.frame.x;
          dz = exactInteger(raw.originZ) - store.frame.z;
        } catch {
          continue;
        }
        if ([dx, dz].some((n) => n < -32768n || n > 32768n)) {
          this.dormant.push(raw);
          continue;
        }
      }
      const cart = shell(raw.id, raw.type);
      cart.paint = savedPaint(raw.type, raw.paint);
      cart.x = raw.x + Number(dx);
      cart.y = raw.y;
      cart.z = raw.z + Number(dz);
      if (
        store.contains &&
        !store.contains(Math.floor(cart.x), Math.floor(cart.y), Math.floor(cart.z))
      )
        continue;
      cart.yaw = angle(raw.yaw);
      cart.facing = raw.facing === -1 ? -1 : 1;
      cart.speed = bounded(raw.speed, -poweredMax, poweredMax);
      cart.vx = bounded(raw.vx, -poweredMax, poweredMax);
      cart.vz = bounded(raw.vz, -poweredMax, poweredMax);
      cart.vy = bounded(raw.vy, -30, poweredMax);
      if (raw.rail && [raw.rail.x, raw.rail.y, raw.rail.z].every(Number.isSafeInteger)) {
        const cell = { x: raw.rail.x + Number(dx), y: raw.rail.y, z: raw.rail.z + Number(dz) };
        if (Math.hypot(cart.x - cell.x, cart.z - cell.z) < 2 && Math.abs(cart.y - cell.y) < 1.01) {
          cart.rail = cell;
          cart.t = bounded(raw.t, 0, 1);
          // The destination edit page may still be loading. The first update
          // checks the live rail and detaches if its supporting track is gone.
          cart.pitch = bounded(raw.pitch, -Math.PI / 2, Math.PI / 2);
        }
      }
      this.items.push(cart);
      if (raw.id === saved?.rider) this.rider = cart;
    }
  }

  snapshot() {
    const f = this.store.frame;
    const items = this.items.map((c) => ({
      ...c,
      rail: c.rail && { ...c.rail },
      ...(f ? { originX: String(f.x), originZ: String(f.z) } : {}),
    }));
    return {
      nextId: this.nextId,
      items: [...this.dormant, ...items],
      rider: this.rider?.id ?? null,
    };
  }

  spawn(type, hit, player) {
    if (
      !Object.hasOwn(CART_TYPES, type) ||
      !hit ||
      ![hit.x, hit.y, hit.z].every(Number.isInteger) ||
      !isRail(this.store.at(hit.x, hit.y, hit.z))
    )
      return null;
    const cart = shell(this.nextId, type);
    cart.rail = { x: hit.x, y: hit.y, z: hit.z };
    const shape = railShape(this.store, hit.x, hit.y, hit.z);
    const middle = railPoint(shape, 0.5),
      yaw = player?.yaw ?? 0;
    cart.facing = Math.sin(yaw) * middle.tx - Math.cos(yaw) * middle.tz >= 0 ? 1 : -1;
    placeOnRail(cart, shape);
    if (
      this.items.some((c) => Math.hypot(c.x - cart.x, c.y - cart.y, c.z - cart.z) < 0.85) ||
      !clear(this.store, cart.x, cart.y + 0.12, cart.z, 0.29, 0.7)
    )
      return null;
    const used = new Set([...this.items, ...this.dormant].map((c) => c.id));
    while (used.has(this.nextId))
      this.nextId = this.nextId === Number.MAX_SAFE_INTEGER ? 1 : this.nextId + 1;
    cart.id = this.nextId;
    cart.paint = spawnPaint(type);
    this.nextId = this.nextId === Number.MAX_SAFE_INTEGER ? 1 : this.nextId + 1;
    this.items.push(cart);
    return cart;
  }

  nearest(player) {
    let nearest = null,
      best = 1.95;
    for (const c of this.items) {
      const dist = Math.hypot(player.x - c.x, player.y - c.y, player.z - c.z);
      if (
        dist < best &&
        clear(this.store, c.x, c.y + 0.5, c.z, 0.23, 1.18) &&
        reachable(this.store, player, c.x, c.y + 0.66, c.z)
      ) {
        nearest = c;
        best = dist;
      }
    }
    return nearest;
  }

  interact(player) {
    if (this.rider) return this.leave(player);
    this.rider = this.nearest(player);
    if (!this.rider) return false;
    player.yaw = this.rider.yaw;
    this.positionRider(player);
    return true;
  }

  leaveForTravel() {
    this.rider = null;
  }

  leave(player) {
    const c = this.rider;
    if (!c) return false;
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const x = c.x + dx * 1.05,
        z = c.z + dz * 1.05;
      let y = Math.floor(c.y) + 1;
      while (y > c.y - 1 && !solid(this.store, x, y - 0.01, z)) y--;
      y = Math.max(0, y);
      if (
        !this.blocksPlayer({ x, y, z }) &&
        clear(this.store, x, y, z, 0.3, 1.78) &&
        reachable(this.store, player, x, y + 1.25, z)
      ) {
        Object.assign(player, { x, y, z });
        this.leaveForTravel();
        return true;
      }
    }
    return false;
  }

  positionRider(player) {
    const c = this.rider;
    if (!c) return;
    this.constrainLook(player);
    Object.assign(player, { x: c.x, y: c.y + (c.type === 'inspection' ? 0.015 : -0.06), z: c.z });
  }

  constrainLook(player) {
    if (this.rider)
      player.yaw =
        this.rider.yaw + clamp(angle(player.yaw - this.rider.yaw), -headLimit, headLimit);
  }

  riderPose(player) {
    if (!this.rider) return null;
    return {
      ...player,
      yaw: this.rider.yaw,
      leftLeg: 1.32,
      rightLeg: 1.32,
      leftArm: 0.64,
      rightArm: 0.64,
      spread: 0.2,
      lean: this.rider.pitch * 0.3,
      nod: -0.22 * (player.pitch ?? 0),
      look: angle(player.yaw - this.rider.yaw),
    };
  }

  hint(player) {
    const c = this.rider ?? this.nearest(player);
    if (!c) return '';
    if (c !== this.rider) return 'G · Ride ' + CART_TYPES[c.type].name;
    const speed = c.rail ? Math.abs(c.speed) : Math.hypot(c.vx, c.vz);
    return (
      CART_TYPES[c.type].name +
      ' · ' +
      Math.round(speed * 3.6) +
      (c.rail ? ' km/h · W/S drive · G leave' : ' km/h · Off rail · G leave to push')
    );
  }

  advance(c, shape, distance) {
    // An arbitrarily small step past a joint belongs to the adjoining cell.
    // Reorient the signed speed AND the seated forward direction at that joint.
    for (let joints = 0; joints < 8; joints++) {
      const next = c.t + distance / shape.length;
      if (next >= 0 && next <= 1) {
        c.t = next;
        placeOnRail(c, shape);
        return;
      }
      const exit = next > 1 ? 1 : 0,
        dir = shape.dirs[exit];
      const remaining = Math.abs(next - exit) * shape.length;
      c.t = exit;
      placeOnRail(c, shape);
      const neighbor = shape.neighbors[dir];
      const other = neighbor && railShape(this.store, neighbor.x, neighbor.y, neighbor.z);
      const entry = other ? other.dirs.indexOf(opposite(dir)) : -1;
      if (entry === -1 || other.neighbors[opposite(dir)]?.y !== c.rail.y) {
        detach(c);
        const edge = railPoint(shape, exit),
          sign = exit ? 1 : -1;
        this.rollOffTrack(c, edge.tx * remaining * sign, edge.tz * remaining * sign);
        return;
      }
      const orientation = entry === exit ? -1 : 1;
      c.rail = neighbor;
      c.t = entry;
      c.speed *= orientation;
      c.facing *= orientation;
      distance = remaining * (entry === 0 ? 1 : -1);
      shape = other;
    }
  }

  advanceClear(c, shape, distance) {
    const old = { ...c };
    this.advance(c, shape, distance);
    const head = c === this.rider ? 1.52 : 0.75;
    // On a grade the front wheels enter the upper cell before the axle center.
    // Test from the axle center to allow the intended ramp past its foundation.
    if (
      clear(this.store, c.x, c.y + 0.14, c.z, 0, head) &&
      !this.items.some(
        (other) =>
          other !== c &&
          Math.hypot(other.x - c.x, other.y - c.y, other.z - c.z) < 0.78 &&
          Math.hypot(other.x - c.x, other.z - c.z) < Math.hypot(other.x - old.x, other.z - old.z),
      )
    )
      return true;
    Object.assign(c, old, { speed: 0, vx: 0, vz: 0 });
    return false;
  }

  rollOffTrack(c, dx, dz) {
    const x = c.x + dx,
      z = c.z + dz;
    if (!clear(this.store, x, c.y + 0.02, z, 0.34, c === this.rider ? 1.6 : 0.73)) {
      c.vx = c.vz = 0;
      return false;
    }
    c.x = x;
    c.z = z;
    return true;
  }

  findTrack(c) {
    const x = Math.floor(c.x),
      z = Math.floor(c.z);
    for (const y of [Math.floor(c.y), Math.floor(c.y) - 1]) {
      if (!isRail(this.store.at(x, y, z))) continue;
      const shape = railShape(this.store, x, y, z);
      // Snap only in the interior so a cart can roll clear of a dangling end.
      let nearest = null,
        best = 0.22;
      for (let i = 1; i < 10; i++) {
        const t = i / 10,
          p = railPoint(shape, t);
        const distance = Math.hypot(c.x - (x + p.x), c.z - (z + p.z), c.y - (y + p.y));
        if (
          distance < best &&
          Math.abs(c.x - (x + 0.5)) < 0.46 &&
          Math.abs(c.z - (z + 0.5)) < 0.46
        ) {
          nearest = { t, p };
          best = distance;
        }
      }
      if (!nearest) continue;
      const { p, t } = nearest;
      c.speed = c.vx * p.tx + c.vz * p.tz;
      c.facing = Math.sin(c.yaw) * p.tx - Math.cos(c.yaw) * p.tz >= 0 ? 1 : -1;
      c.rail = { x, y, z };
      c.t = t;
      c.vx = c.vy = c.vz = 0;
      placeOnRail(c, shape);
      return;
    }
  }

  offTrack(c, dt) {
    const horizontal = Math.hypot(c.vx, c.vz);
    if (horizontal > 0) {
      this.rollOffTrack(c, c.vx * dt, c.vz * dt);
      const decay = Math.max(0, 1 - ((4.8 + horizontal * 1.1) * dt) / horizontal);
      c.vx *= decay;
      c.vz *= decay;
    }
    c.vy = Math.max(-25, c.vy - 14 * dt);
    const y = c.y + c.vy * dt;
    if (y <= 0 || (c.vy < 0 && solid(this.store, c.x, y, c.z))) {
      c.y = y <= 0 ? 0 : Math.floor(y) + 1;
      c.vy = 0;
    } else if (c.vy > 0 && !clear(this.store, c.x, y, c.z, 0.25, 0.76)) c.vy = 0;
    else c.y = y;
    this.findTrack(c);
  }

  update(dt, player, keys) {
    const drive = Number(!!keys?.has('KeyW')) - Number(!!keys?.has('KeyS'));
    const oldYaw = this.rider?.yaw;
    for (const c of this.items) {
      if (c !== this.rider && Math.hypot(c.x - player.x, c.z - player.z) > 120) continue;
      // A substep is shorter than a rail even at the powered speed limit.
      for (let left = Math.min(dt, 0.25); left > 1e-8; ) {
        const step = Math.min(left, 1 / 45);
        left -= step;
        if (c.rail) {
          const { x, y, z } = c.rail,
            id = this.store.at(x, y, z);
          if (isRail(id)) {
            const shape = railShape(this.store, x, y, z);
            const loaded = c === this.rider;
            c.speed = railSpeed(c, id, shape, loaded ? drive * c.facing : 0, loaded, step);
            this.advanceClear(c, shape, c.speed * step);
            continue;
          }
          detach(c);
        }
        this.offTrack(c, step);
      }
    }
    if (this.rider) {
      player.yaw += angle(this.rider.yaw - oldYaw);
      this.positionRider(player);
    }
    return !!this.rider;
  }

  blocksPlayer(player) {
    return this.items.some((c) => c !== this.rider && overlaps(c, player));
  }

  pushPlayerStep(player, axis, amount) {
    if (axis === 'y' || !amount) return;
    for (const c of this.items) {
      if (c === this.rider || !overlaps(c, player)) continue;
      if (c.rail) {
        const { x, y, z } = c.rail,
          shape = railShape(this.store, x, y, z);
        const p = railPoint(shape, c.t),
          distance = amount * (axis === 'x' ? p.tx : p.tz);
        if (Math.abs(distance) < 0.001) continue;
        const moved = this.advanceClear(c, shape, distance);
        if (moved && c.rail && this.store.at(x, y, z) !== RAIL_BLOCKS.BRAKE_RAIL)
          c.speed = clamp(c.speed + distance * 3.5, -manualMax, manualMax);
      } else {
        const dx = axis === 'x' ? amount : 0,
          dz = axis === 'z' ? amount : 0;
        if (this.rollOffTrack(c, dx, dz)) {
          c.vx = clamp(c.vx + dx * 2, -2.4, 2.4);
          c.vz = clamp(c.vz + dz * 2, -2.4, 2.4);
          this.findTrack(c);
        }
      }
    }
  }

  appendMesh(mesh, eye, sunlight) {
    for (const c of this.items)
      if (Math.hypot(c.x - eye[0], c.y - eye[1], c.z - eye[2]) < 140)
        drawMinecart(mesh, c, eye, sunlight);
  }
}
