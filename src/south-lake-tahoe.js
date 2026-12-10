import { BLOCK, MATERIALS } from './terrain.js';
import { TOWN_MAP } from './tahoe-terrain.js';
import { loadTownBuildings } from './slt-buildings.js';
import { loadTownStreets } from './slt-streets.js';
import { loadTownWaterfront } from './slt-waterfront.js';
import { createLakeviewCommons } from './slt-commons.js';
import { gondolaStation } from './slt-gondola.js';

async function loadCover(fetcher) {
  const response = await fetcher(new URL('../assets/tahoe/slt-cover.vtz', import.meta.url));
  if (!response.ok) throw new Error('Could not load South Lake Tahoe ground cover.');
  const cells = new Uint8Array(
    await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
  );
  const { minX, minZ, width, height } = TOWN_MAP;
  if (cells.length !== (width * height) / 64)
    throw new Error('Incomplete South Lake Tahoe ground cover.');
  return (x, z) => cells[Math.floor((z - minZ) / 8) * (width / 8) + Math.floor((x - minX) / 8)];
}

// Survey parking bays on level pavement, clear of the adjoining carriageways.
// IDs and metre positions stay stable as other parts of the map are refined.
const parkingBays = [
  ['pickup', 5832, 16125],
  ['sedan', 5707, 18583],
  ['shuttle', 10867, 13648],
  ['suv', 9651, 14556],
  ['wagon', 6452, 17963],
];

// Distant roofs are grouped into half-kilometre tiles. Near chunks take over
// cell by cell so openings and player edits remain visible at street level.
function skyline(roofs) {
  const groups = new Map();
  let vertices = 0;
  for (const r of roofs) {
    const key = Math.floor(r.x0 / 512) + 64 * Math.floor(r.z0 / 512);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
    vertices += r.pitch ? 42 : 30;
  }
  const packed = new ArrayBuffer(vertices * 12),
    pos = new Int16Array(packed),
    data = new Uint8Array(packed);
  const colors = MATERIALS.map((m) => [1, 3, 5].map((i) => parseInt(m.color.slice(i, i + 2), 16)));
  let n = 0;
  const tiles = [];
  for (const [key, group] of groups) {
    const first = n;
    for (const r of group) {
      const { x0, z0, x1, z1, base, top, wall, roof } = r;
      const pitched = r.pitch > 0,
        eave = pitched ? top - r.pitch : top;
      const acrossX = x1 - x0 < z1 - z0;
      // Rotate the building's short axis onto local U; the ridge runs along V.
      const w = acrossX ? x1 - x0 : z1 - z0,
        d = acrossX ? z1 - z0 : x1 - x0;
      function vertex([u, y, v], id, shade, facade) {
        pos[n * 6] = x0 + (acrossX ? u : v);
        pos[n * 6 + 1] = y;
        pos[n * 6 + 2] = z0 + (acrossX ? v : u);
        for (let i = 0; i < 3; i++) data[n * 12 + 6 + i] = Math.round(colors[id][i] * shade);
        data[n * 12 + 9] = facade ? 1 : 0;
        data[n * 12 + 10] = Math.min(255, u + v);
        data[n * 12 + 11] = y - base + 2;
        n++;
      }
      function face(a, b, c, d, id, shade, facade = false) {
        for (const p of [a, b, c, a, c, d]) vertex(p, id, shade, facade);
      }
      const a = [0, eave, 0],
        b = [w, eave, 0],
        c = [w, eave, d],
        e = [0, eave, d];
      const floor = (p) => [p[0], base - 2, p[2]];
      for (const [from, to, shade] of [
        [a, b, 0.84],
        [b, c, 0.9],
        [c, e, 0.78],
        [e, a, 0.82],
      ])
        face(floor(from), floor(to), to, from, wall, shade, true);
      if (pitched) {
        const ridge1 = [Math.floor(w / 2), top, 0],
          ridge2 = [Math.floor(w / 2), top, d];
        face(a, e, ridge2, ridge1, roof, 0.93);
        face(ridge1, ridge2, c, b, roof, 1.03);
        for (const p of [a, b, ridge1, e, c, ridge2]) vertex(p, wall, 0.81, false);
      } else face(a, b, c, e, roof, 1);
    }
    tiles.push({
      x: ((key % 64) + 0.5) * 512,
      z: (Math.floor(key / 64) + 0.5) * 512,
      first,
      count: n - first,
    });
  }
  return { mesh: data, tiles };
}

export async function loadSouthLakeTahoe(fetcher, sample) {
  const [waterfront, streets, cover] = await Promise.all([
    loadTownWaterfront(fetcher),
    loadTownStreets(fetcher),
    loadCover(fetcher),
  ]);
  const buildings = await loadTownBuildings(
    fetcher,
    (x, z) => {
      const natural = sample(x, z);
      return waterfront.column(x, z, natural) ?? natural;
    },
    streets,
    waterfront,
  );
  const station = gondolaStation(sample),
    commons = createLakeviewCommons(sample);
  function column(x, z, natural, includeBuildings = true) {
    const { minX, minZ, width, height } = TOWN_MAP;
    if (x < minX || z < minZ || x >= minX + width || z >= minZ + height) return null;
    const bank = waterfront.column(x, z, natural);
    if (bank && (bank.building || bank.waterLevel > bank.height)) return bank;
    const park = commons.column(x, z, natural);
    if (park) return park;
    const ground = bank ?? natural;
    if (ground.waterLevel > ground.height) return null;
    const built =
      station.column(x, z, ground) ??
      streets.column(x, z, ground) ??
      (includeBuildings ? buildings.column(x, z, ground) : null);
    if (built) return built;
    if (bank?.surface === BLOCK.SAND) return bank;
    const land = cover(x, z);
    if (!land) return bank;
    if (land === 1) return { ...ground, surface: BLOCK.GRASS, biome: 'Forest', clear: false };
    return {
      ...ground,
      waterLevel: -1,
      clear: true,
      surface: [0, 0, BLOCK.MEADOW_TURF, BLOCK.ASPHALT, BLOCK.PINE_DUFF][land],
      biome: land === 3 ? 'Parking' : 'South Lake Tahoe',
    };
  }
  let horizon;
  return {
    column,
    buildings,
    streets,
    waterfront,
    parked: parkingBays.map(([type, x, z], i) => ({
      id: i + 1,
      type,
      x: x + 0.5,
      z: z + 0.5,
      y: column(x, z, sample(x, z)).height + 1,
      yaw: 0,
    })),
    get horizon() {
      if (!horizon)
        horizon = skyline(
          (function* () {
            yield* buildings.roofs();
            yield station.roof;
          })(),
        );
      return horizon;
    },
  };
}
