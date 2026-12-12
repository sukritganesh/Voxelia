import { railIcon } from './rail-catalog.js';
import { adventureIcon } from './adventure-icons.js';
import { workshopIcon } from './workshop-icon.js';
import { BLOCK, MATERIALS } from './terrain.js';

const tiles = {
  majolica: ['M0 0h8v.5H0zM0 0h.5v8H0zM4 1l3 3-3 3-3-3z', 'M4 1l1.4 3L4 3.4 2.6 4zM4 7l-1.4-3L4 4.6 5.4 4z'],
  awning: ['M0 0h4v8H0z', 'M4 0h4v8H4z'],
  earth: ['M1 2h2v1H1zM5 5h2v1H5zM0 7h1v1H0z', 'M4 1h1v1H4zM2 5h1v1H2z'],
  stone: ['M0 2h3v1H1v1H0zM4 6h3v1H4z', 'M4 1h3v1H4zM2 5h2v1H2z'],
  gravel: ['M0 1h2v2H0zM4 4h2v1H4zM1 6h2v2H1zM7 2h1v2H7z', 'M3 1h1v1H3zM6 6h2v2H6zM1 4h2v1H1z'],
  sand: ['M1 3h2v.65H1zM5 6h1.5v.65H5z', 'M5 2h2v.7H5zM2 5h1v.7H2z'],
  grass: ['M1 1h2v1H1zM5 5h2v1H5zM0 6h1v1H0z', 'M4 2h2v1H4zM2 6h1v1H2z'],
  leaf: ['M0 1h2v2H1v1H0zM4 3h2v2H4zM2 6h1v2H2z', 'M4 0h2v1H4zM1 4h2v1H1zM6 6h2v1H6z'],
  willow: ['M0 1h1v4H0zM3 4h1v4H3zM5 0h1v3H5z', 'M1 2h1v3H1zM4 5h1v2H4zM6 1h1v3H6z'],
  needles: ['M0 1h2v1h2v1H2V2H0zM3 5h2v1h2v1H5V6H3z', 'M4 0h3v1H4zM0 5h2V4h2v1H2v1H0z'],
  blooms: ['M1 0h1v3H1zM5 1h1v3H5zM2 4h1v3H2z', 'M1 1h2v1H1zM4 5h2v1H4zM6 2h1v1H6z'],
  bark: ['M1 0h1v4H1zM4 3h1v5H4zM7 0h1v6H7z', 'M3 0h1v3H3zM1 5h1v3H1zM6 2h1v4H6z'],
  grain: ['M1 1h6v6H1zM2 2v4h4V2z M3 3h2v2H3z', 'M2 1h4v.5H2zM3 6h3v.5H3z'],
  boards: [
    'M0 2h8v.6H0zM0 5h8v.6H0zM5 0h.6v2H5zM2 2h.6v3H2zM6 5h.6v3H6z',
    'M0 2.7h8v.3H0zM0 5.7h8v.3H0zM1 1h2v.35H1z',
  ],
  brick: [
    'M0 2h8v.7H0zM0 5h8v.7H0zM3 0h.65v2H3zM6 2h.65v3H6zM2 5h.65v3H2z',
    'M.5 .35h2v.4h-2zM.5 3h4v.4h-4zM3 6h3v.4H3z',
  ],
  ripple: ['M0 3h3v.5H0zM5 6h2v.5H5z', 'M1 1h3v.7H1zM4 4h4v.65H4z'],
  strata: ['M0 2h3v.6h5v.9H3v-.6H0zM0 6h8v.7H0z', 'M0 1h4v.45H0zM4 5h4v.45H4z'],
  vein: ['M0 5h2V4h2V3h1V2h2V1h1v1H7v1H6v1H4v1H2v1H0z', 'M1 2h1V1h2v1H2v1H1zM4 7h1V6h2v1H5v1H4z'],
  cobble: [
    'M0 3h3V2h2v1h3v1H5v1H3V4H0zM1 0h1v2H1zM6 4h1v2H6zM0 7h2V6h3v1H2v1H0z',
    'M0 1h1v1H0zM3 0h2v.7H3zM3 5h2v.65H3zM6 1h2v.6H6z',
  ],
  birch: ['M0 1h3v1H0zM5 3h3v.8H5zM2 5h4v1H2zM0 7h2v.6H0z', 'M1 0h2v.5H1zM3 4h3v.5H3zM5 7h2v.5H5z'],
  plate: [
    'M0 7.35h8V8H0zM7.3 0H8v8h-.7zM1 1h1v1H1zM5.5 5.5h1v1h-1z',
    'M0 0h7v.55H0zM0 .5h.5v6H0zM1 1h1v.3H1z',
  ],
  steel: [
    'M0 7h8v1H0zM0 3h8v.65H0zM6 0h.65v3H6zM2 3h.65v4H2z',
    'M0 0h6v.42H0zM3 4h5v.55H3zM1 1h3v.35H1z',
  ],
  glazed: [
    'M3.5 0h.7v8h-.7zM0 3.5h8v.7H0zM7.45 0H8v8h-.55zM0 7.45h8V8H0z',
    'M.4 .5h2v.5h-2zM4.5 .5h2v.5h-2zM.4 4.5h2v.5h-2zM4.5 4.5h2v.5h-2z',
  ],
};

