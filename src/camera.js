import { overlapsPanel } from './airfield-materials.js';
import { MATERIALS, WORLD_HEIGHT, WORLD_SIZE } from './terrain.js';

export function viewBasis(yaw, pitch) {
  const s = Math.sin(yaw),
    c = Math.cos(yaw),
    a = Math.sin(pitch),
    b = Math.cos(pitch);
  return { right: [c, 0, s], up: [-s * a, b, c * a], forward: [s * b, a, -c * b] };
}

function cameraFits(store, x, y, z) {
  const radius = 0.14;
  if (y < radius || y > (store.height ?? WORLD_HEIGHT) - radius) return false;
  if (store.frame) {
    if (
      !store.frame.contains(x - radius, z - radius) ||
      !store.frame.contains(x + radius, z + radius)
    )
      return false;
  } else if (x < radius || z < radius || x > WORLD_SIZE - radius || z > WORLD_SIZE - radius) {
    return false;
  }
  for (let cy = Math.floor(y - radius); cy <= Math.floor(y + radius); cy++) {
    for (let cz = Math.floor(z - radius); cz <= Math.floor(z + radius); cz++) {
      for (let cx = Math.floor(x - radius); cx <= Math.floor(x + radius); cx++) {
        const material = MATERIALS[store.at(cx, cy, cz)];
        if (
          material.solid &&
          overlapsPanel(material, x - cx, z - cz, radius, y - cy - radius, y - cy + radius)
        ) return false;
      }
    }
  }
  return true;
}

// Sweep a small camera volume back from the eyes. Near walls it retracts, or
// switches to the head position when there is too little room for the avatar.
export function cameraView(store, eyes, basis, thirdPerson) {
  const firstPerson = { eye: eyes, basis, showAvatar: false };
  if (!thirdPerson) return firstPerson;
  const offset = basis.forward.map(
    (n, i) => -3.5 * n + 0.82 * basis.right[i] + (i === 1 ? 0.3 : 0),
  );
  const steps = Math.ceil(Math.hypot(...offset) / 0.16);
  let clear = 0;
  for (let n = 1; n <= steps; n++) {
    const t = n / steps;
    if (
      !cameraFits(store, eyes[0] + t * offset[0], eyes[1] + t * offset[1], eyes[2] + t * offset[2])
    )
      break;
    clear = t;
  }
  if (clear * Math.hypot(...offset) < 0.95) return firstPerson;
  const eye = eyes.map((n, i) => n + offset[i] * clear);
  const direction = eyes.map((n, i) => n + 5.5 * basis.forward[i] - eye[i]);
  const yaw = Math.atan2(direction[0], -direction[2]);
  const pitch = Math.atan2(direction[1], Math.hypot(direction[0], direction[2]));
  return { eye, basis: viewBasis(yaw, pitch), showAvatar: true };
}
