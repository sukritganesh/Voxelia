// Models use 32 design units per metre, with feet at y=0 and noses facing -Z.
// Boxes belong to joints so a look, a tail wag or a walking cycle moves the whole limb.
const UNIT = 1 / 32;

function model() {
  const parts = [];
  function joint(name, x = 0, y = 0, z = 0) {
    const boxes = [];
    parts.push({ name, pivot: [x * UNIT, y * UNIT, z * UNIT], boxes });
    return (left, bottom, back, width, height, depth, color) => {
      const lo = [(left - x) * UNIT, (bottom - y) * UNIT, (back - z) * UNIT];
      const hi = [lo[0] + width * UNIT, lo[1] + height * UNIT, lo[2] + depth * UNIT];
      const rgb = [color >> 16, (color >> 8) & 255, color & 255].map((channel) => channel / 255);
      boxes.push({ lo, hi, rgb });
    };
  }
  return { parts, joint };
}

function legs(m, { spread, front, rear, thigh, foot, width, height, paws = 2 }) {
  for (const side of [-1, 1]) {
    for (const [index, z] of [front, rear].entries()) {
      const x = spread * side;
      const limb = m.joint(side === (index ? 1 : -1) ? 'strideL' : 'strideR', x, height, z);
      limb(x - width / 2, paws, z - width / 2, width, height - paws + 1, width, thigh);
      limb(x - width / 2 - 0.1, 0, z - width / 2 - 0.65, width + 0.2, paws, width + 0.7, foot);
    }
  }
}

function cat(coat, stripe, bib) {
  const m = model(),
    body = m.joint('body');
  body(-3.8, 6.8, -5.5, 7.6, 6.7, 14, coat);
  body(-3.1, 6.4, -5.8, 6.2, 3.3, 7, bib);
  body(-3.2, 12.5, -5.2, 6.4, 1.5, 13.2, coat);
  for (const z of [-2.5, 1.5, 5.5]) body(-3.87, 10.5, z, 7.74, 3.15, 0.95, stripe);
  legs(m, {
    spread: 2.45,
    front: -4.1,
    rear: 6.7,
    thigh: coat,
    foot: bib,
    width: 2.15,
    height: 7.4,
    paws: 1.5,
  });
  const head = m.joint('head', 0, 12, -6);
  head(-4.3, 10.8, -10.7, 8.6, 6.2, 6.4, coat);
  head(-3.3, 10.5, -11.55, 6.6, 2.8, 2, bib);
  for (const side of [-1, 1]) {
    const x = side * 3;
    head(x - 1.45, 16.6, -8.6, 2.9, 2.4, 2.9, coat);
    head(x - 1, 19, -8.25, 2, 1.2, 2.25, stripe);
    head(x - 0.85, 17.2, -8.75, 1.7, 1.55, 0.32, 0xc18e7c);
    head(x * 0.81 - 1.05, 13.8, -10.85, 2.1, 1.15, 0.25, 0xacc477);
    head(x * 0.81 - 0.28, 13.7, -11.0, 0.55, 1.4, 0.25, 0x292d24);
    head(x * 0.48 - 0.44, 15.9, -10.76, 0.88, 1.35, 3.8, stripe);
  }
  head(-0.73, 12.8, -11.85, 1.46, 0.85, 0.58, 0x9e6861);
  const tail = m.joint('tail', 0, 10, 7.8);
  tail(-1.2, 9.5, 7.3, 2.4, 2.5, 3.8, coat);
  tail(-1.05, 10.8, 9.3, 2.1, 6.6, 2.25, coat);
  tail(-1.1, 13.7, 9.24, 2.2, 1.5, 2.38, stripe);
  tail(-1.7, 17.2, 9.25, 2.7, 2.6, 2.2, stripe);
  return m.parts;
}

