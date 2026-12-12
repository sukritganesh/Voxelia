import { BLOCK as B, MATERIALS } from './terrain.js';
import { architectureVariant } from './architecture-catalog.js';
import { LUMA_GROUND as GROUND, LUMA_VILLAGES } from './luma-coast.js';
import { interiorPlan } from './luma-interiors.js';

const GRID = 96,
  STOREY = 5;
const WALLS = [B.CORAL_STUCCO, B.MINT_STUCCO, B.IVORY_STUCCO, B.OCHRE_STUCCO, B.ROSE_STUCCO];
const HALLS = new Set(['market', 'theatre', 'glasshouse', 'baths']);
const DAYLIGHT = [B.IRIS, B.AGAVE, B.MARIGOLD, B.FERN, B.FLOWER];
export const LUMA_SIGHTS = Object.freeze(
  [
    { id: 'lantern-market', name: 'Lantern Market', x: 51, z: 30, lookX: 0, lookZ: 1 },
    { id: 'tide-tower', name: 'Torre delle Maree', x: 32, z: -30, lookX: 0, lookZ: -1 },
    { id: 'palmglass', name: 'Palmglass Conservatory', x: -134, z: 30, lookX: 0, lookZ: 1 },
    { id: 'pearl-baths', name: 'Pearl Baths', x: 140, z: 202, lookX: 0, lookZ: 1 },
    { id: 'teatro-corallo', name: 'Teatro Corallo', x: -244, z: -106, lookX: 0, lookZ: -1 },
  ].map(Object.freeze),
);

function parcelSeed(x, z) {
  let value = Math.imul(x + 127, 0x1e35a7bd) ^ Math.imul(z - 113, 0x4a39b70d);
  value = Math.imul(value ^ (value >>> 16), 0x21f0aaad);
  return (value ^ (value >>> 15)) >>> 0;
}

function makeBuilding(x0, z0, x1, z1, turn, use, stories, overrides) {
  const seed = parcelSeed(x0, z0);
  const w = turn & 1 ? z1 - z0 : x1 - x0;
  const d = turn & 1 ? x1 - x0 : z1 - z0;
  const pitched = use === 'bungalow' || use === 'workshop' || (use === 'residence' && seed % 3);
  const pitch = pitched ? Math.min(5, Math.floor(Math.min(w, d) / 4)) : 0;
  return {
    x0,
    z0,
    x1,
    z1,
    turn,
    w,
    d,
    seed,
    use,
    stories,
    eave: stories * STOREY,
    pitch,
    wall: WALLS[seed % WALLS.length],
    roof: pitched ? B.BARREL_TILE : B.TERRAZZO,
    loggia: ['shop', 'hotel', 'palazzo', 'bungalow'].includes(use),
    ...overrides,
  };
}

// Keep clear of streets, canals, quay trees and mooring bays. Each building's
// public entrance faces the nearest block edge. Deep blocks have side alleys.
function populateBlock(add, x0, z0, x1, z1, rural) {
  const w = x1 - x0,
    d = z1 - z0;
  if (w < 14 || d < 15) return;
  const seed = parcelSeed(x0, z0);
  const rows = d > 40 ? 2 : 1;
  const slots = Math.max(1, Math.floor((w + 3) / (rural ? 28 : 19)));
  for (let row = 0; row < rows; row++) {
    for (let slot = 0; slot < slots; slot++) {
      const roll = parcelSeed(x0 + slot, z0 + row);
      if (rural && roll % 4 === 0) continue;
      const start = x0 + Math.floor((w * slot) / slots),
        end = x0 + Math.floor((w * (slot + 1)) / slots);
      const width = Math.min(end - start - 2, (rural ? 14 : 16) + ((roll >>> 4) % 11));
      if (width < 13) continue;
      const left = start + Math.floor((end - start - width) / 2);
      const depth = Math.min(rows === 1 ? d : Math.floor(d / 2) - 3, 16 + ((roll >>> 16) % 8));
      const z = row ? z1 - depth : z0;
      const canalfront = Math.abs(z0) < 60 || Math.abs(z1) < 60;
      let use, stories;
      if (rural) {
        use = roll % 7 === 0 ? 'workshop' : 'bungalow';
        stories = roll % 6 === 0 ? 2 : 1;
      } else if (roll % (canalfront ? 6 : 13) === 0) {
        use = 'hotel';
        stories = 3 + ((roll >>> 12) % (canalfront ? 5 : 3));
      } else {
        use = roll % 4 === 0 ? 'shop' : 'residence';
        stories = 1 + ((roll >>> 8) % (canalfront ? 4 : 3));
      }
      add(makeBuilding(left, z, left + width, z + depth, row ? 2 : 0, use, stories));
    }
  }
  if (d >= 60 && w >= 40 && !rural && seed % 4 !== 0) {
    const middle = Math.floor((z0 + z1) / 2);
    for (const west of [true, false]) {
      const x = west ? x0 : x1 - 16;
      add(makeBuilding(x, middle - 7, x + 16, middle + 7, west ? 3 : 1, 'shop', 1 + (seed % 2)));
    }
  }
}

