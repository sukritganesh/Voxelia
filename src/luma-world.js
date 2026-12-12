import { LUMA_BOUNDS, LUMA_GROUND, LUMA_SEA_LEVEL, lumaCoastColumn } from './luma-coast.js';
import { createLumaBuildings, LUMA_SIGHTS } from './luma-buildings.js';
import { AIRCRAFT_TYPES } from './aircraft-models.js';
import { skyline } from './skyline.js';

const quay = {
  id: 'grand-canal',
  name: 'Grand Canal Quay',
  x: 51,
  z: 28,
  lookX: -0.5,
  lookZ: -0.866,
};
export const LUMA_LANDMARKS = [
  quay,
  ...LUMA_SIGHTS,
  { id: 'motor-court', name: 'Palm Avenue Motor Court', x: 97, z: 38, lookX: 1, lookZ: 0 },
  { id: 'laguna-miel', name: 'Laguna Miel Landing', x: -3360, z: -181, lookX: 0, lookZ: -1 },
  { id: 'cacao-vale', name: 'Cacao Vale', x: -2880, z: 3072, lookX: 0.71, lookZ: 0.71 },
  { id: 'hibiscus-bay', name: 'Hibiscus Bay Jetty', x: 563, z: -3360, lookX: 1, lookZ: 0 },
  { id: 'pearl-cay', name: 'Pearl Cay Beach', x: 2936, z: 1472, lookX: -1, lookZ: 0 },
  { id: 'saffron-ridge', name: 'Saffron Ridge', x: -4560, z: 2170, lookX: 1, lookZ: 0 },
];

let region;
export function portoLuma() {
  if (region) return region;
  const buildings = createLumaBuildings();
  const parked = [
    ['hatchback', 99, 38, Math.PI],
    ['pickup', -3357, 14, 0],
    ['wagon', -2877, 3084, Math.PI],
    ['suv', 387, -3346, 0],
    ['van', 93, 64, 0],
    ['sedan', -241, -99, Math.PI / 2],
    ['shuttle', 136, 195, -Math.PI / 2],
    ['wagon', -136, 93, Math.PI / 2],
  ].map(([type, x, z, yaw], index) => ({
    id: index + 1,
    type,
    x: x + 0.5,
    z: z + 0.5,
    y: lumaCoastColumn(x, z).height + 1,
    yaw,
  }));
  const moored = [
    ['runabout', 51, 16, Math.PI / 2],
    ['rowboat', 569, -3360, 0],
    ['skiff', -3360, -185, Math.PI / 2],
    ['launch', -143, 16, Math.PI / 2],
    ['rowboat', -47, -16, -Math.PI / 2],
    ['speedboat', 145, -16, Math.PI / 2],
  ].map(([type, x, z, yaw], index) => ({
    id: index + 1,
    type,
    x: x + 0.5,
    z: z + 0.5,
    y: LUMA_SEA_LEVEL + 1,
    yaw,
    paint: index % 4,
  }));
  let horizon;
  region = {
    bounds: LUMA_BOUNDS,
    seaLevel: LUMA_SEA_LEVEL,
    spawn: quay,
    generatedLights: true,
    sample: lumaCoastColumn,
    town: {
      buildings,
      parked,
      moored,
      aircraft: [
        {
          id: 1,
          type: 'floatplane',
          x: 565.5,
          z: -3353.5,
          yaw: Math.PI / 2,
          y: LUMA_SEA_LEVEL + 1 + AIRCRAFT_TYPES.floatplane.gear - AIRCRAFT_TYPES.floatplane.draft,
          paint: 1,
        },
      ],
      horizonCenter: [0, 0, LUMA_GROUND + 10],
      column(x, z, natural) {
        return natural.buildable ? buildings.column(x, z, natural) : null;
      },
      get horizon() {
        return (horizon ??= skyline(buildings.roofs()));
      },
    },
  };
  return region;
}