function dog(white, tan, saddle, ear) {
  const m = model(),
    body = m.joint('body');
  body(-4.15, 7, -6.2, 8.3, 7.8, 14.4, white);
  body(-4.36, 9.6, -4.6, 8.72, 5.65, 12.1, tan);
  body(-4.43, 11.6, -1.3, 8.86, 3.9, 7.4, saddle);
  body(-3.65, 9.5, -6.9, 7.3, 6.8, 4.4, white);
  legs(m, {
    spread: 2.85,
    front: -4.6,
    rear: 6.2,
    thigh: tan,
    foot: white,
    width: 2.65,
    height: 8.2,
    paws: 3.2,
  });
  const head = m.joint('head', 0, 14.1, -5.0);
  head(-3.85, 13.2, -10, 7.7, 6.3, 6.4, tan);
  head(-1.05, 15.35, -10.14, 2.1, 4.35, 4, white);
  head(-2.8, 12.6, -13.5, 5.6, 3.6, 4.1, white);
  head(-1.65, 14.65, -13.8, 3.3, 1.85, 1.55, 0x33312c);
  for (const side of [-1, 1]) {
    head(side * 4.25 - 1.05, 12.45, -8.7, 2.1, 6.35, 4.1, ear);
    head(side * 4.35 - 0.8, 11.45, -8.15, 1.6, 1.7, 2.95, ear);
    head(side * 2.58 - 0.65, 16.55, -10.18, 1.3, 1.35, 0.38, 0x342c26);
  }
  const tail = m.joint('tail', 0, 12, 7.5);
  tail(-1.25, 11.8, 7.25, 2.5, 3.15, 4.2, tan);
  tail(-1.05, 14.1, 9.5, 2.1, 3.5, 2.55, tan);
  tail(-1, 17.1, 10.2, 2, 3.1, 2.2, white);
  return m.parts;
}

function sheep(wool, fleece, skin, hoof) {
  const m = model(),
    body = m.joint('body');
  body(-5.65, 7.1, -7, 11.3, 10.7, 17.7, wool);
  body(-5.2, 16.2, -6.7, 10.4, 3.2, 16.6, fleece);
  body(-4.7, 7.4, -7.8, 9.4, 9.4, 1.5, fleece);
  for (const side of [-1, 1]) {
    for (const [index, z] of [-6.2, -0.6, 4.8].entries()) {
      body(side * 5.5 - 0.6, 9.2 + (index % 2), z, 1.2, 6.65, 5.4, index === 1 ? wool : fleece);
    }
  }
  body(-2, 10.5, 10.2, 4, 5, 2.6, wool);
  legs(m, {
    spread: 3.85,
    front: -4.9,
    rear: 7.65,
    thigh: skin,
    foot: hoof,
    width: 2.7,
    height: 8.1,
  });
  const head = m.joint('head', 0, 15, -6.6);
  head(-3.4, 11.4, -12.4, 6.8, 7.1, 6, skin);
  head(-2.75, 10.75, -13.15, 5.5, 3.45, 2.6, skin);
  head(-3.75, 17.4, -12.1, 7.5, 3.05, 6.45, fleece);
  for (const side of [-1, 1]) {
    head(side * 4.7 - 1.8, 16.15, -9.9, 3.6, 2.1, 2.4, skin);
    head(side * 2.7 - 0.55, 15.35, -12.57, 1.1, 1.05, 0.35, 0x302d27);
    head(side * 1.43 - 0.4, 12.54, -13.3, 0.8, 0.65, 0.35, hoof);
  }
  return m.parts;
}

