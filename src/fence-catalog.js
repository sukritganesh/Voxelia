import { FLOOR_SUPPORT } from './outdoor-catalog.js';

export const FENCE_BLOCKS = Object.freeze({
  PICKET_FENCE: 442,
  IRON_FENCE: 443,
  BALUSTRADE: 444,
});

export const FENCE_MATERIALS = Object.freeze(
  [
    [FENCE_BLOCKS.PICKET_FENCE, 'Painted picket fence', 'picket', '#e6dec8', 12],
    [FENCE_BLOCKS.IRON_FENCE, 'Iron garden fence', 'iron', '#50545a'],
    [FENCE_BLOCKS.BALUSTRADE, 'Limestone balustrade', 'balustrade', '#c8bda1'],
  ].map(([id, name, fence, color, fuel]) =>
    Object.freeze({
      id,
      name,
      fence,
      color,
      fuel,
      fixture: 'fence',
      shaped: true,
      solid: true,
      object: true,
      transparent: true,
      support: FLOOR_SUPPORT,
      rotation: 0,
    }),
  ),
);
