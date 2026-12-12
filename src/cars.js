import { BLOCK, MATERIALS, WORLD_HEIGHT } from './terrain.js';
import { exactInteger } from './world-coordinates.js';
import { fluidInfo } from './fluid-catalog.js';
import { traceCells } from './voxel-ray.js';
import { viewBasis } from './camera.js';
import { aircraftAxes, worldPoint } from './aircraft-models.js';
import { CAR_TYPES } from './car-types.js';
import { spawnPaint, savedPaint } from './vehicle-paint.js';
import { driverOffset, drawCar } from './car-models.js';
import { ANIMALS } from './animal-traits.js';
import { architectureCollisionBoxes } from './architecture-shapes.js';
import { cellOverlapsBody } from './step-collision.js';

const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
const approach = (value, goal, delta) => value + clamp(goal - value, -delta, delta);
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
const road = new Set([
  BLOCK.ASPHALT,
  BLOCK.WHITE_PAINT,
  BLOCK.YELLOW_PAINT,
  BLOCK.CONCRETE,
  BLOCK.PLANKS,
]);
const gradeSurface = new Set([
  ...road,
  BLOCK.GRAVEL,
  BLOCK.GRASS,
  BLOCK.DIRT,
  BLOCK.SAND,
  BLOCK.STONE,
  BLOCK.SNOW,
  BLOCK.MEADOW_TURF,
  BLOCK.PINE_DUFF,
]);
const solid = (id) => !!MATERIALS[id]?.solid;

function vehicle(id, type, x, y, z, yaw, paint) {
  return {
    id,
    type,
    x,
    y,
    z,
    yaw: wrap(yaw),
    paint,
    pitch: 0,
    bank: 0,
    speed: 0,
    steer: 0,
    wheelAngle: 0,
    grip: 1,
    reverseDelay: 0,
  };
}

function localPoint(car, x, z) {
  const dx = x - car.x,
    dz = z - car.z,
    c = Math.cos(car.yaw),
    s = Math.sin(car.yaw);
  return [c * dx + s * dz, -s * dx + c * dz];
}

function pointAt(x, z, c, s, side, longitudinal) {
  return [x + c * side - s * longitudinal, z + s * side + c * longitudinal];
}

function within(store, x, y, z) {
  return !store.contains || store.contains(Math.floor(x), Math.floor(y), Math.floor(z));
}

function ground(store, x, z, expected, rise, drop) {
  const bx = Math.floor(x),
    bz = Math.floor(z);
  if (!within(store, bx, expected, bz)) return null;
  for (
    let y = Math.min((store.height ?? WORLD_HEIGHT) - 1, Math.floor(expected + rise - 0.001));
    y >= 0 && y + 1 >= expected - drop - 0.001;
    y--
  ) {
    const id = store.at(bx, y, bz);
    if (fluidInfo(id)) return null;
    if (!solid(id)) continue;
    const m = MATERIALS[id];
    if (m.architecture) {
      let top = -Infinity;
      for (const { lo, hi } of architectureCollisionBoxes(id)) {
        if (x - bx >= lo[0] && x - bx < hi[0] && z - bz >= lo[2] && z - bz < hi[2])
          top = Math.max(top, y + hi[1]);
      }
      if (top === -Infinity) continue;
      if (m.architecture === 'door' || m.open || top > expected + rise || top < expected - drop)
        return null;
      return { top, id: m.surface };
    }
    if (y + 1 > expected + 0.65 && !gradeSurface.has(id)) return null;
    return { top: y + 1, id };
  }
  return null;
}

