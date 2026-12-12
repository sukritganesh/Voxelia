// Local metres. X increases east into the archipelago, Z increases south.
import { BLOCK } from './terrain.js';

export const LUMA_BOUNDS = Object.freeze({ minX: -6437, maxX: 6436, minZ: -6437, maxZ: 6436 });
export const LUMA_SEA_LEVEL = 64;
export const LUMA_GROUND = 69;
export const LUMA_VILLAGES = Object.freeze(
  [
    { name: 'Laguna Miel', x: -3360, z: 0 },
    { name: 'Cacao Vale', x: -2880, z: 3072 },
    { name: 'Hibiscus Bay', x: 384, z: -3360 },
  ].map(Object.freeze),
);

const SEA = LUMA_SEA_LEVEL;
const LAND = LUMA_GROUND;
const CITY_EDGE = 1609;
const STREET = 96;
const villageRadius = 174;
const clamp01 = (value) => Math.max(0, Math.min(1, value));
const smooth = (v) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};
const offset = (n, spacing) => n - spacing * Math.floor((n + spacing / 2) / spacing);
const inCity = (x, z) => x >= -CITY_EDGE && x < CITY_EDGE && z >= -CITY_EDGE && z < CITY_EDGE;

function hash(x, z) {
  let h = Math.imul(x ^ 0x6c9594f1, 0x1f1f1f1f) ^ Math.imul(z, 0x6c8e9cf5);
  h = Math.imul(h ^ (h >>> 16), 0x21f0aaad);
  return (h ^ (h >>> 15)) >>> 0;
}

function land(height, surface, biome, buildable = false) {
  return { height, surface, biome, waterLevel: -1, clear: true, buildable };
}
function water(depth, biome) {
  return { height: SEA - depth, surface: BLOCK.SAND, biome, waterLevel: SEA, clear: true };
}

// Steps descend to the floating pontoon. Its end sits one block above the canal,
// low enough to step directly between a moored boat and the quay.
function pier(column, shoreDistance, along) {
  const depth = Math.max(0, shoreDistance);
  const deck = Math.max(SEA + 1, LAND - depth);
  const pile = depth >= 5 && Math.abs(along) === 3 && depth % 5 === 0;
  column.building = {
    top: deck + Number(pile),
    blockAt(y) {
      if (pile && y <= deck + 1) return BLOCK.WOOD;
      return y === deck ? BLOCK.WALNUT_PLANKS : BLOCK.AIR;
    },
  };
  return column;
}

// Each crown has eight tapering, drooping fronds and a leeward bend in its trunk.
// All columns sample the same anchor and base elevation across chunk boundaries.
function palm(column, dx, dz, base, seed) {
  const tall = 8 + ((seed >>> 7) % 5);
  const leanX = seed & 1 ? 1 : -1;
  const leanZ = seed & 2 ? 1 : 0;
  const ex = dx - leanX,
    ez = dz - leanZ;
  const ax = Math.abs(ex),
    az = Math.abs(ez),
    r = Math.max(ax, az);
  const onFrond =
    r <= 5 && (ax === 0 || az === 0 || (r <= 3 && ax === az) || (r === 4 && ax === az && seed & 4));
  const trunk = (dx === 0 && dz === 0) || (ex === 0 && (dz === 0 || ez === 0));
  if (!onFrond && !trunk) return column;
  const crown = base + tall;
  const leaf = crown + (r === 0 ? 1 : r <= 2 ? 0 : r <= 4 ? -1 : -2);
  column.building = {
    top: Math.max(column.height, leaf),
    blockAt(y) {
      if (onFrond && (y === leaf || (r === 1 && y === leaf + 1))) return BLOCK.PALM_FRONDS;
      if (y >= base && y < crown) {
        const elbow = base + Math.floor(tall / 2);
        if (y === elbow && trunk) return BLOCK.PALM_TRUNK;
        if (y > elbow ? ex === 0 && ez === 0 : dx === 0 && dz === 0) return BLOCK.PALM_TRUNK;
      }
      return BLOCK.AIR;
    },
  };
  if (r === 1 && onFrond) column.building.top++;
  return column;
}

