// Run with node --expose-gc scripts/bench-terrain.mjs. Measure generation alone
// so the results are independent of the desktop GPU and browser renderer.
import { performance } from 'node:perf_hooks';
import { createTerrain, CHUNK_SIZE, WORLD_EXTENT } from '../src/terrain.js';

const seed = 'atlas-benchmark';
const edge = WORLD_EXTENT / 2n;
const spawn = createTerrain(seed, 'highlands', { format: 2 }).getSpawn();
const trials = [
  { name: 'spawn', origin: { x: 0n, z: 0n }, x: spawn.x, z: spawn.z },
  { name: '128 m inside signed edges', origin: { x: edge - 128n, z: -edge + 128n }, x: 0, z: 0 },
  { name: 'outermost corner', origin: { x: edge - 16n, z: -edge }, x: 15, z: 0 },
];

// Pin each trial until the benchmark finishes so a later GC cannot credit a
// previous trial’s freed chunks against the current allocation.
const retained = [];

function sample({ origin, x, z }) {
  const world = createTerrain(seed, 'highlands', { format: 2, origin });
  retained.push(world);
  const cx = Math.floor(x / CHUNK_SIZE),
    cz = Math.floor(z / CHUNK_SIZE);
  globalThis.gc?.();
  const baseline = process.memoryUsage();
  const start = performance.now();
  let chunks = 0;
  for (let dz = -4; dz <= 4; dz++) {
    for (let dx = -4; dx <= 4; dx++) {
      if (!world.frame.contains((cx + dx) * CHUNK_SIZE, (cz + dz) * CHUNK_SIZE)) continue;
      world.getChunk(cx + dx, cz + dz);
      chunks++;
    }
  }
  const elapsedMs = performance.now() - start;
  globalThis.gc?.();
  const resident = process.memoryUsage();
  return {
    chunks,
    elapsedMs,
    arrayBytes: resident.arrayBuffers - baseline.arrayBuffers,
    heapBytes: resident.heapUsed - baseline.heapUsed,
  };
}

function median(results, key) {
  const values = results.map((r) => r[key]).sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)];
}

console.log('Node ' + process.version + ', 9×9 chunk square, medians of five warmed runs');
for (const site of trials) {
  sample(site);
  const results = Array.from({ length: 5 }, () => sample(site));
  const metrics = {
    chunks: results[0].chunks,
    ms: Number(median(results, 'elapsedMs').toFixed(1)),
  };
  if (globalThis.gc) {
    metrics.typedArrayBytes = median(results, 'arrayBytes');
    metrics.retainedHeapKiB = Math.round(median(results, 'heapBytes') / 1024);
  }
  console.log(site.name, metrics);
}