// These blocks are laid out as public squares. Each landmark has its own
// footprint, roof silhouette and floor plan, with entrances on the quay or street.
function landmarkBlock(add, ix, iz) {
  if (ix === 0 && iz === 0) {
    add(
      makeBuilding(18, 33, 84, 57, 0, 'market', 1, {
        wall: B.IVORY_STUCCO,
        eave: 8,
        pitch: 4,
        roof: B.BARREL_TILE,
      }),
    );
    add(makeBuilding(17, 65, 39, 84, 2, 'shop', 2));
    add(makeBuilding(45, 63, 79, 84, 2, 'hotel', 3));
  } else if (ix === 0 && iz === -1) {
    add(
      makeBuilding(25, -50, 40, -33, 2, 'tower', 7, {
        wall: B.CORAL_STUCCO,
        eave: 41,
        pitch: 8,
        roof: B.COPPER,
      }),
    );
    add(
      makeBuilding(49, -60, 84, -33, 2, 'palazzo', 4, {
        wall: B.MINT_STUCCO,
        roof: B.BARREL_TILE,
        pitch: 4,
      }),
    );
    add(makeBuilding(15, -84, 41, -59, 0, 'residence', 3));
  } else if (ix === -2 && iz === 0) {
    add(
      makeBuilding(-159, 33, -109, 69, 0, 'glasshouse', 1, {
        wall: B.TEAL_SHUTTERS,
        roof: B.GLASS,
        eave: 7,
        pitch: 8,
      }),
    );
  } else if (ix === 1 && iz === 2) {
    add(
      makeBuilding(114, 206, 167, 242, 0, 'baths', 1, {
        wall: B.IVORY_STUCCO,
        roof: B.CERAMIC_TILE,
        eave: 8,
        pitch: 8,
      }),
    );
    add(makeBuilding(112, 255, 137, 276, 2, 'shop', 2));
    add(makeBuilding(145, 255, 167, 276, 2, 'residence', 3));
  } else if (ix === -3 && iz === -2) {
    add(
      makeBuilding(-271, -154, -217, -109, 2, 'theatre', 1, {
        wall: B.ROSE_STUCCO,
        roof: B.BARREL_TILE,
        eave: 11,
        pitch: 4,
      }),
    );
    add(makeBuilding(-271, -177, -245, -160, 0, 'shop', 2));
  } else return false;
  return true;
}

function parcelMargin(axis, coordinate) {
  if (axis === 'z' && coordinate === 0) return 33;
  const line = Math.round(coordinate / GRID);
  const canal = axis === 'x' ? (line - 2) % 4 === 0 : line % 4 === 0;
  return canal ? 20 : 12;
}

function buildParcels(add) {
  for (let iz = -17; iz <= 16; iz++) {
    for (let ix = -17; ix <= 16; ix++) {
      if (landmarkBlock(add, ix, iz)) continue;
      const x = ix * GRID,
        z = iz * GRID;
      populateBlock(
        add,
        Math.max(-1601, x + parcelMargin('x', x)),
        Math.max(-1601, z + parcelMargin('z', z)),
        Math.min(1601, x + GRID - parcelMargin('x', x + GRID)),
        Math.min(1601, z + GRID - parcelMargin('z', z + GRID)),
        false,
      );
    }
  }
  for (const { x: cx, z: cz } of LUMA_VILLAGES) {
    for (let iz = -2; iz < 2; iz++) {
      for (let ix = -2; ix < 2; ix++) {
        populateBlock(
          add,
          Math.max(cx - 172, cx + ix * GRID + 12),
          Math.max(cz - 172, cz + iz * GRID + 12),
          Math.min(cx + 172, cx + (ix + 1) * GRID - 12),
          Math.min(cz + 172, cz + (iz + 1) * GRID - 12),
          true,
        );
      }
    }
  }
}

