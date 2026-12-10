import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createTerrain, BLOCK, MATERIALS } from '../src/terrain.js';
import { loadTahoeSurvey } from '../src/tahoe-terrain.js';
import { AIRPORT_BEACON } from '../src/airport-pavement.js';
import { BlockStore } from '../src/voxel-mesh.js';

const survey = await loadTahoeSurvey(async (url) => new Response(await readFile(url)));
const terrain = (origin) => createTerrain('airport-check', 'tahoe', { format: 2, survey, origin });

test('roof edits persist at exact airport coordinates as the local frame moves', () => {
  const x = 6357,
    z = 20913;
  const first = terrain(),
    roof = first.getColumn(x, z).building;
  const store = new BlockStore(first);
  assert.equal(store.at(x, roof.top, z), roof.roofMaterial);
  store.remember(x, roof.top, z, BLOCK.AIR);
  assert.equal(store.at(x, roof.top, z), BLOCK.AIR);
  const moved = terrain({ x: 6304n, z: 20832n });
  const reopened = new BlockStore(moved, { [store.key(x, roof.top, z)]: BLOCK.AIR });
  assert.equal(moved.getBlock(x - 6304, roof.top, z - 20832), roof.roofMaterial);
  assert.equal(reopened.at(x - 6304, roof.top, z - 20832), BLOCK.AIR);
  reopened.remember(x - 6304, roof.top, z - 20832, BLOCK.GLASS);
  assert.equal(reopened.at(x - 6304, roof.top, z - 20832), BLOCK.GLASS);
});

test('distant airport signals match their exact editable cells after travel', () => {
  const world = terrain({ x: 6400n, z: 20480n });
  const lights = survey.airport.lights;
  assert.ok(lights.length / 4 > 80);
  assert.ok(survey.airport.quads.length / 7 > 100);
  let beacons = 0;
  for (let i = 0; i < lights.length; i += 4) {
    const [x, y, z, id] = lights.subarray(i, i + 4);
    assert.ok(MATERIALS[id].signal);
    assert.equal(world.getBlock(x - 6400, y, z - 20480), id);
    if (id === BLOCK.BEACON) {
      beacons++;
      assert.deepEqual({ x, z }, AIRPORT_BEACON);
    }
  }
  assert.equal(beacons, 1);
});

test('the airfield is local to its survey and ordinary terrain continues outside it', () => {
  const world = terrain();
  const x = 7000,
    z = 20400;
  assert.deepEqual(world.getColumn(x, z), survey.sample(x, z));
  const original = world.getColumn(6406, 20913);
  assert.equal(original.biome, 'Lake Tahoe Airport');
  assert.equal(world.getBlock(6406, original.height + 1, 20913), BLOCK.AIR);
  world.setOrigin({ x: 10n ** 19n, z: 10n ** 19n });
  assert.notEqual(world.getColumn(6406, 20913).biome, original.biome);
  assert.equal(createTerrain('airport-check', 'alpine', { format: 2 }).airport, undefined);
});
