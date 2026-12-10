import { vehicleModels } from './vehicle-paint.js';
// Hulls point towards -Z. Heights are measured from the waterline, in metres.
// Each band supplies both the visible hull and its footprint in the simulation.
const HULL_BANDS = [
  [-0.5, -0.43, 0.27],
  [-0.43, -0.33, 0.55],
  [-0.33, -0.2, 0.78],
  [-0.2, -0.06, 0.95],
  [-0.06, 0.33, 1],
  [0.33, 0.5, 0.88],
];

const KAYAK_BANDS = [
  ...HULL_BANDS.slice(0, -2),
  [-0.06, 0.17, 1],
  [0.17, 0.31, 0.86],
  [0.31, 0.41, 0.65],
  [0.41, 0.5, 0.36],
];
const FLAT_BANDS = [
  [-0.5, -0.39, 0.76],
  [-0.39, -0.25, 0.91],
  [-0.25, 0.5, 1],
];

export function hullBands(type) {
  if (type === 'airboat') return FLAT_BANDS;
  return type === 'kayak' || type === 'sailboat' ? KAYAK_BANDS : HULL_BANDS;
}

export const BOAT_TYPES = Object.freeze({
  kayak: {
    draft: 0.14,
    landSpeed: 0.46,
    name: 'Touring kayak',
    color: '#d89e33',
    width: 0.92,
    length: 2.6,
    speed: 2.6,
    acceleration: 1.25,
    steer: 1.1,
    deck: 0.105,
    seat: 0.19,
    helm: [0, 0.15],
  },
  rowboat: {
    draft: 0.24,
    landSpeed: 0.32,
    name: 'Cedar rowboat',
    color: '#985e39',
    width: 1.55,
    length: 3.5,
    speed: 1.95,
    acceleration: 1.05,
    steer: 0.95,
    deck: 0.14,
    seat: 0.4,
    helm: [0, 0.06],
  },
  skiff: {
    draft: 0.36,
    name: 'Aluminum skiff',
    color: '#99a9ad',
    width: 1.72,
    length: 4.1,
    speed: 6.8,
    acceleration: 1.85,
    steer: 0.82,
    deck: 0.19,
    seat: 0.47,
    helm: [-0.2, 1.05],
  },
  runabout: {
    draft: 0.56,
    name: 'Mahogany runabout',
    color: '#8d4c32',
    width: 2.15,
    length: 5.7,
    speed: 15.2,
    acceleration: 2.85,
    steer: 0.72,
    deck: 0.25,
    seat: 0.58,
    helm: [0.43, -0.12],
  },
  launch: {
    draft: 0.79,
    name: 'Harbor launch',
    color: '#386d77',
    width: 3,
    length: 8,
    speed: 8.9,
    acceleration: 1.25,
    steer: 0.53,
    deck: 0.35,
    seat: 0.7,
    helm: [0.52, -1.24],
  },
  pwc: {
    name: 'Jet ski (PWC)',
    color: '#37bca8',
    width: 1.24,
    length: 3.25,
    draft: 0.26,
    speed: 21,
    acceleration: 4.6,
    steer: 1.36,
    deck: 0.24,
    seat: 0.67,
    helm: [0, 0.22],
  },
  airboat: {
    name: 'Marsh airboat',
    color: '#929451',
    width: 2.28,
    length: 5.1,
    draft: 0.12,
    landSpeed: 1.75,
    speed: 12.8,
    acceleration: 2.45,
    steer: 0.86,
    deck: 0.22,
    seat: 0.96,
    helm: [0, -0.2],
  },
  sailboat: {
    name: '40 ft sailing yacht',
    color: '#eee6ca',
    width: 3.78,
    length: 12.19,
    draft: 1.95,
    speed: 4.25,
    acceleration: 0.7,
    steer: 0.4,
    deck: 0.78,
    seat: 1.16,
    helm: [0.65, 3.2],
  },
  cruiser: {
    name: '40 ft cabin cruiser',
    color: '#dce5e5',
    width: 4.02,
    length: 12.19,
    draft: 1.06,
    speed: 12.1,
    acceleration: 1.62,
    steer: 0.49,
    deck: 0.74,
    seat: 2.62,
    helm: [0.62, 0.16],
  },
  speedboat: {
    name: '25 ft speedboat',
    color: '#cb482f',
    width: 2.58,
    length: 7.62,
    draft: 0.65,
    speed: 22.4,
    acceleration: 3.55,
    steer: 0.67,
    deck: 0.39,
    seat: 0.78,
    helm: [0.52, 0.12],
  },
});

