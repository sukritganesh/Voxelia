import { savedPaint, spawnPaint } from './vehicle-paint.js';
import { MATERIALS, WORLD_HEIGHT, WORLD_SIZE } from './terrain.js';
import { fluidInfo } from './fluid-catalog.js';
import { viewBasis } from './camera.js';
import { traceCells } from './voxel-ray.js';
import { exactInteger } from './world-coordinates.js';
import { BOAT_TYPES, hullBands, boatPoint, standingHeight, renderBoat } from './boat-models.js';

export { BOAT_TYPES };

const TAU = Math.PI * 2;
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const approach = (value, goal, step) => value + clamp(goal - value, -step, step);
const isManual = (type) => type === 'kayak' || type === 'rowboat';
const validType = (type) => Object.hasOwn(BOAT_TYPES, type);

function boatAt(id, type, x, y, z, yaw) {
  return {
    id,
    type,
    x,
    y,
    z,
    yaw,
    speed: 0,
    driftX: 0,
    driftZ: 0,
    phase: 0,
    bob: 0,
    clock: 0,
    effort: 0,
    wakePhase: 0,
    turn: 0,
    stroke: 0,
    occupiedHelm: false,
    waterCheck: 0,
    grounded: false,
  };
}

function localPoint(boat, p) {
  const dx = p.x - boat.x,
    dz = p.z - boat.z;
  const c = Math.cos(boat.yaw),
    s = Math.sin(boat.yaw);
  return { x: c * dx + s * dz, z: -s * dx + c * dz };
}

function deckPoint(boat, point) {
  const spec = BOAT_TYPES[boat.type];
  const z = clamp(point.z, -spec.length / 2 + 0.25, spec.length / 2 - 0.25);
  const band = hullBands(boat.type).find(([, end]) => z <= end * spec.length);
  const beam = Math.max(0, (spec.width * band[2]) / 2 - 0.19);
  return { x: clamp(point.x, -beam, beam), z };
}

function withinWorld(store, x, z) {
  return store.frame
    ? store.frame.contains(x, z)
    : x >= 0 && z >= 0 && x < WORLD_SIZE && z < WORLD_SIZE;
}

function surfaceAt(store, x, z, reference, draft) {
  // Inspect the actual top face of the flowing cell. Deeper water counts
  // towards draft only while it forms a continuous column under that face.
  for (let y = Math.floor(reference + 0.42); y >= Math.floor(reference - 1.8); y--) {
    const id = store.at(x, y, z);
    const water = fluidInfo(id);
    if (water) {
      if (water.kind !== 'water' || water.falling) return null;
      const top = y + water.height;
      let afloat = true;
      for (let bottom = y - 1; bottom >= Math.floor(top - draft + 1e-6); bottom--) {
        if (fluidInfo(store.at(x, bottom, z))?.kind !== 'water') {
          afloat = false;
          break;
        }
      }
      return { y: top, afloat };
    }
    if (MATERIALS[id]?.solid) return { y: y + 1.22, afloat: false };
  }
  return null;
}