function roadSurface(cross, along, junction) {
  if (cross > 4) return BLOCK.LIMESTONE;
  if (cross === 0 && !junction && Math.abs(offset(along, 16)) <= 3) return BLOCK.WHITE_PAINT;
  if (junction && cross < 4 && along & 1 && Math.abs(offset(along, STREET)) === 7)
    return BLOCK.WHITE_PAINT;
  return BLOCK.ASPHALT;
}

function roadColumn(across, along, height, junction = false) {
  const d = Math.abs(across);
  const surface = roadSurface(d, along, junction);
  const column = land(height, surface, d <= 4 ? 'Boulevard' : 'Promenade');
  // Lamps stand outboard of the travel lanes, paired on each side of a block.
  if (d === 7 && Math.abs(offset(along, STREET)) === 30) column.fixture = BLOCK.QUAY_LANTERN;
  return column;
}

// A stop line and a row of cast-iron bollards keep vehicles four metres back
// from the unbridged quay. The metre gaps carry pedestrians to the promenade.
function streetEnd(across, distance, shore) {
  const d = Math.abs(across);
  if (distance >= 7) {
    const surface = d > 4 ? BLOCK.LIMESTONE : distance === 9 ? BLOCK.WHITE_PAINT : BLOCK.ASPHALT;
    return land(LAND, surface, 'Street end');
  }
  const column = land(LAND, shore ? BLOCK.TERRAZZO : BLOCK.GRAVEL, shore ? 'Waterfront walk' : 'Country verge');
  if (distance === 4 && d <= 4 && d % 2 === 0) column.fixture = BLOCK.BASALT;
  if (distance === 4 && d === 6) column.fixture = BLOCK.QUAY_LANTERN;
  return column;
}

function bridge(across, channelOffset, halfWidth) {
  const bank = Math.abs(channelOffset) - halfWidth;
  const d = Math.abs(across);
  const rise = Math.max(0, 3 - Math.floor(Math.max(0, bank) / 6));
  const roadway = roadColumn(across, channelOffset, LAND + rise);
  if (bank > 0) return roadway;
  const column = water(halfWidth > 15 ? 7 : 5, 'Arcaded bridge');
  const y = LAND + rise;
  const rail = d === 7;
  const pierPost = rail && Math.abs(channelOffset) % 6 === 0;
  const lamp = pierPost && Math.abs(channelOffset) === (halfWidth === 24 ? 18 : 6);
  const edge = Math.abs(channelOffset) / halfWidth;
  // Only the flanks carry the arch. The middle of each span is a clear fairway.
  const arch = rail ? Math.floor(4 * edge ** 3) : 0;
  column.building = {
    top: y + Number(rail) + Number(pierPost) + Number(lamp),
    blockAt(by) {
      if (by === y) return roadway.surface;
      if (lamp && by === y + 3) return BLOCK.QUAY_LANTERN;
      if (pierPost && by === y + 2) return BLOCK.SANDSTONE;
      if (rail && by === y + 1) return pierPost ? BLOCK.LIMESTONE : BLOCK.IVORY_STUCCO;
      return by < y && by >= y - arch ? BLOCK.LIMESTONE : BLOCK.AIR;
    },
  };
  return column;
}

function bankPalm(column, along, across, halfWidth, eastWest) {
  const lane = halfWidth + 5;
  const row = Math.sign(across) * lane;
  // Alternate palms and lamps along both banks. Leave the pier head and roads open.
  const station = offset(along - 24, 48);
  if (Math.abs(station) <= 6) {
    const delta = across - row;
    palm(
      column,
      eastWest ? station : delta,
      eastWest ? delta : station,
      LAND + 1,
      hash(along - station, row),
    );
  }
  return column;
}