function localCoordinates(b, x, z) {
  switch (b.turn) {
    case 1:
      return [z - b.z0, b.x1 - 1 - x];
    case 2:
      return [b.x1 - 1 - x, b.z1 - 1 - z];
    case 3:
      return [b.z1 - 1 - z, x - b.x0];
    default:
      return [x - b.x0, z - b.z0];
  }
}

function floorUse(b, floor) {
  if (floor > 0 && (b.use === 'hotel' || b.use === 'palazzo') && b.w >= 16) return 'suites';
  if (floor > 0 || b.use === 'bungalow') return 'residence';
  return b.use === 'palazzo' ? 'hotel' : b.use;
}

function roomColumn(b, u, v, floor) {
  const key = floor === 0 ? 'groundPlan' : 'upperPlan';
  const { walls, furniture, facings } = (b[key] ??= interiorPlan(floorUse(b, floor), b.w, b.d));
  const i = u + v * b.w;
  const wall = walls[i];
  const panel = MATERIALS[wall];
  const door =
    panel.architecture === 'door'
      ? architectureVariant(wall, { rotation: (panel.rotation + b.turn) & 3 })
      : null;
  const rotation = facings[i] ? (facings[i] - 1 + b.turn) & 3 : 0;
  return { wall, door, furnishing: furniture[i] + rotation };
}

function entrance(u, center, h, material, rotation) {
  if (h === 3) return B.GLASS_PANE + (rotation & 1);
  if (u === center) return architectureVariant(material, { rotation, upper: h === 2 });
  return h === 1 ? B.LIMESTONE : B.GLASS_PANE + (rotation & 1);
}

// A five-metre flight has ten half-height treads. Its last upper tread is
// flush with the landing, and the neighbouring aisle returns to the next flight.
function stairColumn(u, v) {
  return u >= 1 && u <= 2 && v >= 5 && v <= 9;
}

function roofDirection(b, u, v) {
  const side = Math.min(u, b.w - 1 - u);
  const end = Math.min(v, b.d - 1 - v);
  const inward = side < end ? (u < b.w / 2 ? 1 : 3) : v < b.d / 2 ? 2 : 0;
  return (b.turn + inward) & 3;
}

