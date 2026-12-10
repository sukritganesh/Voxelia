import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createTerrain } from '../src/terrain.js';
import { buildSurveyMesh } from '../src/tahoe-landscape.js';
import { loadTahoeSurvey } from '../src/tahoe-terrain.js';

// Intersect a vertical ray with the actual coarse triangles drawn by WebGL.
function renderedHeight(mesh, x, z) {
  const { vertices, indices } = mesh;
  for (let i = 0; i < indices.length; i += 3) {
    const a = 6 * indices[i],
      b = 6 * indices[i + 1],
      c = 6 * indices[i + 2];
    const bx = vertices[b] - vertices[a],
      bz = vertices[b + 2] - vertices[a + 2];
    const cx = vertices[c] - vertices[a],
      cz = vertices[c + 2] - vertices[a + 2];
    const dx = x - vertices[a],
      dz = z - vertices[a + 2];
    const det = bx * cz - cx * bz;
    if (!det) continue;
    const u = (dx * cz - cx * dz) / det,
      v = (bx * dz - dx * bz) / det;
    if (u >= 0 && v >= 0 && u + v <= 1)
      return (1 - u - v) * vertices[a + 1] + u * vertices[b + 1] + v * vertices[c + 1];
  }
  throw new Error('The distant mesh has a hole at the sampled coordinate.');
}

test('the performance horizon at Inspiration Point preserves Fannette Island and the lake surface', async () => {
  const survey = await loadTahoeSurvey(async (url) => new Response(await readFile(url)));
  const world = createTerrain('Tahoe', 'tahoe', { format: 2, survey });
  const mesh = buildSurveyMesh(world, -2752, 15168, true);
  const island = renderedHeight(mesh, -2739, 14321);
  assert.ok(Math.abs(island - (survey.sample(-2739, 14321).height + 1)) < 5);
  assert.equal(renderedHeight(mesh, -2892, 14315), survey.seaLevel + 1);
  assert.ok(mesh.vertices.byteLength + mesh.indices.byteLength < 750_000);
  assert.ok(mesh.vertices.length / 6 <= 65536);
});

test('long shoreline cells follow the measured east slope of Fannette Island', async () => {
  const survey = await loadTahoeSurvey(async (url) => new Response(await readFile(url)));
  const terrain = createTerrain('Tahoe', 'tahoe', {
    format: 2,
    survey,
    origin: { x: -2704, z: 15184 },
  });
  const mesh = buildSurveyMesh(terrain, 0, 0, false);
  let squaredError = 0,
    samples = 0;
  for (let x = -2754; x < -2690; x += 2) {
    const z = 14330;
    const expected = survey.sample(x, z);
    const height = renderedHeight(mesh, x + 2704, z - 15184);
    const delta = height - (Math.max(expected.height, expected.waterLevel) + 1);
    squaredError += delta ** 2;
    samples++;
  }
  assert.ok(Math.sqrt(squaredError / samples) < 3, 'the shoreline transect must follow the lidar');
  assert.ok(mesh.vertices.byteLength + mesh.indices.byteLength < 1_000_000);
});

test('the distant airfield stays level across the runway and apron from approach altitude', async () => {
  const survey = await loadTahoeSurvey(async (url) => new Response(await readFile(url)));
  const origin = { x: 6592, z: 22000 };
  const world = createTerrain('Tahoe', 'tahoe', { format: 2, survey, origin });
  for (const coarse of [true, false]) {
    const mesh = buildSurveyMesh(world, 32, 1200, coarse);
    for (const [x, z] of [
      [6580, 19409],
      [6606, 20240],
      [6593, 21000],
      [6593, 22004],
      [6406, 20913],
      [6503, 21040],
    ]) {
      const surface = renderedHeight(mesh, x - origin.x, z - origin.z);
      assert.ok(Math.abs(surface - 570) < 1e-6, `Distant height at ${x}, ${z}: ${surface}`);
    }
    assert.ok(mesh.vertices.length / 6 <= 65536);
  }
});
