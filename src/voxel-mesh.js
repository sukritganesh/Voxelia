import { fixtureBoxes } from './workshop.js';
import { BLOCK, MATERIALS, CHUNK_SIZE, WORLD_SIZE, WORLD_HEIGHT } from './terrain.js';
import { FLUIDS, fluidInfo } from './fluid-catalog.js';

const N = CHUNK_SIZE;
const AREA = N * N;
const LIMIT = WORLD_SIZE / N;
const idForChunk = (cx, cz) => cx + cz * LIMIT;
const address = (x, y, z) => (x & (N - 1)) + N * (z & (N - 1)) + AREA * y;
const valid = (x, y, z) =>
  x >= 0 && z >= 0 && y >= 0 && x < WORLD_SIZE && z < WORLD_SIZE && y < WORLD_HEIGHT;

// Cache generated columns and apply saved edits on first access. Evicting a
// column discards its working copy while retaining its edits for the next visit.
export class BlockStore {
  constructor(terrain, edits = {}) {
    this.terrain = terrain;
    this.edits = new Map();
    this.chunks = new Map();
    for (const [key, id] of Object.entries(edits ?? {})) {
      const coords = key.split(',').map(Number);
      if (
        coords.length === 3 &&
        coords.every(Number.isInteger) &&
        MATERIALS[id] &&
        valid(...coords)
      ) {
        this.remember(...coords, id);
      }
    }
  }

  remember(x, y, z, id) {
    const key = idForChunk(Math.floor(x / N), Math.floor(z / N));
    if (!this.edits.has(key)) this.edits.set(key, new Map());
    this.edits.get(key).set(address(x, y, z), id);
    const chunk = this.chunks.get(key);
    if (chunk) {
      if (!chunk.owned) {
        chunk.data = chunk.data.slice();
        chunk.owned = true;
      }
      chunk.data[address(x, y, z)] = id;
      if (id) chunk.maxY = Math.max(chunk.maxY, y);
    }
  }

  // Iterate the edits present at activation, even if the simulation adds more
  // entries to this chunk between calls to the iterator.
  *editedCells(cx, cz) {
    const edits = this.edits.get(idForChunk(cx, cz));
    if (!edits) return;
    let remaining = edits.size;
    for (const index of edits.keys()) {
      yield [cx * N + (index % N), Math.floor(index / AREA), cz * N + (Math.floor(index / N) % N)];
      if (--remaining === 0) return;
    }
  }

  chunk(cx, cz) {
    if (cx < 0 || cz < 0 || cx >= LIMIT || cz >= LIMIT) return null;
    const key = idForChunk(cx, cz);
    let chunk = this.chunks.get(key);
    if (chunk) return chunk;
    const base = this.terrain.getChunk(cx, cz);
    const changes = this.edits.get(key);
    const data = changes ? base.slice() : base;
    let maxY = base.maxY ?? WORLD_HEIGHT - 1;
    if (changes)
      for (const [index, id] of changes) {
        data[index] = id;
        if (id) maxY = Math.max(maxY, Math.floor(index / AREA));
      }
    chunk = { data, maxY, cx, cz, owned: !!changes };
    this.chunks.set(key, chunk);
    return chunk;
  }

  at(x, y, z) {
    if (!valid(x, y, z)) return BLOCK.AIR;
    return this.chunk(Math.floor(x / N), Math.floor(z / N)).data[address(x, y, z)];
  }

  trim(cx, cz, radius) {
    for (const [key, chunk] of this.chunks) {
      if (Math.abs(chunk.cx - cx) > radius || Math.abs(chunk.cz - cz) > radius)
        this.chunks.delete(key);
    }
  }
}

