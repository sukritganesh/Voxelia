import { architectureCollisionBoxes } from './architecture-shapes.js';
import { MATERIALS } from './terrain.js';
import { fixtureBoxes } from './workshop.js';

export const CONTACT_EPSILON = 0.00001;
const cube = [{ lo: [0, 0, 0], hi: [1, 1, 1] }];

function collisionBoxes(id, store, x, y, z) {
  const material = MATERIALS[id];
  if (material.architecture) return architectureCollisionBoxes(id);
  if (material.shaped || material.thinAxis !== undefined) return fixtureBoxes(id, store, x, y, z);
  return null;
}

// x/y/z is the centre of the body's footprint at its feet, in world space.
export function cellOverlapsBody(store, id, cx, cy, cz, x, y, z, radius, height) {
  if (!MATERIALS[id].solid) return false;
  const left = x - cx - radius,
    right = x - cx + radius;
  const near = z - cz - radius,
    far = z - cz + radius;
  const bottom = y - cy + CONTACT_EPSILON,
    top = y - cy + height - CONTACT_EPSILON;
  if (right <= 0 || left >= 1 || far <= 0 || near >= 1 || top <= 0 || bottom >= 1) return false;
  const boxes = collisionBoxes(id, store, cx, cy, cz);
  return (
    !boxes ||
    boxes.some(
      ({ lo, hi }) =>
        right > lo[0] &&
        left < hi[0] &&
        top > lo[1] &&
        bottom < hi[1] &&
        far > lo[2] &&
        near < hi[2],
    )
  );
}

// Find a supporting face beneath any part of the footprint. A player straddling
// a stair nosing remains on the higher tread until their trailing foot clears it.
export function walkingSurface(store, x, z, radius, min, max) {
  let highest = null;
  for (let cy = Math.floor(min - CONTACT_EPSILON); cy <= Math.floor(max); cy++)
    for (let cz = Math.floor(z - radius); cz <= Math.floor(z + radius); cz++)
      for (let cx = Math.floor(x - radius); cx <= Math.floor(x + radius); cx++) {
        const id = store.at(cx, cy, cz),
          m = MATERIALS[id];
        if (!m.solid) continue;
        const step = m.architecture === 'stairs' || (m.architecture === 'trapdoor' && !m.open);
        const boxes = collisionBoxes(id, store, cx, cy, cz) ?? cube;
        for (const { lo, hi } of boxes) {
          const top = cy + hi[1];
          if (top < min || top > max || top < (highest?.top ?? -Infinity)) continue;
          if (
            x + radius <= cx + lo[0] ||
            x - radius >= cx + hi[0] ||
            z + radius <= cz + lo[2] ||
            z - radius >= cz + hi[2]
          )
            continue;
          if (!highest || top > highest.top || step) highest = { top, step };
        }
      }
  return highest;
}