// Test only cells touched by each hull band. Oriented rectangle vs. axis-aligned
// cell uses four separating axes, so a quay touching a diagonal bow stops it.
function inspectHull(store, boat, x, y, z, yaw, headroom) {
  const spec = BOAT_TYPES[boat.type],
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  const ac = Math.abs(c),
    as = Math.abs(s);
  let afloat = true,
    centerY = y;
  const checked = new Set();
  for (const [lo, hi, beam] of hullBands(boat.type)) {
    const halfWidth = (spec.width * beam) / 2 - 0.014;
    const halfLength = (spec.length * (hi - lo)) / 2 - 0.005;
    const bandZ = (spec.length * (lo + hi)) / 2;
    const cx = x - s * bandZ,
      cz = z + c * bandZ;
    const spanX = ac * halfWidth + as * halfLength;
    const spanZ = as * halfWidth + ac * halfLength;
    const cellRadius = (ac + as) / 2;
    for (let bx = Math.floor(cx - spanX); bx <= Math.floor(cx + spanX); bx++)
      for (let bz = Math.floor(cz - spanZ); bz <= Math.floor(cz + spanZ); bz++) {
        const dx = bx + 0.5 - cx,
          dz = bz + 0.5 - cz;
        if (
          Math.abs(c * dx + s * dz) >= halfWidth + cellRadius ||
          Math.abs(-s * dx + c * dz) >= halfLength + cellRadius
        )
          continue;
        const key = bx + ',' + bz;
        if (checked.has(key)) continue;
        if (!withinWorld(store, bx, bz)) return null;
        const line = surfaceAt(store, bx, bz, y, spec.draft);
        if (!line || line.y - y > 0.72 || y - line.y > 0.92) return null;
        if (!line.afloat) afloat = false;
        if (bx === Math.floor(x) && bz === Math.floor(z)) centerY = line.y;
        const above = Math.floor(Math.max(y, line.y) + 0.012);
        const lx = c * (bx + 0.5 - x) + s * (bz + 0.5 - z);
        const lz = -s * (bx + 0.5 - x) + c * (bz + 0.5 - z);
        let clearance = headroom;
        if (boat.type === 'sailboat' && Math.abs(lx) <= cellRadius + 0.2) {
          const span = Math.max(0, Math.abs(lz + 0.84) - cellRadius);
          if (span < 4.1) clearance = Math.max(clearance, 10.1 - 1.85 * span);
        } else if (
          boat.type === 'cruiser' &&
          Math.abs(lx) < 1.22 + cellRadius &&
          lz > -2.84 - cellRadius &&
          lz < 1.33 + cellRadius
        ) {
          clearance = Math.max(clearance, 3);
        } else if (boat.type === 'airboat' && Math.abs(lz - 1.63) < 0.4 + cellRadius) {
          clearance = Math.max(clearance, 2.05);
        }
        for (let by = above; by <= Math.floor(y + clearance); by++)
          if (MATERIALS[store.at(bx, by, bz)]?.solid) return null;
        checked.add(key);
      }
  }
  return { y: centerY, afloat };
}

function hullsOverlap(a, x, z, yaw, b) {
  const A = BOAT_TYPES[a.type],
    B = BOAT_TYPES[b.type];
  const dx = b.x - x,
    dz = b.z - z;
  if (
    Math.hypot(dx, dz) >= (Math.hypot(A.width, A.length) + Math.hypot(B.width, B.length)) / 2 ||
    Math.abs(a.y - b.y) > 1
  )
    return false;
  const ax = Math.cos(yaw),
    az = Math.sin(yaw),
    bx = Math.cos(b.yaw),
    bz = Math.sin(b.yaw);
  const cos = Math.abs(ax * bx + az * bz),
    sin = Math.abs(ax * bz - az * bx);
  return (
    Math.abs(dx * ax + dz * az) * 2 < A.width + B.width * cos + B.length * sin &&
    Math.abs(-dx * az + dz * ax) * 2 < A.length + B.width * sin + B.length * cos &&
    Math.abs(dx * bx + dz * bz) * 2 < B.width + A.width * cos + A.length * sin &&
    Math.abs(-dx * bz + dz * bx) * 2 < B.length + A.width * sin + A.length * cos
  );
}

function riderClear(store, x, y, z) {
  // Use the same standing width as ordinary movement (and leave room above
  // the head before letting someone rise from a low cockpit).
  for (const px of [x - 0.28, x + 0.28])
    for (const pz of [z - 0.28, z + 0.28]) {
      if (!withinWorld(store, px, pz)) return false;
      for (let by = Math.floor(y + 0.02); by <= Math.floor(y + 1.74); by++)
        if (MATERIALS[store.at(Math.floor(px), by, Math.floor(pz))]?.solid) return false;
    }
  return true;
}

function canReach(store, p, target, sourceEye = 1.2) {
  const eye = [p.x, p.y + sourceEye, p.z];
  const ray = [target.x - eye[0], target.y - eye[1], target.z - eye[2]];
  const length = Math.hypot(...ray);
  return (
    length < 0.01 ||
    !traceCells(
      store,
      eye,
      ray.map((d) => d / length),
      length - 0.005,
      (id) => MATERIALS[id].solid,
    )
  );
}