function cityColumn(x, z) {
  const streetX = offset(x, STREET),
    streetZ = offset(z, STREET);
  const cx = offset(x - 192, 384),
    cz = offset(z, 384);
  const halfX = 12,
    halfZ = z === cz ? 24 : 12;
  const dX = Math.abs(cx) - halfX,
    dZ = Math.abs(cz) - halfZ;
  const roadX = Math.abs(streetX) <= 7 && Math.abs(cx) > 7;
  const roadZ = Math.abs(streetZ) <= 7 && Math.abs(cz) > 7;
  // Selected straight boulevards cross each canal. Shorter streets end at the quay.
  const bridgeX = roadX && (halfZ !== 24 || Math.abs(offset(x, 384)) <= 7);
  const bridgeZ = roadZ && Math.abs(offset(z - 96, 192)) <= 7;
  if (dZ <= 16 && bridgeX && dX > 18) return bridge(streetX, cz, halfZ);
  if (dX <= 16 && bridgeZ && dZ > 18) return bridge(streetZ, cx, halfX);
  if (dX <= 0 || dZ <= 0) {
    const column = water(halfZ === 24 && dZ <= 0 ? 7 : 5, 'Porto Luma canals');
    if (dZ <= 0 && dZ >= -6 && dX > 8 && Math.abs(offset(x - 49, 96)) <= 3)
      return pier(column, -dZ + 1, offset(x - 49, 96));
    if (dX <= 0 && dX >= -6 && dZ > 8 && Math.abs(offset(z - 49, 96)) <= 3)
      return pier(column, -dX + 1, offset(z - 49, 96));
    if (dZ >= -1 && dZ <= 0 && dX > 12) return bankPalm(column, x, cz, halfZ, true);
    if (dX >= -1 && dX <= 0 && dZ > 12) return bankPalm(column, z, cx, halfX, false);
    return column;
  }
  if (roadX || roadZ) {
    const ns = roadX && (!roadZ || Math.abs(streetX) <= Math.abs(streetZ));
    const across = ns ? streetX : streetZ;
    if (ns && !bridgeX && dZ <= 10) return streetEnd(across, dZ, true);
    if (!ns && !bridgeZ && dX <= 10) return streetEnd(across, dX, true);
    const longitudinal = ns ? z : x;
    const edge = CITY_EDGE - Math.abs(longitudinal);
    if (edge <= 10) {
      const gate = ns
        ? Math.abs(x - (z < 0 ? 384 : -1152)) <= 7
        : x < 0 && Math.abs(z - 96) <= 7;
      if (!gate) return streetEnd(across, edge, !ns && x > 0);
    }
    return roadColumn(across, longitudinal, LAND, roadX && roadZ);
  }
  if (x >= CITY_EDGE - 8) return land(LAND, x === CITY_EDGE - 1 ? BLOCK.GRANITE : BLOCK.TERRAZZO, 'Seafront esplanade');
  // Furnished architecture owns the insides of the blocks. The remaining ground
  // makes tiled courts and broad ribbons of shade beneath the frontages.
  const bank = Math.min(dX, dZ);
  const court = Math.abs(streetX) < 11 || Math.abs(streetZ) < 11 || bank < 13;
  const surface = bank === 1 ? BLOCK.GRANITE : court ? BLOCK.TERRAZZO : BLOCK.MEADOW_TURF;
  const column = land(LAND, surface, bank <= 7 ? 'Canal promenade' : 'Porto Luma', bank > 7);
  if (bank <= 11) {
    const eastWest = dZ <= dX, along = eastWest ? x : z;
    if (along % 48 === 0 && bank === 2) column.fixture = BLOCK.QUAY_LANTERN;
    // The crown can overhang the canal and inland courts beyond the quay tiles.
    return bankPalm(column, along, eastWest ? cz : cx, eastWest ? halfZ : halfX, eastWest);
  }
  return column;
}

// Signed metre distances to the mainland, two wetland lagoons and three barrier
// islands. Positive values point inland. A little beach-scale variation breaks up
// the long coast while preserving straight navigation channels inside the city.
function ellipse(x, z, rx, rz) {
  return (1 - Math.sqrt((x * x) / (rx * rx) + (z * z) / (rz * rz))) * Math.min(rx, rz);
}

