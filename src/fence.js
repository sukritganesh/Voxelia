import { BLOCK, MATERIALS } from './terrain.js';

const cache = new Map();
const neighbors = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

// Each cell owns the span from its post to the midpoint between posts.
// Matching rail heights let wood, iron and masonry meet across a chunk edge.
export function fenceBoxes(id, store, x, y, z) {
  const style = MATERIALS[id].fence;
  const mask = store
    ? neighbors.reduce(
        (bits, [dx, dz], i) => bits | (MATERIALS[store.at(x + dx, y, z + dz)]?.fence ? 1 << i : 0),
        0,
      )
    : 3;
  const key = id * 16 + mask;
  if (cache.has(key)) return cache.get(key);
  const boxes = [];
  function post(cx, cz, width, low, high, material) {
    boxes.push({
      material,
      lo: [cx - width / 2, low, cz - width / 2],
      hi: [cx + width / 2, high, cz + width / 2],
    });
  }
  const stone = style === 'balustrade',
    iron = style === 'iron',
    picket = style === 'picket';
  const material = stone
    ? BLOCK.LIMESTONE
    : iron
      ? BLOCK.STEEL
      : picket
        ? BLOCK.CREAM_SIDING
        : BLOCK.CEDAR_LOG;
  const width = stone ? 0.31 : iron ? 0.12 : picket ? 0.16 : 0.24;
  post(0.5, 0.5, width, 0, 1, material);
  if (stone || iron) {
    post(0.5, 0.5, width + 0.08, 0, 0.12, material);
    post(0.5, 0.5, width + 0.08, 0.88, 0.96, material);
  }
  neighbors.forEach(([dx, dz], i) => {
    if (!(mask & (1 << i))) return;
    function rail(low, high, thickness) {
      boxes.push({
        material,
        lo: [
          dx < 0 ? 0 : dx > 0 ? 0.5 + width / 2 : 0.5 - thickness / 2,
          low,
          dz < 0 ? 0 : dz > 0 ? 0.5 + width / 2 : 0.5 - thickness / 2,
        ],
        hi: [
          dx > 0 ? 1 : dx < 0 ? 0.5 - width / 2 : 0.5 + thickness / 2,
          high,
          dz > 0 ? 1 : dz < 0 ? 0.5 - width / 2 : 0.5 + thickness / 2,
        ],
      });
    }
    if (stone) {
      rail(0.16, 0.34, 0.25);
      rail(0.7, 0.85, 0.28);
      post(0.5 + dx * 0.32, 0.5 + dz * 0.32, 0.14, 0.34, 0.7, material);
      post(0.5 + dx * 0.32, 0.5 + dz * 0.32, 0.2, 0.6, 0.7, material);
    } else {
      const gauge = iron ? 0.065 : 0.12;
      for (const h of [0.29, 0.7]) rail(h, h + (iron ? 0.06 : 0.13), gauge);
      if (picket || iron) {
        const cx = 0.5 + dx * 0.32,
          cz = 0.5 + dz * 0.32;
        post(cx, cz, iron ? 0.055 : 0.12, iron ? 0.18 : 0.07, 0.87, material);
        post(cx, cz, iron ? 0.08 : 0.07, 0.87, 0.94, material);
      }
    }
  });
  cache.set(key, boxes);
  return boxes;
}
