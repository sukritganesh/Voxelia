import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { BLOCK } from '../src/terrain.js';
import { loadTownWaterfront } from '../src/slt-waterfront.js';
import { createTownStreets, loadTownStreets } from '../src/slt-streets.js';

const survey = await loadTownStreets(async (url) => new Response(await readFile(url)));
const land = { height: 559, waterLevel: -1 };

test('the city survey covers real arterial junctions on the existing Tahoe grid', () => {
  assert.ok(survey.streetCount >= 390 && survey.pathCount >= 1500);
  for (const [x, z] of [
    [5721, 18573],
    [9666, 14527],
    [6434, 17948],
    [8907, 14880],
  ])
    assert.equal(survey.pavement(x, z)?.name, 'US 50');
  assert.equal(survey.column(-2700, 15192, land), null);
});

test('Venice Drive connects its raised approaches and preserves room under the bridge', () => {
  for (let x = 5058; x <= 5092; x++) {
    const p = survey.pavement(x, 16941);
    assert.equal(p.name, 'Venice Dr');
    assert.equal(p.axis, 0);
    assert.equal(survey.column(x, 16941, land).height, 561);
    assert.equal(survey.pavement(x, 16936).surface, BLOCK.CONCRETE);
    assert.equal(survey.column(x, 16941, { height: 554, waterLevel: 558 }), null);
  }
});

test('branch sidewalks yield to the street surface at crossings and markings clear the junction', () => {
  const streets = createTownStreets({
    version: 1,
    names: ['Arterial', 'Side street'],
    crossings: [[100, 100]],
    paths: [
      [0, 3, 50, 100, 0, 100],
      [1, 0, 100, 50, 1, 100],
    ],
  });
  assert.equal(streets.pavement(100, 100).surface, BLOCK.ASPHALT);
  assert.equal(streets.pavement(114, 101).surface, BLOCK.WHITE_PAINT);
  assert.equal(streets.pavement(140, 100).surface, BLOCK.YELLOW_PAINT);
  assert.equal(streets.pavement(140, 109).surface, BLOCK.CONCRETE);
  assert.equal(streets.pavement(100, 109).surface, BLOCK.ASPHALT);
});

test('parcel clipping covers exactly the same surveyed cells as street shoulders, elbows and intersections', () => {
  const streets = createTownStreets({
    version: 1,
    names: ['Road', 'Lane'],
    crossings: [],
    paths: [
      [0, 2, 32, 68, 0, 48, -24, -16, -20],
      [1, 0, 45, 48, 1, 55],
    ],
  });
  for (const [x0, z0, x1, z1] of [
    [20, 12, 90, 108],
    [59, 38, 83, 83],
    [63, 63, 65, 65],
    [200, 200, 230, 250],
  ]) {
    const rects = streets.roadRects(x0, z0, x1, z1);
    for (const r of rects)
      assert.ok(r.x0 >= x0 && r.x1 <= x1 && r.z0 >= z0 && r.z1 <= z1 && r.x0 < r.x1 && r.z0 < r.z1);
    for (let x = x0; x < x1; x++)
      for (let z = z0; z < z1; z++) {
        assert.equal(
          rects.some((r) => r.x0 <= x && x < r.x1 && r.z0 <= z && z < r.z1),
          Boolean(streets.pavement(x, z)),
        );
      }
  }
});

test('street blocks use long cardinal runs and every Keys centerline metre is driveable on land or bridge', async () => {
  const url = new URL('../assets/tahoe/slt-streets.vtz', import.meta.url);
  const { paths } = JSON.parse(gunzipSync(await readFile(url)));
  const waterfront = await loadTownWaterfront(async (url) => new Response(await readFile(url)));
  const b = waterfront.bounds;
  let bends = 0,
    arterialBends = 0,
    keysLength = 0;
  for (const [, kind, x0, z0, firstAxis, ...legs] of paths) {
    let x = x0,
      z = z0,
      axis = firstAxis;
    bends += legs.length - 1;
    if (kind >= 2) arterialBends += legs.length - 1;
    for (const leg of legs) {
      for (let d = 0; d !== leg; d += Math.sign(leg)) {
        const u = x + (axis === 0 ? d : 0),
          v = z + (axis === 1 ? d : 0);
        if (u < b.x || v < b.z || u >= b.x + b.width || v >= b.z + b.height) continue;
        keysLength++;
        if (!waterfront.waterDepth(u, v)) continue;
        const crossing = waterfront.column(u, v, land);
        assert.ok(crossing.building && crossing.building.top > crossing.waterLevel);
      }
      if (axis === 0) x += leg;
      else z += leg;
      axis = 1 - axis;
    }
  }
  assert.ok(arterialBends < 600 && bends < 6000);
  assert.ok(keysLength > 41000);
  assert.equal(survey.pavement(5412, 17044).name, 'El Capitan Way');
  assert.equal(survey.pavement(5392, 17052), null);
});
