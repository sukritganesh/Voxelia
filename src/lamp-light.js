// A single-channel WebGL 1 atlas holds neighbouring voxel light levels. Only
// nearby emitters seed the flood. Opaque cells block it, open corners let it
// spread, and overlapping lights share the highest level at each cell.
import { CHUNK_SIZE, MATERIALS } from './terrain.js';

const EDGE = 64;
const LAYER = EDGE * EDGE;
const TILES = 8;
const WIDTH = EDGE * TILES;
const MAX_LEVEL = 15;
const opaque = Uint8Array.from(MATERIALS, (m) => (m.solid && !m.transparent ? 1 : 0));

export function nearbyLampSeeds(store, origin) {
  const [ox, oy, oz] = origin;
  const seeds = [];
  for (let cz = Math.floor(oz / CHUNK_SIZE); cz <= Math.floor((oz + EDGE - 1) / CHUNK_SIZE); cz++) {
    for (
      let cx = Math.floor(ox / CHUNK_SIZE);
      cx <= Math.floor((ox + EDGE - 1) / CHUNK_SIZE);
      cx++
    ) {
      const key = store.frame?.chunkKey(cx, cz) ?? cx + ',' + cz;
      const changes = store.edits.get(key);
      const generated = store.terrain.generatedLights ? store.chunk(cx, cz)?.base.lamps : null;
      for (const lamps of [generated, changes?.lamps]) {
        if (!lamps) continue;
        for (const [index, radius] of lamps) {
          if (lamps === generated && changes?.has(index)) continue;
          const x = cx * CHUNK_SIZE + (index & 15) - ox;
          const y = Math.floor(index / 256) - oy;
          const z = cz * CHUNK_SIZE + ((index >> 4) & 15) - oz;
          if (x >= 0 && x < EDGE && y >= 0 && y < EDGE && z >= 0 && z < EDGE)
            seeds.push([x + z * EDGE + y * LAYER, Math.min(MAX_LEVEL, radius)]);
        }
      }
    }
  }
  for (const [wx, wy, wz] of store.fires?.lights() ?? []) {
    const x = wx - ox, y = wy - oy, z = wz - oz;
    if (x >= 0 && x < EDGE && y >= 0 && y < EDGE && z >= 0 && z < EDGE)
      seeds.push([x + z * EDGE + y * LAYER, 7]);
  }
  return seeds;
}

export function floodLampLight(store, origin, seeds, levels, pixels) {
  levels.fill(0);
  pixels.fill(0);
  const buckets = Array.from({ length: MAX_LEVEL + 1 }, () => []);
  for (const [cell, strength] of seeds) {
    levels[cell] = strength;
    buckets[strength].push(cell);
  }
  const [ox, oy, oz] = origin;
  // Avoid repeated chunk keys and lookups for the six neighbours of every cell.
  const cx0 = Math.floor(ox / CHUNK_SIZE),
    cz0 = Math.floor(oz / CHUNK_SIZE);
  const chunks = new Array(25);
  function visit(cell, x, y, z, level) {
    if (levels[cell] < 0 || levels[cell] >= level) return;
    const wx = ox + x,
      wy = oy + y,
      wz = oz + z;
    const cx = Math.floor(wx / CHUNK_SIZE),
      cz = Math.floor(wz / CHUNK_SIZE);
    const slot = cx - cx0 + 5 * (cz - cz0);
    let chunk = chunks[slot];
    if (chunk === undefined) chunks[slot] = chunk = store.chunk(cx, cz);
    if (
      wy < 0 ||
      wy >= store.height ||
      !chunk ||
      opaque[chunk.at((wx & 15) + (wz & 15) * 16 + wy * 256)]
    ) {
      levels[cell] = -1;
      return;
    }
    levels[cell] = level;
    buckets[level].push(cell);
  }
  for (let strength = MAX_LEVEL; strength >= 1; strength--) {
    for (const cell of buckets[strength]) {
      if (levels[cell] !== strength) continue;
      const x = cell & 63,
        z = (cell >> 6) & 63,
        y = cell >> 12;
      const tile = (y % TILES) * EDGE + Math.floor(y / TILES) * EDGE * WIDTH;
      pixels[tile + x + z * WIDTH] = strength * 17;
      const next = strength - 1;
      if (!next) continue;
      if (x > 0) visit(cell - 1, x - 1, y, z, next);
      if (x < EDGE - 1) visit(cell + 1, x + 1, y, z, next);
      if (z > 0) visit(cell - EDGE, x, y, z - 1, next);
      if (z < EDGE - 1) visit(cell + EDGE, x, y, z + 1, next);
      if (y > 0) visit(cell - LAYER, x, y - 1, z, next);
      if (y < EDGE - 1) visit(cell + LAYER, x, y + 1, z, next);
    }
  }
}

export class LampField {
  constructor(gl) {
    this.gl = gl;
    this.dirty = true;
  }

