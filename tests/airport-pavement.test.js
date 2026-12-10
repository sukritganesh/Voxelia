import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AIRPORT_BEACON, AIRPORT_FLOOR, AIRPORT_RUNWAY, AIRPORT_WIND_CIRCLE,
  airportGridPoint, airportPavement, airportToSurvey, surveyToAirport,
} from '../src/airport-pavement.js';
import { BLOCK } from '../src/terrain.js';
import { loadAirportCover } from '../scripts/airport-cover.mjs';

function at(station, west) {
  const { x, z } = airportGridPoint(station, west);
  return airportPavement(x, z);
}

test('grid rotation keeps the surveyed length, site relationships and midpoint', () => {
  const { north, south } = AIRPORT_RUNWAY;
  assert.deepEqual(north, { x: 6593, z: 19403 });
  assert.equal(south.x, north.x);
  assert.ok(Math.abs(south.z - north.z - 8541 * 0.3048) < 1);
  const meanX = (6841.4954 + 6343.5011) / 2, meanZ = (19427.4001 + 21983.0473) / 2;
  assert.ok(Math.hypot(north.x - meanX, (north.z + south.z) / 2 - meanZ) < 1);
  for (const [x, z] of [[6841.4954, 19427.4001], [6343.5011, 21983.0473], [6370, 20870]]) {
    const moved = surveyToAirport(x, z);
    const restored = airportToSurvey(moved.x, moved.z);
    assert.ok(Math.hypot(x - restored.x, z - restored.z) < 1e-8);
  }
  assert.deepEqual(surveyToAirport(6841.4954, 19427.4001), north);
  const transformedSouth = surveyToAirport(6343.5011, 21983.0473);
  assert.ok(Math.hypot(transformedSouth.x - south.x, transformedSouth.z - south.z) < 1e-8);
  const terminalApron = surveyToAirport(6370, 20870);
  assert.equal(airportPavement(terminalApron.x, terminalApron.z).surface, BLOCK.CONCRETE);
});

test('runway and taxiway have straight sides, one-block paint and a shared level floor', () => {
  for (const station of [190, 380, 600, 1060, 1300, 1760, 2020, 2340]) {
    const z = 19403 + station;
    assert.equal(airportPavement(6577, z).surface, BLOCK.GRASS);
    assert.equal(airportPavement(6608, z).surface, BLOCK.GRASS);
    assert.equal(airportPavement(6578, z).surface, BLOCK.WHITE_PAINT);
    assert.equal(airportPavement(6607, z).surface, BLOCK.WHITE_PAINT);
    assert.equal(airportPavement(6502, z).surface, BLOCK.YELLOW_PAINT);
    assert.equal(airportPavement(6503, z).surface, BLOCK.ASPHALT);
    assert.equal(airportPavement(6501, z).surface, BLOCK.ASPHALT);
  }
  // Include grass, displaced pavement ends, approach pads, the apron,
  // the public lot, approach road and isolated midfield beacon clearing.
  for (const [s, w] of [[10, 10], [2600, 10], [700, 48], [-16, 2], [1501, 168],
    [1490, 308], [1422, 378], [1838, 116], [1200, 95]]) {
    const c = at(s, w);
    assert.equal(c.height, 569);
    assert.equal(c.clear, true);
  }
  assert.equal(AIRPORT_FLOOR, 569);
  assert.equal(airportPavement(AIRPORT_BEACON.x, AIRPORT_BEACON.z).height, AIRPORT_FLOOR);
});

test('displaced thresholds, runway numerals and connector markings line up on the new grid', () => {
  for (const [x, z] of [
    [6585, 19648], [6585, 21386], // Runway 18 and 36 threshold bars.
    [6593, 19618], [6590, 19683], [6598, 19723], // Arrow, threshold stripe and 18.
    [6583, 19969], [6583, 21054], // Both aiming pairs.
  ]) assert.equal(airportPavement(x, z).surface, BLOCK.WHITE_PAINT);
  for (const [x, z] of [
    [6588, 19683], [6596, 19723], [6588, 21054], // Negative space in the markings.
    [6526, 19421], [6539, 20873], [6539, 20936], // Northern loop and diagonal exits.
  ]) assert.equal(airportPavement(x, z).surface, BLOCK.ASPHALT);
  for (const [x, z] of [
    [6591, 19387], [6547, 20181], [6477, 21241], [6533, 21994], // Blast pad, H, D and B.
  ]) assert.equal(airportPavement(x, z).surface, BLOCK.YELLOW_PAINT);
  assert.equal(airportPavement(6545, 20103).surface, BLOCK.GRASS);
  assert.equal(airportPavement(6425, 20904).surface, BLOCK.CONCRETE);
});

test('runway lights, taxi lights and the segmented circle move with the airport', () => {
  assert.equal(airportPavement(6610, 19462).fixture, BLOCK.RUNWAY_LIGHT);
  assert.equal(airportPavement(6485, 20592).fixture, BLOCK.TAXI_LIGHT);
  assert.equal(airportPavement(6610, 19463).fixture, undefined);
  const ring = new Set();
  for (let angle = 0; angle < 2 * Math.PI; angle += 0.08) {
    const x = AIRPORT_WIND_CIRCLE.x + 15.5 * Math.cos(angle);
    const z = AIRPORT_WIND_CIRCLE.z + 15.5 * Math.sin(angle);
    ring.add(airportPavement(x, z).surface);
  }
  assert.deepEqual(ring, new Set([BLOCK.GRASS, BLOCK.WHITE_PAINT]));
  assert.equal(airportPavement(6841, 19427), null); // The former runway end was vacated.
  assert.equal(airportPavement(0, 0), null);
  assert.equal(airportPavement(6900, 20500), null);
  assert.equal(airportPavement(6425, 20904), airportPavement(6425.99, 20904.99));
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
