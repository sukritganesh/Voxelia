import { AVATAR, COATS } from './actor-models.js';
import { ANIMALS } from './animal-traits.js';

// Each box has eight corners indexed by x | y<<1 | z<<2. Emit only the
// outward faces visible to this camera, batching all characters in one draw.
const FACES = [
  [1, 3, 7, 5],
  [4, 6, 2, 0],
  [6, 7, 3, 2],
  [0, 1, 5, 4],
  [5, 7, 6, 4],
  [0, 2, 3, 1],
];
const TRI = [0, 1, 2, 0, 2, 3];
const DEFAULT_SUN = [-0.48, 0.57, -0.66];

function coatModel(animal) {
  const coats = COATS[animal.species ?? animal.model];
  return coats[animal.coat] ?? coats[0];
}

// This rigid transform is shared by the mesh and the picking ray. Ears,
// tails and moving paws can be clicked through the same pose the player sees.
function jointFrame(part, pose, frame) {
  const bodyCos = Math.cos(pose.yaw),
    bodySin = Math.sin(pose.yaw);
  const lean = pose.lean ?? 0;
  let yaw = pose.yaw,
    pitch = lean,
    roll = 0;
  switch (part.name) {
    case 'head':
      yaw += pose.look;
      pitch += pose.nod;
      break;
    case 'tail':
      yaw += pose.wag;
      break;
    case 'strideL':
      pitch += pose.stride + (pose.tuck ?? 0) * Math.sign(-part.pivot[2]);
      break;
    case 'strideR':
      pitch += -pose.stride + (pose.tuck ?? 0) * Math.sign(-part.pivot[2]);
      break;
    case 'leftArm':
      pitch += pose.leftArm;
      roll -= pose.spread;
      break;
    case 'rightArm':
      pitch += pose.rightArm;
      roll += pose.spread;
      break;
    case 'leftLeg':
      pitch += pose.leftLeg;
      roll -= pose.legSpread ?? 0;
      break;
    case 'rightLeg':
      pitch += pose.rightLeg;
      roll += pose.legSpread ?? 0;
      break;
  }
  const [x, y, z] = part.pivot;
  const tiltCos = Math.cos(lean),
    tiltSin = Math.sin(lean);
  const hip = 21 / 32;
  const pz = z * tiltCos + (y - hip) * tiltSin;
  frame[0] = pose.x + x * bodyCos - pz * bodySin;
  frame[1] = pose.y + (pose.bob ?? 0) + hip + (y - hip) * tiltCos - z * tiltSin;
  frame[2] = pose.z + x * bodySin + pz * bodyCos;
  // Columns are the local X, Y and Z axes expressed in world coordinates.
  const cosYaw = Math.cos(yaw),
    sinYaw = Math.sin(yaw),
    sinPitch = Math.sin(pitch),
    cosPitch = Math.cos(pitch);
  const sinRoll = Math.sin(roll),
    cosRoll = Math.cos(roll);
  frame[3] = cosYaw * cosRoll - sinYaw * sinPitch * sinRoll;
  frame[4] = cosPitch * sinRoll;
  frame[5] = sinYaw * cosRoll + cosYaw * sinPitch * sinRoll;
  frame[6] = -cosYaw * sinRoll - sinYaw * sinPitch * cosRoll;
  frame[7] = cosPitch * cosRoll;
  frame[8] = -sinYaw * sinRoll + cosYaw * sinPitch * cosRoll;
  frame[9] = -sinYaw * cosPitch;
  frame[10] = -sinPitch;
  frame[11] = cosYaw * cosPitch;
}