function ordinaryColumn(b, u, v) {
  const { w, d, eave, pitch } = b;
  const side = u === 0 || u === w - 1,
    end = v === 0 || v === d - 1;
  const edge = side || end,
    corner = side && end;
  const along = side ? v : u;
  const center = Math.floor(w / 2);
  const aperture = Math.abs(u - center) <= 1;
  const format = b.use === 'palazzo' ? 5 : 6;
  const bay = (along + (b.seed % format)) % format;
  const trim = B.IVORY_STUCCO;
  const pane = B.GLASS_PANE + ((b.turn + (side ? 1 : 0)) % 2);
  const inset = Math.min(u, w - 1 - u, v, d - 1 - v);
  const roofRise = Math.min(pitch, 1 + Math.floor(inset / 2));
  const terrace = !pitch && b.use !== 'tower';
  const pergola = terrace && b.stories >= 3 && u > 2 && u < w - 3 && v > d - 7 && v < d - 2;
  const post = pergola && (u === 3 || u === w - 4) && (v === d - 6 || v === d - 3);
  const top = eave + (pitch || (pergola ? 4 : 1));
  const stairLane = stairColumn(u, v);
  const stairWell = u >= 1 && u <= 3 && v >= 4 && v <= 10;
  const tread = stairLane
    ? architectureVariant(B.WALNUT_STAIRS, { rotation: (2 + b.turn) & 3 })
    : B.AIR;
  const doorMaterial =
    b.use === 'shop' || b.use === 'hotel' ? B.GLAZED_DOOR : b.loggia ? B.WALNUT_DOOR : B.OAK_DOOR;
  // Shopkeepers can lower goods from the first upstairs apartment to the
  // stockroom. The closed hatch sits on the finished floor over a clear shaft.
  const stockHatch = b.use === 'shop' && b.stories > 1 && u === 4 && v === d - 4;
  const hip =
    pitch && inset % 2 === 0 && inset < 2 * pitch
      ? architectureVariant(B.BARREL_TILE_STAIRS, { rotation: roofDirection(b, u, v) })
      : b.roof;
  const groundRoom = roomColumn(b, u, v, 0);
  const upperRoom = b.stories > 1 ? roomColumn(b, u, v, 1) : null;
  return {
    base: GROUND,
    top: GROUND + top,
    blockAt(y) {
      const h = y - GROUND;
      if (h < 1 || h > top) return B.AIR;
      if (h > eave) {
        if (pitch) return h === eave + roofRise ? hip : B.AIR;
        if (pergola && ((h === eave + 4 && (u % 2 === 0 || v === d - 6 || v === d - 3)) || post))
          return B.WALNUT_PLANKS;
        return h === eave + 1 && edge ? trim : B.AIR;
      }
      const floor = Math.floor((h - 1) / STOREY),
        phase = h % STOREY;
      if (stockHatch && h === STOREY) return B.AIR;
      if (stockHatch && h === STOREY + 1)
        return architectureVariant(B.OAK_TRAPDOOR, { rotation: b.turn });
      const currentStairs = floor < b.stories - 1 || terrace;
      if (stairLane && currentStairs && (phase || STOREY) === v - 4) return tread;
      if (stairLane && currentStairs && v > 5 && phase === v - 5) return B.WALNUT_PLANKS;
      if (phase === 0) {
        if (stairLane && currentStairs) return B.AIR;
        if (edge) return trim;
        return h === eave ? b.roof : B.TERRAZZO;
      }
      const arcade = (floor === 0 && b.loggia) || (b.use === 'palazzo' && floor > 0);
      if (arcade && v < 3) {
        if (
          v === 0 &&
          (corner || (!aperture && (u % 6 === 0 || (phase === 4 && (u + 1) % 3 === 0))))
        )
          return phase === 4 ? trim : B.MARBLE;
        if (floor > 0 && phase === 1 && v === 0) return B.BALUSTRADE;
        if (b.use === 'shop' && v <= 1 && phase === 4) return B.STRIPED_AWNING;
        return B.AIR;
      }
      if (edge || (arcade && v === 3)) {
        if (
          (v === (arcade ? 3 : 0) || (v === d - 1 && floor === 0)) &&
          aperture &&
          phase <= 3 &&
          (floor === 0 || arcade)
        )
          return entrance(u, center, phase, doorMaterial, (b.turn + (v === d - 1 ? 2 : 0)) & 3);
        if (corner) return trim;
        // Kitchens line the right wall in the local plan. Cabinet runs need
        // backing, and the range/sink receive tile between the windows.
        if (u === w - 1 && (phase === 2 || phase === 3)) {
          const appliance = roomColumn(b, u - 1, v, floor).furnishing;
          if (appliance >= B.KITCHEN_CABINET && appliance < B.KITCHEN_CABINET + 4)
            return phase === 2 ? B.MAJOLICA : trim;
          if (phase === 2 && appliance >= B.KITCHEN_SINK && appliance < B.ICEBOX + 4)
            return B.MAJOLICA;
        }
        if (phase === 1 && floor === 0 && (side || end)) return B.LIMESTONE;
        if ((bay === 2 || bay === 3) && (phase === 2 || phase === 3)) return pane;
        if (bay === 2 && phase === 4) return pane;
        if ((bay === 1 || bay === 4) && (phase === 2 || phase === 3)) return B.TEAL_SHUTTERS;
        return b.wall;
      }
      if (stairWell && (currentStairs || floor > 0)) return B.AIR;
      const room = floor === 0 ? groundRoom : upperRoom;
      if (room.door) {
        if (phase <= 2) return architectureVariant(room.door, { upper: phase === 2 });
        return phase === 3 ? B.WALNUT_PLANKS : trim;
      }
      if (room.wall) return phase === 4 ? trim : room.wall;
      if (
        phase === 3 &&
        room.furnishing >= B.KITCHEN_CABINET &&
        room.furnishing < B.KITCHEN_CABINET + 4
      )
        return room.furnishing;
      return phase === 1 ? room.furnishing : B.AIR;
    },
  };
}