// Sample the four tire contact patches, then intersect the rotated body footprint
// with full voxel columns. A wall between the wheels still stops the bumper.
function inspect(store, car, x, z, yaw) {
  const t = CAR_TYPES[car.type],
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  const track = t.width * 0.39,
    axle = t.wheelbase * 0.5;
  const heights = [];
  let paved = 0;
  for (const longitudinal of [-axle, axle]) {
    for (const side of [-track, track]) {
      const [wx, wz] = pointAt(x, z, c, s, side, longitudinal);
      const expected = car.y - longitudinal * Math.tan(car.pitch) - side * Math.tan(car.bank);
      const contact = ground(store, wx, wz, expected, 1.13, 1.18);
      if (!contact) return null;
      heights.push(contact.top);
      if (road.has(contact.id)) paved++;
    }
  }
  const min = Math.min(...heights),
    max = Math.max(...heights);
  if (max - min > 1) return null;
  const y = heights.reduce((a, b) => a + b) / 4;
  const pitch = Math.atan2((heights[0] + heights[1] - heights[2] - heights[3]) * 0.5, t.wheelbase);
  const bank = Math.atan2((heights[0] + heights[2] - heights[1] - heights[3]) * 0.5, track * 2);
  const hw = t.width / 2,
    hl = t.length / 2;
  const rx = Math.abs(c) * hw + Math.abs(s) * hl,
    rz = Math.abs(s) * hw + Math.abs(c) * hl;
  const projectedCell = (Math.abs(c) + Math.abs(s)) * 0.5;
  for (let bx = Math.floor(x - rx); bx <= Math.floor(x + rx); bx++) {
    for (let bz = Math.floor(z - rz); bz <= Math.floor(z + rz); bz++) {
      const dx = bx + 0.5 - x,
        dz = bz + 0.5 - z;
      const side = c * dx + s * dz,
        longitudinal = -s * dx + c * dz;
      if (Math.abs(side) >= hw + projectedCell || Math.abs(longitudinal) >= hl + projectedCell)
        continue;
      if (!within(store, bx, y, bz)) return null;
      const plane = y - longitudinal * Math.tan(pitch) - side * Math.tan(bank);
      const top = Math.floor(plane + t.height - 0.015);
      if (top >= (store.height ?? WORLD_HEIGHT)) return null;
      for (let by = Math.max(0, Math.floor(plane + 0.3)); by <= top; by++) {
        const id = store.at(bx, by, bz);
        if (fluidInfo(id)) return null;
        if (!solid(id)) continue;
        const m = MATERIALS[id];
        if (m.architecture) {
          const grade = m.architecture === 'stairs' || (m.architecture === 'trapdoor' && !m.open);
          // Intersect each horizontal panel or tread against the oriented body.
          // The wheels can straddle an isolated road riser just as on a voxel grade.
          const blocked = architectureCollisionBoxes(id).some(({ lo, hi }) => {
            const sx = (hi[0] - lo[0]) / 2,
              sz = (hi[2] - lo[2]) / 2;
            const vx = bx + lo[0] + sx - x,
              vz = bz + lo[2] + sz - z;
            if (
              Math.abs(vx) >= rx + sx ||
              Math.abs(vz) >= rz + sz ||
              Math.abs(c * vx + s * vz) >= hw + Math.abs(c) * sx + Math.abs(s) * sz ||
              Math.abs(-s * vx + c * vz) >= hl + Math.abs(s) * sx + Math.abs(c) * sz
            )
              return false;
            if (by + hi[1] <= plane + 0.3 || by + lo[1] >= plane + t.height) return false;
            return !grade || by + hi[1] > y + 1.01;
          });
          if (blocked) return null;
          continue;
        }
        // Voxelized road grades have metre risers; suspension straddles the
        // tread. Walls project above this allowance and never qualify.
        if (by + 1 <= y + 1.01 && gradeSurface.has(id) && !solid(store.at(bx, by + 1, bz)))
          continue;
        return null;
      }
    }
  }
  return { y, pitch, bank, grip: 0.35 + (0.65 * paved) / 4 };
}

function overlap(car, other) {
  const a = CAR_TYPES[car.type],
    b = CAR_TYPES[other.type];
  if (car.y >= other.y + b.height || other.y >= car.y + a.height) return false;
  const dx = other.x - car.x,
    dz = other.z - car.z;
  if (Math.hypot(dx, dz) > (a.length + b.length + a.width + b.width) / 2) return false;
  const diff = other.yaw - car.yaw,
    c = Math.abs(Math.cos(diff)),
    s = Math.abs(Math.sin(diff));
  const [ax, az] = localPoint(car, other.x, other.z);
  const [bx, bz] = localPoint(other, car.x, car.z);
  return (
    Math.abs(ax) < (a.width + c * b.width + s * b.length) / 2 &&
    Math.abs(az) < (a.length + s * b.width + c * b.length) / 2 &&
    Math.abs(bx) < (b.width + c * a.width + s * a.length) / 2 &&
    Math.abs(bz) < (b.length + s * a.width + c * a.length) / 2
  );
}
function overlapsBody(car, p, radius, height) {
  const t = CAR_TYPES[car.type];
  if (p.y >= car.y + t.height + 0.01 || p.y + height <= car.y + 0.025) return false;
  const [x, z] = localPoint(car, p.x, p.z);
  const dx = Math.max(0, Math.abs(x) - t.width / 2),
    dz = Math.max(0, Math.abs(z) - t.length / 2);
  return dx * dx + dz * dz < radius * radius;
}
function clearLine(store, from, to) {
  const delta = to.map((n, i) => n - from[i]),
    length = Math.hypot(...delta);
  return (
    length < 0.01 ||
    !traceCells(
      store,
      from,
      delta.map((n) => n / length),
      length,
      solid,
    )
  );
}

