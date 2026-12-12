import { floorDiv } from './world-coordinates.js';
import { fixtureBoxes, supportsAttachment } from './workshop.js';
import { architectureVariant } from './architecture-catalog.js';
import { BLOCK, MATERIALS, CHUNK_SIZE, WORLD_SIZE, WORLD_HEIGHT } from './terrain.js';
import { FLUIDS, fluidInfo } from './fluid-catalog.js';

const N = CHUNK_SIZE;
const AREA = N * N;
const address = (x, y, z) => (x & (N - 1)) + N * (z & (N - 1)) + AREA * y;
const chunkId = (cx, cz) => cx + ',' + cz;

// Keep a tiny emitter index on the edit chunk itself. Prepared travel windows
// and exact-coordinate rebases then carry the index together with the blocks.
function setChange(changes, index, id) {
  changes.set(index, id);
  const radius = MATERIALS[id]?.light?.radius;
  if (radius) (changes.lamps ??= new Map()).set(index, radius);
  else changes.lamps?.delete(index);
}

// Keep only the nearby generated columns. Edits use exact absolute chunk keys
// and a small integer within each chunk, including at the far edge of the world.
export class BlockStore {
  constructor(terrain, edits = {}) {
    this.terrain = terrain;
    this.frame = terrain.frame;
    this.height = terrain.height ?? WORLD_HEIGHT;
    this.chunks = new Map();
    this.replaceEdits(edits);
  }

  contains(x, y, z) {
    if (y < 0 || y >= this.height) return false;
    return this.frame
      ? this.frame.contains(x, z)
      : x >= 0 && z >= 0 && x < WORLD_SIZE && z < WORLD_SIZE;
  }

  key(x, y, z) {
    return this.frame?.cellKey(x, y, z) ?? [x, y, z].join(',');
  }

  replaceEdits(records, onChange) {
    this.edits = new Map();
    if (!onChange) this.chunks.clear();
    const min = this.frame?.min ?? 0n,
      max = this.frame?.max ?? BigInt(WORLD_SIZE);
    for (const key in records) {
      const id = records[key];
      const match = /^(-?\d{1,21}),(\d{1,4}),(-?\d{1,21})$/.exec(key);
      if (!match || !Number.isInteger(id) || !MATERIALS[id]) continue;
      const x = BigInt(match[1]),
        y = Number(match[2]),
        z = BigInt(match[3]);
      if (x < min || x >= max || z < min || z >= max || y >= this.height) continue;
      const region = chunkId(floorDiv(x, 16n), floorDiv(z, 16n));
      if (!this.edits.has(region)) this.edits.set(region, new Map());
      setChange(this.edits.get(region), address(Number(x & 15n), y, Number(z & 15n)), id);
    }
    // When walking into an adjacent save region most loaded data overlaps.
    // Retain its meshes and notify the renderer only of actual block changes.
    for (const chunk of this.chunks.values()) {
      const key = this.frame?.chunkKey(chunk.cx, chunk.cz) ?? chunkId(chunk.cx, chunk.cz);
      const next = this.edits.get(key);
      const previous = chunk.changes;
      if (!next && !previous) continue;
      chunk.changes = next;
      chunk.maxY = chunk.base.maxY ?? this.height - 1;
      const changed = (index) =>
        onChange(
          chunk.cx * N + (index & 15),
          Math.floor(index / AREA),
          chunk.cz * N + ((index >> 4) & 15),
        );
      if (next)
        for (const [idx, id] of next) {
          chunk.maxY = Math.max(chunk.maxY, Math.floor(idx / AREA));
          if (previous?.get(idx) !== id) changed(idx);
        }
      if (previous) for (const idx of previous.keys()) if (!next?.has(idx)) changed(idx);
    }
  }

