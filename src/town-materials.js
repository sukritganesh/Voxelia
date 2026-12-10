// Saved block IDs are append-only. These four finishes also appear in the building palette.
export const TOWN_BLOCKS = Object.freeze({
  CLAPBOARD: 190,
  CREAM_SIDING: 191,
  ROOF_SHINGLES: 192,
  RED_ROOF: 193,
});
export const TOWN_MATERIALS = Object.freeze(
  [
    { id: 190, name: 'Sage clapboard', color: '#849387', texture: 'boards', fuel: 12 },
    { id: 191, name: 'Cream lap siding', color: '#d3c8ae', texture: 'boards', fuel: 12 },
    { id: 192, name: 'Graphite shingles', color: '#575b5c', texture: 'brick' },
    { id: 193, name: 'Oxide red shingles', color: '#965f4d', texture: 'brick' },
  ].map((m) => Object.freeze({ ...m, solid: true })),
);