export class Cars {
  constructor(store, saved, parked = []) {
    this.store = store;
    this.items = [];
    this.distant = [];
    this.rider = null;
    this.nextId = Number.isSafeInteger(saved?.nextId) && saved.nextId >= 16 ? saved.nextId : 16;
    const rows = Array.isArray(saved?.items)
      ? saved.items
      : parked.map((car) => ({ ...car, paint: car.id % 4, originX: '0', originZ: '0' }));
    const seen = new Set();
    for (const row of rows) {
      if (
        !row ||
        !Object.hasOwn(CAR_TYPES, row.type) ||
        !Number.isSafeInteger(row.id) ||
        row.id < 1 ||
        seen.has(row.id) ||
        ![row.x, row.y, row.z, row.yaw].every(Number.isFinite) ||
        row.y < 0 ||
        row.y >= (store.height ?? WORLD_HEIGHT)
      )
        continue;
      seen.add(row.id);
      let x = row.x,
        z = row.z;
      if (store.frame) {
        try {
          const wx = exactInteger(row.originX ?? 0) + exactInteger(Math.floor(x));
          const wz = exactInteger(row.originZ ?? 0) + exactInteger(Math.floor(z));
          const p = store.frame.toLocal(wx, wz);
          if (!p || Math.abs(p.x) > 32768 || Math.abs(p.z) > 32768) {
            this.distant.push(row);
            continue;
          }
          x = p.x + (x - Math.floor(x));
          z = p.z + (z - Math.floor(z));
        } catch {
          continue;
        }
      }
      if (!within(store, x, row.y, z)) continue;
      const paint = savedPaint(row.type, row.paint);
      const car = vehicle(row.id, row.type, x, row.y, z, row.yaw, paint),
        t = CAR_TYPES[row.type];
      car.speed = Number.isFinite(row.speed) ? clamp(row.speed, -6, t.max) : 0;
      car.pitch = Number.isFinite(row.pitch) ? clamp(row.pitch, -0.6, 0.6) : 0;
      car.bank = Number.isFinite(row.bank) ? clamp(row.bank, -0.7, 0.7) : 0;
      car.wheelAngle = Number.isFinite(row.wheelAngle) ? wrap(row.wheelAngle) : 0;
      car.steer = Number.isFinite(row.steer) ? clamp(row.steer, -0.55, 0.55) : 0;
      this.items.push(car);
      if (row.id === saved?.riderId) this.rider = car;
      else car.speed = 0;
    }
  }

  snapshot() {
    const origin = this.store.frame?.snapshot();
    const items = this.items.map(
      ({ id, type, x, y, z, yaw, pitch, bank, speed, steer, wheelAngle, paint }) => ({
        id,
        type,
        x,
        y,
        z,
        yaw,
        pitch,
        bank,
        speed,
        steer,
        wheelAngle,
        paint,
        ...(origin ? { originX: origin.x, originZ: origin.z } : {}),
      }),
    );
    return {
      items: [...this.distant, ...items],
      nextId: this.nextId,
      riderId: this.rider?.id ?? null,
    };
  }

  spawn(type, hit, player) {
    if (
      !Object.hasOwn(CAR_TYPES, type) ||
      !hit ||
      ![hit.x, hit.y, hit.z].every(Number.isInteger) ||
      !Number.isFinite(player?.yaw) ||
      !solid(this.store.at(hit.x, hit.y, hit.z))
    )
      return null;
    const car = vehicle(this.nextId, type, hit.x + 0.5, hit.y + 1, hit.z + 0.5, player.yaw, 0);
    if (overlapsBody(car, player, 0.3, 1.76)) {
      const [, longitudinal] = localPoint(car, player.x, player.z);
      if (longitudinal < 0.8) return null;
      // Long vehicles can be placed at normal interaction reach. Keep the
      // clicked tile below the chassis while clearing the player's feet.
      const shift = CAR_TYPES[type].length / 2 + 0.42 - longitudinal;
      car.x += Math.sin(car.yaw) * shift;
      car.z -= Math.cos(car.yaw) * shift;
    }
    const support = inspect(this.store, car, car.x, car.z, car.yaw);
    if (
      !support ||
      this.items.some((other) => overlap(car, other)) ||
      overlapsBody(car, player, 0.3, 1.76)
    )
      return null;
    const used = new Set([...this.items, ...this.distant].map((item) => item.id));
    while (used.has(this.nextId))
      this.nextId = this.nextId === Number.MAX_SAFE_INTEGER ? 16 : this.nextId + 1;
    car.id = this.nextId;
    car.paint = spawnPaint(type);
    this.nextId = this.nextId === Number.MAX_SAFE_INTEGER ? 16 : this.nextId + 1;
    Object.assign(car, support);
    this.items.push(car);
    return car;
  }