function boxHit(origin, direction, lo, hi, limit) {
  let entry = 0,
    exit = limit;
  for (let axis = 0; axis < 3; axis++) {
    const speed = direction[axis];
    if (Math.abs(speed) < 1e-8) {
      if (origin[axis] < lo[axis] || origin[axis] > hi[axis]) return Infinity;
      continue;
    }
    const a = (lo[axis] - origin[axis]) / speed,
      b = (hi[axis] - origin[axis]) / speed;
    entry = Math.max(entry, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (exit < entry) return Infinity;
  }
  return entry;
}

export function animalHitDistance(animal, eye, ray, limit) {
  const relative = [eye[0] - animal.x, eye[1] - animal.y, eye[2] - animal.z];
  const { height } = ANIMALS[animal.species ?? animal.model];
  // Include the turned head, swinging tail and raised feet at every gait.
  const r = height + 0.4;
  if (boxHit(relative, ray, [-r, -0.3, -r], [r, height + 0.4, r], limit) === Infinity)
    return Infinity;
  const frame = new Float64Array(12),
    origin = [0, 0, 0],
    localRay = [0, 0, 0];
  let distance = Infinity;
  for (const part of coatModel(animal)) {
    jointFrame(part, animal, frame);
    const dx = eye[0] - frame[0],
      dy = eye[1] - frame[1],
      dz = eye[2] - frame[2];
    for (let i = 0; i < 3; i++) {
      const j = 3 + i * 3;
      origin[i] = dx * frame[j] + dy * frame[j + 1] + dz * frame[j + 2];
      localRay[i] = ray[0] * frame[j] + ray[1] * frame[j + 1] + ray[2] * frame[j + 2];
    }
    for (const box of part.boxes) {
      distance = Math.min(
        distance,
        boxHit(origin, localRay, box.lo, box.hi, Math.min(limit, distance)),
      );
    }
  }
  return distance;
}

export class ActorMesh {
  constructor() {
    this.buffer = new Float32Array(65536);
    this.corners = new Float64Array(24);
    this.frame = new Float64Array(12);
    this.used = 0;
    this.phase = 0;
    this.playerStride = 0;
    this.lastPlayer = null;
    this.jump = 0;
    this.glide = 0;
    this.hover = 0;
    this.landing = 0;
    this.wasInAir = false;
  }

  face(corners, face, rgb, light) {
    if (this.used + 36 > this.buffer.length) {
      const expanded = new Float32Array(this.buffer.length * 2);
      expanded.set(this.buffer);
      this.buffer = expanded;
    }
    const out = this.buffer,
      red = rgb[0] * light,
      green = rgb[1] * light,
      blue = rgb[2] * light;
    let index = this.used;
    for (const corner of TRI) {
      const k = face[corner] * 3;
      out[index++] = corners[k];
      out[index++] = corners[k + 1];
      out[index++] = corners[k + 2];
      out[index++] = red;
      out[index++] = green;
      out[index++] = blue;
    }
    this.used = index;
  }

  actor(model, pose, eye, sunlight = DEFAULT_SUN) {
    const [sx, sy, sz] = sunlight;
    for (const part of model) {
      jointFrame(part, pose, this.frame);
      const [ox, oy, oz, xx, xy, xz, yx, yy, yz, zx, zy, zz] = this.frame;
      // Transform the camera into joint space for face rejection.
      const dx = eye[0] - ox,
        dy = eye[1] - oy,
        dz = eye[2] - oz;
      const ex = dx * xx + dy * xy + dz * xz;
      const ey = dx * yx + dy * yy + dz * yz;
      const ez = dx * zx + dy * zy + dz * zz;
      const sunX = sx * xx + sy * xy + sz * xz;
      const sunY = sx * yx + sy * yy + sz * yz;
      const sunZ = sx * zx + sy * zy + sz * zz;
      const daylight = (value) => 0.76 + 0.31 * Math.max(0, value);
      const shades = [
        daylight(sunX),
        daylight(-sunX),
        daylight(sunY) + 0.06,
        daylight(-sunY) - 0.11,
        daylight(sunZ),
        daylight(-sunZ),
      ];
      for (const { lo, hi, rgb } of part.boxes) {
        for (let i = 0; i < 8; i++) {
          const x = i & 1 ? hi[0] : lo[0],
            y = i & 2 ? hi[1] : lo[1],
            z = i & 4 ? hi[2] : lo[2];
          this.corners[i * 3] = ox + xx * x + yx * y + zx * z;
          this.corners[i * 3 + 1] = oy + xy * x + yy * y + zy * z;
          this.corners[i * 3 + 2] = oz + xz * x + yz * y + zz * z;
        }
        if (ex > hi[0]) this.face(this.corners, FACES[0], rgb, shades[0]);
        if (ex < lo[0]) this.face(this.corners, FACES[1], rgb, shades[1]);
        if (ey > hi[1]) this.face(this.corners, FACES[2], rgb, shades[2]);
        if (ey < lo[1]) this.face(this.corners, FACES[3], rgb, shades[3]);
        if (ez > hi[2]) this.face(this.corners, FACES[4], rgb, shades[4]);
        if (ez < lo[2]) this.face(this.corners, FACES[5], rgb, shades[5]);
      }
    }
  }

  playerPose(player, dt, motion) {
    const dx = this.lastPlayer ? player.x - this.lastPlayer.x : 0;
    const dz = this.lastPlayer ? player.z - this.lastPlayer.z : 0;
    const distance = Math.hypot(dx, dz);
    const blend = 1 - Math.exp(-12 * dt);
    this.lastPlayer = { x: player.x, z: player.z };
    this.phase += Math.min(distance, 0.6) * (motion.running ? 5.6 : 7.2);
    this.hover = (this.hover + dt * 3.5) % (2 * Math.PI);
    const stride = Math.min(1, distance / Math.max(0.001, dt * 3));
    this.playerStride += (stride - this.playerStride) * blend;
    const airborne = motion.grounded === false && !motion.flying;
    if (this.wasInAir && motion.grounded && !motion.flying) this.landing = 1;
    this.wasInAir = airborne;
    this.jump += (Number(airborne) - this.jump) * blend;
    this.glide += (Number(!!motion.flying) - this.glide) * blend;
    this.landing *= Math.exp(-12 * dt);
    const step =
      Math.sin(this.phase) *
      this.playerStride *
      (motion.running ? 0.82 : 0.43) *
      (1 - this.jump) *
      (1 - this.glide);
    const lift = Math.max(-1, Math.min(1, (motion.velocity ?? 0) / 8));
    const air = this.jump,
      fly = this.glide,
      wave = Math.sin(this.hover);
    if (motion.riding)
      return {
        ...player,
        yaw: motion.mountYaw ?? player.yaw,
        lean: -0.08,
        leftLeg: 0.38,
        rightLeg: 0.38,
        legSpread: 0.87,
        leftArm: 0.76,
        rightArm: 0.76,
        spread: 0.1,
        look: 0,
        nod: -(player.pitch ?? 0) * 0.25,
      };
    return {
      ...player,
      y: player.y - 0.075 * this.landing + 0.025 * wave * fly,
      lean:
        -0.14 * this.playerStride * Number(!!motion.running) -
        fly * (0.16 + 0.58 * this.playerStride),
      leftLeg: step + air * (0.66 + 0.25 * lift) - fly * (0.3 + 0.1 * wave) + 0.27 * this.landing,
      rightLeg: -step - 0.35 * air - fly * (0.16 - 0.1 * wave) + 0.27 * this.landing,
      leftArm: -step - 0.28 * air + fly * (0.42 + 0.1 * wave),
      rightArm: step + air * (0.7 + 0.25 * lift) + fly * (0.5 - 0.07 * wave),
      spread: 0.48 * air + (1.02 + 0.08 * wave) * fly,
      look: 0,
      nod: 0.16 * air + 0.35 * fly - Math.max(-1, Math.min(1, player.pitch ?? 0)) * 0.25,
    };
  }

  build(animals, player, dt, eye, motion = {}) {
    this.used = 0;
    for (const a of animals) {
      if (Math.hypot(a.x - eye[0], a.y - eye[1], a.z - eye[2]) > 40) continue;
      this.actor(coatModel(a), a, eye, motion.sunlight);
    }
    if (player)
      this.actor(
        AVATAR,
        motion.seatedPose ?? this.playerPose(player, dt, motion),
        eye,
        motion.sunlight,
      );
    else this.lastPlayer = null;
    return this.buffer.subarray(0, this.used);
  }
}