function avatar() {
  const m = model(),
    body = m.joint('body');
  const canvas = 0x476c64,
    seam = 0x334e4a,
    leather = 0x8e633f,
    ochre = 0xe6a441;
  body(-5.7, 21.2, -3.05, 11.4, 17, 6.1, canvas);
  body(-6, 20.3, -3.35, 12, 2.5, 6.7, 0x514231);
  body(-1.25, 20.85, -3.58, 2.5, 1.45, 0.55, 0xcaa568);
  body(-0.42, 23, -3.23, 0.84, 14.9, 0.6, seam);
  body(-4.75, 30.8, -3.3, 3.15, 2.9, 0.65, seam);
  body(-4.9, 33.2, -3.5, 3.45, 0.75, 0.65, ochre);
  // Shoulder straps, a canvas pack and two brass buckles identify the surveyor from behind.
  body(-4.7, 24, 2.8, 9.4, 12.7, 3.8, 0x776445);
  body(-4.9, 31.5, 3.25, 9.8, 4.5, 3.75, leather);
  for (const side of [-1, 1]) {
    body(side * 3.6 - 0.58, 35.6, -3.18, 1.16, 2.65, 7.5, leather);
    body(side * 2.5 - 0.54, 27.7, 6.45, 1.08, 6.4, 0.65, 0x584632);
    body(side * 2.5 - 0.73, 29.05, 6.76, 1.46, 1.25, 0.52, 0xc49b53);
    const leg = m.joint(side < 0 ? 'leftLeg' : 'rightLeg', side * 3, 21, 0);
    leg(side * 3 - 2.65, 4.1, -2.6, 5.3, 17.3, 5.2, 0x42515a);
    leg(side * 3 - 2.74, 3.4, -2.73, 5.48, 2.95, 5.46, 0x37434a);
    leg(side * 3 - 2.8, 0, -3.8, 5.6, 4, 6.65, 0x584333);
    const arm = m.joint(side < 0 ? 'leftArm' : 'rightArm', side * 7.55, 36.7, 0);
    arm(side * 7.55 - 1.95, 27, -2.48, 3.9, 10.25, 4.96, canvas);
    arm(side * 7.55 - 1.98, 26.75, -2.55, 3.96, 2.15, 5.1, 0x657e70);
    arm(side * 7.55 - 1.68, 21.65, -2.0, 3.36, 5.1, 4, 0xbe8a65);
  }
  const head = m.joint('head', 0, 38.2, 0);
  head(-2.45, 37.7, -1.95, 4.9, 4.1, 3.9, 0xb57d59);
  head(-4.65, 40.6, -4.18, 9.3, 10, 8.36, 0xd4a27c);
  head(-4.75, 44.2, 1.6, 9.5, 6.5, 2.85, 0x503d32);
  head(-1.0, 43.2, -4.8, 2, 1.7, 1.15, 0xc18b66);
  for (const side of [-1, 1]) {
    head(side * 2.4 - 0.65, 46.1, -4.29, 1.3, 1.05, 0.32, 0x3b3731);
    head(side * 4.65 - 0.65, 43.6, -1.7, 1.3, 2.9, 2.33, 0xc58e69);
  }
  head(-5.05, 49.5, -4.55, 10.1, 3.7, 9.1, 0xc28231);
  head(-4.6, 52.95, -4.1, 9.2, 2.95, 8.2, ochre);
  head(-3.7, 55.8, -3.3, 7.4, 0.52, 6.6, ochre);
  return m.parts;
}

// Each coat uses the same articulated anatomy. Its index is part of the world save.
export const COATS = {
  cat: [
    cat(0xc78a55, 0x8f5739, 0xe6c9a4),
    cat(0xa7a49a, 0x676b65, 0xe4ded1),
    cat(0x45464b, 0x272931, 0xe0d9c7),
    cat(0xb59b76, 0x584631, 0xcfc3a6),
    cat(0xe9d9bb, 0xbb9b79, 0xf6ebd4),
  ],
  dog: [
    dog(0xe6d9b9, 0xbb7950, 0x494337, 0x855333),
    dog(0xf0dfb7, 0xcf9d5b, 0xbc8950, 0xa27646),
    dog(0xd5bb99, 0x956e50, 0x604336, 0x583d31),
    dog(0xc5aa8d, 0x9d7858, 0x32383a, 0x484037),
    dog(0xdcdce1, 0x95999c, 0x61656b, 0x73767e),
  ],
  sheep: [
    sheep(0xe4ddc7, 0xefe8d3, 0x736658, 0x493f36),
    sheep(0xcfb89b, 0xe1cdb0, 0x715846, 0x513a31),
    sheep(0x9d9b90, 0xb2b1a6, 0x665e55, 0x443c38),
    sheep(0x515050, 0x676465, 0x393737, 0x282729),
    sheep(0xa17d69, 0xb9937c, 0x634e42, 0x453931),
  ],
};
export const AVATAR = avatar();
