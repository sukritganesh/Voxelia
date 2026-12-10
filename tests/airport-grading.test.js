import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { airportColumn } from '../src/tahoe-airport.js';
import { gradeAirportSurroundings } from '../src/airport-grading.js';
import { AIRPORT_MAP, loadTahoeRelief } from '../src/tahoe-terrain.js';
import { BLOCK } from '../src/terrain.js';

test('every airfield and tower perimeter meets the DEM without a retaining step', async () => {
  const sample = await loadTahoeRelief(async (url) => new Response(await readFile(url)));
  const { minX, minZ, width, height } = AIRPORT_MAP;
  // Check every east/south pair across the whole authored map, keeping just one row.
  const previous = new Int16Array(width),
    previousKind = new Uint8Array(width);
  let perimeter = 0,
    maxEdge = 0,
    maxBank = 0,
    changed = 0,
    authored = 0;
  for (let z = minZ; z < minZ + height; z++) {
    let west, westKind;
    for (let col = 0; col < width; col++) {
      const x = minX + col,
        natural = sample(x, z);
      const column = airportColumn(x, z, natural);
      const kind = column?.clear ? 2 : column ? 1 : 0;
      const level = column?.height ?? natural.height;
      if (kind === 1) {
        changed++;
        assert.equal(column.surface, natural.surface);
        assert.equal(column.biome, natural.biome);
        assert.equal(column.clear, undefined);
      } else if (kind === 2) authored++;
      if (col > 0) compare(level, kind, west, westKind);
      if (z > minZ) compare(level, kind, previous[col], previousKind[col]);
      west = previous[col] = level;
      westKind = previousKind[col] = kind;
    }
  }
  function compare(level, kind, other, otherKind) {
    const diff = Math.abs(level - other);
    if ((kind === 2) !== (otherKind === 2)) {
      perimeter++;
      maxEdge = Math.max(maxEdge, diff);
    }
    if (kind === 1 || otherKind === 1) maxBank = Math.max(maxBank, diff);
  }
  assert.ok(perimeter > 5000);
  assert.equal(maxEdge, 0, 'No lip against the level airport or detached tower foundation');
  assert.ok(
    maxBank <= 1,
    'All graded banks connect to the surrounding DEM in walkable metre steps',
  );
  assert.ok(
    changed > 0 && changed < authored / 5,
    'Grade the shoulder, retaining the surrounding terrain',
  );
});

test('grading preserves water, dry bank status and land cover', () => {
  // This point adjoins a deep north-end cut at the current grid-aligned field.
  const x = 6475,
    z = 19641;
  const soil = { height: 591, biome: 'Meadow', surface: BLOCK.MEADOW_TURF, waterLevel: -1 };
  const graded = gradeAirportSurroundings(x, z, soil);
  assert.ok(graded && graded.height < soil.height);
  assert.deepEqual(graded, { ...soil, height: graded.height });
  assert.deepEqual(gradeAirportSurroundings(x, z, { ...soil, waterLevel: 600 }), null);
  assert.equal(gradeAirportSurroundings(x, z, { ...soil, waterLevel: 587 }).height, 587);
  assert.equal(gradeAirportSurroundings(5800, 20600, soil), null);
  assert.equal(gradeAirportSurroundings(x, z, { ...soil, height: 569 }), null);
});
