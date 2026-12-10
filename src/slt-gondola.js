import { BLOCK as B } from './terrain.js';

// The lower terminal occupies the mapped Heavenly Village station parcel. Columns
// are local metres from the west eave, with carrier lanes running east to the lift.
const X = 10906,
  Z = 13561,
  W = 36,
  D = 23;
export function gondolaStation(sample) {
  const base = sample(X + 18, Z + 11).height;
  function column(x, z, natural) {
    const u = Math.floor(x) - X,
      v = Math.floor(z) - Z;
    if (u < -6 || u >= W + 14 || v < -2 || v > D + 1) return null;
    const covered = u >= 0 && u < W && v >= 0 && v < D;
    const apron = u < W + 2;
    const lane = Math.min(Math.abs(v - 6), Math.abs(v - 16));
    const tower = u === W + 11;
    const cable = u >= W && (v === 6 || v === 16);
    const carrier =
      (u >= 6 && u <= 9 && Math.abs(v - 6) <= 1) ||
      (u >= 25 && u <= 28 && Math.abs(v - 16) <= 1) ||
      (u >= W + 4 && u <= W + 7 && Math.abs(v - 6) <= 1);
    if (!covered && !apron && !cable && !carrier && !(tower && v >= 5 && v <= 17)) return null;
    const ground = apron ? base : natural.height;
    const ridge = 8 + Math.floor(Math.min(v, D - 1 - v) / 3);
    const cableHeight = 7 + Math.floor(Math.max(0, u - W) / 9);
    const top = base + (covered ? ridge : apron || cable || tower ? cableHeight + 1 : 0);
    const blockAt = (y) => {
      const h = y - base;
      if (covered && h === ridge) return B.ROOF_SHINGLES;
      if (covered && (v === 1 || v === D - 2) && u % 8 === 1 && h <= 7)
        return h <= 2 ? B.STONE_BRICK : B.WOOD;
      if (covered && (v === 1 || v === D - 2) && h === 7) return B.WALNUT_PLANKS;
      if (covered && u % 8 === 1 && h === ridge - 1) return B.WOOD;
      if (lane === 0 && u >= 0 && h === cableHeight) return B.STEEL;
      if (tower && v >= 5 && v <= 17 && h === cableHeight - 1) return B.METAL_PLATE;
      if (tower && v === 11 && h < cableHeight - 1) return h < 3 ? B.CONCRETE : B.STEEL;
      if (carrier) {
        const low = u < W ? 2 : cableHeight - 4;
        if (h === low || h === low + 2) return h === low ? B.RED_ROOF : B.METAL_PLATE;
        if (h === low + 1) return B.GLASS;
        if (lane === 0 && u % 3 === 1 && h > low + 2 && h < cableHeight) return B.STEEL;
      }
      if (covered && u > 2 && u < W - 2 && v >= 9 && v <= 13 && h === 1)
        return v === 9 || v === 13 ? B.YELLOW_PAINT : B.PLANKS;
      if (u < 0 && u >= -5 && (v === 2 || v === 20) && h === 1) return B.WALNUT_PLANKS;
      return B.AIR;
    };
    return {
      height: ground,
      waterLevel: -1,
      surface: apron ? ((u + v) % 9 === 0 ? B.STONE_BRICK : B.CONCRETE) : natural.surface,
      biome: 'Heavenly Village',
      clear: true,
      building: { base: ground, top, blockAt },
    };
  }
  return {
    column,
    roof: {
      x0: X,
      z0: Z,
      x1: X + W,
      z1: Z + D,
      base,
      top: base + 10,
      pitch: 3,
      wall: B.WOOD,
      roof: B.ROOF_SHINGLES,
    },
  };
}
