import { exactInteger, floorDiv } from './world-coordinates.js';

// Map signed block coordinates to 512 m save regions without a float conversion.
export const EDIT_REGION_SIZE = 512n;

export function editRegion(value) {
  return floorDiv(exactInteger(value), EDIT_REGION_SIZE);
}

export function editRegionKey(x, z) {
  return editRegion(x) + ',' + editRegion(z);
}

export function nearbyRegions(x, z) {
  const centerX = editRegion(x),
    centerZ = editRegion(z);
  const keys = [];
  for (let dz = -1n; dz <= 1n; dz++)
    for (let dx = -1n; dx <= 1n; dx++) keys.push(centerX + dx + ',' + (centerZ + dz));
  return keys;
}
