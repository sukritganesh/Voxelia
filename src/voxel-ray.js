import { fixtureBoxes } from './workshop.js';
import { BLOCK, MATERIALS } from './terrain.js';

function boxEntry(cell, eye, ray, box, entry, exit) {
  for (let axis = 0; axis < 3; axis++) {
    const low = cell[axis] + box.lo[axis] - eye[axis];
    const high = cell[axis] + box.hi[axis] - eye[axis];
    if (!ray[axis]) {
      if (low > 0 || high < 0) return Infinity;
      continue;
    }
    const a = low / ray[axis],
      b = high / ray[axis];
    entry = Math.max(entry, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (exit < entry) return Infinity;
  }
  return entry;
}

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
      const m = MATERIALS[id];
      if (m.thinAxis === undefined && !m.sign && !m.shaped && id !== BLOCK.FENCE)
        return { x, y, z, id, previous, distance };
      const exit = Math.min(reach, ...next);
      let nearest = Infinity;
      for (const box of fixtureBoxes(id, store, x, y, z))
        nearest = Math.min(nearest, boxEntry(cell, eye, ray, box, distance, exit));
      if (Number.isFinite(nearest)) return { x, y, z, id, previous, distance: nearest };
    }
    previous = { x, y, z };
    const axis = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2;
    distance = next[axis];
    next[axis] += delta[axis];
    cell[axis] += step[axis];
  }
  return null;
}
