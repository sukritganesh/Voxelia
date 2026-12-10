import assert from 'node:assert/strict';
import test from 'node:test';
import { AIRPORT_ROOFS } from '../src/airport-building-data.js';
import { AIRPORT_BUILDING_BOUNDS, airportBuildingColumn } from '../src/airport-buildings.js';
import { BLOCK, MATERIALS } from '../src/terrain.js';
import { airportColumn } from '../src/tahoe-airport.js';

test('each lidar footprint decodes completely and has a roof in the Tahoe metre grid', () => {
  assert.equal(AIRPORT_ROOFS.length, 14);
  const occupied = new Set();
  for (const record of AIRPORT_ROOFS) {
    const runs = Buffer.from(record.heights, 'base64');
    let cursor = 0,
      filled = 0;
    for (let i = 0; i < runs.length; i += 2) {
      const length = runs[i],
        height = runs[i + 1];
      assert.ok(length > 0);
      for (let j = 0; j < length; j++, cursor++) {
        if (!height) continue;
        const x = record.x + (cursor % record.width);
        const z = record.z + Math.floor(cursor / record.width);
        const key = x + ',' + z;
        assert.ok(!occupied.has(key), record.name + ' overlaps another roof');
        occupied.add(key);
        const column = airportBuildingColumn(x, z);
        assert.equal(column.base, record.base);
        assert.equal(column.blockAt(record.base + height), column.roofMaterial);
        assert.ok(MATERIALS[column.roofMaterial]?.solid);
        assert.equal(column.blockAt(column.top + 1), BLOCK.AIR);
        filled++;
      }
    }
    assert.equal(cursor, record.width * record.depth, record.name);
    assert.ok(filled > 100, record.name);
  }
  assert.equal(airportBuildingColumn(AIRPORT_BUILDING_BOUNDS.maxX, 20860), null);
  assert.equal(airportBuildingColumn(6370, 20870), null); // Terminal apron waypoint.
  assert.equal(airportBuildingColumn(6324, 21113), null); // Lane between hangar rows.
});

test('the terminal A-frame and hillside tower retain their distinct survey elevations', () => {
  const gable = airportBuildingColumn(6307, 20861);
  const wing = airportBuildingColumn(6315, 20846);
  assert.equal(gable.base, 569);
  assert.equal(gable.top, 585);
  assert.equal(wing.base, gable.base);
  assert.equal(wing.top, 578);
  assert.equal(wing.blockAt(573), BLOCK.WALNUT_PLANKS);
  assert.equal(wing.blockAt(575), BLOCK.AIR);

  const tower = airportBuildingColumn(6339, 20562);
  const gallery = airportBuildingColumn(6335, 20557);
  assert.equal(tower.base, 581);
  assert.equal(tower.top, 598);
  assert.equal(tower.blockAt(585), BLOCK.CONCRETE);
  assert.equal(gallery.blockAt(585), BLOCK.AIR);
  assert.equal(gallery.blockAt(595), BLOCK.GLASS);
});

test('slabs and apron meet the terminal doors without cutting the parking lot behind them', () => {
  const natural = { height: 572, surface: BLOCK.GRASS };
  assert.equal(airportColumn(6321, 20864, natural).surface, BLOCK.CONCRETE);
  assert.equal(airportColumn(6337, 20867, natural).height, 569);
  let last = 569;
  for (let x = 6337; x <= 6372; x++) {
    const z = 20864 + Math.round((x - 6321) * 0.185);
    const column = airportColumn(x, z, natural);
    assert.equal(column.surface, BLOCK.CONCRETE);
    assert.ok(column.height >= last && column.height <= last + 1);
    last = column.height;
  }
  assert.equal(last, natural.height);
  const parking = airportColumn(6287, 20860, natural);
  assert.equal(parking.height, natural.height);
});
