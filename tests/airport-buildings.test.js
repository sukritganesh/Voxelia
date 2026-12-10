import assert from 'node:assert/strict';
import test from 'node:test';
import { AIRPORT_ROOFS } from '../src/airport-building-data.js';
import {
  AIRPORT_APRON_WAYPOINT,
  AIRPORT_BUILDING_BOUNDS,
  AIRPORT_TERMINAL,
  airportBuildingColumn,
} from '../src/airport-buildings.js';
import { BLOCK, MATERIALS } from '../src/terrain.js';
import { airportColumn } from '../src/tahoe-airport.js';
import { surveyToAirport } from '../src/airport-pavement.js';

test('all survey-derived roofs decode on separate meter-grid footprints', () => {
  assert.equal(AIRPORT_ROOFS.length, 14);
  const occupied = new Set();
  for (const record of AIRPORT_ROOFS) {
    assert.equal(record.base, record.kind === 'tower' ? 581 : 569);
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
  assert.equal(airportBuildingColumn(AIRPORT_APRON_WAYPOINT.x, AIRPORT_APRON_WAYPOINT.z), null); // Terminal apron waypoint.
  assert.equal(airportBuildingColumn(6400, 21160), null); // Lane between hangar rows.
});

test('the terminal A-frame and hillside tower retain their distinct survey elevations', () => {
  const gable = airportBuildingColumn(6350, 20912);
  const wing = airportBuildingColumn(6350, 20900);
  assert.equal(gable.base, 569);
  assert.equal(gable.top, 585);
  assert.equal(wing.base, gable.base);
  assert.equal(wing.top, 578);
  assert.equal(wing.blockAt(573), BLOCK.WALNUT_PLANKS);
  assert.equal(wing.blockAt(575), BLOCK.AIR);

  const tower = airportBuildingColumn(6317, 20612);
  const gallery = airportBuildingColumn(6313, 20612);
  assert.equal(tower.base, 581);
  assert.equal(tower.top, 598);
  assert.equal(tower.blockAt(585), BLOCK.CONCRETE);
  assert.equal(gallery.blockAt(585), BLOCK.AIR);
  assert.equal(gallery.blockAt(595), BLOCK.GLASS);
});

test('walls, door rows and roof ridges run along the map axes', () => {
  const surveyedCenter = surveyToAirport(6321, 20864);
  assert.ok(Math.abs(surveyedCenter.x - AIRPORT_TERMINAL.x) <= 1);
  assert.ok(Math.abs(surveyedCenter.z - AIRPORT_TERMINAL.z) <= 1);
  for (const record of AIRPORT_ROOFS) {
    if (record.kind === 'tower') continue; // Beveled octagonal cab and gallery.
    const rowEnds = new Set();
    for (let z = record.z; z < record.z + record.depth; z++) {
      const occupied = [];
      const tops = new Set();
      for (let x = record.x; x < record.x + record.width; x++) {
        const column = airportBuildingColumn(x, z);
        if (column) {
          occupied.push(x);
          tops.add(column.top);
        }
      }
      assert.equal(occupied.length, occupied.at(-1) - occupied[0] + 1, record.name);
      rowEnds.add(occupied[0] + ',' + occupied.at(-1));
      if (record.kind.startsWith('hangar')) assert.ok(tops.size <= 2, record.name);
    }
    // Annexes give a few genuine changes of width. A diagonal rasterized
    // wall would produce a succession of different endpoints down the site.
    assert.ok(rowEnds.size <= 3, record.name);
  }
  const gable = airportBuildingColumn(6350, 20912);
  for (let x = 6343; x <= 6369; x++) assert.equal(airportBuildingColumn(x, 20912).top, gable.top);
});

test('the level apron meets the terminal floor across the full entrance', () => {
  const natural = { height: 572, surface: BLOCK.GRASS };
  const center = airportColumn(AIRPORT_TERMINAL.x, AIRPORT_TERMINAL.z, natural);
  assert.equal(center.height, 569);
  assert.equal(center.surface, BLOCK.CONCRETE);
  for (let x = 6372; x <= AIRPORT_APRON_WAYPOINT.x; x++) {
    const entrance = airportColumn(x, AIRPORT_APRON_WAYPOINT.z, natural);
    assert.equal(entrance.height, center.height);
    assert.equal(entrance.surface, BLOCK.CONCRETE);
    if (entrance.building) assert.equal(entrance.building.blockAt(center.height + 1), BLOCK.AIR);
  }
});