export class Boats {
  constructor(store, saved, moorings = []) {
    this.store = store;
    this.items = [];
    this.dormant = [];
    this.nextId = Number.isSafeInteger(saved?.nextId) && saved.nextId > 0 ? saved.nextId : 1;
    this.aboard = null;
    this.atHelm = false;
    this.deck = { x: 0, z: 0 };
    const seen = new Set();
    const rows = Array.isArray(saved?.items)
      ? saved.items
      : moorings.map((boat) => ({ ...boat, originX: '0', originZ: '0' }));
    for (const item of rows) {
      if (
        !item ||
        !validType(item.type) ||
        !Number.isSafeInteger(item.id) ||
        item.id < 1 ||
        seen.has(item.id) ||
        ![item.x, item.y, item.z, item.yaw].every(Number.isFinite) ||
        item.y < 0 ||
        item.y >= (store.terrain?.height ?? WORLD_HEIGHT)
      )
        continue;
      seen.add(item.id);
      let x = item.x,
        z = item.z;
      if (store.frame && item.originX !== undefined && item.originZ !== undefined) {
        let dx, dz;
        try {
          dx = exactInteger(item.originX) - store.frame.x;
          dz = exactInteger(item.originZ) - store.frame.z;
        } catch {
          continue;
        }
        // Avoid converting huge world coordinates to imprecise local numbers.
        if (dx < -32768n || dx > 32768n || dz < -32768n || dz > 32768n) {
          this.dormant.push(item);
          continue;
        }
        x += Number(dx);
        z += Number(dz);
      }
      if (!withinWorld(store, x, z)) continue;
      const boat = boatAt(item.id, item.type, x, item.y, z, item.yaw);
      const max = BOAT_TYPES[item.type].speed;
      boat.speed = Number.isFinite(item.speed) ? clamp(item.speed, -0.38 * max, max) : 0;
      boat.paint = savedPaint(item.type, item.paint);
      boat.phase = Number.isFinite(item.phase) ? item.phase % TAU : 0;
      this.items.push(boat);
      if (boat.id === saved?.rider?.id) {
        this.aboard = boat;
        this.atHelm = boat.occupiedHelm = saved.rider.atHelm === true;
        this.deck = deckPoint(boat, {
          x: Number.isFinite(saved.rider.x) ? saved.rider.x : 0,
          z: Number.isFinite(saved.rider.z) ? saved.rider.z : 0,
        });
      }
    }
  }

  snapshot() {
    const frame = this.store.frame;
    const items = this.items.map(({ id, type, paint, x, y, z, yaw, speed, phase }) => ({
      id,
      type,
      paint,
      x,
      y,
      z,
      yaw,
      speed,
      phase,
      ...(frame ? { originX: String(frame.x), originZ: String(frame.z) } : {}),
    }));
    const rider = this.aboard ? { id: this.aboard.id, atHelm: this.atHelm, ...this.deck } : null;
    return { items: [...this.dormant, ...items], nextId: this.nextId, rider };
  }