const PAINT = {
  kayak: [0xc98520, 0xf5b53b, 0x39444c, 0xdec276],
  rowboat: [0x955c37, 0xd39758, 0x573d2d, 0xb9814f],
  skiff: [0x8c9fa4, 0xc1cfce, 0x3c5158, 0x839398],
  runabout: [0x8b4931, 0xe1b278, 0xede2c6, 0xc08e54],
  pwc: [0x187b81, 0x48ceb6, 0x202d3b, 0x313e45],
  airboat: [0x696e49, 0xb0aa78, 0x343e32, 0x8d9069],
  sailboat: [0xe5e2d4, 0xb48453, 0x334d66, 0xc19660],
  cruiser: [0xe7e9e4, 0xe8ddc0, 0x324f67, 0xb39571],
  speedboat: [0xb94130, 0xf5e7ce, 0x3e515f, 0xc1ac8e],
  launch: [0x32646d, 0xdcb16d, 0xede6cf, 0xad8564],
};
const DYED_PLANK = 0x674e3b;
const SEAT = 0x414f57;
const METAL = 0xa7b2b6;

function boxSet(name = 'hull') {
  const boxes = [];
  return {
    parts: [{ name, pivot: [0, 0, 0], boxes }],
    // A box is specified by centre in plan and bottom in elevation.
    box(x, bottom, z, width, height, length, color) {
      boxes.push({
        lo: [x - width / 2, bottom, z - length / 2],
        hi: [x + width / 2, bottom + height, z + length / 2],
        rgb: [(color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255],
      });
    },
  };
}

// Separate superstructures leave usable side decks and keep the solid cruiser
// cabin below its accessible flybridge. All coordinates are hull-local.
function helmStation(box, spec, base, consoleColor) {
  const [x, z] = spec.helm;
  box(x, base, z, 0.16, spec.seat - base - 0.1, 0.16, METAL);
  box(x, spec.seat - 0.1, z, 0.55, 0.1, 0.52, SEAT);
  box(x, spec.seat, z + 0.23, 0.55, 0.33, 0.065, SEAT);
  box(x, base, z - 0.65, 0.62, spec.seat - base + 0.28, 0.3, consoleColor);
  box(x, spec.seat + 0.22, z - 0.43, 0.36, 0.09, 0.19, SEAT);
  for (const side of [-1, 1])
    box(x + side * 0.12, spec.seat + 0.29, z - 0.65, 0.13, 0.02, 0.13, 0x668c95);
}

function buildPwc(box, spec, scheme) {
  const fairing = scheme?.[1] ?? 0x2daea6;
  box(0, spec.deck, -0.67, 0.81, 0.32, 0.92, fairing);
  box(0, spec.deck + 0.32, -0.53, 0.57, 0.16, 0.52, 0x273846);
  box(0, 0.7, -0.3, 0.12, 0.17, 0.12, METAL);
  box(0, 0.84, -0.3, 0.68, 0.065, 0.09, SEAT);
  box(0, spec.deck, 0.44, 0.53, 0.34, 1.16, fairing);
  box(0, spec.seat - 0.09, 0.44, 0.49, 0.09, 1.21, SEAT);
  box(0, spec.seat, 0.87, 0.44, 0.07, 0.34, SEAT);
  box(0, -0.11, 1.55, 0.26, 0.13, 0.16, 0x182d35);
}

function buildAirboat(box, spec) {
  helmStation(box, spec, spec.deck, 0x778066);
  box(0, spec.deck, -1.15, 1.34, 0.33, 0.43, 0xada383);
  box(0, 0.54, -0.97, 1.33, 0.26, 0.08, SEAT);
  const fanZ = 1.63;
  box(0, spec.deck, fanZ - 0.3, 0.54, 0.74, 0.81, SEAT);
  for (const side of [-1, 1]) {
    box(side * 0.52, spec.deck, fanZ, 0.1, 1.1, 0.13, METAL);
    for (let i = 0; i < 5; i++) {
      const radius = 0.93 - 0.12 * Math.abs(i - 2);
      box(side * radius, 0.49 + 0.28 * i, fanZ, 0.1, 0.32, 0.16, METAL);
    }
    box(side * 0.39, 0.44, fanZ + 0.22, 0.09, 1.37, 0.36, 0x858865);
  }
  for (const h of [0.46, 1.95]) box(0, h, fanZ, 1.47, 0.1, 0.16, METAL);
}

function buildSailboat(box, spec) {
  const deck = spec.deck;
  box(0, -spec.draft, 0.26, 0.28, spec.draft - 0.12, 2.25, 0x344753);
  box(0, deck, -0.91, 1.8, 0.33, 3.6, 0xe8e6d7);
  box(0, deck + 0.33, -0.89, 1.61, 0.06, 3.42, 0xe8dcc5);
  for (const sign of [-1, 1]) {
    for (const z of [-2.05, -1.06, -0.07])
      box(sign * 0.905, deck + 0.1, z, 0.035, 0.16, 0.57, 0x405c68);
    box(sign * 1.02, deck, 2.27, 0.46, 0.32, 1.88, 0xccad7c);
  }
  const foot = deck + 1.77,
    mast = -0.84,
    height = 7.4;
  box(0, deck, mast, 0.13, height + foot - deck + 0.15, 0.14, METAL);
  box(0.03, foot - 0.12, mast + 2.03, 0.12, 0.11, 4.15, METAL);
  for (let i = 0; i < 18; i++) {
    const t = (i + 0.5) / 18,
      span = 4.05 * (1 - t);
    box(
      0.05 + 0.11 * (1 - t),
      foot + (i * height) / 18,
      mast + span / 2,
      0.065,
      height / 18,
      span,
      i % 5 === 0 ? 0xe0d6b9 : 0xfcf3da,
    );
    const jibSpan = 3.85 * (1 - t);
    box(
      -0.09,
      deck + 0.86 + (i * height) / 18,
      mast - 0.19 - jibSpan / 2,
      0.06,
      height / 18,
      jibSpan,
      i < 3 ? 0xaf5e43 : 0xece9df,
    );
  }
  helmStation(box, spec, deck, 0xdedacd);
}

function buildCruiser(box, spec) {
  const deck = spec.deck,
    roof = 2.18;
  box(0, deck, -0.76, 2.25, roof - deck - 0.1, 4.13, 0xdce0da);
  box(0, roof - 0.1, -0.76, 2.43, 0.1, 4.18, 0xf1ede0);
  // The flybridge is reached from the aft cockpit via four broad steps.
  for (let i = 0; i < 4; i++)
    box(0, deck, 2.62 - i * 0.36, 0.97, ((roof - deck) * (i + 1)) / 5, 0.46, 0xb49469);
  for (const side of [-1, 1]) {
    for (const z of [-2.15, -1.14, -0.13, 0.88])
      box(side * 1.13, deck + 0.69, z, 0.04, 0.49, 0.83, 0x486673);
    box(side * 1.35, deck, 3.63, 0.47, 0.38, 1.79, 0xf3e5c8);
  }
  box(0, deck + 0.6, -2.84, 2.15, 0.67, 0.055, 0x506e7a);
  box(0, roof, -2.04, 2.23, 0.38, 0.11, 0x7098a2);
  box(0, roof + 0.38, -2.04, 2.23, 0.05, 0.11, METAL);
  helmStation(box, spec, roof, 0xe9e5d9);
  box(-0.65, roof, 0.23, 0.55, 0.42, 0.53, 0xc7bda6);
}

function buildSpeedboat(box, spec, scheme) {
  const top = spec.deck + 0.29;
  for (const [lo, hi, width] of HULL_BANDS.slice(0, 4))
    box(
      0,
      spec.deck,
      (spec.length * (lo + hi)) / 2,
      spec.width * width,
      0.28,
      spec.length * (hi - lo),
      0xe6d9be,
    );
  box(0, top, -1.01, 2.03, 0.31, 0.1, 0x668991);
  box(0, top + 0.31, -1.01, 2.03, 0.05, 0.11, METAL);
  helmStation(box, spec, spec.deck, scheme?.[0] ?? 0xae4938);
  box(-0.56, spec.deck, 0.15, 0.59, 0.39, 0.58, SEAT);
  box(-0.56, spec.seat, 0.39, 0.59, 0.3, 0.1, SEAT);
  box(0, spec.deck, 1.65, 1.92, 0.38, 0.58, 0xe5ddc3);
  box(0, spec.seat, 1.88, 1.92, 0.24, 0.1, 0xe5ddc3);
  box(0, spec.deck, 2.83, 2.03, 0.34, 1.36, 0xf0dfbc);
}

const superstructures = {
  pwc: buildPwc,
  airboat: buildAirboat,
  sailboat: buildSailboat,
  cruiser: buildCruiser,
  speedboat: buildSpeedboat,
};

function hull(type, scheme) {
  const spec = BOAT_TYPES[type];
  const { parts, box } = boxSet();
  const [paint, rail, stripe, floor] = scheme ?? PAINT[type];
  const { width, length, deck, seat, helm } = spec;
  const gunwale = type === 'kayak' ? 0.22 : deck + 0.26;
  const rim = type === 'kayak' ? 0.09 : 0.12;
  const stern = length * 0.5;
  const end = (lo, hi, fraction) => {
    const z = (length * (hi + lo)) / 2,
      span = length * (hi - lo);
    const beam = width * fraction;
    box(0, -0.22, z, beam * 0.77, 0.19, span, paint);
    box(0, -0.04, z, beam, deck + 0.02, span, paint);
    box(0, deck - 0.025, z, beam - rim, 0.025, span, floor);
    for (const side of [-1, 1]) {
      const x = (side * (beam - rim)) / 2;
      box(x, deck - 0.02, z, rim, gunwale - deck + 0.02, span, paint);
      box(x + side * 0.004, gunwale - 0.085, z, rim + 0.008, 0.035, span, stripe);
      box(x, gunwale - 0.018, z, rim + 0.018, 0.036, span, rail);
    }
  };
  for (const band of hullBands(type)) end(...band);
  box(0, deck, -0.465 * length, 0.27 * width, gunwale - deck, 0.07 * length, rail);
  box(0, deck, stern - 0.05, width * hullBands(type).at(-1)[2], gunwale - deck, 0.1, paint);
  if (superstructures[type]) {
    superstructures[type](box, spec, scheme);
    return parts;
  }
  if (type === 'kayak') {
    box(0, deck, -length * 0.3, width * 0.55, 0.11, length * 0.23, rail);
    for (const [a, b, beam] of KAYAK_BANDS.slice(-2))
      box(0, deck, (length * (a + b)) / 2, width * beam, 0.11, length * (b - a), rail);
    for (const z of [-0.85, -0.7, 0.83, 0.98])
      box(0, deck + 0.11, z, width * 0.5, 0.025, 0.035, stripe);
    box(0, deck, helm[1], 0.48, seat - deck, 0.42, stripe);
    box(0, seat, helm[1] + 0.18, 0.43, 0.23, 0.095, SEAT);
  } else {
    // Separate narrow floorboards and transverse frames give the open deck depth.
    const planks = Math.floor(width / 0.29);
    for (let i = 1; i < planks; i++)
      box(
        (i / planks - 0.5) * width * 0.76,
        deck,
        length * 0.08,
        0.017,
        0.006,
        length * 0.68,
        type === 'skiff' ? 0x5c6e75 : DYED_PLANK,
      );
    const bench = (z, beam, top, color) => {
      for (const side of [-1, 1])
        box(side * beam * 0.33, deck, z, 0.085, top - deck - 0.06, 0.21, stripe);
      box(0, top - 0.07, z, beam, 0.07, type === 'launch' ? 0.4 : 0.3, color);
    };
    if (type === 'rowboat' || type === 'skiff') {
      bench(helm[1], width * 0.84, seat, rail);
      bench(-length * 0.27, width * 0.66, seat - 0.015, rail);
      if (type === 'rowboat') {
        bench(length * 0.33, width * 0.75, seat, rail);
        for (const side of [-1, 1]) {
          box(side * 0.71, gunwale, -0.13, 0.085, 0.11, 0.07, METAL);
        }
      } else {
        box(-0.28, gunwale - 0.04, stern - 0.51, 0.12, 0.075, 0.92, SEAT);
        for (const side of [-1, 1])
          for (const z of [-0.62, 0.46])
            box(side * width * 0.435, deck, z, 0.06, 0.21, 0.09, METAL);
      }
    } else {
      const x = helm[0],
        z = helm[1];
      box(x, deck, z, 0.25, seat - deck - 0.09, 0.25, METAL);
      box(x, seat - 0.09, z, 0.52, 0.09, 0.47, SEAT);
      box(x, seat, z + 0.21, 0.52, 0.32, 0.09, SEAT);
      box(x, deck, z - 0.64, 0.54, 0.63, 0.38, type === 'launch' ? 0xe0dcc5 : paint);
      box(x, deck + 0.62, z - 0.64, 0.54, 0.06, 0.38, stripe);
      // Wheel rim and a silver hub on the aft face of the console.
      box(x, deck + 0.5, z - 0.38, 0.09, 0.08, 0.17, METAL);
      for (const sign of [-1, 1]) {
        box(x + sign * 0.13, deck + 0.44, z - 0.29, 0.035, 0.18, 0.035, SEAT);
        box(x, deck + 0.51 + sign * 0.1, z - 0.29, 0.23, 0.035, 0.035, SEAT);
      }
      if (type === 'runabout') {
        for (const [a, b, w] of HULL_BANDS.slice(0, 3))
          box(0, gunwale, (length * (a + b)) / 2, width * w, 0.08, length * (b - a), rail);
        bench(1.42, width * 0.81, seat, 0xe2caa7);
        box(0, seat, 1.6, width * 0.8, 0.22, 0.09, 0xe2caa7);
      } else {
        for (const side of [-1, 1]) {
          const bx = side * (width / 2 - 0.33);
          box(bx, deck, 1.29, 0.21, 0.34, 2.9, paint);
          box(bx, deck + 0.34, 1.29, 0.45, 0.08, 3.3, rail);
          for (const bz of [-0.47, 1.3, 2.99])
            box(side * (width / 2 - 0.09), gunwale, bz, 0.055, 0.36, 0.055, METAL);
          box(side * (width / 2 - 0.09), gunwale + 0.34, 1.28, 0.055, 0.055, 3.52, METAL);
        }
        box(0, deck, -2.54, 0.92, 0.21, 0.65, paint);
        box(0, deck + 0.21, -2.54, 0.97, 0.04, 0.7, rail);
      }
    }
    if (type !== 'rowboat') {
      // The outboard stays within the quoted hull length.
      box(0, -0.35, stern - 0.09, 0.14, 0.82, 0.16, 0x4a565c);
      box(0, 0.3, stern - 0.21, 0.44, 0.36, 0.39, SEAT);
      box(0, 0.61, stern - 0.21, 0.45, 0.065, 0.41, type === 'skiff' ? 0xa44943 : stripe);
    }
  }
  return parts;
}

function paddle() {
  const { parts, box } = boxSet('rightArm');
  box(0, -0.024, 0, 1.63, 0.048, 0.048, 0x4c4844);
  for (const side of [-1, 1]) {
    box(side * 0.88, -0.055, 0, 0.22, 0.11, 0.085, 0xffd375);
    box(side * 1.04, -0.08, 0, 0.21, 0.16, 0.1, 0xeab659);
  }
  return parts;
}

function oar(sign) {
  const { parts, box } = boxSet('rightArm');
  box(sign * 0.22, -0.025, 0, 1.16, 0.05, 0.05, 0xc8a070);
  box(sign * 0.9, -0.06, 0, 0.43, 0.12, 0.105, 0xe1b77e);
  box(sign * 1.1, -0.08, 0, 0.22, 0.16, 0.12, 0xd8ac75);
  return parts;
}
const prop = boxSet('rightArm');
prop.box(0, -0.03, 0, 0.44, 0.06, 0.06, METAL);
prop.box(0, -0.22, 0, 0.06, 0.44, 0.06, METAL);
const fan = boxSet('rightArm');
fan.box(0, -0.071, 0, 1.65, 0.142, 0.08, 0x57452e);
fan.box(0, -0.83, 0, 0.14, 1.66, 0.08, 0x57452e);
fan.box(0, -0.11, 0, 0.22, 0.22, 0.12, 0xc7c1ad);
const foam = boxSet();
foam.box(0, 0, 0, 0.1, 0.016, 0.38, 0xc1dfd9);
const boatHull = vehicleModels(hull);
const kayakPaddle = paddle(),
  portOar = oar(-1),
  starboardOar = oar(1);

// Step onto benches and bow decks using the same metre-scale boxes as the mesh.
// Narrow rails stay outside the walkable deck edge.
export function standingHeight(type, x, z) {
  let height = BOAT_TYPES[type].deck;
  for (const { lo, hi } of boatHull(type)[0].boxes) {
    if (hi[0] - lo[0] < 0.15 || hi[2] - lo[2] < 0.14) continue;
    if (x > lo[0] && x < hi[0] && z > lo[2] && z < hi[2]) height = Math.max(height, hi[1]);
  }
  return height;
}

export function boatPoint(boat, x, z) {
  const c = Math.cos(boat.yaw),
    s = Math.sin(boat.yaw);
  return { x: boat.x + c * x - s * z, z: boat.z + s * x + c * z };
}

export function renderBoat(mesh, boat, eye, sunlight) {
  const spec = BOAT_TYPES[boat.type];
  const deckPose = { x: boat.x, y: boat.y + boat.bob, z: boat.z, yaw: boat.yaw };
  mesh.actor(boatHull(boat.type, boat.paint), deckPose, eye, sunlight);
  const draw = (model, x, y, z, angle, roll) => {
    const pos = boatPoint(boat, x, z);
    mesh.actor(
      model,
      { ...pos, y: deckPose.y + y, yaw: boat.yaw + angle, spread: roll, rightArm: 0 },
      eye,
      sunlight,
    );
  };
  const beat = Math.sin(boat.phase),
    cross = Math.cos(boat.phase),
    effort = boat.effort;
  if (boat.type === 'kayak') {
    draw(
      kayakPaddle,
      0,
      boat.occupiedHelm ? 0.64 + 0.06 * cross * effort : 0.27,
      -0.16,
      0.08 + 0.5 * cross * effort,
      0.56 * beat * effort,
    );
  } else if (boat.type === 'rowboat') {
    for (const side of [-1, 1]) {
      const phase = boat.phase * (boat.turn && !boat.stroke ? side * boat.turn : 1);
      const pull = Math.sin(phase),
        recover = Math.cos(phase);
      draw(
        side < 0 ? portOar : starboardOar,
        side * 0.71,
        0.47,
        -0.13,
        side * (0.09 + 0.58 * pull * effort),
        side * (-0.15 - 0.26 * recover * effort),
      );
    }
  } else if (boat.type === 'airboat') {
    draw(fan.parts, 0, 1.22, 1.63, 0, boat.phase);
  } else if (boat.type !== 'pwc' && boat.type !== 'sailboat') {
    draw(prop.parts, 0, -0.23, spec.length / 2, 0, boat.phase);
  }
  const turbulence = Math.abs(boat.speed) / spec.speed;
  if (boat.grounded || turbulence < 0.17) return;
  for (let i = 0; i < 4; i++) {
    const age = (boat.wakePhase + i / 4) % 1;
    for (const side of [-1, 1]) {
      const x = side * (spec.width * 0.4 + age * (0.26 + 0.74 * turbulence));
      const z = Math.sign(boat.speed) * (spec.length * 0.43 + age * (0.55 + turbulence * 2.3));
      const p = boatPoint(boat, x, z);
      mesh.actor(
        foam.parts,
        { ...p, y: boat.y + 0.016, yaw: boat.yaw - side * 0.4 },
        eye,
        sunlight,
      );
    }
  }
}
