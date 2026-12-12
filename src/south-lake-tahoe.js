import { skyline } from './skyline.js';
import { BLOCK } from './terrain.js';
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