  remember(x, y, z, id) {
    if (!this.contains(x, y, z)) return;
    const cx = Math.floor(x / N),
      cz = Math.floor(z / N);
    const key = this.frame?.chunkKey(cx, cz) ?? chunkId(cx, cz);
    let changes = this.edits.get(key);
    if (!changes) this.edits.set(key, (changes = new Map()));
    const index = address(x, y, z);
    const chunk = this.chunks.get(chunkId(cx, cz));
    const before = changes.get(index) ?? chunk?.at(index);
    setChange(changes, index, id);
    if (chunk) {
      chunk.changes = changes;
      chunk.maxY = Math.max(chunk.maxY, y);
    }
    // Flow and plant edits generally do not block light. Rebuild the local
    // light field only if its sources or the accessible air actually changed.
    return (
      before === undefined ||
      occludes[before] !== occludes[id] ||
      MATERIALS[before].light?.radius !== MATERIALS[id].light?.radius
    );
  }

  *editedCells(cx, cz) {
    const edits = this.edits.get(this.frame?.chunkKey(cx, cz) ?? chunkId(cx, cz));
    if (!edits) return;
    let remaining = edits.size;
    for (const index of edits.keys()) {
      yield [cx * N + (index % N), Math.floor(index / AREA), cz * N + (Math.floor(index / N) % N)];
      if (--remaining === 0) return;
    }
  }

  chunk(cx, cz) {
    if (!this.contains(cx * N, 0, cz * N)) return null;
    const key = chunkId(cx, cz);
    let chunk = this.chunks.get(key);
    if (chunk) return chunk;
    const base = this.terrain.getChunk(cx, cz);
    const changes = this.edits.get(this.frame?.chunkKey(cx, cz) ?? key);
    let maxY = base.maxY ?? this.height - 1;
    if (changes)
      for (const index of changes.keys()) maxY = Math.max(maxY, Math.floor(index / AREA));
    const read = base.get ? (index) => base.get(index) : (index) => base[index] ?? BLOCK.AIR;
    chunk = {
      base,
      changes,
      maxY,
      cx,
      cz,
      at(index) {
        if (!this.changes) return read(index);
        const edit = this.changes.get(index);
        if (edit !== undefined) return edit;
        const id = read(index);
        const material = MATERIALS[id];
        if (material.architecture === 'door') {
          // An older save may already occupy one half of a newly generated
          // doorway or have removed the ground beneath it.
          const other = this.changes.get(index + (material.upper ? -AREA : AREA));
          const support = this.changes.get(index - (material.upper ? 2 : 1) * AREA);
          if (
            (other !== undefined &&
              other !== architectureVariant(id, { upper: !material.upper })) ||
            (support !== undefined && !supportsAttachment(support))
          )
            return BLOCK.AIR;
        }
        return id;
      },
    };
    this.chunks.set(key, chunk);
    return chunk;
  }

