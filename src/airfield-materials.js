// IDs are part of the save format. The two panel orientations occupy consecutive slots.
import { FLOOR_SUPPORT } from './outdoor-catalog.js';

export const AIRFIELD_BLOCKS = Object.freeze({
  ASPHALT: 99,
  CONCRETE: 100,
  WHITE_PAINT: 101,
  YELLOW_PAINT: 102,
  METAL_SIDING: 103,
  METAL_SHEET: 104,
  GLASS: 106,
  GLASS_PANE: 107,
  RUNWAY_LIGHT: 109,
  TAXI_LIGHT: 110,
  BEACON: 111,
  CLEAR_LENS: 112,
  BLUE_LENS: 113,
  BEACON_WHITE: 114,
  BEACON_GREEN: 115,
  METAL_PLATE: 116,
  GREEN_SIDING: 117,
});
const B = AIRFIELD_BLOCKS;
function block(id, name, color) {
  return { id, name, color, solid: true };
}
function panels(id, name, color, fixture) {
  return [0, 1].map((rotation) => ({
    ...block(id + rotation, name, color),
    rotation,
    fixture,
    thinAxis: rotation ? 0 : 2,
    transparent: true,
    hidden: rotation !== 0,
  }));
}
function lamp(id, name, color, fixture) {
  return {
    id,
    name,
    color,
    fixture,
    rotation: 0,
    solid: false,
    transparent: true,
    support: FLOOR_SUPPORT,
    signal: true,
  };
}
function lens(id, name, color) {
  return { id, name, color, hidden: true, emissive: true };
}
export const AIRFIELD_MATERIALS = Object.freeze(
  [
    block(B.ASPHALT, 'Asphalt', '#47494a'),
    block(B.CONCRETE, 'Concrete', '#a8a59b'),
    block(B.WHITE_PAINT, 'White pavement marking', '#ebe9dc'),
    block(B.YELLOW_PAINT, 'Yellow pavement marking', '#edbc40'),
    block(B.METAL_SIDING, 'Corrugated metal', '#b1b7b6'),
    ...panels(B.METAL_SHEET, 'Sheet metal panel', '#b1b7b6', 'metalSheet'),
    { ...block(B.GLASS, 'Clear glass', '#b6dfe4'), transparent: true },
    ...panels(B.GLASS_PANE, 'Glass pane', '#b6dfe4', 'glassPane'),
    lamp(B.RUNWAY_LIGHT, 'Runway edge light', '#f1f4ee', 'runwayLight'),
    lamp(B.TAXI_LIGHT, 'Taxiway edge light', '#5386ff', 'taxiLight'),
    lamp(B.BEACON, 'Rotating beacon', '#6bcf91', 'beacon'),
    lens(B.CLEAR_LENS, 'Clear lens', '#fffce8'),
    lens(B.BLUE_LENS, 'Blue lens', '#659dff'),
    lens(B.BEACON_WHITE, 'Beacon white lens', '#fcfff1'),
    lens(B.BEACON_GREEN, 'Beacon green lens', '#58ff9b'),
    {
      ...block(B.METAL_PLATE, 'Metal deck plate', '#bcc2c2'),
      fixture: 'deckPlate',
      rotation: 0,
      transparent: true,
      thinAxis: 1,
    },
    block(B.GREEN_SIDING, 'Pine-green siding', '#325b50'),
  ].map(Object.freeze),
);

export function addAirfieldModels(model) {
  model('deckPlate', (b) => b('METAL_SIDING', 0, 0, 0, 16, 2, 16));
  model('metalSheet', (b) => b('METAL_SIDING', 0, 0, 7.5, 16, 16, 1));
  model('glassPane', (b) => b('GLASS', 0, 0, 7.5, 16, 16, 1));
  for (const [name, cap] of [
    ['runwayLight', 'CLEAR_LENS'],
    ['taxiLight', 'BLUE_LENS'],
  ]) {
    model(name, (b) => {
      b('BASALT', 5, 0, 5, 6, 1.2, 6);
      b('OCHRE', 7.15, 1.2, 7.15, 1.7, 4.7, 1.7);
      b('STEEL', 6.2, 5.9, 6.2, 3.6, 1.2, 3.6);
      b(cap, 6.6, 7.1, 6.6, 2.8, 2.5, 2.8);
    });
  }
  model('beacon', (b) => {
    b('BASALT', 2, 0, 2, 12, 1.5, 12);
    b('STEEL', 5, 1.5, 5, 6, 5.5, 6);
    b('BASALT', 2.8, 7, 2.8, 10.4, 2, 10.4);
    b('METAL_SIDING', 5.8, 9, 5.8, 4.4, 5.5, 4.4);
    b('BEACON_WHITE', 10.2, 9.4, 5.4, 3.8, 4.4, 5.2);
    b('BEACON_GREEN', 2, 9.4, 5.4, 3.8, 4.4, 5.2);
    b('BASALT', 6.4, 14.5, 6.4, 3.2, 1, 3.2);
  });
}

// One-sixteenth-metre panels collide only across their narrow central strip.
export function overlapsPanel(material, x, z, halfWidth, bottom, top) {
  const axis = material.thinAxis;
  if (axis === 1) return bottom < 0.125 && top > 0;
  return axis === undefined || Math.abs((axis === 0 ? x : z) - 0.5) < halfWidth + 1 / 32;
}
