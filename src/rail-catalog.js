import { FLOOR_SUPPORT } from './outdoor-catalog.js';

export const RAIL_BLOCKS = Object.freeze({
  RAIL: 136,
  POWERED_RAIL: 137,
  BRAKE_RAIL: 138,
  MINECART: 139,
  TIMBER_CART: 140,
  INSPECTION_CART: 141,
});

const rails = [
  ['Plain rail', 'normal', '#a5b2ac'],
  ['Powered rail', 'powered', '#df9453'],
  ['Brake rail', 'brake', '#aa6254'],
];
export const CART_TYPES = Object.freeze({
  tub: { name: 'Steel tub cart', color: '#718791', mass: 1 },
  timber: { name: 'Timber wagon', color: '#b88955', mass: 0.88 },
  inspection: { name: 'Inspection trolley', color: '#d6a54d', mass: 0.76 },
});
export const RAIL_MATERIALS = Object.freeze(
  [
    ...rails.map(([name, rail, color], i) => ({
      id: 136 + i,
      name,
      rail,
      color,
      fixture: 'rail',
      support: FLOOR_SUPPORT,
      solid: false,
      object: true,
      transparent: true,
    })),
    ...Object.entries(CART_TYPES).map(([cart, { name, color }], i) => ({
      id: 139 + i,
      name,
      cart,
      color,
      solid: false,
    })),
  ].map(Object.freeze),
);

export function isRail(id) {
  return id >= RAIL_BLOCKS.RAIL && id <= RAIL_BLOCKS.BRAKE_RAIL;
}

const directions = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
export const opposite = (dir) => (dir + 2) % 4;

// At a junction the continuous straight line wins. The unused branch ends
// at the boundary, so neither drawing nor motion depends on placement order.
export function railShape(store, x, y, z) {
  const neighbors = directions.map(([dx, dz]) => {
    for (const dy of [0, 1, -1]) {
      if (isRail(store?.at(x + dx, y + dy, z + dz))) return { x: x + dx, y: y + dy, z: z + dz };
    }
    return null;
  });
  const present = neighbors.flatMap((n, i) => (n ? [i] : []));
  let dirs;
  if (neighbors[0] && neighbors[2]) dirs = [0, 2];
  else if (neighbors[1] && neighbors[3]) dirs = [1, 3];
  else if (present.length >= 2) dirs = present.slice(0, 2);
  else if (present.length === 1) dirs = [present[0], opposite(present[0])].sort();
  else dirs = [0, 2];

  const rise = dirs.map((i) => Math.max(0, (neighbors[i]?.y ?? y) - y));
  const turns = dirs[1] !== opposite(dirs[0]);
  const flat = turns ? Math.PI / 4 : 1;
  return { dirs, neighbors, rise, turns, length: Math.hypot(flat, rise[1] - rise[0]) };
}

// Local centerline and unit horizontal tangent, with t measured by arc length.
export function railPoint(shape, t) {
  const [a, b] = shape.dirs.map((dir) => directions[dir]);
  const y = shape.rise[0] + (shape.rise[1] - shape.rise[0]) * t;
  if (!shape.turns) {
    return { x: 0.5 + a[0] * (0.5 - t), y, z: 0.5 + a[1] * (0.5 - t), tx: -a[0], tz: -a[1] };
  }
  const centerX = 0.5 + (a[0] + b[0]) / 2,
    centerZ = 0.5 + (a[1] + b[1]) / 2;
  const sign = Math.sign(b[0] * a[1] - b[1] * a[0]);
  const angle = Math.atan2(-b[1], -b[0]) + sign * (Math.PI / 2) * t;
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  return { x: centerX + cos / 2, y, z: centerZ + sin / 2, tx: -sign * sin, tz: sign * cos };
}

const boxCache = new Map();
export function railBoxes(id, store, x = 0, y = 0, z = 0) {
  const shape = railShape(store, x, y, z);
  const key = [id, ...shape.dirs, ...shape.rise].join(',');
  if (boxCache.has(key)) return boxCache.get(key);
  const boxes = [];
  function strip(t0, t1, across, width, bottom, top, material) {
    const ends = [railPoint(shape, t0), railPoint(shape, t1)];
    const vertices = Array.from({ length: 8 }, (_, bits) => {
      const p = ends[bits >> 2],
        offset = across + ((bits & 1 ? 1 : -1) * width) / 2;
      return [p.x + p.tz * offset, p.y + (bits & 2 ? top : bottom), p.z - p.tx * offset];
    });
    const lo = [0, 1, 2].map((i) => Math.min(...vertices.map((v) => v[i])));
    const hi = [0, 1, 2].map((i) => Math.max(...vertices.map((v) => v[i])));
    boxes.push({ material, lo, hi, vertices });
  }
  // Material indices are the original persisted palette (timber, steel,
  // copper, slate and brick). Keeping them here avoids a terrain import cycle.
  const segments = shape.turns ? 6 : 1;
  for (let i = 0; i < segments; i++)
    for (const gauge of [-0.265, 0.265])
      strip(i / segments, (i + 1) / segments, gauge, 0.065, 0.046, 0.098, 28);
  for (const t of [0.15, 0.5, 0.85]) {
    strip(t - 0.06, t + 0.06, 0, 0.78, 0.005, 0.046, 7);
    if (id === RAIL_BLOCKS.POWERED_RAIL) strip(t - 0.045, t + 0.045, 0, 0.39, 0.046, 0.065, 27);
  }
  if (id === RAIL_BLOCKS.BRAKE_RAIL)
    for (const offset of [-0.15, 0.15])
      for (let i = 1; i <= 3; i++) strip(i / 5, (i + 1) / 5, offset, 0.082, 0.046, 0.084, 13);
  boxCache.set(key, boxes);
  return boxes;
}

export function railIcon(material) {
  if (material.rail) {
    const center =
      material.rail === 'powered'
        ? '<path stroke="#de9656" d="m12 19 8-3m-5-2 8-3"/>'
        : material.rail === 'brake'
          ? '<path stroke="#c26853" d="m12 20 8-14m-4 16 8-14"/>'
          : '';
    return (
      '<g fill="none" stroke-width="3"><path stroke="#845c3c" d="m3 22 17 6M7 16l17 6M11 10l17 6M15 4l16 6"/>' +
      center +
      '<path stroke="#abbcbf" d="M3 26 18 3m-4 27L29 7"/></g>'
    );
  }
  if (!material.cart) return null;
  const body =
    material.cart === 'inspection'
      ? '<path fill="#dab259" d="m3 17 14-5 13 4-14 7z"/><path stroke="#607b71" stroke-width="3" fill="none" d="M8 16V8l6-2v8"/>'
      : '<path fill="' +
        material.color +
        '" d="m2 10 14 5 14-6-3 13-11 5-11-5z"/><path fill="#384b4d" d="m2 10 14-6 14 5-14 6z"/><path fill="#ffffff" opacity=".15" d="m2 10 14 5v12L5 22z"/>';
  return (
    '<circle cx="8" cy="24" r="3.3" fill="#384246"/><circle cx="22" cy="25" r="3.3" fill="#384246"/>' +
    body
  );
}
