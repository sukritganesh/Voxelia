// Orientation and companion cells each have a stable ID so a two-cell fixture
// still fits in the same byte-per-block format as the original worlds.
export const WORKSHOP_BLOCKS = Object.freeze({
  ANVIL: 44,
  PRIVY: 48,
  FURNACE: 52,
  FURNACE_TOP: 56,
  CHAIR: 60,
  TABLE: 64,
  TABLE_END: 68,
  TNT: 72,
  PRIMED_TNT: 73,
  SPAWN_CAT: 74,
  SPAWN_DOG: 75,
  SPAWN_SHEEP: 76,
});

const families = [
  ['anvil', 'Anvil', '#687078'],
  ['privy', 'Outhouse toilet', '#966c49'],
  ['furnace', 'Wood-fired furnace', '#a2816c'],
  ['furnaceTop', 'Wood-fired furnace', '#a2816c'],
  ['chair', 'Wooden chair', '#bd9967'],
  ['table', 'Wooden table', '#a87950'],
  ['tableEnd', 'Wooden table', '#a87950'],
];
const fixtures = families.flatMap(([fixture, name, color], i) =>
  Array.from({ length: 4 }, (_, rotation) =>
    Object.freeze({
      id: 44 + i * 4 + rotation,
      fixture,
      rotation,
      name,
      color,
      solid: true,
      transparent: true,
      hidden: rotation !== 0 || fixture === 'furnaceTop' || fixture === 'tableEnd',
    }),
  ),
);
export const WORKSHOP_MATERIALS = Object.freeze([
  ...fixtures,
  { id: 72, name: 'TNT', color: '#bf5350', solid: true },
  { id: 73, name: 'Primed TNT', color: '#e68e54', solid: true, hidden: true },
  ...['cat', 'dog', 'sheep'].map((species, i) => ({
    id: 74 + i,
    name: 'Spawn ' + species,
    species,
    color: ['#c5814e', '#aa7852', '#dfd9c7'][i],
    solid: false,
  })),
]);
