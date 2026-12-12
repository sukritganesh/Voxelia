import { addAirfieldModels } from './airfield-materials.js';
import { architectureVariant } from './architecture-catalog.js';
import { architectureBoxes } from './architecture-shapes.js';
import { BLOCK, MATERIALS, WORLD_HEIGHT, WORLD_SIZE } from './terrain.js';
import { FLOOR_SUPPORT, WALL_SUPPORTS } from './outdoor-catalog.js';
import { addGardenModels } from './garden-models.js';
import { fenceBoxes } from './fence.js';
import { railBoxes } from './rail-catalog.js';
import { addOutdoorModels } from './outdoor-models.js';
import { addLumaModels } from './luma-furnishings.js';

// Boxes use sixteenth-metres in the unrotated cell, with the front toward -Z.
// The upper furnace and far table half mesh independently across chunk seams.
const models = {};
function model(name, design) {
  const boxes = [];
  design((material, x, y, z, w, h, d) => boxes.push({ material, x, y, z, w, h, d }));
  models[name] = boxes;
}
addOutdoorModels(model);
addGardenModels(model);
addAirfieldModels(model);
addLumaModels(model);
model('anvil', (b) => {
  b('BASALT', 3, 0, 3, 10, 2, 10);
  b('STEEL', 4, 2, 4, 8, 2, 8);
  b('BASALT', 6, 4, 5, 4, 5, 6);
  b('STEEL', 4, 8, 4, 9, 3, 8);
  b('STEEL', 3, 11, 3, 12, 3, 9);
  b('BASALT', 14, 11, 3, 1, 1, 9);
  b('STEEL', 2, 11, 4, 2, 3, 7);
  b('STEEL', 1, 11, 5, 1, 2, 5);
  b('STEEL', 0, 12, 6, 1, 1, 3);
});
model('privy', (b) => {
  b('WALNUT_PLANKS', 1, 0, 2, 14, 7, 12);
  b('BASALT', 4, 7, 5, 8, 0.5, 7);
  b('PLANKS', 1, 7, 2, 14, 2, 3);
  b('PLANKS', 1, 7, 11, 14, 2, 3);
  b('PLANKS', 1, 7, 5, 4, 2, 6);
  b('PLANKS', 11, 7, 5, 4, 2, 6);
  for (const x of [1, 5.7, 10.4]) b('PLANKS', x, 9, 13, 4.5, 6, 1.5);
  b('WALNUT_PLANKS', 1, 14.5, 12.8, 14, 1.5, 2);
  b('COPPER', 2, 2, 1.8, 1.2, 1.2, 0.4);
  b('COPPER', 12.5, 2, 1.8, 1.2, 1.2, 0.4);
});
model('furnace', (b) => {
  b('COBBLE', 1, 0, 1, 14, 2, 14);
  b('BRICK', 1, 2, 1, 3, 8, 14);
  b('BRICK', 12, 2, 1, 3, 8, 14);
  b('BRICK', 4, 2, 11, 8, 8, 4);
  b('BASALT', 4, 2, 3, 8, 1, 9);
  b('BASALT', 4, 3, 10, 8, 6, 1);
  b('WOOD', 5, 3, 4, 2, 2, 6);
  b('WOOD', 9, 3, 4, 2, 2, 6);
  b('LAVA', 6, 4, 6, 1.7, 3, 2);
  b('LAVA', 8.2, 4, 6.8, 1.8, 4.5, 2.2);
  b('BRICK', 1, 10, 1, 14, 5, 14);
  b('STEEL', 0.75, 14, 0.75, 14.5, 1, 14.5);
  b('COBBLE', 2, 15, 2, 12, 1, 12);
});
model('furnaceTop', (b) => {
  b('COBBLE', 2, 0, 2, 12, 2, 12);
  b('BRICK', 4, 2, 4, 8, 3, 8);
  b('COPPER', 5, 5, 5, 6, 8, 6);
  b('BASALT', 4.5, 7, 4.5, 7, 1, 7);
  b('BASALT', 4, 13, 4, 8, 2, 8);
  b('STEEL', 4, 15, 4, 8, 1, 1);
  b('STEEL', 4, 15, 11, 8, 1, 1);
  b('STEEL', 4, 15, 5, 1, 1, 6);
  b('STEEL', 11, 15, 5, 1, 1, 6);
});
model('chair', (b) => {
  for (const x of [2, 12])
    for (const z of [2, 12]) b('WALNUT_PLANKS', x, 0, z, 2, z === 12 ? 15.5 : 7, 2);
  for (const z of [1.5, 5.8, 10.1]) b('PLANKS', 1.3, 7, z, 13.4, 1.8, 4.1);
  b('PLANKS', 2, 12.1, 12.25, 12, 1.3, 1.4);
  b('PLANKS', 1.8, 14.5, 12.25, 12.4, 1.5, 1.5);
});
for (const [name, end] of [
  ['table', false],
  ['tableEnd', true],
])
  model(name, (b) => {
    const x = end ? 11.7 : 2.1;
    for (const z of [1.8, 11.8]) b('WALNUT_PLANKS', x, 0, z, 2.4, 14, 2.4);
    for (const z of [2, 12]) b('WALNUT_PLANKS', end ? 0 : 2, 11, z, 14, 3, 2);
    b('WALNUT_PLANKS', x, 11, 2, 2, 3, 12);
    for (const z of [0.6, 4.3, 8, 11.7]) b('PLANKS', end ? 0 : 0.4, 14.1, z, 15.6, 1.9, 3.6);
  });

