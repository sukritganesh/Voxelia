import { BLOCK as B } from './terrain.js';

// Plans are shared by buildings of the same dimensions. Local north is the
// entrance wall. Fixtures rotate with the plan when it faces another street.
const plans = new Map();

export function interiorPlan(use, width, depth) {
  const key = `${use}/${width}/${depth}`;
  let plan = plans.get(key);
  if (plan) return plan;
  const walls = new Uint8Array(width * depth);
  const furniture = new Uint16Array(width * depth);
  const middle = Math.floor(width / 2),
    rear = Math.floor(depth * 0.54);
  function put(x, z, material, rotation) {
    if (x < 1 || z < 1 || x >= width - 1 || z >= depth - 1) return;
    const index = x + z * width;
    furniture[index] = rotation === undefined ? material : material | ((1 + rotation) << 8);
  }
  function wall(x, z, material = B.IVORY_STUCCO) {
    walls[x + z * width] = material;
  }
  function table(x, z) {
    put(x, z, B.TABLE, 0);
    put(x + 1, z, B.TABLE_END, 0);
    put(x, z - 1, B.CHAIR, 2);
    put(x + 1, z + 1, B.CHAIR, 0);
  }
  function bed(x, z) {
    put(x, z, B.BED, 0);
    put(x, z - 1, B.BED_FOOT, 0);
  }
  function kitchen(x, z) {
    put(x, z - 1, B.KITCHEN_CABINET, 3);
    put(x, z, B.KITCHEN_SINK, 3);
    put(x, z + 1, B.STOVE, 3);
    put(x, z + 2, B.ICEBOX, 3);
    put(x, z + 3, B.KITCHEN_CABINET, 3);
    put(x, z + 4, B.KITCHEN_CABINET, 3);
  }
  function residence() {
    // Both bedroom and bath open off the living space. The left side has a
    // continuous path around the staircase on every occupied storey.
    const bathWall = width - 5;
    for (let x = 1; x < width - 1; x++) {
      if (x === 4 || x === 5 || x === width - 3 || x === width - 4) continue;
      wall(x, rear);
    }
    for (let z = rear + 1; z < depth - 1; z++) wall(bathWall, z, B.MAJOLICA);
    bed(2, depth - 2);
    bed(3, depth - 2);
    put(5, depth - 2, B.BOOKCASE, 0);
    put(width - 2, depth - 2, B.PORCELAIN_TOILET, 0);
    put(width - 2, rear + 2, B.KITCHEN_SINK, 3);
    put(bathWall + 1, depth - 2, B.MAJOLICA);
    kitchen(width - 2, 2);
    const diningX = Math.min(width - 6, Math.max(5, middle - 1));
    table(diningX, rear - 3);
    put(width - 4, rear - 1, B.SOFA, 0);
    put(width - 3, rear - 1, B.SOFA, 0);
    put(4, depth - 2, B.QUAY_LANTERN);
  }
  function shop() {
    // Wide public area at the front; rear room serves as the shop kitchen.
    for (let x = 1; x < width - 1; x++) if (x !== middle && x !== middle + 1) wall(x, rear);
    for (let x = 3; x < middle - 1; x++) put(x, rear - 2, B.WALNUT_PLANKS);
    put(2, 3, B.BOOKCASE, 1);
    put(2, 4, B.BOOKCASE, 1);
    table(width - 6, 4);
    kitchen(width - 2, rear + 1);
    put(2, depth - 2, B.ICEBOX, 0);
    put(4, depth - 2, B.QUAY_LANTERN);
  }
  function hotel() {
    // Check-in desk, luggage shelves, lounge seating and dining tables.
    for (let x = width - 8; x < width - 2; x++) put(x, 5, B.TEAL_SHUTTERS);
    put(width - 4, 6, B.CHAIR, 0);
    for (let x = 5; x < middle - 1; x++) put(x, depth - 3, B.SOFA, 0);
    for (let x = width - 5; x >= middle; x -= 5) table(x, depth - 5);
    put(4, depth - 3, B.QUAY_LANTERN);
    put(width - 2, 3, B.BOOKCASE, 3);
    kitchen(width - 2, depth - 5);
  }
  function suites() {
    const hall = 5,
      split = Math.floor(depth / 2),
      bath = width - 5;
    for (let z = 1; z < depth - 1; z++) {
      if (![4, 5, depth - 5, depth - 4].includes(z)) wall(hall, z);
    }
    for (let x = hall; x < width - 1; x++) wall(x, split);
    for (const [start, end] of [
      [1, split - 1],
      [split + 1, depth - 2],
    ]) {
      const doorway = Math.floor((start + end) / 2);
      for (let z = start; z <= end; z++) {
        if (z !== doorway && z !== doorway + 1) wall(bath, z, B.MAJOLICA);
      }
      bed(hall + 2, end);
      if (width >= 20) bed(hall + 3, end);
      put(hall + 2, start, B.BOOKCASE, 2);
      put(width - 2, start + 1, B.KITCHEN_SINK, 3);
      put(width - 2, end, B.PORCELAIN_TOILET, 0);
      put(bath - 1, start + 1, B.QUAY_LANTERN);
    }
  }
  function market() {
    // Parallel rows of independently striped kiosks flank a through aisle.
    for (let x = 5; x < width - 5; x += 7) {
      for (const z of [4, depth - 6]) {
        put(x, z, B.WALNUT_PLANKS);
        put(x + 1, z, B.WALNUT_PLANKS);
        put(x + 2, z, B.TERRAZZO);
        put(x + 3, z, B.KITCHEN_SINK, 0);
        put(x, z + 2, B.STOVE, 2);
        put(x + 3, z + 2, B.ICEBOX, 2);
      }
    }
  }
  function baths() {
    // Continuous coping holds two sunken-looking pools of source water.
    const pools = [
      [5, middle - 2],
      [middle + 3, width - 6],
    ];
    for (const [x0, x1] of pools) {
      for (let z = 6; z < depth - 5; z++) {
        for (let x = x0; x <= x1; x++) {
          const rim = x === x0 || x === x1 || z === 6 || z === depth - 6;
          put(x, z, rim ? B.MARBLE : B.WATER);
        }
      }
    }
    for (let x = 4; x < width - 3; x += 3) put(x, depth - 3, B.CHAIR, 0);
  }
  function theatre() {
    const stage = depth - 7;
    for (let z = 4; z < stage - 2; z += 2) {
      for (let x = 3; x < width - 3; x++) {
        if (Math.abs(x - middle) > 1 && x % 10 !== 2) put(x, z, B.CHAIR, 2);
      }
    }
    for (let z = stage; z < depth - 1; z++) {
      for (let x = 2; x < width - 2; x++) put(x, z, B.WALNUT_PLANKS);
    }
  }
  function glasshouse() {
    for (const x of [5, width - 6]) {
      for (let z = 4; z < depth - 3; z++) {
        put(x, z, B.MOSS);
        put(x + 1, z, B.MOSS);
      }
    }
    for (let z = 6; z < depth - 3; z += 5) {
      put(middle - 2, z, B.CHAIR, 1);
      put(middle + 2, z, B.CHAIR, 3);
    }
  }
  function workshop() {
    for (let x = 5; x < width - 3; x += 4) table(x, depth - 5);
    for (let z = 2; z < depth - 3; z += 4) {
      put(width - 2, z, B.BOOKCASE, 3);
      put(width - 2, z + 1, B.WALNUT_PLANKS);
    }
    put(3, depth - 2, B.ANVIL, 0);
    put(4, depth - 2, B.KITCHEN_SINK, 0);
  }
  const layouts = { residence, shop, hotel, suites, market, baths, theatre, glasshouse, workshop };
  layouts[use]?.();
  plan = { walls, furniture };
  plans.set(key, plan);
  return plan;
}

export function turnFurniture(code, turn) {
  return code < 256 ? code : (code & 255) + (((code >> 8) - 1 + turn) & 3);
}
