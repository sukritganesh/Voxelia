import test from 'node:test';
import assert from 'node:assert/strict';
import { AIRPORT_BEACON, AIRPORT_RUNWAY, airportGridPoint, airportPavement } from '../src/airport-pavement.js';
import { BLOCK } from '../src/terrain.js';
import { loadAirportCover } from '../scripts/airport-cover.mjs';

function at(station, west) {
  const { x, z } = airportGridPoint(station, west);
  return airportPavement(x, z);
}

test('runway follows the surveyed Tahoe endpoints, width and rising grade', () => {
  const { north, south } = AIRPORT_RUNWAY;
  // FAA endpoint coordinates projected independently into EPSG:32610, to a metre.
  assert.equal(Math.round(north.x) + 754000, 760841);
  assert.equal(4330000 - Math.round(north.z), 4310573);
  assert.equal(Math.round(south.x) + 754000, 760344);
  assert.equal(4330000 - Math.round(south.z), 4308017);
  const length = Math.hypot(north.x - south.x, north.z - south.z);
  assert.ok(Math.abs(length - 8541 * 0.3048) < 1);
  // Average across the diagonal voxel staircase; a single cross-section can
  // include the same cell twice when sampled on a rotated one-metre grid.
  let paved = 0;
  for (let s = 600; s < 700; s++) {
    for (let w = -20; w <= 20; w++) {
      if (at(s, w).surface !== BLOCK.GRASS) paved++;
    }
  }
  assert.ok(Math.abs(paved / 100 - 100 * 0.3048) < 0.5);
  assert.equal(at(10, 10).height, 566);
  assert.equal(at(2600, 10).height, 571);
  assert.equal(at(10, 10).clear, true);
});

test('displaced thresholds, approach markings, blast pads and taxiways align with the field', () => {
  for (const [x, z] of [
    [6786, 19666], [6454, 21372], // Threshold bars of 18 and 36.
    [6800, 19638], [6785, 19701], [6785, 19742], // Arrow, threshold stripe and 18 stencil.
    [6723, 19981], [6515, 21046], // Both aiming pairs.
  ]) assert.equal(airportPavement(x, z).surface, BLOCK.WHITE_PAINT);
  for (const [x, z] of [
    [6783, 19701], [6783, 19742], [6520, 21046], // Negative space in the markings.
    [6772, 19432], [6507, 20858], // Northern loop and diagonal midfield exit.
  ]) assert.equal(airportPavement(x, z).surface, BLOCK.ASPHALT);
  for (const [x, z] of [
    [6842, 19411], // Yellow blast-pad chevron.
    [6647, 20182], [6495, 20921], [6376, 21209], [6287, 21959], // H, E, D and B.
  ]) assert.equal(airportPavement(x, z).surface, BLOCK.YELLOW_PAINT);
  assert.equal(airportPavement(6660, 20105).surface, BLOCK.GRASS);
  assert.equal(airportPavement(6389, 20868).surface, BLOCK.CONCRETE);
  assert.equal(airportPavement(6254, 20830).surface, BLOCK.ASPHALT);
  assert.equal(airportPavement(6389, 20868).height, undefined); // Use the terrain beneath the apron.
});

test('runway lights, blue taxi lights and the beacon clearing are confined to the airport', () => {
  assert.equal(airportPavement(6847, 19488).fixture, BLOCK.RUNWAY_LIGHT);
  assert.equal(airportPavement(6507, 20574).fixture, BLOCK.TAXI_LIGHT);
  assert.equal(airportPavement(6847, 19489).fixture, undefined);
  assert.equal(airportPavement(AIRPORT_BEACON.x, AIRPORT_BEACON.z).clear, true);
  const ring = new Set();
  for (let angle = 0; angle < 2 * Math.PI; angle += 0.08) {
    const x = 6719.5 + 15.5 * Math.cos(angle);
    const z = 20614 + 15.5 * Math.sin(angle);
    ring.add(airportPavement(x, z).surface);
  }
  assert.deepEqual(ring, new Set([BLOCK.GRASS, BLOCK.WHITE_PAINT]));
  assert.equal(airportPavement(0, 0), null);
  assert.equal(airportPavement(6900, 20500), null);
  const cell = airportPavement(6785, 19742);
  assert.equal(cell, airportPavement(6785.99, 19742.99));
});

test('the classified airfield vicinity fades into the basin and distinguishes meadow and woodland', async () => {
  const color = await loadAirportCover();
  assert.equal(color(0, 0), 0);
  assert.equal(color(5600, 20000), 0);
  const edgeAlpha = color(5670, 20000) & 255;
  assert.ok(edgeAlpha > 0 && edgeAlpha < 255);
  const wood = color(6080, 19852), grass = color(6700, 20400);
  assert.equal(wood & 255, 255);
  assert.equal(grass & 255, 255);
  assert.ok((grass >>> 24) > (wood >>> 24) + 40);
  assert.equal(color(6080, 19852, true) & 255, 255);
});
