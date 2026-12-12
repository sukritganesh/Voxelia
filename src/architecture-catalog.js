import { FLOOR_SUPPORT } from './outdoor-catalog.js';

// These families follow the last Porto Luma furnishing (249). IDs are saved
// directly, so existing entries and their ordering must remain stable.
const firstId = 250;
const states = [];
const blocks = {};

function family(architecture, key, name, surfaceKey, fuel) {
  const baseId = firstId + states.length;
  blocks[key] = baseId;
  const stateCount = { stairs: 4, trapdoor: 8, door: 16 }[architecture];
  for (let state = 0; state < stateCount; state++) {
    states.push({
      id: baseId + state,
      baseId,
      architecture,
      surfaceKey,
      name,
      fuel,
      rotation: state & 3,
      open: (state & 4) !== 0,
      upper: (state & 8) !== 0,
    });
  }
}

for (const [key, name, surface, fuel] of [
  ['OAK', 'Oak', 'PLANKS', 10],
  ['WALNUT', 'Walnut', 'WALNUT_PLANKS', 10],
  ['CEDAR', 'Cedar', 'CEDAR_LOG', 12],
  ['STONE', 'Stone', 'STONE'],
  ['COBBLE', 'Cobblestone', 'COBBLE'],
  ['STONE_BRICK', 'Stone brick', 'STONE_BRICK'],
  ['LIMESTONE', 'Limestone', 'LIMESTONE'],
  ['SANDSTONE', 'Sandstone', 'SANDSTONE'],
  ['GRANITE', 'Granite', 'GRANITE'],
  ['MARBLE', 'Marble', 'MARBLE'],
  ['BASALT', 'Basalt', 'BASALT'],
  ['SLATE', 'Slate', 'SLATE'],
  ['BRICK', 'Brick', 'BRICK'],
  ['TERRACOTTA', 'Terracotta', 'TERRACOTTA'],
  ['BARREL_TILE', 'Barrel roof tile', 'BARREL_TILE'],
  ['ROOF_SHINGLES', 'Graphite shingle', 'ROOF_SHINGLES'],
  ['RED_ROOF', 'Oxide red shingle', 'RED_ROOF'],
  ['COPPER', 'Copper', 'COPPER'],
  ['MAJOLICA', 'Blue majolica', 'MAJOLICA'],
  ['TERRAZZO', 'Shell terrazzo', 'TERRAZZO'],
  ['ASPHALT', 'Asphalt', 'ASPHALT'],
  ['CONCRETE', 'Concrete', 'CONCRETE'],
])
  family('stairs', key + '_STAIRS', name + ' stairs', surface, fuel);

for (const [key, name, surface, fuel] of [
  ['OAK_DOOR', 'Oak panel door', 'PLANKS', 10],
  ['WALNUT_DOOR', 'Walnut cottage door', 'WALNUT_PLANKS', 10],
  ['GLAZED_DOOR', 'Glazed French door', 'IVORY_STUCCO', 10],
  ['LOUVERED_DOOR', 'Lagoon louvered door', 'TEAL_SHUTTERS', 10],
  ['STEEL_DOOR', 'Steel service door', 'STEEL'],
])
  family('door', key, name, surface, fuel);

for (const [key, name, surface, fuel] of [
  ['OAK_TRAPDOOR', 'Oak plank trapdoor', 'PLANKS', 10],
  ['LOUVERED_TRAPDOOR', 'Louvered trapdoor', 'TEAL_SHUTTERS', 10],
  ['STEEL_TRAPDOOR', 'Steel deck hatch', 'STEEL'],
])
  family('trapdoor', key, name, surface, fuel);

export const ARCHITECTURE_BLOCKS = Object.freeze(blocks);

export function architectureMaterials(blockIds, existingMaterials) {
  return states.map(({ surfaceKey, ...state }) => {
    const surface = blockIds[surfaceKey];
    return Object.freeze({
      ...state,
      surface,
      color: existingMaterials[surface].color,
      fixture: state.architecture,
      support: state.architecture === 'door' && !state.upper ? FLOOR_SUPPORT : undefined,
      hidden: state.id !== state.baseId,
      shaped: true,
      solid: true,
      transparent: true,
    });
  });
}

// Rotation follows the compass clockwise from north. Changing a single field
// preserves the others, including whether the player touched the top of a door.
export function architectureVariant(id, changes = {}) {
  const state = states[id - firstId];
  if (!state) return id;
  const rotation = (changes.rotation ?? state.rotation) & 3;
  const open = state.architecture !== 'stairs' && (changes.open ?? state.open);
  const upper = state.architecture === 'door' && (changes.upper ?? state.upper);
  return state.baseId + rotation + (open ? 4 : 0) + (upper ? 8 : 0);
}