const texture = {
  [BLOCK.GRASS]: 'grass',
  [BLOCK.DIRT]: 'earth',
  [BLOCK.SAND]: 'sand',
  [BLOCK.STONE]: 'stone',
  [BLOCK.GRAVEL]: 'gravel',
  [BLOCK.ASPHALT]: 'gravel',
  [BLOCK.CONCRETE]: 'stone',
  [BLOCK.METAL_SIDING]: 'steel',
  [BLOCK.GREEN_SIDING]: 'steel',
  [BLOCK.GLASS]: 'glazed',
  [BLOCK.WATER]: 'ripple',
  [BLOCK.WOOD]: 'bark',
  [BLOCK.LEAVES]: 'leaf',
  [BLOCK.SNOW]: 'sand',
  [BLOCK.PLANKS]: 'boards',
  [BLOCK.BRICK]: 'brick',
  [BLOCK.OCHRE]: 'strata',
  [BLOCK.TERRACOTTA]: 'strata',
  [BLOCK.BASALT]: 'stone',
  [BLOCK.GRANITE]: 'gravel',
  [BLOCK.LIMESTONE]: 'stone',
  [BLOCK.SLATE]: 'strata',
  [BLOCK.MARBLE]: 'vein',
  [BLOCK.SANDSTONE]: 'strata',
  [BLOCK.COBBLE]: 'cobble',
  [BLOCK.STONE_BRICK]: 'brick',
  [BLOCK.BIRCH_WOOD]: 'birch',
  [BLOCK.WALNUT_PLANKS]: 'boards',
  [BLOCK.COPPER]: 'plate',
  [BLOCK.STEEL]: 'steel',
  [BLOCK.CERAMIC_TILE]: 'glazed',
  [BLOCK.MOSS]: 'leaf',
  [BLOCK.MEADOW_TURF]: 'grass',
  [BLOCK.PINE_DUFF]: 'needles',
  [BLOCK.WILLOW_FOLIAGE]: 'willow',
  [BLOCK.HEATHER]: 'blooms',
};

function shade(hex, factor) {
  const rgb = Number.parseInt(hex.slice(1), 16);
  return (
    '#' +
    [16, 8, 0]
      .map((shift) =>
        Math.min(255, Math.round(((rgb >>> shift) & 255) * factor))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

function face(transform, color, pattern, light, cap) {
  const [dark, bright] = tiles[pattern];
  const fringe = cap
    ? '<path fill="' + shade(cap, light) + '" d="M0 0h8v1.8H6v1H4v-1H2v1H0z"/>'
    : '';
  return (
    '<g transform="matrix(' +
    transform +
    ')"><rect width="8" height="8" fill="' +
    shade(color, light) +
    '"/><path fill="' +
    shade(color, light * 0.79) +
    '" d="' +
    dark +
    '"/><path fill="' +
    shade(pattern === 'blooms' ? '#cb91ac' : pattern === 'awning' || pattern === 'majolica' ? '#f3e2c1' : color, light * 1.14) +
    '" d="' +
    bright +
    '"/>' +
    fringe +
    '</g>'
  );
}

function plant(id) {
  if (id === BLOCK.FLOWER) {
    return (
      '<path fill="#508353" d="M14 12h3v9h4v-3h5v3h-3v3h-6v5h-3v-5h-4v-3H7v-4h4v3h3z"/>' +
      '<path fill="#84ad64" d="M16 14h1v8h-1zM8 17h3v2H8zM22 18h4v2h-4z"/>' +
      '<path fill="#f2c259" d="M13 3h6v4h4v5h-4v4h-6v-4H9V7h4z"/><path fill="#ffe6a0" d="M13 3h5v3h-5zM9 7h3v3H9z"/>' +
      '<path fill="#b87b39" d="M14 8h4v4h-4z"/>'
    );
  }
  const dry = id === BLOCK.SCRUB;
  const dark = dry ? '#9f794e' : '#578553',
    bright = dry ? '#d1a368' : '#90b961';
  return (
    '<path fill="' +
    dark +
    '" d="M15 29v-5h-3v-2H9v-3H6v-3H4v-3h4v3h4v3h3v-4h-3v-3H9V9H7V6h3v3h4v3h2V4h3v10h2v-4h3V7h3v4h-2v4h-3v4h-3v3h3v-3h4v-3h3v4h-2v3h-4v2h-5v4z"/>' +
    '<path fill="' +
    bright +
    '" d="M16 4h2v8h-2zM7 6h3v3H7zM4 13h3v3H4zM12 16h2v3h-2zM24 7h3v3h-3zM26 16h3v3h-3zM21 11h2v3h-2z"/>'
  );
}

export function materialIcon(material) {
  const { id, color, object } = material;
  let art =
    (material.rail || material.cart ? railIcon(material) : null) ??
    adventureIcon(material) ??
    workshopIcon(material);
  if (!art && object) art = plant(id);
  if (id === BLOCK.AIR)
    art =
      '<path fill="none" stroke="#91a197" stroke-dasharray="2 2" d="m16 2 14 7v14l-14 7-14-7V9z"/>';
  else if (!art) {
    const pattern = material.texture || texture[id] || 'stone';
    const painted = id === BLOCK.WHITE_PAINT || id === BLOCK.YELLOW_PAINT;
    const cap = id === BLOCK.GRASS || id === BLOCK.MEADOW_TURF ? color : null;
    const side = cap ? '#916f4b' : painted ? MATERIALS[BLOCK.ASPHALT].color : color;
    const end =
      material.texture === 'bark' ||
      material.texture === 'birch' ||
      id === BLOCK.WOOD ||
      id === BLOCK.BIRCH_WOOD;
    const endColor = id === BLOCK.BIRCH_WOOD ? '#c8a573' : '#b09369';
    art =
      face('1.75 .875 0 1.75 2 9', side, cap ? 'earth' : pattern, 0.9, cap) +
      face('1.75 -.875 0 1.75 16 16', side, cap ? 'earth' : pattern, 0.72, cap) +
      face('1.75 .875 -1.75 .875 16 2', end ? endColor : color, end ? 'grain' : pattern, 1.15);
  }
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" class="block-icon" aria-hidden="true">' +
    art +
    '</svg>'
  );
}
