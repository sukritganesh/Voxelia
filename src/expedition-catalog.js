import { FLOOR_SUPPORT, WALL_SUPPORTS } from './outdoor-catalog.js';

const materials = [],
  blocks = {};
function add(key, name, color, traits) {
  const id = 142 + materials.length;
  blocks[key] = id;
  materials.push(Object.freeze({ id, name, color, ...traits }));
}
for (const [key, name, color] of [
  ['pwc', 'Jet ski · PWC', '#db7352'],
  ['airboat', 'Marsh airboat', '#789078'],
  ['sailboat', '40 ft keelboat', '#e2d1ab'],
  ['cruiser', '40 ft cabin cruiser', '#638eac'],
  ['speedboat', '25 ft speedboat', '#c75546'],
])
  add(key.toUpperCase(), name, color, { boat: key, solid: false });
for (const [key, name, color] of [
  ['jet', 'F-35 Jet', '#939da7'],
  ['mustang', 'P-51 Mustang', '#bdbbb1'],
  ['fortress', 'B-17 Flying Fortress', '#82876a'],
])
  add(key.toUpperCase(), name, color, { aircraft: key, solid: false });

const fixture = { object: true, transparent: true, support: FLOOR_SUPPORT, rotation: 0 };
add('FENCE', 'Cedar fence', '#a8784c', {
  ...fixture,
  fixture: 'fence',
  fence: 'cedar',
  shaped: true,
  solid: true,
  fuel: 12,
});
for (const wall of [false, true]) {
  for (let rotation = 0; rotation < 4; rotation++) {
    const key = wall ? 'WALL_SIGN' : 'SIGN';
    add(rotation ? key + '_' + rotation : key, 'Wooden sign', '#c59b67', {
      ...fixture,
      fixture: wall ? 'wallSign' : 'sign',
      rotation,
      sign: true,
      fuel: 10,
      support: wall ? WALL_SUPPORTS[rotation] : FLOOR_SUPPORT,
      hidden: wall || rotation > 0,
    });
  }
}
for (const [species, color] of [
  ['donkey', '#90816f'],
  ['coyote', '#ac865e'],
  ['cheetah', '#cfac60'],
  ['ocelot', '#c59960'],
  ['buffalo', '#655045'],
])
  add('SPAWN_' + species.toUpperCase(), 'Spawn ' + species, color, { species });
add('BOW', 'Bow and arrow', '#9e7047', { action: 'arrow' });

export const FLORA = [
  // key, palette name, habit, mature height (sixteenths), blossom/leaf colour
  ['SUNFLOWER', 'Sunflower', 'sun', 25, '#edbd44'],
  ['DAISIES', 'Oxeye daisies', 'cluster', 9, '#eee7cc'],
  ['BLUEBELLS', 'Bluebells', 'bells', 12, '#9389d4'],
  ['MARIGOLD', 'Marsh marigold', 'cluster', 7, '#edaa41'],
  ['FIREWEED', 'Fireweed', 'spike', 19, '#d783aa'],
  ['IRIS', 'Wild iris', 'flower', 14, '#a189c5'],
  ['CONEFLOWER', 'Purple coneflower', 'flower', 13, '#cf85b5'],
  ['GOLDENROD', 'Goldenrod', 'spike', 16, '#e2bb4e'],
  ['BUNCHGRASS', 'Blue bunchgrass', 'tuft', 12, '#80977a'],
  ['SEDGE', 'Wetland sedge', 'tuft', 8, '#849b50'],
  ['REEDS', 'Feather reed grass', 'plume', 21, '#c4ad78'],
  ['SAGEBRUSH', 'Sagebrush', 'shrub', 11, '#8c9e86'],
  ['HUCKLEBERRY', 'Huckleberry bush', 'berry', 12, '#516875'],
  ['JUNIPER', 'Creeping juniper', 'shrub', 6, '#52856e'],
  ['PRICKLY_PEAR', 'Prickly pear', 'cactus', 10, '#72a078'],
  ['AGAVE', 'Blue agave', 'rosette', 9, '#7fa7a5'],
];
for (const [key, name, habit, height, color] of FLORA)
  add(key, name, color, {
    ...fixture,
    fixture: key,
    flora: true,
    height: height / 16,
    sway: key === 'SAGEBRUSH' || !['shrub', 'cactus', 'rosette', 'berry'].includes(habit),
    directBurnOnly: habit === 'tuft' || habit === 'plume',
    fuel: 4,
  });
for (const [key, name, color, texture] of [
  ['CEDAR_LOG', 'Cedar log', '#946546', 'bark'],
  ['ASPEN_LOG', 'Aspen log', '#d2c9a4', 'birch'],
  ['PINE_LOG', 'Ponderosa log', '#996f54', 'bark'],
  ['MAPLE_LOG', 'Maple log', '#77604e', 'bark'],
  ['CEDAR_LEAVES', 'Cedar foliage', '#49745b', 'needles'],
  ['ASPEN_LEAVES', 'Aspen leaves', '#a5b95d', 'leaf'],
  ['PINE_LEAVES', 'Ponderosa needles', '#416e50', 'needles'],
  ['MAPLE_LEAVES', 'Maple leaves', '#a96438', 'leaf'],
])
  add(key, name, color, { solid: true, texture, fuel: key.endsWith('_LOG') ? 16 : 5 });
add('SIGN_INK', 'Sign lettering', '#32291f', { hidden: true });
export const EXPEDITION_BLOCKS = Object.freeze(blocks);
export const EXPEDITION_MATERIALS = Object.freeze(materials);