  invalidate(x, z) {
    if (
      !this.origin ||
      (x >= this.origin[0] &&
        x < this.origin[0] + EDGE &&
        z >= this.origin[2] &&
        z < this.origin[2] + EDGE)
    )
      this.dirty = true;
  }

  allocate() {
    const gl = this.gl;
    if (gl.getParameter(gl.MAX_TEXTURE_SIZE) < WIDTH) return false;
    this.texture = gl.createTexture();
    if (!this.texture) return false;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.LUMINANCE,
      WIDTH,
      WIDTH,
      0,
      gl.LUMINANCE,
      gl.UNSIGNED_BYTE,
      null,
    );
    if (gl.getError() !== gl.NO_ERROR) {
      gl.deleteTexture(this.texture);
      this.texture = null;
      return false;
    }
    this.levels = new Int8Array(EDGE ** 3);
    this.pixels = new Uint8Array(EDGE ** 3);
    return true;
  }

  update(store, eye) {
    const origin = eye.map((v) => Math.round(v / 8) * 8 - EDGE / 2);
    if (!this.dirty && this.fireRevision === store.fires?.revision && this.edits === store.edits && this.origin.every((v, i) => v === origin[i]))
      return;
    this.dirty = false;
    this.origin = origin;
    this.edits = store.edits;
    this.fireRevision = store.fires?.revision;
    const seeds = nearbyLampSeeds(store, origin);
    this.active = seeds.length > 0;
    this.fallback = null;
    if (!this.active) return;
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE3);
    if (!this.texture && !this.unavailable) this.unavailable = !this.allocate();
    if (this.unavailable) {
      // Even if the driver rejects the volume, draw a point light from the
      // closest effective emitter. Its intensity uses the same source radius.
      let best = Infinity;
      for (const [cell, radius] of seeds) {
        const x = origin[0] + (cell & 63),
          y = origin[1] + (cell >> 12),
          z = origin[2] + ((cell >> 6) & 63);
        const [dx, dy, dz] = MATERIALS[store.at(x, y, z)].light?.offset ?? [0.5, 0.5, 0.5];
        const dist = Math.hypot(x + dx - eye[0], y + dy - eye[1], z + dz - eye[2]) / radius;
        if (dist < best) {
          this.fallback = [x + dx, y + dy, z + dz, -radius];
          best = dist;
        }
      }
      gl.activeTexture(gl.TEXTURE0);
      return;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    floodLampLight(store, origin, seeds, this.levels, this.pixels);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      WIDTH,
      WIDTH,
      gl.LUMINANCE,
      gl.UNSIGNED_BYTE,
      this.pixels,
    );
    gl.activeTexture(gl.TEXTURE0);
  }

  bind(p, eye) {
    const gl = this.gl;
    gl.uniform1i(p.lampMap, 3);
    const origin = this.fallback ?? this.origin;
    gl.uniform4f(
      p.lampOrigin,
      origin[0] - eye[0],
      origin[1] - eye[1],
      origin[2] - eye[2],
      this.fallback ? origin[3] : +this.active,
    );
    if (!this.active || this.unavailable) return;
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.activeTexture(gl.TEXTURE0);
  }

  dispose() {
    if (this.texture) this.gl.deleteTexture(this.texture);
  }
}

export const lampGLSL = `
uniform sampler2D lampMap;
uniform vec4 lampOrigin, beamOrigin;
uniform vec3 beamDirection;
float sliceLight(float y, vec2 xz) {
  vec2 tile = vec2(mod(y, 8.), floor(y/8.));
  return texture2D(lampMap, (tile*64. + xz)/512.).r;
}
vec3 localLight(vec3 offset, vec3 normal) {
  vec3 light = vec3(0.);
  if (lampOrigin.w > .5) {
    vec3 p = offset + normal*.48 - lampOrigin.xyz;
    vec3 edge = min(p, 64.-p);
    float fade = smoothstep(.5, 7., min(edge.x,min(edge.y,edge.z)));
    if (fade > 0.) {
      float y = p.y-.5;
      float glow = mix(sliceLight(floor(y),p.xz),sliceLight(ceil(y),p.xz),fract(y));
      light += vec3(2.25,1.30,.54)*glow*glow*fade;
    }
  }
  if (lampOrigin.w < 0.) {
    float glow = max(0., -lampOrigin.w - length(offset-lampOrigin.xyz))/15.;
    light += vec3(2.25,1.30,.54)*glow*glow;
  }
  if (beamOrigin.w > .5) {
    vec3 ray = offset - beamOrigin.xyz;
    float dist = max(length(ray),.001);
    vec3 dir = ray/dist;
    float cone = smoothstep(.90,.978,dot(dir,beamDirection));
    float falloff = 1.-smoothstep(2.,32.,dist);
    float facing = .40 + .60*max(0.,dot(-dir,normal));
    light += vec3(1.40,1.39,1.28)*cone*falloff*falloff*facing;
  }
  return light;
}`;
