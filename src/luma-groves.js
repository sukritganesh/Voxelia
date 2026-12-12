import { BLOCK } from './terrain.js';
import { liveCoverageGLSL } from './airport-horizon.js';
import { LUMA_BOUNDS, lumaCoastColumn, lumaTreeAnchors } from './luma-coast.js';

const TILE = 192,
  CELL_BYTES = 10;
const REACH = { performance: 500, balanced: 750, high: 950 };
const ROOT_PAD = 6;
const wood = new Set([
  BLOCK.WOOD,
  BLOCK.PALM_TRUNK,
  BLOCK.PALM_FRONDS,
  BLOCK.LEAVES,
  BLOCK.WILLOW_FOLIAGE,
  BLOCK.ASPEN_LEAVES,
]);
const bark = [150, 126, 93],
  palm = [68, 137, 83];
const canopy = { orchard: [116, 148, 77], mangrove: [86, 124, 70], broadleaf: [65, 117, 70] };
const spokes = Array.from({ length: 8 }, (_, i) => [
  Math.cos((i * Math.PI) / 4),
  Math.sin((i * Math.PI) / 4),
]);

// Exact region coordinates remain inside a signed short at quarter-metre
// resolution. Each individual tree needs at most 108 vertices, even in a grove.
export function groveGeometry(trees) {
  const packed = new ArrayBuffer(trees.length * 108 * CELL_BYTES);
  const shorts = new Int16Array(packed),
    bytes = new Uint8Array(packed);
  let length = 0;
  function vertex(point, tint, light) {
    const j = length / 2;
    for (let k = 0; k < 3; k++) {
      shorts[j + k] = Math.round(4 * point[k]);
      bytes[length + 6 + k] = Math.round(tint[k] * light);
    }
    length += CELL_BYTES;
  }
  for (const { x, z, base, height, seed, type } of trees) {
    const variation = 0.93 + (seed % 17) * 0.008;
    const triangle = (a, b, c, tint, light) => {
      for (const point of [a, b, c]) vertex(point, tint, light * variation);
    };
    const cx = x + 0.5,
      cz = z + 0.5;
    const top = base + height;
    const tx = cx + (type === 'palm' ? (seed & 1 ? 1 : -1) : 0);
    const tz = cz + (type === 'palm' && seed & 2 ? 1 : 0);
    const crown = [tx, top + 1, tz];
    // Two crossed faces keep a thin trunk visible from any azimuth.
    for (const [dx, dz] of [
      [0.5, 0],
      [0, 0.5],
    ]) {
      const a = [cx - dx, base - 1, cz - dz],
        b = [cx + dx, base - 1, cz + dz];
      const c = [tx + dx, top, tz + dz],
        d = [tx - dx, top, tz - dz];
      triangle(a, b, c, bark, 0.84);
      triangle(a, c, d, bark, 0.84);
    }
    if (type === 'palm') {
      // Broad at the shoulder and tapered at the tip, the fronds have an
      // upturned ridge and a drooping outer section visible from water level.
      for (let i = 0; i < spokes.length; i++) {
        const [dx, dz] = spokes[i];
        const reach = i % 2 === 0 ? 5.6 : 4.9;
        const mid = reach * 0.49,
          width = 0.97;
        const left = [tx + dx * mid - dz * width, top + 0.8, tz + dz * mid + dx * width];
        const right = [tx + dx * mid + dz * width, top + 0.8, tz + dz * mid - dx * width];
        const ridge = [tx + dx * mid, top + 1.5, tz + dz * mid];
        const tip = [tx + dx * reach, top - 1.6, tz + dz * reach];
        triangle(crown, left, right, palm, 1.04);
        triangle(left, ridge, tip, palm, 0.93);
        triangle(ridge, right, tip, palm, 1.08);
      }
    } else {
      const radius = type === 'orchard' ? 3.1 : 4.2;
      const tint = canopy[type];
      const high = [cx, top + 2.7, cz],
        low = [cx, top - 2.3, cz];
      const upper = [],
        rim = [];
      for (let i = 0; i < spokes.length; i++) {
        const [dx, dz] = spokes[i];
        const lobe = ((seed >>> (i * 3)) & 7) / 7;
        const r = radius * (0.92 + 0.15 * lobe);
        upper.push([cx + dx * r * 0.71, top + 1.2 + 0.65 * lobe, cz + dz * r * 0.71]);
        rim.push([cx + dx * r, top - 0.8 + 0.45 * lobe, cz + dz * r]);
      }
      for (let i = 0; i < spokes.length; i++) {
        const j = (i + 1) % spokes.length;
        const shade = 0.95 + 0.07 * spokes[i][0];
        triangle(high, upper[i], upper[j], tint, 1.08);
        triangle(upper[i], rim[i], rim[j], tint, shade);
        triangle(upper[i], rim[j], upper[j], tint, shade);
        triangle(low, rim[j], rim[i], tint, 0.81);
      }
    }
  }
  return bytes.subarray(0, length);
}