  spawn(type, hit, player) {
    if (!validType(type) || !hit || ![hit.x, hit.y, hit.z].every(Number.isInteger)) return null;
    const target = this.store.at(hit.x, hit.y, hit.z);
    const surface = fluidInfo(target);
    if (
      !(surface?.kind === 'water' || MATERIALS[target]?.solid) ||
      surface?.falling ||
      fluidInfo(this.store.at(hit.x, hit.y + 1, hit.z)) ||
      !Number.isFinite(player?.yaw)
    )
      return null;
    const x = hit.x + 0.5,
      z = hit.z + 0.5,
      y = hit.y + (surface?.height ?? 1.22);
    const boat = boatAt(this.nextId, type, x, y, z, player.yaw);
    const spec = BOAT_TYPES[type];
    const local = localPoint(boat, player);
    if (
      Math.abs(local.x) < spec.width / 2 + 0.25 &&
      Math.abs(local.z) < spec.length / 2 + 0.25 &&
      Math.abs(player.y - y) < 1.7
    ) {
      if (spec.length < 7 || local.z < 0.8) return null;
      // The 40-foot hull is nearly twice the player's reach. Keep the clicked
      // tile beneath it, sliding the stern just past the player when necessary.
      const shift = spec.length / 2 + 0.4 - local.z;
      boat.x += Math.sin(boat.yaw) * shift;
      boat.z -= Math.cos(boat.yaw) * shift;
    }
    const line = this.probe(boat, boat.x, y, boat.z, boat.yaw, spec.deck + 1.76);
    if (!line) return null;
    // ID rollover or a manually repaired counter must preserve every existing boat.
    const ids = new Set([...this.items, ...this.dormant].map((other) => other.id));
    while (ids.has(this.nextId))
      this.nextId = this.nextId >= Number.MAX_SAFE_INTEGER ? 1 : this.nextId + 1;
    boat.id = this.nextId;
    boat.paint = spawnPaint(type);
    this.nextId = this.nextId >= Number.MAX_SAFE_INTEGER ? 1 : this.nextId + 1;
    boat.line = line;
    boat.grounded = !line.afloat;
    this.items.push(boat);
    return boat;
  }

  probe(b, x, y, z, yaw, headroom) {
    return (
      !this.items.some((other) => other !== b && hullsOverlap(b, x, z, yaw, other)) &&
      inspectHull(this.store, b, x, y, z, yaw, headroom)
    );
  }

  boardingPoint(player) {
    let best = null,
      nearest = 1.8;
    for (const b of this.items) {
      const spec = BOAT_TYPES[b.type];
      if (
        Math.abs(player.y - b.y) > 2.1 ||
        Math.hypot(player.x - b.x, player.z - b.z) > spec.length / 2 + 2.2
      )
        continue;
      const local = deckPoint(b, localPoint(b, player));
      const p = boatPoint(b, local.x, local.z);
      const distance = Math.hypot(p.x - player.x, p.z - player.z);
      const deckY = b.y + standingHeight(b.type, local.x, local.z);
      if (
        distance >= nearest ||
        !riderClear(this.store, p.x, deckY, p.z) ||
        !canReach(this.store, player, { ...p, y: deckY + 0.65 })
      )
        continue;
      nearest = distance;
      best = { boat: b, local };
    }
    return best;
  }

  nearHelm() {
    const [x, z] = BOAT_TYPES[this.aboard.type].helm;
    return (
      Math.hypot(this.deck.x - x, this.deck.z - z) < 1.18 &&
      standingHeight(this.aboard.type, this.deck.x, this.deck.z) >=
        BOAT_TYPES[this.aboard.type].seat - 0.85
    );
  }

  hint(player) {
    if (!this.aboard) {
      const point = this.boardingPoint(player);
      return point ? 'G · Board ' + BOAT_TYPES[point.boat.type].name : '';
    }
    const spec = BOAT_TYPES[this.aboard.type];
    if (this.atHelm)
      return (
        spec.name +
        ' · ' +
        Math.round(Math.abs(this.aboard.speed) * 3.6) +
        ({ kayak: ' km/h · W/S paddle', rowboat: ' km/h · W/S row' }[this.aboard.type] ??
          ' km/h · W/S throttle') +
        (this.aboard.grounded || this.aboard.shallow ? ' · Grounded' : '') +
        ' · A/D steer · V view · G stand'
      );
    return this.nearHelm() ? 'G · Sit at helm   X · Disembark' : 'Walk to the helm   X · Disembark';
  }

  interact(player) {
    if (!this.aboard) {
      const point = this.boardingPoint(player);
      if (!point) return false;
      this.aboard = point.boat;
      this.deck = point.local;
    } else {
      const b = this.aboard,
        spec = BOAT_TYPES[b.type];
      if (!this.atHelm && !this.nearHelm()) return false;
      const [hx, hz] = spec.helm,
        p = boatPoint(b, hx, hz);
      if (!riderClear(this.store, p.x, b.y + standingHeight(b.type, hx, hz), p.z)) return false;
      this.atHelm = b.occupiedHelm = !this.atHelm;
      this.deck = { x: hx, z: hz };
      if (this.atHelm) player.yaw = b.yaw + (b.type === 'rowboat' ? Math.PI : 0);
    }
    this.positionRider(player);
    return true;
  }