  nearest(player) {
    let candidate = null,
      best = 2.1;
    for (const car of this.items) {
      const t = CAR_TYPES[car.type];
      if (
        Math.abs(player.y - car.y) > 1.8 ||
        Math.hypot(car.x - player.x, car.z - player.z) > t.length / 2 + 3
      )
        continue;
      const [x, z] = localPoint(car, player.x, player.z);
      const distance = Math.hypot(
        Math.max(0, Math.abs(x) - t.width / 2),
        Math.max(0, Math.abs(z) - t.length / 2),
      );
      if (
        distance < best &&
        clearLine(
          this.store,
          [player.x, player.y + 1.59, player.z],
          [car.x, car.y + t.height * 0.7, car.z],
        )
      ) {
        candidate = car;
        best = distance;
      }
    }
    return candidate;
  }

  interact(player) {
    if (this.rider) return this.leave(player);
    const car = this.nearest(player);
    if (!car) return false;
    this.rider = car;
    player.yaw = car.yaw;
    player.pitch = clamp(player.pitch ?? 0, -0.6, 0.35);
    this.seat(player);
    return true;
  }

  leaveForTravel() {
    if (this.rider) this.rider.speed = 0;
    this.rider = null;
  }

  leave(player) {
    const car = this.rider,
      t = CAR_TYPES[car.type];
    const c = Math.cos(car.yaw),
      s = Math.sin(car.yaw);
    for (const [side, longitudinal] of [
      [-t.width / 2 - 0.58, 0],
      [t.width / 2 + 0.58, 0],
      [0, t.length / 2 + 0.64],
      [0, -t.length / 2 - 0.64],
    ]) {
      const [x, z] = pointAt(car.x, car.z, c, s, side, longitudinal);
      const support = ground(this.store, x, z, car.y, 1.1, 1.25);
      if (!support) continue;
      const y = support.top;
      const p = { x, y, z };
      if (this.blocksPlayer(p) || this.wildlife?.blocksPlayer?.(p)) continue;
      let clear = true;
      for (const dx of [-0.29, 0.29])
        for (const dz of [-0.29, 0.29]) {
          const bx = Math.floor(x + dx),
            bz = Math.floor(z + dz);
          const foot = ground(this.store, x + dx, z + dz, y, 0.01, 0.51);
          if (!within(this.store, bx, y + 1.76, bz) || !foot || foot.top > y + 0.001) clear = false;
          for (let by = Math.floor(y); by < y + 1.76; by++) {
            const id = this.store.at(bx, by, bz);
            if (cellOverlapsBody(this.store, id, bx, by, bz, x, y, z, 0.29, 1.76) || fluidInfo(id))
              clear = false;
          }
        }
      if (clear && clearLine(this.store, [car.x, car.y + t.height * 0.7, car.z], [x, y + 1.2, z])) {
        this.leaveForTravel();
        Object.assign(player, p);
        return true;
      }
    }
    return false;
  }

  blocksPlayer(p) {
    return this.items.some((car) => car !== this.rider && overlapsBody(car, p, 0.29, 1.76));
  }

  seat(player) {
    const car = this.rider;
    const eye = worldPoint(car, aircraftAxes(car), driverOffset(car.type));
    Object.assign(player, { x: eye[0], y: eye[1] - 1.59, z: eye[2] });
  }

  riderPose(player) {
    if (!this.rider) return null;
    return {
      ...player,
      yaw: this.rider.yaw,
      leftLeg: 1.24,
      rightLeg: 1.24,
      leftArm: 0.89,
      rightArm: 0.89,
      spread: 0.2,
      nod: 0,
      look: clamp(wrap(player.yaw - this.rider.yaw), -1, 1),
    };
  }

  hint(player) {
    const c = this.rider || this.nearest(player);
    if (!c) return '';
    const name = CAR_TYPES[c.type].name;
    return this.rider
      ? name +
          ' · ' +
          Math.round(Math.abs(c.speed) * 3.6) +
          ' km/h · W/S drive · A/D steer · Space brake · G exit'
      : 'G · Drive ' + name;
  }

