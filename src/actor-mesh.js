import { MODELS } from './actor-models.js';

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

export class ActorMesh {
  constructor() {
    this.buffer = new Float32Array(65536);
    this.corners = new Float64Array(24);
    this.used = 0;
    this.phase = 0;
    this.playerStride = 0;
    this.lastPlayer = null;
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

  actor(model, pose, eye) {
    const cosBody = Math.cos(pose.yaw),
      sinBody = Math.sin(pose.yaw);
    for (const part of model) {
      let yaw = pose.yaw,
        pitch = 0;
      if (part.name === 'head') {
        yaw += pose.look;
        pitch = pose.nod;
      }
      if (part.name === 'tail') yaw += pose.wag;
      if (part.name === 'strideL') pitch = pose.stride;
      if (part.name === 'strideR') pitch = -pose.stride;
      const [px, py, pz] = part.pivot;
      const ox = pose.x + px * cosBody - pz * sinBody;
      const oy = pose.y + py;
      const oz = pose.z + px * sinBody + pz * cosBody;
      const sin = Math.sin(yaw),
        cos = Math.cos(yaw),
        tilt = Math.sin(pitch),
        flat = Math.cos(pitch);
      // The joint's basis also transforms the camera into model space for face rejection.
      const yx = -sin * tilt,
        yz = cos * tilt,
        zx = -sin * flat,
        zz = cos * flat;
      const dx = eye[0] - ox,
        dy = eye[1] - oy,
        dz = eye[2] - oz;
      const ex = dx * cos + dz * sin,
        ey = dx * yx + dy * flat + dz * yz,
        ez = dx * zx - dy * tilt + dz * zz;
      const sunX = -0.48 * cos - 0.66 * sin;
      const sunY = -0.48 * yx + 0.57 * flat - 0.66 * yz;
      const sunZ = -0.48 * zx - 0.57 * tilt - 0.66 * zz;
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
          this.corners[i * 3] = ox + cos * x + yx * y + zx * z;
          this.corners[i * 3 + 1] = oy + flat * y - tilt * z;
          this.corners[i * 3 + 2] = oz + sin * x + yz * y + zz * z;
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

  build(animals, player, dt, eye) {
    this.used = 0;
    for (const a of animals) {
      if (Math.hypot(a.x - eye[0], a.y - eye[1], a.z - eye[2]) > 40) continue;
      this.actor(MODELS[a.model], a, eye);
    }
    if (player) {
      const moved = this.lastPlayer
        ? Math.hypot(player.x - this.lastPlayer.x, player.z - this.lastPlayer.z)
        : 0;
      this.phase += Math.min(moved, 0.6) * 7.2;
      const amount = Math.min(1, moved / Math.max(0.001, dt * 2));
      this.playerStride += (amount - this.playerStride) * Math.min(1, dt * 12);
      this.actor(
        MODELS.avatar,
        {
          ...player,
          look: 0,
          nod: 0,
          wag: 0,
          stride: Math.sin(this.phase) * 0.4 * this.playerStride,
        },
        eye,
      );
      this.lastPlayer = { x: player.x, z: player.z };
    } else this.lastPlayer = null;
    return this.buffer.subarray(0, this.used);
  }
}