  detach() {
    if (this.aboard) this.aboard.occupiedHelm = false;
    this.aboard = null;
    this.atHelm = false;
  }

  leave(player) {
    const b = this.aboard;
    if (!b) return false;
    const spec = BOAT_TYPES[b.type],
      sign = this.deck.x < 0 ? -1 : 1;
    // Search both gunwales, then the bow and stern. A low dock or natural bank
    // can be stepped onto, and a wall on the preferred side doesn't trap you.
    for (const [x, z] of [
      [sign * (spec.width / 2 + 0.52), this.deck.z],
      [-sign * (spec.width / 2 + 0.52), this.deck.z],
      [0, -spec.length / 2 - 0.52],
      [0, spec.length / 2 + 0.52],
    ]) {
      const p = boatPoint(b, x, z);
      const cy = Math.floor(b.y + 0.04);
      const id = this.store.at(Math.floor(p.x), cy, Math.floor(p.z));
      const y = MATERIALS[id]?.solid ? cy + 1 : b.y + 0.03;
      if (
        !riderClear(this.store, p.x, y, p.z) ||
        !canReach(this.store, player, { ...p, y: y + 0.85 })
      )
        continue;
      this.detach();
      Object.assign(player, p, { y });
      return true;
    }
    return false;
  }

  positionRider(player) {
    const b = this.aboard,
      spec = BOAT_TYPES[b.type];
    const point = this.atHelm ? spec.helm : [this.deck.x, this.deck.z];
    // The avatar model places the hip about 0.65 m above its origin.
    const height = this.atHelm ? spec.seat - 0.6 : standingHeight(b.type, ...point);
    Object.assign(player, boatPoint(b, ...point), { y: b.y + b.bob + height });
  }

  riderPose(player) {
    if (!this.atHelm) return null;
    const b = this.aboard;
    const beat = Math.sin(b.phase) * b.effort;
    const row = b.type === 'rowboat',
      paddle = b.type === 'kayak';
    const yaw = b.yaw + (row ? Math.PI : 0);
    return {
      ...player,
      yaw,
      lean: row ? 0.12 * beat : 0,
      leftLeg: 1.3,
      rightLeg: 1.3,
      leftArm: paddle ? 1.0 + 0.44 * beat : 1.08 + (row ? 0.48 * beat : 0),
      rightArm: paddle ? 1.0 - 0.44 * beat : 1.08 + (row ? 0.48 * beat : 0),
      spread: paddle || row ? 0.38 : 0.22,
      look: clamp(Math.atan2(Math.sin(player.yaw - yaw), Math.cos(player.yaw - yaw)), -0.8, 0.8),
      nod: -0.22 * (player.pitch ?? 0),
    };
  }

  view(player, thirdPerson) {
    if (!this.atHelm) return null;
    const b = this.aboard,
      spec = BOAT_TYPES[b.type];
    const seat = boatPoint(b, ...spec.helm);
    const eye = [seat.x, b.y + b.bob + spec.seat + 0.91, seat.z];
    const basis = viewBasis(player.yaw, player.pitch);
    const cockpit = { eye, basis, showAvatar: false };
    if (!thirdPerson) return cockpit;
    const heading = viewBasis(player.yaw, clamp(player.pitch, -0.55, 0.32)).forward;
    // Orbit the hull at a distance proportional to its length. A cockpit near
    // the stern would otherwise put the bow out of frame on larger yachts.
    const range = 2.85 + spec.length * 0.96;
    const lift = 1.25 + spec.length * 0.23 + (b.type === 'sailboat' ? 2.3 : 0);
    const focus = [b.x, b.y + spec.deck + (b.type === 'sailboat' ? 2.15 : 0.48), b.z];
    const desired = focus.map((v, i) => v - heading[i] * range + (i === 1 ? lift : 0));
    const offset = desired.map((v, i) => v - eye[i]);
    const length = Math.hypot(...offset);
    const dir = offset.map((v) => v / length);
    const hit = traceCells(this.store, eye, dir, length, (id) => MATERIALS[id]?.solid);
    const reach = hit ? Math.max(0, hit.distance - 0.25) : length;
    if (reach < 1.4) return cockpit;
    const chase = eye.map((v, i) => v + dir[i] * reach);
    // Keep looking ahead when a dock wall retracts the chase camera.
    const target = focus.map((v, i) => v + heading[i] * 0.8 - chase[i]);
    return {
      eye: chase,
      basis: viewBasis(
        Math.atan2(target[0], -target[2]),
        Math.atan2(target[1], Math.hypot(target[0], target[2])),
      ),
      showAvatar: true,
    };
  }

