const cache = new Map();
const neighbors = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];
export function fenceBoxes(id, wood, store, x, y, z) {
  const mask = store
    ? neighbors.reduce(
        (bits, [dx, dz], i) => bits | (store.at(x + dx, y, z + dz) === id ? 1 << i : 0),
        0,
      )
    : 3;
  const key = wood + ',' + mask;
  if (cache.has(key)) return cache.get(key);
  const boxes = [{ material: wood, lo: [0.38, 0, 0.38], hi: [0.62, 1, 0.62] }];
  neighbors.forEach(([dx, dz], i) => {
    if (!(mask & (1 << i))) return;
    for (const h of [0.29, 0.7])
      boxes.push({
        material: wood,
        lo: [dx < 0 ? 0 : dx > 0 ? 0.62 : 0.44, h, dz < 0 ? 0 : dz > 0 ? 0.62 : 0.44],
        hi: [dx > 0 ? 1 : dx < 0 ? 0.38 : 0.56, h + 0.13, dz > 0 ? 1 : dz < 0 ? 0.38 : 0.56],
      });
  });
  cache.set(key, boxes);
  return boxes;
}
