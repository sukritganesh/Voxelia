import { BLOCK, MATERIALS } from './terrain.js';

// Work in sixteenths, with the closed door along the north edge. Door and
// hatch panels use their own in-cell hinge. The final turn places that hinge
// along the selected world edge.
function transform(x, y, z, state) {
  if (state.architecture === 'door' && state.open) [x, z] = [2 - z, x];
  if (state.architecture === 'trapdoor' && !state.open) [y, z] = [z, y];
  switch (state.rotation) {
    case 1:
      return [16 - z, y, x];
    case 2:
      return [16 - x, y, 16 - z];
    case 3:
      return [z, y, 16 - x];
    default:
      return [x, y, z];
  }
}

function boxesFor(state, design) {
  const boxes = [];
  const box = (material, x, y, z, w, h, d) => {
    const a = transform(x, y, z, state);
    const b = transform(x + w, y + h, z + d, state);
    boxes.push({
      material,
      lo: a.map((v, i) => Math.min(v, b[i]) / 16),
      hi: a.map((v, i) => Math.max(v, b[i]) / 16),
    });
  };
  design(box, state);
  return boxes;
}

function stair(box, state) {
  box(state.surface, 0, 0, 0, 16, 8, 16);
  box(state.surface, 0, 8, 0, 16, 8, 8);
}

function panel(box, state) {
  box(state.surface, 0, 0, 0, 16, 16, 2);
}

const collision = new Map();
export function architectureCollisionBoxes(id) {
  if (!collision.has(id)) {
    const state = MATERIALS[id];
    collision.set(id, boxesFor(state, state.architecture === 'stairs' ? stair : panel));
  }
  return collision.get(id);
}

// Each door half meshes independently. Only the outside ends have a full rail,
// so the glazing and recessed paneling read as one continuous two-metre leaf.
function door(box, state) {
  const { baseId, upper, surface } = state;
  const french = baseId === BLOCK.GLAZED_DOOR;
  const cottage = baseId === BLOCK.WALNUT_DOOR;
  const louver = baseId === BLOCK.LOUVERED_DOOR;
  const steel = baseId === BLOCK.STEEL_DOOR;
  const hardware = steel ? BLOCK.BASALT : BLOCK.COPPER;
  box(surface, 0, 0, 0.25, 2, 16, 1.5);
  box(surface, 14, 0, 0.25, 2, 16, 1.5);
  box(surface, 2, upper ? 14 : 0, 0.25, 12, 2, 1.5);
  const y = upper ? 0 : 2;
  if (french || (cottage && upper)) {
    box(BLOCK.GLASS, 2, y, 0.85, 12, 14, 0.3);
    box(surface, 7.45, y, 0.45, 1.1, 14, 1.1);
    box(surface, 2, upper ? 7 : 9, 0.45, 12, 1, 1.1);
  } else if (louver) {
    for (let i = 0; i < 4; i++) {
      box(surface, 2, y + i * 3.5, 0.45, 12, 2.8, 1.1);
      box(BLOCK.WALNUT_PLANKS, 2, y + i * 3.5 + 2.8, 0.85, 12, 0.7, 0.3);
    }
  } else if (steel && upper) {
    box(surface, 2, 0, 0.45, 12, 4, 1.1);
    box(surface, 2, 4, 0.45, 3, 7.5, 1.1);
    box(surface, 11, 4, 0.45, 3, 7.5, 1.1);
    box(BLOCK.GLASS, 5, 4, 0.8, 6, 7.5, 0.4);
    box(surface, 2, 11.5, 0.45, 12, 2.5, 1.1);
  } else {
    box(surface, 2, y, 0.6, 12, 14, 0.8);
    if (!steel) {
      box(surface, 7.25, y, 0.35, 1.5, 14, 1.3);
      box(surface, 2, upper ? 2 : 12.5, 0.35, 12, 1.5, 1.3);
    } else box(BLOCK.METAL_SIDING, 2, 2, 0.35, 12, 3.5, 1.3);
  }
  box(hardware, 0.15, upper ? 10.5 : 3, 0, 1.0, 2.5, 2);
  if (!upper) {
    box(hardware, 12.4, 13.5, 0.1, 1.7, 2, 1.8);
    box(hardware, 11, 14.1, 0, 2.5, 0.7, 2);
  }
}

function trapdoor(box, state) {
  const { baseId, surface } = state;
  const steel = baseId === BLOCK.STEEL_TRAPDOOR;
  const louver = baseId === BLOCK.LOUVERED_TRAPDOOR;
  const hardware = steel ? BLOCK.BASALT : BLOCK.COPPER;
  box(surface, 0, 0, 0.25, 2, 16, 1.5);
  box(surface, 14, 0, 0.25, 2, 16, 1.5);
  box(surface, 2, 0, 0.25, 12, 2, 1.5);
  box(surface, 2, 14, 0.25, 12, 2, 1.5);
  if (louver) {
    for (let y = 2; y < 14; y += 3) box(surface, 2, y, 0.55, 12, 2.5, 0.9);
  } else {
    box(surface, 2, 2, 0.55, 12, 12, 0.9);
    for (const x of [3, 12]) box(hardware, x, 0.5, 0.15, 1, steel ? 3 : 6, 1.7);
  }
  box(hardware, 6, 11.8, 0.15, 4, 1.3, 1.7);
  box(hardware, 6.5, 12.2, 0, 3, 0.6, 2);
}

const models = new Map();
export function architectureBoxes(id) {
  const state = MATERIALS[id];
  if (state.architecture === 'stairs') return architectureCollisionBoxes(id);
  if (!models.has(id))
    models.set(id, boxesFor(state, state.architecture === 'door' ? door : trapdoor));
  return models.get(id);
}
