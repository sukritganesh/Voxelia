// IDs are part of the save format. Sources, falls, and each runout level can be
// restored from ordinary block edits without serializing a separate fluid grid.
export const FLUID_BLOCKS = Object.freeze({
  LAVA: 31,
  OBSIDIAN: 32,
  WATER_FLOW_1: 33,
  WATER_FLOW_2: 34,
  WATER_FLOW_3: 35,
  WATER_FLOW_4: 36,
  WATER_FLOW_5: 37,
  WATER_FLOW_6: 38,
  WATER_FALL: 39,
  LAVA_FLOW_1: 40,
  LAVA_FLOW_2: 41,
  LAVA_FLOW_3: 42,
  LAVA_FALL: 43,
});

export const FLUIDS = Object.freeze({
  water: { source: 6, first: 33, fall: 39, run: 6, interval: 0.13, speed: 1.65 },
  lava: { source: 31, first: 40, fall: 43, run: 3, interval: 0.45, speed: 0.68 },
});

const byId = [];
for (const [kind, { source, first, fall, run }] of Object.entries(FLUIDS)) {
  byId[source] = { kind, level: 0, height: 1, source: true, falling: false };
  byId[fall] = { kind, level: 0, height: 1, source: false, falling: true };
  for (let level = 1; level <= run; level++) {
    byId[first + level - 1] = {
      kind,
      level,
      height: 1 - level / (run + 1),
      source: false,
      falling: false,
    };
  }
}

export function fluidInfo(id) {
  return byId[id] ?? null;
}

export const FLUID_MATERIALS = Object.freeze(
  Object.values(FLUID_BLOCKS).map((id) => {
    const info = fluidInfo(id);
    const name = !info ? 'Obsidian' : info.kind === 'water' ? 'Water' : 'Lava';
    return Object.freeze({
      id,
      name,
      color: !info ? '#423650' : info.kind === 'water' ? '#489899' : '#ed6628',
      solid: !info,
      object: false,
      transparent: !!info,
      hidden: !!info && !info.source,
    });
  }),
);
