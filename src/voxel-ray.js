import { BLOCK, MATERIALS } from './terrain.js';

// Walk the exact sequence of intersected voxels. The last empty cell supplies
// the placement face even at negative-facing or axis-aligned intersections.
export function traceCells(store, eye, ray, reach, accepts) {
  const cell = eye.map(Math.floor),
    step = ray.map(Math.sign);
  const delta = ray.map((d) => (d === 0 ? Infinity : Math.abs(1 / d)));
  const next = ray.map((d, i) =>
    d === 0 ? Infinity : ((d > 0 ? cell[i] + 1 : cell[i]) - eye[i]) / d,
  );
  let previous = null;
  for (let distance = 0; distance <= reach; ) {
    const [x, y, z] = cell;
    const id = store.at(x, y, z);
    if (id !== BLOCK.AIR && accepts(id)) {
      const axis = MATERIALS[id].thinAxis;
      if (axis === undefined) return { x, y, z, id, previous, distance };
      const halfThickness = axis === 1 ? 1 / 16 : 1 / 32;
      const center = cell[axis] + (axis === 1 ? halfThickness : 0.5) - eye[axis];
      if (!ray[axis]) {
        if (Math.abs(center) <= halfThickness) return { x, y, z, id, previous, distance };
      } else {
        const mid = center / ray[axis];
        const half = Math.abs(halfThickness / ray[axis]);
        const entry = Math.max(distance, mid - half);
        if (entry <= Math.min(reach, mid + half, ...next))
          return { x, y, z, id, previous, distance: entry };
      }
    }
    previous = { x, y, z };
    const axis = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2;
    distance = next[axis];
    next[axis] += delta[axis];
    cell[axis] += step[axis];
  }
  return null;
}
