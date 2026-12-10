// These IDs live in saved hotbars. Vehicles and animals have separate object snapshots.
const items = [
  ['KAYAK', 'Touring kayak', '#d89e33', { boat: 'kayak' }],
  ['ROWBOAT', 'Cedar rowboat', '#985e39', { boat: 'rowboat' }],
  ['SKIFF', 'Aluminum skiff', '#99a9ad', { boat: 'skiff' }],
  ['RUNABOUT', 'Mahogany runabout', '#8d4c32', { boat: 'runabout' }],
  ['LAUNCH', 'Harbor launch', '#386d77', { boat: 'launch' }],
  ['BIPLANE', 'Harbor Biplane', '#a4a285', { aircraft: 'biplane' }],
  ['MONOPLANE', 'Courier Monoplane', '#b45143', { aircraft: 'monoplane' }],
  ['TRAINER', 'Highwing 172', '#e1d7b8', { aircraft: 'trainer' }],
  ['SPAWN_GIRAFFE', 'Spawn giraffe', '#d9ac65', { species: 'giraffe' }],
  ['SPAWN_GORILLA', 'Spawn gorilla', '#5a5b58', { species: 'gorilla' }],
  ['SPAWN_PIG', 'Spawn pig', '#d89a96', { species: 'pig' }],
  ['SPAWN_COW', 'Spawn cow', '#c5b8a7', { species: 'cow' }],
  ['SPAWN_HORSE', 'Spawn horse', '#956449', { species: 'horse' }],
  ['FIRE', 'Fire', '#ff9d3f', { action: 'fire' }],
  ['FRAG_GRENADE', 'Fragmentation grenade', '#81946b', { action: 'frag' }],
  ['INCENDIARY_GRENADE', 'Incendiary grenade', '#ce7644', { action: 'incendiary' }],
  ['RPG', 'RPG', '#839273', { action: 'rocket' }],
  ['DYNAMITE', 'Dynamite', '#c85243', { action: 'dynamite' }],
];
export const ADVENTURE_BLOCKS = Object.freeze(
  Object.fromEntries(items.map(([key], i) => [key, 118 + i])),
);
export const ADVENTURE_MATERIALS = Object.freeze(
  items.map(([, name, color, traits], i) =>
    Object.freeze({ id: 118 + i, name, color, ...traits, solid: false }),
  ),
);