  view(player, thirdPerson) {
    const car = this.rider;
    if (!car) return null;
    const t = CAR_TYPES[car.type],
      eyes = worldPoint(car, aircraftAxes(car), driverOffset(car.type));
    const cockpit = { eye: eyes, basis: viewBasis(player.yaw, player.pitch), showAvatar: false };
    if (!thirdPerson) return cockpit;
    const direction = viewBasis(player.yaw, clamp(player.pitch, -0.45, 0.3)).forward;
    const range = t.length * 0.92 + 2.8;
    const desired = [
      car.x - direction[0] * range,
      car.y + t.height + 1.65 - direction[1] * range,
      car.z - direction[2] * range,
    ];
    const delta = desired.map((n, i) => n - eyes[i]),
      length = Math.hypot(...delta),
      ray = delta.map((n) => n / length);
    const hit = traceCells(this.store, eyes, ray, length, solid);
    const reach = hit ? Math.max(0, hit.distance - 0.24) : length;
    if (reach < 1) return cockpit;
    const eye = eyes.map((n, i) => n + ray[i] * reach);
    const aim = [
      car.x + direction[0] - eye[0],
      car.y + t.height * 0.57 - eye[1],
      car.z + direction[2] - eye[2],
    ];
    return {
      eye,
      basis: viewBasis(Math.atan2(aim[0], -aim[2]), Math.atan2(aim[1], Math.hypot(aim[0], aim[2]))),
      showAvatar: true,
    };
  }

  appendMesh(mesh, eye, sun, driverView = false) {
    for (const car of this.items) drawCar(mesh, car, eye, sun, car === this.rider && driverView);
  }

  step(dt, player, keys, wildlife) {
    this.wildlife = wildlife;
    const car = this.rider;
    if (!car) return false;
    const t = CAR_TYPES[car.type];
    const gas = Number(keys.has('KeyW')) - Number(keys.has('KeyS'));
    const turning = Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
    const initialYaw = car.yaw;
    let remaining = clamp(dt, 0, 0.3);
    while (remaining > 1e-8) {
      const slice = Math.min(remaining, 0.035, 0.22 / Math.max(1, Math.abs(car.speed)));
      remaining -= slice;
      car.steer = approach(
        car.steer,
        (turning * 0.54) / (1 + Math.abs(car.speed) * 0.035),
        slice * 1.55,
      );
      const braking = keys.has('Space') || (gas && car.speed * gas < -0.001);
      if (braking) {
        car.speed = approach(car.speed, 0, t.brake * (0.65 + 0.35 * car.grip) * slice);
        if (Math.abs(car.speed) < 0.001) car.reverseDelay = 0.18;
      } else if (car.reverseDelay > 0) {
        car.reverseDelay -= slice;
      } else {
        const limit = (gas < 0 ? Math.min(6, t.max * 0.23) : t.max) * car.grip;
        const throttle = gas
          ? gas * t.power * (1 - Math.min(1, Math.abs(car.speed) / limit) ** 1.5)
          : 0;
        const slope = -6.4 * Math.sin(car.pitch);
        const drag = (0.18 + (1 - car.grip) * 0.9 + car.speed * car.speed * 0.0005) * slice;
        const force = throttle + (gas || Math.abs(car.speed) > 0.08 ? slope : 0);
        car.speed = approach(car.speed + force * slice, 0, drag);
        const top = t.max * car.grip;
        if (car.speed > top) car.speed = approach(car.speed, top, 2.8 * slice);
        car.speed = clamp(car.speed, -6, t.max);
      }
      if (!car.speed) continue;
      const travel = car.speed * slice;
      const angle = (travel * Math.tan(car.steer)) / t.wheelbase,
        heading = car.yaw + angle * 0.5;
      const x = car.x + Math.sin(heading) * travel,
        z = car.z - Math.cos(heading) * travel,
        yaw = wrap(car.yaw + angle);
      const support = inspect(this.store, car, x, z, yaw);
      const next = { ...car, x, z, yaw, ...support };
      const blocked =
        !support ||
        this.items.some((other) => other !== car && overlap(next, other)) ||
        wildlife?.animals?.some((a) => {
          const traits = ANIMALS[a.species];
          return traits && overlapsBody(next, a, traits.radius + traits.reach, traits.height);
        });
      if (blocked) {
        car.speed = 0;
        break;
      }
      Object.assign(car, support, { x, z, yaw, wheelAngle: wrap(car.wheelAngle + travel / 0.33) });
    }
    player.yaw = wrap(player.yaw + wrap(car.yaw - initialYaw));
    this.seat(player);
    return true;
  }
}
