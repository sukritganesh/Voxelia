import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BLOCK } from '../src/terrain.js';
import { loadTahoeRelief, TAHOE_SEA_LEVEL } from '../src/tahoe-terrain.js';
import { loadTownStreets } from '../src/slt-streets.js';
import { createLakeviewCommons } from '../src/slt-commons.js';

const fetcher = async (url) => new Response(await readFile(url));
const [sample, streets] = await Promise.all([loadTahoeRelief(fetcher), loadTownStreets(fetcher)]);
const park = createLakeviewCommons(sample);
const column = (x, z) => park.column(x, z, sample(x, z));

test('Lakeview Commons overlook faces across its granite terraces, sand beach and continuous lake water', () => {
  const { x, z, lookX, lookZ } = park.pin;
  const start = column(x, z);
  assert.equal(start.surface, BLOCK.CONCRETE);
  assert.equal(start.height, 565);
  assert.equal(start.building, null);
  let previous = start.height,
    wet = false;
  const seen = new Set();
  for (let dist = 1; dist <= 88; dist++) {
    const xx = Math.floor(x + lookX * dist),
      zz = Math.floor(z + lookZ * dist);
    const c = column(xx, zz) ?? sample(xx, zz);
    assert.ok(previous >= c.height && previous - c.height <= 1);
    previous = c.height;
    seen.add(c.surface);
    if (wet) assert.equal(c.waterLevel, TAHOE_SEA_LEVEL);
    wet ||= c.waterLevel === TAHOE_SEA_LEVEL;
  }
  assert.ok(wet && seen.has(BLOCK.GRANITE) && seen.has(BLOCK.STONE_BRICK) && seen.has(BLOCK.SAND));
  const seat = column(8001, 15016),
    back = column(8001, 15017);
  assert.equal(seat.building.blockAt(seat.height + 1), BLOCK.PLANKS);
  assert.equal(back.building.blockAt(back.height + 2), BLOCK.WALNUT_PLANKS);
});

test('concrete launch reaches the lake from its surveyed access and avoids street and concession footprints', () => {
  let previous = null;
  for (let z = 14989; z >= 14970; z--) {
    const c = column(7957, z);
    assert.equal(c.surface, BLOCK.CONCRETE);
    if (previous !== null) assert.ok(c.height <= previous && previous - c.height <= 1);
    previous = c.height;
  }
  assert.ok(column(7957, 14970).height < TAHOE_SEA_LEVEL);
  assert.equal(streets.pavement(7957, 14990).name, 'Harrison Ave');
  assert.ok(Math.abs(sample(7957, 14990).height - column(7957, 14989).height) <= 1);
  assert.equal(column(7974, 15033), null);
  for (let x = 7943; x <= 8104; x++)
    for (let z = 14902; z <= 15031; z++)
      if (streets.pavement(x, z)) assert.equal(column(x, z), null);
});

test('the terrace aisle rises south from the beach with half-steps at every change of level', () => {
  for (let x = 8012; x <= 8014; x++) {
    let count = 0;
    for (let z = 14995; z < 15011; z++) {
      const c = column(x, z);
      const previous = column(x, z - 1);
      if (c.height === previous.height) continue;
      assert.equal(c.height, previous.height + 1);
      assert.equal(c.surface, BLOCK.CONCRETE_STAIRS + 2);
      count++;
    }
    assert.ok(count >= 3);
  }
});
