// Bake the atlas and horizon surface from the playable cells (Node 18+, Pillow).
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { loadTahoeSurvey, TOWN_MAP } from '../src/tahoe-terrain.js';
import { BLOCK, MATERIALS } from '../src/terrain.js';

const { sample, town } = await loadTahoeSurvey(async (url) => new Response(await readFile(url)));
const { minX, minZ, width } = TOWN_MAP,
  size = 2048,
  step = width / size;
const pixels = Buffer.alloc(size * size * 4);
const palette = MATERIALS.map((m) => [1, 3, 5].map((i) => parseInt(m.color.slice(i, i + 2), 16)));
for (let row = 0; row < size; row++)
  for (let col = 0; col < size; col++) {
    const x = minX + Math.floor((col + 0.5) * step),
      z = minZ + Math.floor((row + 0.5) * step);
    const c = town.column(x, z, sample(x, z));
    if (!c) continue;
    let id = c.waterLevel > c.height ? BLOCK.WATER : c.surface;
    if (c.building)
      for (let y = c.building.top; y > Math.max(c.height, c.waterLevel); y--) {
        const block = c.building.blockAt(y);
        if (block) {
          id = block;
          break;
        }
      }
    let rgb = palette[id],
      shade = 0.95;
    if (id === BLOCK.WATER) rgb = c.waterLevel - c.height > 2 ? [55, 108, 123] : [79, 134, 138];
    else if (c.biome === 'Forest') rgb = [72, 94, 70];
    else if (id === BLOCK.PINE_DUFF) rgb = [145, 132, 104];
    const grain = ((Math.imul(x, 73856093) ^ Math.imul(z, 19349663)) >>> 0) % 9;
    const offset = (row * size + col) * 4;
    for (let i = 0; i < 3; i++)
      pixels[offset + i] = Math.min(255, Math.round(rgb[i] * shade) + grain);
    pixels[offset + 3] = 255;
  }
const dir = await mkdtemp(join(tmpdir(), 'voxelia-south-'));
try {
  const path = join(dir, 'town.rgba');
  await writeFile(path, pixels);
  const result = spawnSync(
    'python3',
    [
      '-c',
      `from PIL import Image
from pathlib import Path
import sys
Image.frombytes("RGBA",(2048,2048),Path(sys.argv[1]).read_bytes()).save("assets/tahoe/town-surface.webp",quality=92,method=6)`,
      path,
    ],
    { stdio: 'inherit' },
  );
  if (result.status !== 0) throw new Error('Could not encode South Lake Tahoe surface.');
} finally {
  await rm(dir, { recursive: true, force: true });
}
