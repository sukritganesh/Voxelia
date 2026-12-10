// Bake the flyover ground at one sample per playable metre. The horizon draws
// the surveyed houses separately. Streets, docks and the gated bridge stay on the map.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { BLOCK, MATERIALS } from '../src/terrain.js';
import { KEYS_MAP, loadTahoeSurvey } from '../src/tahoe-terrain.js';

const palette = MATERIALS.map(({ color }) =>
  [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16)),
);
// Tahoe's near terrain shader gives grass a cooler top face than the generic material.
palette[BLOCK.GRASS] = [103, 124, 82];
const forestFloor = [79, 101, 77];

// Match the near water shader's depth-dependent colour and ambient shading.
// Precompute all seven water depths instead of baking sunlight or moving waves.
const water = Array.from({ length: 8 }, (_, depth) => {
  const ao = depth / 7;
  const light = 0.77 + 0.23 * ao;
  return [0.27, 0.56, 0.54].map((shallow, i) => {
    const deep = [0.115, 0.34, 0.455][i];
    return Math.round(255 * light * (shallow * (1 - ao) + deep * ao));
  });
});

const { sample, town } = await loadTahoeSurvey(async (url) => new Response(await readFile(url)));
const { minX, minZ, width, height } = KEYS_MAP;
const pixels = Buffer.alloc(width * height * 4);
for (let row = 0; row < height; row++) {
  const z = minZ + row;
  for (let col = 0; col < width; col++) {
    const x = minX + col;
    const c = town.column(x, z, sample(x, z), false);
    if (!c) continue;
    const depth = Math.max(0, Math.min(7, c.waterLevel - c.height));
    // The only above-ground structures within this window after excluding
    // surveyed houses are the waterfront piers and bridge. Both have solid tops.
    const id = c.building?.blockAt(c.building.top) || (depth ? BLOCK.WATER : c.surface);
    const rgb =
      id === BLOCK.WATER ? water[depth] : c.biome === 'Forest' ? forestFloor : palette[id];
    const noise = ((Math.imul(x, 73856093) ^ Math.imul(z, 19349663)) >>> 0) % 7;
    const grain = (noise - 3) * (id === BLOCK.WATER ? 0.35 : 1);
    const dest = (row * width + col) * 4;
    for (let i = 0; i < 3; i++) pixels[dest + i] = rgb[i] + grain;
    pixels[dest + 3] = 255;
  }
}

// Subpixel resampling preserves thin finger piers and crosswalks in a 2048 px
// power-of-two texture. Transparent cells retain the underlying basin imagery.
const output = fileURLToPath(new URL('../assets/tahoe/keys-surface.webp', import.meta.url));
const dir = await mkdtemp(join(tmpdir(), 'voxelia-keys-'));
try {
  const raw = join(dir, 'ground.rgba');
  await writeFile(raw, pixels);
  const result = spawnSync(
    'python3',
    [
      '-c',
      `from pathlib import Path
from PIL import Image
import sys
width, height = map(int, sys.argv[1:3])
image = Image.frombytes("RGBA", (width, height), Path(sys.argv[3]).read_bytes())
image.resize((2048, 2048), Image.Resampling.LANCZOS).save(sys.argv[4], quality=95, method=6)`,
      String(width),
      String(height),
      raw,
      output,
    ],
    { stdio: 'inherit' },
  );
  if (result.status !== 0) throw result.error ?? new Error('Could not encode the Keys flyover map.');
} finally {
  await rm(dir, { recursive: true, force: true });
}