  motion(b, dt, stroke, turn, player, wind) {
    const spec = BOAT_TYPES[b.type];
    const manual = isManual(b.type);
    const headroom = Math.max(
      spec.deck + 0.78,
      b === this.aboard
        ? 1.78 + (this.atHelm ? spec.seat - 0.6 : standingHeight(b.type, this.deck.x, this.deck.z))
        : 0,
    );
    b.waterCheck -= dt;
    if (b.waterCheck <= 0 || !b.line) {
      b.line = this.probe(b, b.x, b.y, b.z, b.yaw, headroom);
      b.waterCheck = 0.22;
    }
    const center =
      b.line || surfaceAt(this.store, Math.floor(b.x), Math.floor(b.z), b.y, spec.draft);
    b.y = approach(b.y, center?.y ?? Math.max(0.23, b.y - 1), dt * 2.4);
    b.grounded = !b.line?.afloat;
    const landSpeed = spec.landSpeed ?? 0;
    const drive = b.occupiedHelm && b.line && (!b.grounded || landSpeed > 0);
    b.turn = drive ? turn : 0;
    b.stroke = drive ? stroke : 0;
    // Feather and recover the blades on every stroke. Refusing thrust leaves
    // the hull coasting while the paddles ease back into their resting pose.
    const goalEffort = drive && (stroke || turn) ? 1 : 0;
    b.effort += (goalEffort - b.effort) * (1 - Math.exp(-5 * dt));
    const frequency = b.type === 'kayak' ? 4.15 : 3.0;
    const speedRatio = Math.abs(b.speed) / spec.speed;
    const turnRate = manual ? frequency * b.effort : (drive ? 6 : 0) + speedRatio * 55;
    b.phase = (b.phase + dt * turnRate * (b.stroke < 0 ? -1 : 1)) % TAU;
    b.clock = (b.clock + dt * 2.0) % TAU;
    b.bob = !b.grounded ? Math.sin(b.clock) * (0.013 + 0.012 * speedRatio) : 0;
    b.wakePhase = (b.wakePhase + dt * (0.45 + 1.25 * speedRatio)) % 1;
    const sailing = b.type === 'sailboat' && !b.grounded && wind?.enabled;
    const windX = sailing ? wind.x : 0,
      windZ = sailing ? wind.z : 0;
    const tailwind = Math.sin(b.yaw) * windX - Math.cos(b.yaw) * windZ;
    const topSpeed = b.grounded ? landSpeed : spec.speed * clamp(1 + tailwind * 0.055, 0.65, 1.25);
    if (b.grounded) b.speed = clamp(b.speed, -landSpeed * 0.38, landSpeed);
    if (b.stroke) {
      const drivePulse = manual ? 0.78 + 0.36 * Math.sin(b.phase) ** 2 : 1;
      const limit = topSpeed * (b.stroke < 0 ? -0.38 : 1);
      b.speed = approach(b.speed, limit, spec.acceleration * drivePulse * dt);
    } else {
      b.speed *= Math.exp(-dt * (b.grounded ? 3.8 : manual ? 0.52 : 0.34));
      if (Math.abs(b.speed) < 0.035) b.speed = 0;
    }
    const helmAuthority = manual ? 1 : Math.min(1, (3 * Math.abs(b.speed)) / (topSpeed || 1));
    const yawStep = b.turn * (b.speed < -0.05 ? -1 : 1) * helmAuthority * spec.steer * dt;
    // Paddle or fan thrust can pull these hulls onto a level bank. Coasting
    // or a shove alone stops at the bank; deep-keel boats stay in deep water.
    const canCross = (line) =>
      line && (line.afloat || (landSpeed > 0 && drive && (stroke || turn)));
    if (yawStep) {
      const line = this.probe(b, b.x, b.y, b.z, b.yaw + yawStep, headroom);
      if (canCross(line)) {
        b.yaw = (b.yaw + yawStep) % TAU;
        b.line = line;
        if (b === this.aboard) player.yaw += yawStep;
      }
    }
    if (b.grounded) {
      b.driftX = 0;
      b.driftZ = 0;
    }
    const vx = Math.sin(b.yaw) * b.speed + b.driftX + windX * 0.065;
    const vz = -Math.cos(b.yaw) * b.speed + b.driftZ + windZ * 0.065;
    // Sweep long movements in short increments so a narrow sandbar cannot
    // be skipped by a fast hull or an external impulse.
    const steps = Math.ceil((Math.hypot(vx, vz) * dt) / 0.32);
    for (let i = 0; i < steps; i++) {
      const x = b.x + (dt * vx) / steps,
        z = b.z + (dt * vz) / steps;
      const line = this.probe(b, x, b.y, z, b.yaw, headroom);
      if (!canCross(line)) {
        b.speed = b.driftX = b.driftZ = 0;
        b.shallow = !!line && !line.afloat;
        break;
      }
      b.x = x;
      b.z = z;
      b.line = line;
      b.shallow = false;
      if (!line.afloat && !b.grounded) {
        b.grounded = true;
        b.speed = clamp(b.speed, -landSpeed * 0.38, landSpeed);
        break;
      }
    }
    const decay = Math.exp(-2.8 * dt);
    b.driftX = Math.abs(b.driftX) > 0.02 ? b.driftX * decay : 0;
    b.driftZ = Math.abs(b.driftZ) > 0.02 ? b.driftZ * decay : 0;
  }

