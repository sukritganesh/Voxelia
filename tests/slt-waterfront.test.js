import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BLOCK } from '../src/terrain.js';
import { TAHOE_SEA_LEVEL as sea } from '../src/tahoe-terrain.js';
import { createTownWaterfront, loadTownWaterfront } from '../src/slt-waterfront.js';

const keys = await loadTownWaterfront(async (url) => new Response(await readFile(url)));
const land = { height: sea + 5, surface: BLOCK.GRASS, waterLevel: -1 };

test('both Keys entrances give keeled boats an open route through the shallow shelf', () => {
  const entrances = [
    [
      [4787, 16106],
      [4786, 16050],
      [4785, 15990],
      [4771, 15944],
      [4754, 15906],
      [4720, 15855],
    ],
    [
      [5635, 15815],
      [5616, 15772],
      [5554, 15715],
      [5498, 15655],
      [5443, 15633],
      [5380, 15609],
      [5316, 15587],
    ],
  ];
  for (const points of entrances) {
    for (let i = 1; i < points.length; i++) {
      const [x, z] = points[i - 1],
        dx = points[i][0] - x,
        dz = points[i][1] - z;
      const length = Math.ceil(Math.hypot(dx, dz));
      for (let step = 0; step <= length; step++) {
        const cx = Math.round(x + (dx * step) / length),
          cz = Math.round(z + (dz * step) / length);
        for (const [ox, oz] of [
          [-2, 0],
          [2, 0],
          [0, -2],
          [0, 2],
        ]) {
          const c = keys.column(cx + ox, cz + oz, land);
          assert.ok(
            c && c.waterLevel - c.height >= 2 && !c.building,
            `Fairway blocked at ${cx + ox},${cz + oz}`,
          );
        }
      }
    }
  }
  const sounding = keys.column(4720, 15855, { ...land, height: sea - 14 });
  assert.equal(sounding.height, sea - 14);
});

test('the marina landing is a walkable deck over deep water with open berths on both sides', () => {
  const dock = keys.column(5784, 16061, land);
  assert.equal(dock.building.blockAt(sea + 1), BLOCK.WALNUT_PLANKS);
  assert.equal(dock.building.blockAt(sea), BLOCK.AIR);
  assert.equal(dock.building.top, sea + 1);
  for (const x of [5777, 5791]) {
    const berth = keys.column(x, 16061, land);
    assert.equal(berth.waterLevel - berth.height, 4);
    assert.equal(berth.building, null);
  }
  assert.equal(keys.column(-2700, 15192, land), null);
});

test('Venice Drive crosses the gated Lake Tallac drain with sidewalks and level approaches', () => {
  for (let x = 5058; x <= 5092; x++) {
    assert.equal(keys.column(x, 16941, land).building.blockAt(sea + 3), BLOCK.ASPHALT);
    assert.equal(keys.column(x, 16936, land).building.blockAt(sea + 4), BLOCK.STEEL);
  }
  const gate = keys.column(5075, 16941, land);
  assert.equal(gate.building.blockAt(sea), BLOCK.STEEL);
  assert.equal(keys.column(5075, 16940, land).building.blockAt(sea), BLOCK.AIR);
});

test('an incomplete or misregistered survey cannot alter the lake terrain', async () => {
  assert.throws(() => createTownWaterfront(new ArrayBuffer(16)), /Incomplete/);
  const { width, height } = keys.bounds;
  assert.throws(() => createTownWaterfront(new ArrayBuffer(16 + width * height)), /Unrecognized/);
  await assert.rejects(
    loadTownWaterfront(async () => new Response(null, { status: 404 })),
    /Could not open/,
  );
});
