import { BLOCK } from './terrain.js';

// WGS84 / UTM zone 10N. Local (0,0) is 754000 E, 4330000 N.
export const TAHOE_DATUM = 1340;
export const TAHOE_SEA_LEVEL = 1898 - TAHOE_DATUM;
export const TAHOE_BOUNDS = Object.freeze({ minX: -24576, maxX: 24576, minZ: -32768, maxZ: 45056 });
// Shared projected extent of the airport's close-up atlas layer and horizon texture.
export const AIRPORT_MAP = Object.freeze({ minX: 5600, minZ: 19136, width: 1536, height: 3072 });

export const KEYS_MAP = Object.freeze({ minX: 3840, minZ: 15232, width: 2560, height: 2560 });
export const TOWN_MAP = Object.freeze({ minX: 2048, minZ: 12288, width: 10240, height: 10240 });

export const TAHOE_LANDMARKS = Object.freeze(
  [
    { id: 'emerald-bay', name: 'Emerald Bay', x: -2700, z: 15192, lookX: -0.0453, lookZ: -0.999 },
    { id: 'sand-harbor', name: 'Sand Harbor', x: 11061, z: -13183, lookX: -0.98, lookZ: 0.2 },
    { id: 'tahoe-city', name: 'Tahoe City', x: -6961, z: -9581, lookX: 0.68, lookZ: 0.73 },
    { id: 'mount-rose', name: 'Mount Rose', x: 11615, z: -29459, lookX: -0.39, lookZ: 0.92 },
    { id: 'freel-peak', name: 'Freel Peak', x: 14976, z: 24464, lookX: -0.5221, lookZ: -0.8529 },
    { id: 'meiss-lake', name: 'Meiss Lake', x: 5805, z: 38302, lookX: -0.9921, lookZ: 0.1253 },
    {
      id: 'lake-tahoe-airport',
      name: 'Lake Tahoe Airport',
      x: 6406,
      z: 20913,
      lookX: -1,
      lookZ: 0,
      pitch: 0.075,
    },
    {
      id: 'tahoe-keys-marina',
      name: 'Tahoe Keys Marina',
      x: 5784,
      z: 16061,
      lookX: -0.65,
      lookZ: -0.76,
    },
    {
      id: 'heavenly-village',
      name: 'Heavenly Village',
      x: 10902,
      z: 13572,
      lookX: 1,
      lookZ: 0,
      pitch: 0.12,
    },
    {
      id: 'lakeview-commons',
      name: 'Lakeview Commons',
      x: 8011,
      z: 15015,
      lookX: -0.19,
      lookZ: -0.982,
    },
    {
      id: 'south-lake-y',
      name: 'South Lake Tahoe · The Y',
      x: 5710,
      z: 18580,
      lookX: 0.8,
      lookZ: -0.6,
    },
  ].map(Object.freeze),
);

const region = { name: 'basin', minX: -24576, minZ: -32768, step: 32, width: 1537, height: 2433 };
const emerald = { name: 'emerald', minX: -4608, minZ: 12544, step: 4, width: 1025, height: 769 };
let surveyPromise;
let reliefPromise;
let grids;

async function readGrid(layout, fetcher) {
  const url = new URL(`../assets/tahoe/${layout.name}.vtz`, import.meta.url);
  const response = await fetcher(url);
  if (!response.ok) throw new Error(`Could not open the ${layout.name} terrain survey.`);
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  const bytes = await new Response(stream).arrayBuffer();
  const header = new DataView(bytes);
  const { width, height } = layout;
  const count = width * height;
  if (
    bytes.byteLength !== 520 + 3 * count ||
    header.getUint32(0) !== 0x54484731 ||
    header.getUint16(4, true) !== width ||
    header.getUint16(6, true) !== height
  ) {
    throw new Error(`Unrecognized ${layout.name} terrain survey.`);
  }
  const levels = new Int16Array(bytes, 8, 256);
  const elevation = new Int16Array(bytes, 520, count);
  const water = new Uint8Array(bytes, 520 + 2 * count);
  for (let row = 0; row < count; row += width) {
    for (let index = row + 1; index < row + width; index++)
      elevation[index] += elevation[index - 1];
  }
  return { ...layout, elevation, levels, water };
}

