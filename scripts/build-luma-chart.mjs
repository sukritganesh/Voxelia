// Bake both north-up chart sheets directly from the playable metre grid.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BLOCK, MATERIALS } from '../src/terrain.js';
import { LUMA_BOUNDS, LUMA_CITY_EDGE } from '../src/luma-coast.js';
import { portoLuma } from '../src/luma-world.js';

const world = portoLuma();
const directory = fileURLToPath(new URL('../assets/luma/', import.meta.url));
mkdirSync(directory, { recursive: true });
const colors = MATERIALS.map(({ color }) =>
  [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)),
);
const encode = `import sys
from PIL import Image
size = int(sys.argv[1])
with open(sys.argv[3], 'rb') as pixels:
    Image.frombytes("RGB", (size, size), pixels.read()).save(sys.argv[2], quality=90, method=6)`;

for (const [name, size, min, span] of [
  ['coast', 1024, LUMA_BOUNDS.minX, LUMA_BOUNDS.maxX - LUMA_BOUNDS.minX + 1],
  ['city', 2048, -LUMA_CITY_EDGE, 2 * LUMA_CITY_EDGE],
]) {
  const rgb = Buffer.alloc(size * size * 3);
  const levels = new Int16Array(size * size);
  const step = span / size;
  for (let j = 0; j < size; j++) {
    const z = min + Math.floor((j + 0.5) * step);
    for (let i = 0; i < size; i++) {
      const x = min + Math.floor((i + 0.5) * step);
      const natural = world.sample(x, z);
      const col = world.town.column(x, z, natural) ?? natural;
      const depth = Math.max(0, col.waterLevel - col.height);
      let y = Math.max(col.waterLevel, col.height);
      let color = colors[col.fixture ?? col.surface];
      if (depth) {
        const t = 1 - Math.exp(-depth / 11);
        color = [105 - 83 * t, 204 - 111 * t, 183 - 65 * t];
      }
      if (col.building) {
        for (let h = col.building.top; h > y; h--) {
          const id = col.building.blockAt(h);
          if (id && id !== BLOCK.GLASS) {
            y = h;
            color = colors[id];
            break;
          }
        }
      }
      const at = j * size + i;
      levels[at] = y;
      const relief = (i ? y - levels[at - 1] : 0) + (j ? y - levels[at - size] : 0);
      // Light from the upper left makes both roof ridges and coastal relief legible.
      const light = Math.max(0.72, Math.min(1.11, 1 + (0.27 * relief) / step));
      for (let k = 0; k < 3; k++) rgb[at * 3 + k] = Math.min(255, color[k] * light);
    }
  }
  const scratch = mkdtempSync(join(tmpdir(), 'luma-chart-'));
  try {
    const path = join(scratch, 'pixels.rgb');
    writeFileSync(path, rgb);
    const result = spawnSync(
      'python3',
      ['-c', encode, String(size), directory + name + '.webp', path],
      { stdio: 'inherit' },
    );
    if (result.status !== 0) throw new Error('Could not encode ' + name);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
