// Bake a map and a distant mesh from the same metre cells used by the game.
// Run from the repo root using Node 22+ and Python with Pillow installed.
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { airportToSurvey, AIRPORT_RUNWAY } from '../src/airport-pavement.js';
import { airportColumn } from '../src/tahoe-airport.js';
import { AIRPORT_MAP, loadTahoeRelief } from '../src/tahoe-terrain.js';
import { loadAirportCover } from './airport-cover.mjs';
import { BLOCK, MATERIALS } from '../src/terrain.js';

const sample = await loadTahoeRelief(async (url) => new Response(await readFile(url)));
const cover = await loadAirportCover();
const { minX, minZ, width, height } = AIRPORT_MAP;
const pixels = Buffer.alloc(width * height * 4);
const occupied = new Map(),
  lights = [];
const palette = MATERIALS.map((m) => Number.parseInt(m.color.slice(1), 16));
const layer = width * height;
for (let z = minZ; z < minZ + height; z++) {
  for (let x = minX; x < minX + width; x++) {
    const natural = sample(x, z);
    const site = airportColumn(x, z, natural);
    const pixel = (z - minZ) * width + x - minX;
    // Rotate the classified cover along with the field, then taper the rotation
    // into the original surveyed woodland outside the airport precinct.
    const { north, south } = AIRPORT_RUNWAY;
    const border = Math.hypot(
      Math.max(north.x - 340 - x, 0, x - north.x - 135),
      Math.max(north.z - 76 - z, 0, z - south.z - 76),
    );
    const t = Math.max(0, 1 - border / 300);
    const source = t ? airportToSurvey(x, z) : { x, z };
    const blend = t * t * (3 - 2 * t);
    const coverX = x + blend * (source.x - x),
      coverZ = z + blend * (source.z - z);
    if (!site?.clear) {
      if (natural.waterLevel <= natural.height)
        pixels.writeUInt32BE(cover(coverX, coverZ), pixel * 4);
      continue;
    }
    let roof = site.surface;
    if (site.fixture) lights.push([x, site.height + 1, z, site.fixture]);
    if (site.building) {
      const b = site.building;
      for (let y = b.base + 1; y <= b.top; y++) {
        const id = b.blockAt(y);
        if (!id) continue;
        if (MATERIALS[id].signal) lights.push([x, y, z, id]);
        else occupied.set(y * layer + pixel, id);
        roof = id;
      }
    }
    const color = roof === BLOCK.GRASS ? cover(coverX, coverZ, true) : palette[roof] * 256 + 255;
    pixels.writeUInt32BE(color, pixel * 4);
  }
}
const scratch = await mkdtemp(join(tmpdir(), 'voxelia-field-'));
try {
  const raw = join(scratch, 'surface.rgba');
  await writeFile(raw, pixels);
  const image = spawnSync(
    'python3',
    [
      '-c',
      `
from PIL import Image
from pathlib import Path
import sys
im=Image.frombytes('RGBA',(int(sys.argv[1]),int(sys.argv[2])),Path(sys.argv[3]).read_bytes())
im.resize((1024,2048),Image.Resampling.LANCZOS).save('assets/tahoe/airport-surface.webp',quality=94,method=6,alpha_quality=95)
`,
      String(width),
      String(height),
      raw,
    ],
    { stdio: 'inherit' },
  );
  if (image.error || image.status !== 0)
    throw image.error ?? Error('Could not write airfield surface');
} finally {
  await rm(scratch, { recursive: true, force: true });
}

// Each plane is a sparse 2D material grid. Merge adjoining coplanar faces to
// keep the airport visible for kilometres without streaming distant voxel chunks.
const planes = Array.from({ length: 6 }, () => new Map());
const strides = [1, -1, layer, -layer, width, -width];
const row = 32768;
for (const [key, id] of occupied) {
  const y = Math.floor(key / layer),
    pixel = key % layer;
  const x = minX + (pixel % width),
    z = minZ + Math.floor(pixel / width);
  for (let dir = 0; dir < 6; dir++) {
    if (occupied.has(key + strides[dir])) continue;
    const axis = dir >> 1;
    const plane = [x, y, z][axis] + (dir % 2 === 0 ? 1 : 0);
    const u = axis === 0 ? z : x,
      v = axis === 1 ? z : y;
    let cells = planes[dir].get(plane);
    if (!cells) planes[dir].set(plane, (cells = new Map()));
    cells.set(v * row + u, id);
  }
}
const faces = [];
for (const [dir, group] of planes.entries())
  for (const [plane, cells] of group) {
    for (const k of [...cells.keys()].sort((a, b) => a - b)) {
      const id = cells.get(k);
      if (id === undefined) continue;
      let w = 1,
        h = 1;
      while (cells.get(k + w) === id) w++;
      outer: while (true) {
        for (let i = 0; i < w; i++) if (cells.get(k + h * row + i) !== id) break outer;
        h++;
      }
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) cells.delete(k + j * row + i);
      faces.push([plane, k % row, Math.floor(k / row), w, h, dir, id]);
    }
  }
const file = Buffer.alloc(12 + faces.length * 14 + lights.length * 8);
file.write('TVL1');
file.writeUInt32LE(faces.length, 4);
file.writeUInt32LE(lights.length, 8);
let at = 12;
for (const records of [faces, lights])
  for (const record of records)
    for (const n of record) {
      file.writeInt16LE(n, at);
      at += 2;
    }
await writeFile('assets/tahoe/airport-horizon.vtz', gzipSync(file, { level: 9 }));
console.log(`Baked ${faces.length} faces and ${lights.length} signals.`);