function rotated(x, z, turn) {
  if (turn === 1) return [16 - z, x];
  if (turn === 2) return [16 - x, 16 - z];
  if (turn === 3) return [z, 16 - x];
  return [x, z];
}
function companion(id) {
  const m = MATERIALS[id];
  if (!m?.fixture) return null;
  if (m.architecture === 'door')
    return [0, m.upper ? -1 : 1, 0, architectureVariant(id, { upper: !m.upper })];
  if (m.fixture === 'furnace') return [0, 1, 0, id + 4];
  if (m.fixture === 'furnaceTop') return [0, -1, 0, id - 4];
  const bed = m.fixture === 'bed' || m.fixture === 'bedFoot';
  if (!bed && m.fixture !== 'table' && m.fixture !== 'tableEnd') return null;
  const forward = m.fixture === 'table' || m.fixture === 'bed' ? 1 : -1;
  const [dx, dz] = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ][(m.rotation + (bed ? 3 : 0)) % 4];
  return [dx * forward, 0, dz * forward, id + 4 * forward];
}
export function objectCells(x, y, z, id) {
  const cells = [{ x, y, z, id }],
    other = companion(id);
  if (other) cells.push({ x: x + other[0], y: y + other[1], z: z + other[2], id: other[3] });
  return cells;
}

// A side click chooses that edge directly. On the floor, a click toward an
// edge chooses it; a centered click places the panel on the builder's side.
function hingeEdge(x, z, facing, target) {
  const fallback = (facing + 2) & 3;
  if (!target) return fallback;
  if (target.z < z) return 0;
  if (target.x > x) return 1;
  if (target.z > z) return 2;
  if (target.x < x) return 3;
  if (!target.point) return fallback;
  const dx = target.point[0] - x - 0.5;
  const dz = target.point[2] - z - 0.5;
  if (Math.max(Math.abs(dx), Math.abs(dz)) < 0.12) return fallback;
  const distances = [-dz, dx, dz, -dx];
  const nearest = Math.max(...distances);
  if (Math.abs(nearest - distances[fallback]) < 1e-6) return fallback;
  return distances.indexOf(nearest);
}