// Vertices are counterclockwise when viewed from outside each face.
const FACES = [
  [
    [1, 0, 0],
    [
      [1, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ],
  ],
  [
    [-1, 0, 0],
    [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
  ],
  [
    [0, 1, 0],
    [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
  ],
  [
    [0, -1, 0],
    [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
  ],
  [
    [0, 0, 1],
    [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
  ],
  [
    [0, 0, -1],
    [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
  ],
];
const AXES = [
  [1, 2],
  [1, 2],
  [0, 2],
  [0, 2],
  [0, 1],
  [0, 1],
];
const UV = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
const TRI = [0, 1, 2, 0, 2, 3];
const plants = new Set(MATERIALS.filter((m) => m.object).map((m) => m.id));
const occludes = MATERIALS.map((m) => !!m && m.solid && !m.transparent);
const PLANT_QUADS = [
  [
    [0.1, 0, 0.1],
    [0.9, 0, 0.9],
    [0.9, 0.92, 0.9],
    [0.1, 0.92, 0.1],
  ],
  [
    [0.9, 0, 0.1],
    [0.1, 0, 0.9],
    [0.1, 0.92, 0.9],
    [0.9, 0.92, 0.1],
  ],
];
const PAD = N + 2,
  LAYER = PAD * PAD;
const STEP = [1, LAYER, PAD];
const NORMAL_OFFSETS = [1, -1, LAYER, -LAYER, PAD, -PAD];
const AO = [1, 0.86, 0.73, 0.61];

function appendQuad(output, corners, x, y, z, face, id, shades, uv = UV) {
  for (const i of TRI) {
    const p = corners[i];
    output.push(x + p[0], y + p[1], z + p[2], uv[i][0], uv[i][1], face, id, shades[i]);
  }
}

// One exposed face connects each pair of liquid levels; equal-height internal
// faces are omitted, including where a stream crosses a chunk boundary.
function appendFluid(output, halo, cell, x, y, z, fluid, shades) {
  const renderedId = FLUIDS[fluid.kind].source;
  for (let face = 0; face < 6; face++) {
    const adjacent = halo[cell + NORMAL_OFFSETS[face]];
    if (occludes[adjacent] || (face === 3 && y === 0)) continue;
    const neighbor = fluidInfo(adjacent);
    const same = neighbor?.kind === fluid.kind;
    if (same && (face === 3 || face === 2 || neighbor.height >= fluid.height)) continue;
    const low = same ? neighbor.height : 0;
    let depth = 1;
    if (face === 2 && fluid.kind === 'water') {
      while (depth < 7 && fluidInfo(halo[cell - depth * LAYER])?.kind === 'water') depth++;
      shades.fill(depth / 7);
    } else shades.fill(0.9);
    const corners = FACES[face][1];
    for (const i of TRI) {
      const p = corners[i];
      output.push(
        x + p[0],
        y + (p[1] ? fluid.height : low),
        z + p[2],
        UV[i][0],
        UV[i][1],
        face,
        renderedId,
        shades[i],
      );
    }
  }
}

export function buildMesh(store, cx, cz) {
  const core = store.chunk(cx, cz);
  const maxY = core.maxY;
  // A one-block halo makes seam tests and per-vertex ambient occlusion cheap.
  const halo = new Uint8Array((maxY + 3) * LAYER);
  for (let dz = -1; dz <= 1; dz++)
    for (let dx = -1; dx <= 1; dx++) {
      const neighbor = store.chunk(cx + dx, cz + dz);
      if (!neighbor) continue;
      const loX = dx < 0 ? -1 : dx > 0 ? N : 0;
      const hiX = dx === 0 ? N - 1 : loX;
      const loZ = dz < 0 ? -1 : dz > 0 ? N : 0;
      const hiZ = dz === 0 ? N - 1 : loZ;
      const height = Math.min(maxY + 1, neighbor.maxY);
      for (let y = 0; y <= height; y++)
        for (let z = loZ; z <= hiZ; z++) {
          let dst = (y + 1) * LAYER + (z + 1) * PAD + loX + 1;
          let src = address(loX, y, z);
          for (let x = loX; x <= hiX; x++) halo[dst++] = neighbor.data[src++];
        }
    }
  const output = [];
  const shades = [1, 1, 1, 1];
  for (let y = 0; y <= maxY; y++)
    for (let z = 0; z < N; z++) {
      let cell = (y + 1) * LAYER + (z + 1) * PAD + 1;
      for (let x = 0; x < N; x++, cell++) {
        const id = halo[cell];
        if (id === BLOCK.AIR) continue;
        if (MATERIALS[id].fixture) {
          shades.fill(1);
          for (const { material, lo, hi } of fixtureBoxes(id)) {
            for (let face = 0; face < 6; face++) {
              const corners = FACES[face][1].map((p) => p.map((n, i) => (n ? hi[i] : lo[i])));
              // Keep a consistent texel size on chair legs, flues, and narrow rails.
              const uv = corners.map((p) => [
                face < 2 ? p[2] : p[0],
                face === 2 || face === 3 ? p[2] : p[1],
              ]);
              appendQuad(output, corners, x, y, z, face, material, shades, uv);
            }
          }
          continue;
        }
        if (plants.has(id)) {
          shades.fill(1);
          for (const quad of PLANT_QUADS) appendQuad(output, quad, x, y, z, 6, id, shades);
          continue;
        }
        const fluid = fluidInfo(id);
        if (fluid) {
          appendFluid(output, halo, cell, x, y, z, fluid, shades);
          continue;
        }
        for (let f = 0; f < 6; f++) {
          if (f === 3 && y === 0) continue;
          const other = cell + NORMAL_OFFSETS[f],
            adjacent = halo[other];
          if (occludes[adjacent] || adjacent === id) continue;
          const corners = FACES[f][1],
            [a, b] = AXES[f];
          for (let i = 0; i < 4; i++) {
            const da = corners[i][a] ? STEP[a] : -STEP[a];
            const db = corners[i][b] ? STEP[b] : -STEP[b];
            const sideA = +occludes[halo[other + da]],
              sideB = +occludes[halo[other + db]];
            const corner = +occludes[halo[other + da + db]];
            shades[i] = AO[sideA && sideB ? 3 : sideA + sideB + corner] ?? 1;
          }
          appendQuad(output, corners, x, y, z, f, id, shades);
        }
      }
    }
  return new Float32Array(output);
}