  at(x, y, z) {
    if (y < 0 || y >= this.height) return BLOCK.AIR;
    return this.chunk(Math.floor(x / N), Math.floor(z / N))?.at(address(x, y, z)) ?? BLOCK.AIR;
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
  if (!core || core.maxY < 0) return new Float32Array();
  const sections = new Set();
  const neighbors = [];
  const include = (lo, hi) => {
    for (let section = Math.max(0, lo) >> 4; section <= Math.min(core.maxY, hi) >> 4; section++)
      sections.add(section);
  };
  for (let dz = -1; dz <= 1; dz++)
    for (let dx = -1; dx <= 1; dx++) {
      const chunk = store.chunk(cx + dx, cz + dz);
      if (!chunk) continue;
      neighbors.push({ chunk, dx, dz });
      for (const [lo, hi] of chunk.base.bands ?? [
        [chunk.base.minY ?? 0, chunk.base.maxY ?? chunk.maxY],
      ]) {
        include(lo - 1, hi + 1);
      }
      // A higher column can expose a vertical face against a lower neighbor.
      if (core.base.minY != null && chunk.base.minY != null)
        include(chunk.base.minY - 1, core.base.minY);
      if (chunk.changes)
        for (const index of chunk.changes.keys()) {
          const y = Math.floor(index / AREA);
          include(y - 1, y + 1);
        }
    }
  const output = [];
  const glass = [];
  const signals = [];
  const shades = [1, 1, 1, 1];
  // Only the surface, structures, and modified sections can contain visible
  // faces. Retain seven lower halo layers for water-depth shading at seams.
  const halo = new Uint16Array((N + 8) * LAYER);
  for (const section of sections) {
    const bottom = section * N,
      top = Math.min(core.maxY, bottom + N - 1);
    halo.fill(0);
    for (const { chunk, dx, dz } of neighbors) {
      const loX = dx < 0 ? -1 : dx > 0 ? N : 0,
        hiX = dx === 0 ? N - 1 : loX;
      const loZ = dz < 0 ? -1 : dz > 0 ? N : 0,
        hiZ = dz === 0 ? N - 1 : loZ;
      for (let y = Math.max(0, bottom - 7); y <= Math.min(top + 1, chunk.maxY); y++)
        for (let z = loZ; z <= hiZ; z++) {
          let dst = (y - bottom + 7) * LAYER + (z + 1) * PAD + loX + 1;
          let src = address(loX, y, z);
          for (let x = loX; x <= hiX; x++) halo[dst++] = chunk.at(src++);
        }
    }
    for (let y = bottom; y <= top; y++)
      for (let z = 0; z < N; z++) {
        let cell = (y - bottom + 7) * LAYER + (z + 1) * PAD + 1;
        for (let x = 0; x < N; x++, cell++) {
          const id = halo[cell];
          if (id === BLOCK.AIR) continue;
          if (MATERIALS[id].fixture) {
            if (MATERIALS[id].signal) {
              const lift = id === BLOCK.BEACON ? 0.73 : 0.54;
              signals.push([cx * N + x + 0.5, y + lift, cz * N + z + 0.5, id]);
            }
            shades.fill(1);
            for (const { material, lo, hi, vertices } of fixtureBoxes(
              id,
              store,
              cx * N + x,
              y,
              cz * N + z,
            )) {
              for (let face = 0; face < 6; face++) {
                // Hide shared edges between coplanar panels in adjacent cells.
                const axis = MATERIALS[id].thinAxis;
                if (
                  axis !== undefined &&
                  Math.floor(face / 2) !== axis &&
                  halo[cell + NORMAL_OFFSETS[face]] === id
                )
                  continue;
                const corners = FACES[face][1].map((p) =>
                  vertices
                    ? vertices[p[0] + 2 * p[1] + 4 * p[2]]
                    : p.map((n, i) => (n ? hi[i] : lo[i])),
                );
                // Keep a consistent texel size on chair legs, flues, and narrow rails.
                const uv = corners.map((p) => [
                  face < 2 ? p[2] : p[0],
                  face === 2 || face === 3 ? p[2] : p[1],
                ]);
                const buffer = material === BLOCK.GLASS ? glass : output;
                if (MATERIALS[id].sway)
                  corners.forEach((p, i) => {
                    shades[i] = -1 - p[1];
                  });
                appendQuad(buffer, corners, x, y, z, face, material, shades, uv);
              }
            }
            if (MATERIALS[id].sign && store.signs) {
              const key = store.key(cx * N + x, y, cz * N + z);
              for (const face of store.signs.faces(key, MATERIALS[id]))
                appendQuad(output, face, x, y, z, 4, BLOCK.SIGN_INK, shades);
            }
            continue;
          }
          if (plants.has(id)) {
            shades.fill(1);
            for (const quad of PLANT_QUADS) {
              quad.forEach((p, i) => {
                shades[i] = -1 - p[1];
              });
              appendQuad(output, quad, x, y, z, 6, id, shades);
            }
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
            appendQuad(id === BLOCK.GLASS ? glass : output, corners, x, y, z, f, id, shades);
          }
        }
      }
  }
  // Opaque surfaces and glazing share one GPU buffer, with glass drawn after actors.
  const data = new Float32Array(output.length + glass.length);
  data.set(output);
  data.set(glass, output.length);
  data.glassStart = output.length / 8;
  data.signals = signals;
  return data;
}