// A build or removal in a saved chunk can change the tree's silhouette.
// Check only edited voxels that overlap this tree's native trunk/crown.
function modified(tree, edits) {
  for (let cz = (tree.z - ROOT_PAD) >> 4; cz <= (tree.z + ROOT_PAD) >> 4; cz++) {
    for (let cx = (tree.x - ROOT_PAD) >> 4; cx <= (tree.x + ROOT_PAD) >> 4; cx++) {
      const cells = edits.get(cx + ',' + cz);
      if (!cells) continue;
      for (const [i, id] of cells) {
        const y = Math.floor(i / 256);
        if (y < tree.base || y > tree.base + tree.height + 3) continue;
        const x = cx * 16 + (i & 15),
          z = cz * 16 + ((i >> 4) & 15);
        if (Math.abs(x - tree.x) > ROOT_PAD || Math.abs(z - tree.z) > ROOT_PAD) continue;
        const natural = lumaCoastColumn(x, z).building?.blockAt(y);
        if (natural !== id && wood.has(natural)) return true;
      }
    }
  }
  return false;
}

export function groveTile(tx, tz, edits) {
  const trees = Array.from(lumaTreeAnchors(tx * TILE, tz * TILE, (tx + 1) * TILE, (tz + 1) * TILE));
  return groveGeometry(edits.size ? trees.filter((tree) => !modified(tree, edits)) : trees);
}

const tileKey = (x, z) => x + 128 * z;

export class LumaGroves {
  constructor(gl, compile, camera, light) {
    this.gl = gl;
    this.tiles = new Map();
    this.program = compile(
      gl,
      `
      attribute vec3 pos,tint;
      varying mediump vec3 color,delta;
      uniform vec2 shift;
      ${camera}
      void main(){
        vec3 point = pos*.25 + vec3(shift.x,0.,shift.y);
        delta=(point-eye)/1024.;
        color=tint;
        gl_Position=project(point);
        gl_Position.z=gl_Position.w-.08;
      }`,
      `
      precision mediump float;
      varying mediump vec3 color,delta;
      uniform float reach;
      ${liveCoverageGLSL}
      ${light}
      void main(){
        float dist=length(delta);
        if(dist>=reach || liveSurface(delta)) discard;
        // A sparse, fixed screen-door transition avoids a hard tree line
        // at the outer limit. The nearer canopy stays fully opaque.
        float fade = smoothstep(reach*.76,reach,dist);
        float threshold=mod(gl_FragCoord.x*3.+gl_FragCoord.y*5.,8.)/8.;
        if(fade>threshold+.06) discard;
        vec3 lit=color*terrainTint();
        gl_FragColor=vec4(mix(lit,horizonColor(),.72*(1.-exp(-dist*.24))),1.);
      }`,
      ['pos', 'tint'],
      [
        'eye',
        'rightV',
        'upV',
        'forwardV',
        'lens',
        'skyLevels',
        'sunlight',
        'shift',
        'chunkMask',
        'eyeInChunk',
        'reach',
      ],
    );
  }

  clear() {
    for (const tile of this.tiles.values()) if (tile.buffer) this.gl.deleteBuffer(tile.buffer);
    this.tiles.clear();
  }