const islands = [
  { x: 3584, z: 1472, rx: 640, rz: 930 },
  { x: 4630, z: -1820, rx: 330, rz: 1210 },
  { x: 2460, z: 3870, rx: 470, rz: 670 },
];

function coastDistance(x, z) {
  const offshore = smooth((Math.abs(z) - CITY_EDGE) / 510);
  const tidal = 190 * Math.sin(z / 671) + 74 * Math.sin(z / 207) + 33 * Math.cos(z / 91);
  const shore = CITY_EDGE - 1 + offshore * (tidal - 400);
  let d = shore - x;
  // Hibiscus Bay opens directly into the east coast. Laguna Miel is sheltered
  // inland by a narrow ridge, with a sandy landing north of the village.
  if (Math.abs(z + 3360) < 600 && x > 500) {
    const neck = 140 + 75 * smooth((x - 730) / 500);
    const arm = Math.min(x - 558, neck - Math.abs(z + 3360 - 54 * Math.sin((x - 558) / 360)));
    d = Math.min(d, -arm);
  }
  if (Math.abs(z + 675) < 595 && Math.abs(x + 3360) < 850)
    d = Math.min(d, -ellipse(x + 3360, z + 675, 790, 500));
  if (x > 1609) {
    for (const island of islands) {
      if (Math.abs(x - island.x) > island.rx + 100 || Math.abs(z - island.z) > island.rz + 100)
        continue;
      const ripple = 34 * Math.sin(z / 99) + 16 * Math.cos((x + z) / 63);
      d = Math.max(d, ellipse(x - island.x, z - island.z, island.rx, island.rz) + ripple);
    }
  }
  return d;
}

function regionGround(x, z) {
  const shore = coastDistance(x, z);
  if (shore < 0) {
    // The eastern seawall and the village jetties are dredged out to open water.
    const fairway =
      (x >= CITY_EDGE && x < CITY_EDGE + 110 && Math.abs(z) < CITY_EDGE) ||
      (x > 558 && x < 1500 && Math.abs(z + 3360) < 16) ||
      (Math.abs(x + 3360) < 16 && z <= -175 && z > -210);
    const depth = Math.floor(
      Math.min(
        43,
        1 - shore * 0.073 + Math.abs(Math.sin(x / 137 + z / 211)) * smooth(-shore / 95) * 5,
      ),
    );
    const reef =
      Math.abs(z - 1472) < 950 &&
      x > 2420 &&
      x < 2950 &&
      Math.abs(ellipse(x - 3510, z - 1472, 890, 1250)) < 105;
    if (reef) {
      const shelf = Math.floor(3 + 1.3 * Math.sin(x / 13) + Math.cos(z / 17));
      const column = water(Math.max(2, Math.min(depth, shelf)), 'Fringing reef');
      const seed = hash(Math.floor(x / 13), Math.floor(z / 13));
      const dx = Math.abs(offset(x - (seed & 3), 13)),
        dz = Math.abs(offset(z - ((seed >>> 3) & 3), 13));
      const r = dx + dz;
      if (r < 4 && seed & 8) {
        const cap = column.height + (r <= 1 && column.height < SEA - 2 ? 2 : 1);
        const coral = [BLOCK.ROSE_STUCCO, BLOCK.OCHRE, BLOCK.CORAL_STUCCO, BLOCK.MAJOLICA][
          (seed >>> 8) % 4
        ];
        column.building = {
          top: cap,
          blockAt(y) {
            return y === cap || (!dx && !dz && y > column.height) ? coral : BLOCK.AIR;
          },
        };
      }
      return column;
    }
    return water(Math.max(fairway ? 5 : 1, depth), depth < 5 ? 'Sandbar' : 'Lagoon');
  }
  const outsideCity = Math.max(Math.abs(x), Math.abs(z)) - CITY_EDGE;
  const fromCity = smooth(outsideCity / 210);
  const inland = smooth(shore / 390);
  const waves = 0.5 + 0.28 * Math.sin(x / 323 + z / 517) + 0.22 * Math.cos(z / 243 - x / 731);
  const ridge = Math.max(0, ellipse(x + 4540, z - 2180, 1060, 1780) / 1060);
  const hills = 10 + 28 * waves * waves + 177 * ridge * ridge;
  const beach = Math.min(4, Math.floor(shore / 10));
  const relief = beach + inland * (x > 1609 ? 12 * waves : hills);
  const height = Math.floor(LAND + (SEA + relief - LAND) * fromCity);
  const wetland = shore < 90 && (x < -2200 || (z < -2100 && x < 1620));
  const sand = shore < 60 && !wetland;
  const surface = sand
    ? BLOCK.SAND
    : wetland
      ? BLOCK.MOSS
      : height > 190
        ? BLOCK.BASALT
        : BLOCK.GRASS;
  return land(
    height,
    surface,
    sand
      ? 'Coral beach'
      : wetland
        ? 'Mangrove wetland'
        : x > 1609
          ? 'Palm cay'
          : ridge > 0.32
            ? 'Saffron Ridge'
            : 'Tropical lowlands',
  );
}