function towerColumn(b, u, v) {
  const side = u === 0 || u === b.w - 1,
    end = v === 0 || v === b.d - 1;
  const edge = side || end,
    corner = side && end;
  const cx = Math.abs(u - 7),
    cz = Math.abs(v - 8),
    radial = Math.max(cx, cz);
  const faceX = side ? v - 8 : u - 7;
  const axis = Math.abs(faceX);
  const spire = radial <= 1 ? 49 + Number(radial === 0) * 2 : 49 - radial;
  const top = Math.max(42, spire);
  const stair = stairColumn(u, v);
  const tread = stair
    ? architectureVariant(B.MARBLE_STAIRS, { rotation: (2 + b.turn) & 3 })
    : B.AIR;
  const hoist = u === 10 && v === 8;
  return {
    base: GROUND,
    top: GROUND + top,
    blockAt(y) {
      const h = y - GROUND;
      if (h < 1 || h > top) return B.AIR;
      if (h > 41) {
        if (h === top && radial > 1)
          return architectureVariant(B.COPPER_STAIRS, { rotation: roofDirection(b, u, v) });
        return B.COPPER;
      }
      if (h === 41) return B.MARBLE;
      if (hoist && h === 35) return B.AIR;
      if (hoist && h === 36) return architectureVariant(B.STEEL_TRAPDOOR, { rotation: b.turn });
      if (h > 35) {
        if (edge && (corner || axis >= 5 || (axis >= 4 && h === 40))) return B.IVORY_STUCCO;
        if (radial === 0 && h >= 37) return B.COPPER;
        if (radial <= 1 && (h === 38 || h === 39)) return B.COPPER;
        return radial === 2 && h === 37 ? B.COPPER : B.AIR;
      }
      if (stair && (h % STOREY || STOREY) === v - 4) return tread;
      if (stair && v > 5 && h % STOREY === v - 5) return B.MARBLE;
      if (edge && h >= 27 && h <= 33 && axis <= 3 && axis + Math.abs(h - 30) <= 5) {
        if ((faceX === 0 && h >= 30) || (faceX === 30 - h && h < 30)) return B.SLATE;
        return B.IVORY_STUCCO;
      }
      if (h % 5 === 0) return stair ? B.AIR : edge ? B.MARBLE : B.TERRAZZO;
      if (v === 0 && cx <= 1 && h <= 3) return entrance(u, 7, h, B.WALNUT_DOOR, b.turn);
      if (!edge) return B.AIR;
      if (corner) return B.IVORY_STUCCO;
      if (axis === 0 && h % 5 >= 2 && h % 5 <= 3) return B.AIR;
      return b.wall;
    },
  };
}

