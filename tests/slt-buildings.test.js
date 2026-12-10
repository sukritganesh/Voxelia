import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BLOCK } from '../src/terrain.js';
import { createTownBuildings, loadTownBuildings } from '../src/slt-buildings.js';
import { loadTownStreets } from '../src/slt-streets.js';
import { loadTownWaterfront } from '../src/slt-waterfront.js';

const ground = { height: 559, waterLevel: -1 };
const fetchFile = async (url) => new Response(await readFile(url));

function fixture(items) {
  const buf = Buffer.alloc(8 + items.reduce((sum, b) => sum + 12 + (b.parts?.length ?? 0) * 8, 0));
  buf.write('SLB1');
  buf.writeUInt32LE(items.length, 4);
  let offset = 8;
  for (const { x, z, w, d, kind = 0, h = 7, parts = [] } of items) {
    buf.writeInt16LE(x, offset);
    buf.writeInt16LE(z, offset + 2);
    buf.writeUInt16LE(w, offset + 4);
    buf.writeUInt16LE(d, offset + 6);
    buf.writeUInt8(kind, offset + 8);
    buf.writeUInt8(h, offset + 9);
    buf.writeUInt16LE(parts.length, offset + 10);
    offset += 12;
    for (const part of parts)
      for (const end of part) {
        buf.writeUInt16LE(end, offset);
        offset += 2;
      }
  }
  return buf.buffer;
}

test('a Keys cottage has an open entrance, glazing, walkable interior and a lagoon-facing deck', () => {
  const land = (x, z) => (z >= 16020 ? { height: 554, waterLevel: 558 } : ground);
  const pack = createTownBuildings(fixture([{ x: 5100, z: 16000, w: 14, d: 12, h: 8 }]), land);
  const at = (x, z) => pack.column(x, z, land(x, z))?.building;
  assert.equal(at(5107, 16000).blockAt(560), BLOCK.AIR);
  assert.equal(at(5107, 16000).blockAt(561), BLOCK.AIR);
  assert.equal(at(5107, 16006).blockAt(560), BLOCK.AIR);
  assert.equal(at(5107, 16006).blockAt(562), BLOCK.PLANKS);
  assert.equal(at(5107, 16012).blockAt(560), BLOCK.PLANKS);
  assert.equal(at(5104, 16013).blockAt(561), BLOCK.WALNUT_PLANKS);
  assert.ok(at(5107, 16005).top > at(5107, 16000).top);
  assert.ok(
    Array.from({ length: 14 }, (_, i) => at(5100 + i, 16000).blockAt(561)).includes(BLOCK.GLASS),
  );
  assert.equal(pack.column(5107, 16012, { height: 554, waterLevel: 558 }), null);
});

test('a storefront opens toward the nearest mapped street', () => {
  const pack = createTownBuildings(
    fixture([{ x: 10, z: 10, w: 20, d: 14, kind: 4, h: 7 }]),
    () => ground,
    {
      roadRects: () => [],
      pavement: (x, z) => x >= 33 && x < 40,
    },
  );
  const glassOrFrame = [BLOCK.WOOD, BLOCK.GLASS];
  assert.equal(pack.column(29, 17, ground).building.blockAt(560), BLOCK.AIR);
  assert.ok(glassOrFrame.includes(pack.column(10, 17, ground).building.blockAt(560)));
});

test('a road can resize or eliminate a small footprint while both render distances preserve open streets', () => {
  const pack = createTownBuildings(
    fixture([
      { x: 0, z: 0, w: 14, d: 10 },
      { x: 2, z: 20, w: 7, d: 8 },
      { x: 0, z: 40, w: 90, d: 20, kind: 4 },
    ]),
    () => ground,
    {
      roadRects(x0, z0, x1, z1) {
        return [{ x0: Math.max(x0, 4), x1: Math.min(x1, 6), z0, z1 }];
      },
    },
  );
  const roofs = [...pack.roofs()];
  assert.equal(pack.count, 2);
  assert.deepEqual(
    roofs.map(({ x0, z0, x1, z1 }) => [x0, z0, x1, z1]),
    [
      [6, 0, 14, 10],
      [0, 40, 4, 60],
      [6, 40, 90, 60],
    ],
  );
  assert.ok(pack.column(8, 0, ground));
  assert.equal(pack.column(2, 22, ground), null);
  for (const roof of roofs) assert.ok(roof.x1 <= 4 || roof.x0 >= 6);
});

test('surveyed Heavenly Village wings enclose an open court and leave room for the dedicated gondola', async () => {
  const streets = await loadTownStreets(fetchFile);
  const waterfront = await loadTownWaterfront(fetchFile);
  const pack = await loadTownBuildings(fetchFile, () => ground, streets, waterfront);
  assert.ok(pack.count > 8700 && pack.count < 9200);
  const roofs = [...pack.roofs()];
  assert.ok(roofs.length > 18000);
  for (const q of roofs) {
    assert.ok(q.top > q.base && q.x0 < q.x1 && q.z0 < q.z1);
    assert.ok(q.roof > 0 && q.wall > 0);
    assert.equal(streets.roadRects(q.x0, q.z0, q.x1, q.z1).length, 0);
    for (let z = q.z0; z < q.z1; z++)
      for (let x = q.x0; x < q.x1; x++) {
        if (waterfront.waterDepth(x, z)) assert.fail('Survey roof intersects shoreline');
      }
  }
  assert.equal(pack.column(11004, 13542, ground).building.top, 575);
  assert.equal(pack.column(11040, 13545, ground), null);
  assert.equal(pack.column(10915, 13570, ground), null);
  assert.ok(pack.column(5000, 16800, ground).building);
  assert.equal(pack.column(-9000, 15000, ground), null);
});

test('invalid footprint sections are reported at load time', () => {
  const malformed = fixture([{ x: 3, z: 4, w: 9, d: 10, parts: [[0, 0, 11, 10]] }]);
  assert.throws(() => createTownBuildings(malformed, () => ground), /Invalid.*wing/);
  const valid = fixture([{ x: 3, z: 4, w: 10, d: 10 }]);
  assert.throws(() => createTownBuildings(valid.slice(0, -1), () => ground), /Incomplete/);
});
