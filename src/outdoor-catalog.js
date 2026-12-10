// Rotations and material IDs are persisted directly as one-byte world edits.
export const OUTDOOR_BLOCKS = Object.freeze({
  MEADOW_TURF: 77,
  PINE_DUFF: 78,
  WILLOW_FOLIAGE: 79,
  HEATHER: 80,
  LUPINE: 81,
  POPPY: 82,
  CATTAILS: 83,
  PINE_SAPLING: 84,
  TORCH: 85,
  WALL_TORCH: 86, // Four clockwise orientations, starting with support to +Z.
  CAMPFIRE: 90,
  OIL_LAMP: 91, // Four clockwise orientations.
  FLAME_AMBER: 95,
  FLAME_CORE: 96,
  LUPINE_PETAL: 97,
  POPPY_PETAL: 98,
});

const ids = OUTDOOR_BLOCKS;
export const FLOOR_SUPPORT = [0, -1, 0];
export const WALL_SUPPORTS = [
  [0, 0, 1],
  [-1, 0, 0],
  [0, 0, -1],
  [1, 0, 0],
];

function plant(id, name, fixture, color) {
  return {
    id,
    name,
    fixture,
    color,
    rotation: 0,
    support: FLOOR_SUPPORT,
    solid: false,
    object: true,
    transparent: true,
  };
}
const lamps = [
  { base: ids.TORCH, name: 'Torch', fixture: 'torch', color: '#d48f43', radius: 8, height: 0.67 },
  {
    base: ids.WALL_TORCH,
    name: 'Torch',
    fixture: 'wallTorch',
    color: '#d48f43',
    radius: 8,
    height: 0.74,
    inset: 0.12,
    wall: true,
  },
  {
    base: ids.CAMPFIRE,
    name: 'Campfire',
    fixture: 'campfire',
    color: '#d37839',
    radius: 10,
    height: 0.38,
  },
  {
    base: ids.OIL_LAMP,
    name: 'Oil lamp',
    fixture: 'oilLamp',
    color: '#e3bd75',
    radius: 12,
    height: 0.52,
    wall: true,
  },
];
const mountedLights = lamps.flatMap(
  ({ base, name, fixture, color, radius, height, wall, inset = 0 }) =>
    (wall ? WALL_SUPPORTS : [FLOOR_SUPPORT]).map((support, rotation) => ({
      id: base + rotation,
      name,
      fixture,
      color,
      support,
      rotation,
      hidden: base === ids.WALL_TORCH || rotation !== 0,
      solid: false,
      object: true,
      transparent: true,
      light: { radius, offset: [0.5 + inset * support[0], height, 0.5 + inset * support[2]] },
    })),
);

export const OUTDOOR_MATERIALS = Object.freeze(
  [
    { id: ids.MEADOW_TURF, name: 'Meadow turf', color: '#96ac57', solid: true },
    { id: ids.PINE_DUFF, name: 'Pine duff', color: '#866344', solid: true },
    { id: ids.WILLOW_FOLIAGE, name: 'Willow foliage', color: '#709655', solid: true },
    { id: ids.HEATHER, name: 'Flowering heather', color: '#64754e', solid: true },
    plant(ids.LUPINE, 'Mountain lupine', 'lupine', '#8c7bba'),
    plant(ids.POPPY, 'California poppy', 'poppy', '#ed993c'),
    plant(ids.CATTAILS, 'Cattails', 'cattails', '#92744d'),
    plant(ids.PINE_SAPLING, 'Pine sapling', 'pineSapling', '#486d46'),
    ...mountedLights,
    { id: ids.FLAME_AMBER, name: 'Amber flame', color: '#ff9b30', emissive: true, hidden: true },
    { id: ids.FLAME_CORE, name: 'Flame core', color: '#ffdc83', emissive: true, hidden: true },
    { id: ids.LUPINE_PETAL, name: 'Lupine petal', color: '#a292d0', hidden: true },
    { id: ids.POPPY_PETAL, name: 'Poppy petal', color: '#ed993c', hidden: true },
  ].map(Object.freeze),
);