  invalidate(x, z) {
    if (!this.origin) return;
    const wx = x - this.origin.x,
      wz = z - this.origin.z;
    for (
      let tx = Math.floor((wx - ROOT_PAD) / TILE);
      tx <= Math.floor((wx + ROOT_PAD) / TILE);
      tx++
    )
      for (
        let tz = Math.floor((wz - ROOT_PAD) / TILE);
        tz <= Math.floor((wz + ROOT_PAD) / TILE);
        tz++
      ) {
        const key = tileKey(tx, tz),
          tile = this.tiles.get(key);
        if (tile?.buffer) this.gl.deleteBuffer(tile.buffer);
        this.tiles.delete(key);
      }
  }

  draw(store, eye, forward, quality, setup, bindCoverage) {
    const origin = store.frame.toLocal(0, 0);
    this.origin = origin;
    if (store.edits !== this.edits) {
      this.clear();
      this.edits = store.edits;
    }
    if (!origin) return;
    const x = eye[0] - origin.x,
      z = eye[2] - origin.z;
    const range = REACH[quality],
      radius = range + TILE * 0.72;
    if (
      x < LUMA_BOUNDS.minX - radius ||
      x > LUMA_BOUNDS.maxX + radius ||
      z < LUMA_BOUNDS.minZ - radius ||
      z > LUMA_BOUNDS.maxZ + radius ||
      eye[1] > 290 + range
    )
      return;
    const gx = Math.floor(x / TILE),
      gz = Math.floor(z / TILE);
    const ring = Math.ceil(radius / TILE);
    if (gx !== this.gx || gz !== this.gz || ring !== this.ring) {
      for (const [key, tile] of this.tiles) {
        if (Math.abs(tile.tx - gx) <= ring && Math.abs(tile.tz - gz) <= ring) continue;
        if (tile.buffer) this.gl.deleteBuffer(tile.buffer);
        this.tiles.delete(key);
      }
      this.gx = gx;
      this.gz = gz;
      this.ring = ring;
    }
    const { gl, program: p } = this;
    setup(p);
    bindCoverage(p);
    gl.uniform1f(p.reach, range / 1024);
    gl.uniform2f(p.shift, origin.x, origin.z);
    gl.enableVertexAttribArray(p.pos);
    gl.enableVertexAttribArray(p.tint);
    let missing,
      nearest = Infinity;
    for (let tz = gz - ring; tz <= gz + ring; tz++)
      for (let tx = gx - ring; tx <= gx + ring; tx++) {
        const dx = (tx + 0.5) * TILE - x,
          dz = (tz + 0.5) * TILE - z;
        const distance = dx * dx + dz * dz;
        if (
          distance > radius * radius ||
          dx * forward[0] + dz * forward[2] + (145 - eye[1]) * forward[1] < -215
        )
          continue;
        const key = tileKey(tx, tz),
          tile = this.tiles.get(key);
        if (!tile) {
          if (distance < nearest) {
            nearest = distance;
            missing = { key, tx, tz };
          }
        } else if (tile.buffer) {
          gl.bindBuffer(gl.ARRAY_BUFFER, tile.buffer);
          gl.vertexAttribPointer(p.pos, 3, gl.SHORT, false, CELL_BYTES, 0);
          gl.vertexAttribPointer(p.tint, 3, gl.UNSIGNED_BYTE, true, CELL_BYTES, 6);
          gl.drawArrays(gl.TRIANGLES, 0, tile.count);
        }
      }
    gl.disableVertexAttribArray(p.pos);
    gl.disableVertexAttribArray(p.tint);
    // Limit generation and upload to one 192-metre tile per animation frame.
    if (missing) {
      const data = groveTile(missing.tx, missing.tz, store.edits);
      if (data.length) {
        missing.buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, missing.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        missing.count = data.length / CELL_BYTES;
      }
      this.tiles.set(missing.key, missing);
    }
  }

  dispose() {
    this.clear();
    this.gl.deleteProgram(this.program.program);
  }
}