function hallColumn(b, u, v) {
  const { w, d, use, eave } = b;
  const cx = (w - 1) / 2,
    cz = (d - 1) / 2;
  const a = Math.abs(u - cx),
    c = Math.abs(v - cz);
  const side = u === 0 || u === w - 1,
    end = v === 0 || v === d - 1;
  const span = side ? v : u,
    rim = side || end,
    pier = span % 6 === 0 || (side && end);
  const front = v === 0,
    portal = a <= 2;
  const glass = use === 'glasshouse',
    baths = use === 'baths',
    market = use === 'market';
  const frame = B.TEAL_SHUTTERS;
  let top;
  if (baths) {
    const radius = Math.hypot((u - cx) / (cx * 0.67), (v - cz) / (cz * 0.78));
    top = eave + (radius < 1 ? Math.round(b.pitch * Math.sqrt(1 - radius * radius)) : 0);
  } else if (glass) {
    top = eave + Math.round(b.pitch * Math.sqrt(Math.max(0, 1 - (c / cz) ** 2)));
  } else top = eave + Math.min(b.pitch, Math.floor((cz - c) / 2));
  const room = roomColumn(b, u, v, 0);
  const lightPost = market && u % 14 === 6 && (v === 2 || v === d - 3);
  const treeCenterX = u < cx ? 7 : w - 8;
  const treeCenterZ = v < cz ? 9 : d - 10;
  const palmX = Math.abs(u - treeCenterX),
    palmZ = Math.abs(v - treeCenterZ);
  return {
    base: GROUND,
    top: GROUND + top,
    blockAt(y) {
      const h = y - GROUND;
      if (h < 1 || h > top) return B.AIR;
      if (h === top) {
        if (glass) return u % 6 === 0 || v % 7 === 0 ? frame : B.GLASS;
        if (baths && a < 3 && c < 3) return B.GLASS;
        if (market && c <= 1) return B.GLASS;
        return b.roof;
      }
      if (rim) {
        if (front && portal && h <= 4) {
          if (market) return B.AIR;
          if (h === 4) return B.IVORY_STUCCO;
          const center = Math.floor((w - Number(b.turn === 2)) / 2);
          return entrance(u, center, h, glass || baths ? B.GLAZED_DOOR : B.WALNUT_DOOR, b.turn);
        }
        if (glass)
          return pier || h === eave || h === 1
            ? frame
            : B.GLASS_PANE + ((side ? 1 : 0) ^ (b.turn & 1));
        if (market) {
          if ((front || v === d - 1) && h < 6 && !pier && (h < 5 || span % 3 !== 1)) return B.AIR;
          if (side && c < 3 && h <= 4) return B.AIR;
        }
        if (h === eave || h === eave - 1) return B.IVORY_STUCCO;
        if (!pier && h > 2 && h < eave - 2 && span % 6 >= 2 && span % 6 <= 4) return B.GLASS;
        return pier ? B.MARBLE : b.wall;
      }
      if (lightPost && h <= 2) return h === 1 ? B.LIMESTONE : B.QUAY_LANTERN;
      if (glass && palmX <= 3 && palmZ <= 3) {
        if (palmX === 0 && palmZ === 0 && h <= 6) return B.PALM_TRUNK;
        const reach = Math.max(palmX, palmZ);
        if ((palmX === 0 || palmZ === 0 || palmX === palmZ) && h === 7 - Math.floor(reach / 2))
          return B.PALM_FRONDS;
      }
      if (use === 'theatre' && h === 1 && v === d - 7 && a <= 2)
        return architectureVariant(B.WALNUT_STAIRS, { rotation: (b.turn + 2) & 3 });
      if (h === 1) return room.furnishing;
      if (
        glass &&
        (u === 5 || u === 6 || u === w - 6 || u === w - 5) &&
        v >= 4 &&
        v < d - 3 &&
        h === 2
      )
        return DAYLIGHT[(u * 3 + v) % DAYLIGHT.length];
      if (market) {
        for (const start of [4, d - 6]) {
          const j = (u - 5) % 7;
          if (u < 5 || u >= w - 5 || j > 3 || v < start || v > start + 2) continue;
          if (h === 4) return j & 1 ? B.STRIPED_AWNING : B.IVORY_STUCCO;
          if (h < 4 && (j === 0 || j === 3) && v === start + 2) return B.WOOD;
          if (h === 2 && v === start && j < 2) return j === 0 ? B.FLOWER : B.MARIGOLD;
        }
      }
      if (use === 'theatre' && v >= d - 7 && (u <= 4 || u >= w - 5) && h <= 8)
        return B.CORAL_STUCCO;
      if (baths && h === 2 && (u === 5 || u === w - 6) && (v === 6 || v === d - 6))
        return B.QUAY_LANTERN;
      return B.AIR;
    },
  };
}