// Procedural worlds never load these rasters. Concurrent opens share one decode;
// a failed fetch leaves the launcher's retry path available.
export function loadTahoeRelief(fetcher = fetch) {
  reliefPromise ??= Promise.all([readGrid(region, fetcher), readGrid(emerald, fetcher)])
    .then((loaded) => {
      grids = loaded;
      return sampleTahoe;
    })
    .catch((error) => {
      reliefPromise = undefined;
      throw error;
    });
  return reliefPromise;
}

export function loadTahoeSurvey(fetcher = fetch) {
  surveyPromise ??= Promise.all([
    loadTahoeRelief(fetcher),
    import('./tahoe-airport.js').then((module) => module.loadAirport(fetcher)),
  ])
    .then(async ([sample, airport]) => {
      const { loadSouthLakeTahoe } = await import('./south-lake-tahoe.js');
      const town = await loadSouthLakeTahoe(fetcher, sample);
      return {
        sample,
        airport,
        town,
        seaLevel: TAHOE_SEA_LEVEL,
        datum: TAHOE_DATUM,
        spawn: TAHOE_LANDMARKS[0],
        bounds: TAHOE_BOUNDS,
      };
    })
    .catch((error) => {
      surveyPromise = undefined;
      throw error;
    });
  return surveyPromise;
}

function interpolate(grid, x, z) {
  const u = (x - grid.minX) / grid.step,
    v = (z - grid.minZ) / grid.step;
  const ix = Math.min(Math.floor(u), grid.width - 2);
  const iz = Math.min(Math.floor(v), grid.height - 2);
  const fx = u - ix,
    fz = v - iz,
    top = iz * grid.width + ix,
    bottom = top + grid.width;
  const a = grid.elevation[top],
    b = grid.elevation[top + 1];
  const c = grid.elevation[bottom],
    d = grid.elevation[bottom + 1];
  const h0 = a + fx * (b - a),
    h1 = c + fx * (d - c);
  const dx = (b - a + fz * (d - c - (b - a))) / grid.step;
  const dz = (h1 - h0) / grid.step;
  const waterId = grid.water[Math.round(v) * grid.width + Math.round(u)];
  return { elevation: h0 + fz * (h1 - h0), dx, dz, waterLevel: grid.levels[waterId] };
}

export function sampleTahoe(x, z) {
  if (
    !grids ||
    !Number.isFinite(x) ||
    !Number.isFinite(z) ||
    x < TAHOE_BOUNDS.minX ||
    x > TAHOE_BOUNDS.maxX ||
    z < TAHOE_BOUNDS.minZ ||
    z > TAHOE_BOUNDS.maxZ
  )
    return null;
  const edgeDistance = Math.min(
    x - emerald.minX,
    emerald.minX + (emerald.width - 1) * emerald.step - x,
    z - emerald.minZ,
    emerald.minZ + (emerald.height - 1) * emerald.step - z,
  );
  const point = interpolate(grids[edgeDistance > 0 ? 1 : 0], x, z);
  if (edgeDistance > 0 && edgeDistance < 96) {
    // Feather the edge of the lidar inset to the broader elevation survey.
    const surrounding = interpolate(grids[0], x, z);
    const t = edgeDistance / 96;
    point.elevation = surrounding.elevation + t * (point.elevation - surrounding.elevation);
    if (t < 0.5) point.waterLevel = surrounding.waterLevel;
  }
  const height = Math.round(point.elevation);
  const slope = Math.hypot(point.dx, point.dz);
  const absolute = height + TAHOE_DATUM;
  let biome = 'Forest',
    surface = BLOCK.GRASS,
    waterLevel = -1;
  if (point.waterLevel > height) {
    waterLevel = point.waterLevel;
    biome = 'Water';
    surface = waterLevel - height < 8 ? BLOCK.SAND : BLOCK.GRAVEL;
  } else if (absolute > 2960 + Math.min(65, Math.max(-65, -point.dz * 90)) && slope < 0.85) {
    biome = 'Alpine snow';
    surface = BLOCK.SNOW;
  } else if (slope > 0.68 || absolute >= 2930) {
    biome = 'Granite ridge';
    surface = BLOCK.GRANITE;
  } else if (Math.abs(height - TAHOE_SEA_LEVEL) < 3 && slope < 0.22) {
    biome = 'Shore';
    surface = BLOCK.SAND;
  } else if (slope < 0.09 || absolute < 1800) {
    biome = 'Meadow';
  }
  return { height, surface, biome, waterLevel };
}