export function placementCells(x, y, z, id, yaw, target) {
  const architecture = MATERIALS[id].architecture;
  if (architecture) {
    const facing = Math.round(yaw / (Math.PI / 2)) & 3;
    const rotation = architecture === 'stairs' ? facing : hingeEdge(x, z, facing, target);
    return objectCells(x, y, z, architectureVariant(id, { rotation }));
  }
  // The clicked face selects the attachment, irrespective of viewing angle.
  if (id === BLOCK.TORCH || id === BLOCK.OIL_LAMP || id === BLOCK.CAMPFIRE) {
    if (!target) return [];
    if (target.y === y - 1 && target.x === x && target.z === z && id !== BLOCK.OIL_LAMP)
      return [{ x, y, z, id }];
    const turn = WALL_SUPPORTS.findIndex(
      ([dx, dy, dz]) => target.x === x + dx && target.y === y + dy && target.z === z + dz,
    );
    if (turn < 0 || id === BLOCK.CAMPFIRE) return [];
    const base = id === BLOCK.TORCH ? BLOCK.WALL_TORCH : BLOCK.OIL_LAMP;
    return [{ x, y, z, id: base + turn }];
  }
  if (id === BLOCK.SIGN) {
    if (!target) return [];
    const turn = WALL_SUPPORTS.findIndex(
      ([dx, dy, dz]) => target.x === x + dx && target.y === y + dy && target.z === z + dz,
    );
    if (turn >= 0) return [{ x, y, z, id: BLOCK.WALL_SIGN + turn }];
    if (target.y !== y - 1) return [];
    // Face the builder. Positive camera yaw turns east from north.
    const facing = (((Math.round(yaw / (Math.PI / 2)) + 2) % 4) + 4) % 4;
    return [{ x, y, z, id: BLOCK.SIGN + facing }];
  }
  if (MATERIALS[id].support) return [{ x, y, z, id }];
  const quarterTurns = Math.round(yaw / (Math.PI / 2)) + 2;
  const rotation = ((quarterTurns % 4) + 4) % 4;
  if (id === BLOCK.METAL_PLATE) return [{ x, y, z, id }];
  if (MATERIALS[id].thinAxis !== undefined) return [{ x, y, z, id: id + (rotation % 2) }];
  return objectCells(x, y, z, MATERIALS[id].fixture ? id + rotation : id);
}

export function supportsAttachment(id) {
  const m = MATERIALS[id];
  return !!m?.solid && !m.fixture;
}

// Only the five face-adjacent cells can lose an attachment when a block breaks.
const supports = [FLOOR_SUPPORT, ...WALL_SUPPORTS];
export function* attachedCells(store, x, y, z) {
  for (const offset of supports) {
    const nx = x - offset[0],
      ny = y - offset[1],
      nz = z - offset[2];
    const id = store.at(nx, ny, nz);
    if (MATERIALS[id]?.support === offset) yield { x: nx, y: ny, z: nz, id };
  }
}
export function inBounds({ x, y, z }, store) {
  if (store?.contains) return store.contains(x, y, z);
  return x >= 0 && z >= 0 && y >= 0 && x < WORLD_SIZE && z < WORLD_SIZE && y < WORLD_HEIGHT;
}

// Bake rotated box bounds once. Terrain vertices use ordinary material IDs,
// so the same wood, metal, and masonry patterns appear on props and blocks.
const modelCache = new Map();
export function fixtureBoxes(id, store, x, y, z) {
  if (MATERIALS[id].architecture) return architectureBoxes(id);
  if (MATERIALS[id].fence) return fenceBoxes(id, store, x, y, z);
  if (MATERIALS[id].rail) return railBoxes(id, store, x, y, z);
  if (modelCache.has(id)) return modelCache.get(id);
  const { fixture, rotation } = MATERIALS[id];
  const boxes = models[fixture].map(({ material, x, y, z, w, h, d }) => {
    const [ax, az] = rotated(x, z, rotation),
      [bx, bz] = rotated(x + w, z + d, rotation);
    return {
      material: BLOCK[material],
      lo: [Math.min(ax, bx) / 16, y / 16, Math.min(az, bz) / 16],
      hi: [Math.max(ax, bx) / 16, (y + h) / 16, Math.max(az, bz) / 16],
    };
  });
  modelCache.set(id, boxes);
  return boxes;
}