// Crown height is chosen at the trunk, so sloping ground never tears a tree into
// different column heights. Keep the coarse sampler free of decorative lookups.
function ruralGrowth(column, x, z, orchard) {
  if (column.waterLevel >= 0 || column.surface === BLOCK.BASALT) return column;
  const side = orchard ? 14 : 18;
  const gx = Math.floor(x / side),
    gz = Math.floor(z / side);
  const seed = hash(gx, gz);
  const tx = gx * side + Math.floor(side / 2) + (orchard ? 0 : (seed & 3) - 2);
  const tz = gz * side + Math.floor(side / 2) + (orchard ? 0 : ((seed >>> 4) & 3) - 2);
  const dx = x - tx,
    dz = z - tz;
  const r = Math.max(Math.abs(dx), Math.abs(dz));
  const wetland = column.biome === 'Mangrove wetland';
  const density = orchard ? 100 : wetland ? 64 : column.surface === BLOCK.SAND ? 26 : 57;
  if (r <= 6 && (seed >>> 12) % 100 < density) {
    const root = regionGround(tx, tz);
    if (root.waterLevel < 0) {
      const base = root.height + 1;
      if (!orchard && !wetland && ((seed & 7) < 5 || root.surface === BLOCK.SAND))
        palm(column, dx, dz, base, seed);
      else {
        const height = orchard ? 4 : wetland ? 5 : 7 + (seed & 3);
        const radius = orchard ? 3 : 4;
        const ring = Math.abs(dx) + Math.abs(dz);
        if (r < radius || (r === radius && ring <= radius + 2)) {
          const high = base + height + Math.max(0, 2 - Math.floor(ring / 2));
          const low = high - (r >= radius ? 0 : 2);
          column.building = {
            top: high,
            blockAt(y) {
              if (y >= low && y <= high)
                return orchard ? BLOCK.ASPEN_LEAVES : wetland ? BLOCK.WILLOW_FOLIAGE : BLOCK.LEAVES;
              const prop = wetland && ring <= 2 && y >= base && y === base + 2 - ring;
              if (((!dx && !dz) || prop) && y >= base && y < high) return BLOCK.WOOD;
              return BLOCK.AIR;
            },
          };
        }
      }
    }
  }
  if (!column.building) {
    const roll = hash(x, z) % 97;
    if (roll <= 3 && column.surface !== BLOCK.SAND) {
      const flora = wetland
        ? [BLOCK.SEDGE, BLOCK.REEDS, BLOCK.IRIS, BLOCK.CATTAILS]
        : [BLOCK.FERN, BLOCK.BUNCHGRASS, BLOCK.MARIGOLD, BLOCK.FIREWEED];
      column.fixture = flora[roll];
    } else if (roll === 0) column.fixture = BLOCK.AGAVE;
  }
  return column;
}

