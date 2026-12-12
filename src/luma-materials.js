import { FLOOR_SUPPORT } from './outdoor-catalog.js';

// The saved world uses a byte per cell. Each rotatable furnishing owns four
// consecutive IDs, and the foot of a bed has its own four companion IDs.
export const LUMA_BLOCKS = Object.freeze({
  CORAL_STUCCO: 201,
  OCHRE_STUCCO: 202,
  MINT_STUCCO: 203,
  IVORY_STUCCO: 204,
  ROSE_STUCCO: 205,
  TEAL_SHUTTERS: 206,
  BARREL_TILE: 207,
  MAJOLICA: 208,
  TERRAZZO: 209,
  STRIPED_AWNING: 210,
  PALM_TRUNK: 211,
  PALM_FRONDS: 212,
  BED: 213,
  BED_FOOT: 217,
  KITCHEN_SINK: 221,
  STOVE: 225,
  ICEBOX: 229,
  SOFA: 233,
  BOOKCASE: 237,
  PORCELAIN_TOILET: 241,
  QUAY_LANTERN: 245,
  KITCHEN_CABINET: 246,
});

const B = LUMA_BLOCKS;
const finishes = [
  [B.CORAL_STUCCO, 'Coral limewash', '#da9178', 'sand'],
  [B.OCHRE_STUCCO, 'Ochre limewash', '#dda953', 'sand'],
  [B.MINT_STUCCO, 'Celadon limewash', '#99c9b3', 'sand'],
  [B.IVORY_STUCCO, 'Ivory limewash', '#ece2c6', 'sand'],
  [B.ROSE_STUCCO, 'Rose limewash', '#d8a19b', 'sand'],
  [B.TEAL_SHUTTERS, 'Lagoon shutters', '#36817b', 'boards', 10],
  [B.BARREL_TILE, 'Barrel roof tiles', '#ba6a49', 'strata'],
  [B.MAJOLICA, 'Blue majolica', '#589baf', 'majolica'],
  [B.TERRAZZO, 'Shell terrazzo', '#d3bbab', 'gravel'],
  [B.STRIPED_AWNING, 'Riviera awning canvas', '#c66853', 'awning', 6],
  [B.PALM_TRUNK, 'Palm trunk', '#a58c67', 'birch', 14],
  [B.PALM_FRONDS, 'Palm fronds', '#4b965c', 'leaf', 5],
];
const fixtures = [
  [B.BED, 'bed', 'Linen bed', '#678e99', 10],
  [B.BED_FOOT, 'bedFoot', 'Linen bed', '#678e99', 10],
  [B.KITCHEN_SINK, 'kitchenSink', 'Kitchen sink', '#71998c'],
  [B.STOVE, 'stove', 'Enamel range', '#617575'],
  [B.ICEBOX, 'icebox', 'Compact refrigerator', '#a8c7b7'],
  [B.SOFA, 'sofa', 'Rattan settee', '#c18f61', 10],
  [B.BOOKCASE, 'bookcase', 'Library shelves', '#97664d', 12],
  [B.PORCELAIN_TOILET, 'porcelainToilet', 'Porcelain toilet', '#e3e1ce'],
  [B.KITCHEN_CABINET, 'kitchenCabinet', 'Walnut countertop cabinet', '#a97750', 10],
];

export const LUMA_MATERIALS = Object.freeze(
  [
    ...finishes.map(([id, name, color, texture, fuel]) =>
      Object.freeze({ id, name, color, texture, fuel, solid: true }),
    ),
    ...fixtures.flatMap(([base, fixture, name, color, fuel]) =>
      Array.from({ length: 4 }, (_, rotation) =>
        Object.freeze({
          id: base + rotation,
          name,
          color,
          fixture,
          rotation,
          fuel,
          hidden: rotation !== 0 || base === B.BED_FOOT,
          solid: true,
          shaped: true,
          transparent: true,
        }),
      ),
    ),
    Object.freeze({
      id: B.QUAY_LANTERN,
      name: 'Brass quay lantern',
      color: '#d5ad68',
      fixture: 'quayLantern',
      rotation: 0,
      solid: false,
      shaped: true,
      transparent: true,
      support: FLOOR_SUPPORT,
      light: { radius: 9, offset: [0.5, 0.55, 0.5] },
    }),
  ].sort((a, b) => a.id - b.id),
);