// Small squares are open to pedestrians. The tide tower's fountain and the
// conservatory's patterned forecourt are built from the same editable tiles.
const squares = [
  [12, -83, 84, -32],
  [12, 32, 84, 84],
  [-171, 32, -108, 82],
  [108, 204, 171, 275],
  [-276, -179, -212, -108],
];
function piazza(x, z, natural) {
  const square = squares.find(
    ([west, north, east, south]) => x >= west && x < east && z >= north && z < south,
  );
  if (!square) return null;
  const [west, north, east, south] = square;
  const band = Math.min(x - west, east - x - 1, z - north, south - z - 1);
  const surface = band === 1 || (x - z) % 17 === 0 ? B.MAJOLICA : B.TERRAZZO;
  const col = {
    height: GROUND,
    surface,
    waterLevel: -1,
    clear: true,
    biome: natural?.biome ?? 'Porto Luma',
  };
  const dx = Math.abs(x - 18),
    dz = Math.abs(z + 44);
  if (dx <= 4 && dz <= 4 && dx + dz <= 6) {
    const center = dx === 0 && dz === 0;
    const rim = dx === 4 || dz === 4 || dx + dz === 6;
    col.building = {
      base: GROUND,
      top: GROUND + (center ? 4 : 1),
      blockAt(y) {
        if (y === GROUND + 1) return rim || center ? B.MARBLE : B.WATER;
        if (center && y <= GROUND + 4) return y === GROUND + 4 ? B.WATER : B.MAJOLICA;
        return B.AIR;
      },
    };
  }
  return col;
}

export function createLumaBuildings() {
  const sites = [],
    cells = new Map();
  // Each 32 m bucket contains only the few frontages that can touch its columns.
  const cellKey = (x, z) => x + z * 1024;
  buildParcels((b) => {
    sites.push(b);
    for (let z = Math.floor((b.z0 - 5) / 32); z <= Math.floor((b.z1 + 4) / 32); z++) {
      for (let x = Math.floor((b.x0 - 5) / 32); x <= Math.floor((b.x1 + 4) / 32); x++) {
        const key = cellKey(x, z);
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(b);
      }
    }
  });
  return {
    count: sites.length,
    column(x, z, natural) {
      if (natural && !natural.buildable) return null;
      const bucket = cells.get(cellKey(Math.floor(x / 32), Math.floor(z / 32)));
      let paving = null;
      for (const b of bucket ?? []) {
        if (x < b.x0 - 5 || x >= b.x1 + 5 || z < b.z0 - 5 || z >= b.z1 + 5) continue;
        const [u, v] = localCoordinates(b, Math.floor(x), Math.floor(z));
        if (u < 0 || u >= b.w || v < 0 || v >= b.d) {
          if (v < 0 && v >= -5 && Math.abs(u - Math.floor(b.w / 2)) <= 1) {
            paving = {
              height: GROUND,
              waterLevel: -1,
              clear: true,
              surface: B.TERRAZZO,
              biome: natural?.biome ?? 'Porto Luma',
            };
          }
          continue;
        }
        const special = HALLS.has(b.use);
        const building = special
          ? hallColumn(b, u, v)
          : b.use === 'tower'
            ? towerColumn(b, u, v)
            : ordinaryColumn(b, u, v);
        const mosaic = b.use === 'market' || b.use === 'baths' || b.use === 'palazzo';
        return {
          height: GROUND,
          waterLevel: -1,
          clear: true,
          biome: natural?.biome ?? 'Porto Luma',
          surface: mosaic && (u % 8 === 1 || v % 8 === 1) ? B.MAJOLICA : B.TERRAZZO,
          building,
        };
      }
      return paving ?? piazza(x, z, natural);
    },
    *roofs() {
      for (const b of sites) {
        yield {
          x0: b.x0,
          z0: b.z0,
          x1: b.x1,
          z1: b.z1,
          base: GROUND,
          top: GROUND + (b.use === 'tower' ? 42 : b.eave + b.pitch),
          pitch: b.use === 'tower' ? 0 : b.pitch,
          wall: b.wall,
          roof: b.roof,
        };
        if (b.use === 'tower') {
          // The copper roof steps inward to an axial needle visible across the lagoon.
          // Each segment begins where the previous one ends, including the finial.
          const x = Math.floor((b.x0 + b.x1) / 2),
            z = Math.floor((b.z0 + b.z1) / 2);
          let bottom = 42;
          for (const [radius, top] of [
            [5, 44],
            [3, 46],
            [2, 47],
            [1, 49],
            [0, 51],
          ]) {
            yield {
              x0: x - radius,
              z0: z - radius,
              x1: x + radius + 1,
              z1: z + radius + 1,
              base: GROUND + bottom,
              top: GROUND + top,
              pitch: 0,
              wall: B.COPPER,
              roof: B.COPPER,
            };
            bottom = top;
          }
        }
      }
    },
  };
}