  step(dt, player, keys, wind) {
    const forward = Number(keys.has('KeyW')) - Number(keys.has('KeyS'));
    const side = Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
    for (const b of this.items) {
      if (b !== this.aboard && Math.hypot(b.x - player.x, b.z - player.z) > 96) continue;
      this.motion(b, dt, forward, side, player, wind);
    }
    const b = this.aboard;
    if (!b) return false;
    if (!this.atHelm && (forward || side)) {
      const look = player.yaw - b.yaw,
        s = Math.sin(look),
        c = Math.cos(look);
      const distance = (2.5 * dt) / Math.hypot(forward, side);
      const next = deckPoint(b, {
        x: this.deck.x + distance * (forward * s + side * c),
        z: this.deck.z + distance * (side * s - forward * c),
      });
      const p = boatPoint(b, next.x, next.z);
      const height = standingHeight(b.type, next.x, next.z);
      if (
        height <= standingHeight(b.type, this.deck.x, this.deck.z) + 0.44 &&
        riderClear(this.store, p.x, b.y + height, p.z)
      )
        this.deck = next;
    }
    this.positionRider(player);
    return true;
  }

  scatter(x, y, z, radius, power) {
    for (const b of this.items) {
      const dx = b.x - x,
        dz = b.z - z;
      const distance = Math.hypot(dx, b.y - y, dz);
      if (distance >= radius) continue;
      const impulse =
        Math.min(5, power * (1 - distance / radius)) / Math.sqrt(BOAT_TYPES[b.type].width);
      const flat = Math.hypot(dx, dz);
      b.driftX += (flat ? dx / flat : Math.sin(b.yaw)) * impulse;
      b.driftZ += (flat ? dz / flat : -Math.cos(b.yaw)) * impulse;
    }
  }

  appendMesh(mesh, eye, sunlight) {
    for (const b of this.items)
      if (Math.hypot(b.x - eye[0], b.y - eye[1], b.z - eye[2]) < 140)
        renderBoat(mesh, b, eye, sunlight);
  }
}
