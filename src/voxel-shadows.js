import { CHUNK_SIZE, MATERIALS } from './terrain.js';

// Eight by eight Y slices form a 2D texture, so WebGL 1 can sample a 64³ volume.
const EDGE = 4 * CHUNK_SIZE;
const TILES = 8;
const ATLAS = EDGE * TILES;
const castsShadow = Uint8Array.from(MATERIALS, (m) => (m.solid && !m.transparent ? 255 : 0));

function shadowOrigin(eye) {
  return eye.map((value) => CHUNK_SIZE * Math.round(value / CHUNK_SIZE) - EDGE / 2);
}

function fillShadowAtlas(store, origin, pixels) {
  pixels.fill(0);
  const [ox, oy, oz] = origin;
  for (let dz = 0; dz < EDGE; dz += CHUNK_SIZE) {
    for (let dx = 0; dx < EDGE; dx += CHUNK_SIZE) {
      const chunk = store.chunk((ox + dx) / CHUNK_SIZE, (oz + dz) / CHUNK_SIZE);
      if (!chunk) continue;
      const bottom = Math.max(0, oy),
        top = Math.min(chunk.maxY, oy + EDGE - 1);
      for (let y = bottom; y <= top; y++) {
        const layer = y - oy;
        const tile = (layer % TILES) * EDGE + Math.floor(layer / TILES) * EDGE * ATLAS;
        for (let z = 0; z < CHUNK_SIZE; z++) {
          const dest = tile + (dz + z) * ATLAS + dx;
          const source = (y * CHUNK_SIZE + z) * CHUNK_SIZE;
          for (let x = 0; x < CHUNK_SIZE; x++) pixels[dest + x] = castsShadow[chunk.at(source + x)];
        }
      }
    }
  }
}

export class ShadowVolume {
  constructor(gl) {
    if (gl.getParameter(gl.MAX_TEXTURE_SIZE) < ATLAS) throw new Error('Shadow atlas is too large');
    this.gl = gl;
    this.texture = gl.createTexture();
    if (!this.texture) throw new Error('Could not allocate shadow texture');
    this.pixels = new Uint8Array(ATLAS * ATLAS);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.LUMINANCE,
      ATLAS,
      ATLAS,
      0,
      gl.LUMINANCE,
      gl.UNSIGNED_BYTE,
      null,
    );
    // WebGL reports failed texture storage through getError rather than throwing.
    if (gl.getError() !== gl.NO_ERROR) {
      gl.deleteTexture(this.texture);
      throw new Error('Could not allocate shadow texture storage');
    }
    this.dirty = true;
  }

  update(store, eye) {
    const origin = shadowOrigin(eye);
    if (!this.dirty && this.origin.every((v, i) => v === origin[i])) return;
    fillShadowAtlas(store, origin, this.pixels);
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      ATLAS,
      ATLAS,
      gl.LUMINANCE,
      gl.UNSIGNED_BYTE,
      this.pixels,
    );
    this.origin = origin;
    this.dirty = false;
  }

  bind(program) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform1i(program.occupancy, 0);
    gl.uniform3fv(program.shadowOrigin, this.origin);
  }

  dispose() {
    this.gl.deleteTexture(this.texture);
  }
}

// Start just outside the rasterized surface, then walk each voxel boundary
// toward the visible sun. Shadows fade near the volume edge and at ray reach.
export const shadowGLSL = `
uniform sampler2D occupancy;
uniform vec3 shadowOrigin;
float skyVisibility(vec3 surface, vec3 direction) {
  vec3 p = surface - shadowOrigin + direction * .015;
  vec3 edge = min(p, ${EDGE}. - p);
  float edgeFade = smoothstep(0., 5., min(edge.x, min(edge.y, edge.z)));
  if (edgeFade <= 0.) return 1.;
  vec3 cell = floor(p);
  vec3 delta = 1. / max(abs(direction),vec3(.000001));
  vec3 next = abs(cell + step(vec3(0.), direction) - p) * delta;
  next = mix(vec3(1.e6), next, step(vec3(.000001),abs(direction)));
  float distanceAlongRay = 0.;
  for (int i = 0; i < 36; ++i) {
    vec2 tile = vec2(mod(cell.y, ${TILES}.), floor(cell.y / ${TILES}.));
    vec2 atlasUV = (tile * ${EDGE}. + cell.xz + .5) / ${ATLAS}.;
    if (texture2D(occupancy, atlasUV).r > .5)
      return 1. - edgeFade * (1. - smoothstep(12., 18., distanceAlongRay));
    if (next.x < next.y && next.x < next.z) {
      distanceAlongRay = next.x; next.x += delta.x; cell.x += sign(direction.x);
    } else if (next.y < next.z) {
      distanceAlongRay = next.y; next.y += delta.y; cell.y += sign(direction.y);
    } else {
      distanceAlongRay = next.z; next.z += delta.z; cell.z += sign(direction.z);
    }
    if (distanceAlongRay >= 18. || any(lessThan(cell,vec3(0.))) || any(greaterThanEqual(cell,vec3(${EDGE}.)))) break;
  }
  return 1.;
}`;