function villageColumn(x, z, v) {
  const dx = x - v.x,
    dz = z - v.z;
  const sx = offset(dx, STREET),
    sz = offset(dz, STREET);
  if (Math.abs(sx) <= 7 || Math.abs(sz) <= 7) {
    const ns = Math.abs(sx) < Math.abs(sz);
    if (ns && v.x === -3360 && dz <= -villageRadius + 10)
      return streetEnd(sx, villageRadius + dz, true);
    if (!ns && v.x === 384 && dx >= villageRadius - 10)
      return streetEnd(sz, villageRadius - dx, true);
    return roadColumn(ns ? sx : sz, ns ? dz : dx, LAND, Math.abs(sx) <= 7 && Math.abs(sz) <= 7);
  }
  return land(LAND, BLOCK.MEADOW_TURF, v.name, true);
}

function routeDistance(x, z) {
  // The coastal highway runs through the north and west gates. Two inland lanes
  // connect the plantations with the west highway and the southern city gate.
  let width = Infinity;
  if (x >= -3360 && x <= -CITY_EDGE && Math.abs(z - 96) < 40)
    width = Math.min(width, Math.abs(z - 96));
  if (x >= -3360 && x <= -2880 && Math.abs(z) < 40) width = Math.min(width, Math.abs(z));
  if (z >= 96 && z <= 3072 && Math.abs(x + 2880) < 160) {
    const t = clamp01((z - 210) / 2650);
    const bend = 70 * Math.sin(2 * Math.PI * t) * Math.sin(Math.PI * t) ** 2;
    width = Math.min(width, Math.abs(x + 2880 - bend));
  }
  if (z <= -CITY_EDGE && z >= -3360) width = Math.min(width, Math.abs(x - 384));
  if (z >= CITY_EDGE && z <= 3072 && Math.abs(x + 1152) < 265) {
    const t = (z - CITY_EDGE) / (3072 - CITY_EDGE);
    width = Math.min(width, Math.abs(x + 1152 + 220 * Math.sin(Math.PI * t) ** 2));
  }
  if (x >= -2880 && x <= -1152) width = Math.min(width, Math.abs(z - 3072));
  return width;
}

export function lumaCoastColumn(wx, wz) {
  const x = Math.floor(wx),
    z = Math.floor(wz);
  if (inCity(x, z)) return cityColumn(x, z);
  // The roadhead at each fishing village continues onto a stepped wooden pier.
  if (x > 558 && x <= 567 && Math.abs(z + 3360) <= 3)
    return pier(water(5, 'Hibiscus jetty'), x - 558, z + 3360);
  if (z < -174 && z >= -183 && Math.abs(x + 3360) <= 3)
    return pier(water(5, 'Laguna Miel landing'), -174 - z, x + 3360);
  const natural = regionGround(x, z);
  let distanceToVillage = Infinity;
  for (const v of LUMA_VILLAGES) {
    const distance = Math.max(Math.abs(x - v.x), Math.abs(z - v.z));
    if (distance <= villageRadius) return villageColumn(x, z, v);
    distanceToVillage = Math.min(distanceToVillage, distance - villageRadius);
  }
  if (natural.waterLevel >= 0) return natural;
  const road = routeDistance(x, z);
  const shoulder = smooth(Math.min(distanceToVillage / 55, (road - 4) / 30));
  if (road <= 4) return land(LAND, BLOCK.ASPHALT, 'Island road');
  if (road < 7) return land(LAND, BLOCK.GRAVEL, 'Island road');
  if (shoulder < 1) {
    natural.height = Math.round(LAND + (natural.height - LAND) * shoulder);
    return natural;
  }
  const orchard = Math.abs(x + 2880) < 590 && Math.abs(z - 3072) < 465;
  if (orchard) {
    natural.surface = ((x % 14) + 14) % 14 < 2 ? BLOCK.DIRT : BLOCK.MEADOW_TURF;
    natural.biome = 'Cacao groves';
  }
  return ruralGrowth(natural, x, z, orchard);
}
