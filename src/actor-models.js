// Models use 32 design units per metre, with feet at y=0 and noses facing -Z.
// Boxes belong to joints so a look, a tail wag or a walking cycle moves the whole limb.
const UNIT = 1 / 32;

function model(scale = 1) {
  const unit = scale * UNIT;
  const parts = [];
  function joint(name, x = 0, y = 0, z = 0) {
    const boxes = [];
    parts.push({ name, pivot: [x * unit, y * unit, z * unit], boxes });
    return (left, bottom, back, width, height, depth, color) => {
      const lo = [(left - x) * unit, (bottom - y) * unit, (back - z) * unit];
      const hi = [lo[0] + width * unit, lo[1] + height * unit, lo[2] + depth * unit];
      const rgb = [color >> 16, (color >> 8) & 255, color & 255].map((channel) => channel / 255);
      boxes.push({ lo, hi, rgb });
    };
  }
  return { parts, joint };
}

function legs(m, { spread, front, rear, thigh, foot, width, height, paws = 2, pacing = false }) {
  for (const side of [-1, 1]) {
    for (const [index, z] of [front, rear].entries()) {
      const x = spread * side;
      const limb = m.joint(
        side === (index && !pacing ? 1 : -1) ? 'strideL' : 'strideR',
        x,
        height,
        z,
      );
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

function longTail(m, hip, length, coat, tuft) {
  const tail = m.joint('tail', 0, hip, length);
  tail(-1.4, hip - 10, length, 2.8, 12, 3.4, coat);
  tail(-1.8, hip - 17, length + 0.5, 3.6, 8, 3.2, tuft);
}

function eyes(head, width, y, z, size = 1.6) {
  for (const side of [-1, 1]) head(side * width - size / 2, y, z, size, size, 2.1, 0x241f1c);
}

function giraffe(coat, patch, pale) {
  const m = model(),
    body = m.joint('body');
  body(-11, 49, -24, 22, 27, 50, coat);
  body(-9, 47, -16, 18, 6, 36, pale);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const x = side < 0 ? -11.2 : 10.8;
      body(x, 53 + (i % 2) * 4, -21 + 9 * i, 0.4, 8, 6.5, patch);
      body(x, 66 - (i % 2) * 2, -18 + 9 * i, 0.4, 6.5, 6, patch);
    }
  }
  legs(m, {
    spread: 7.5,
    front: -17,
    rear: 19,
    width: 5,
    height: 52,
    pacing: true,
    paws: 4,
    thigh: coat,
    foot: 0x544232,
  });
  const head = m.joint('head', 0, 70, -16);
  // The stepped neck carries its mane, spots, face and ossicones on one joint.
  for (let i = 0; i < 5; i++) {
    head(-5 + i * 0.3, 68 + i * 11, -26 - i * 2.8, 10 - i * 0.6, 15, 13, coat);
    head(-2, 70 + i * 11, -13.8 - i * 2.8, 4, 13, 2.4, patch);
    for (const side of [-1, 1])
      head(side * (5 - i * 0.3) - 0.2, 75 + i * 11, -24 - i * 2.8, 0.4, 6.2, 7, patch);
  }
  head(-5.6, 122, -44, 11.2, 12, 14, coat);
  head(-4.5, 121, -52.5, 9, 6, 12, pale);
  for (const side of [-1, 1]) {
    head(side * 3 - 1.15, 133, -35, 2.3, 5, 2.8, coat);
    head(side * 3 - 1.75, 137, -35.5, 3.5, 2.4, 3.8, patch);
    head(side * 7.4 - 3, 128.4, -34, 6, 3, 4, coat);
  }
  eyes(head, 5.3, 128, -42, 1.7);
  longTail(m, 70, 25, coat, patch);
  return m.parts;
}

function gorilla(fur, silver, skin) {
  const m = model(),
    body = m.joint('body');
  body(-12, 16, -12, 24, 22, 26, fur);
  body(-11, 28, -9, 22, 12, 24, silver);
  body(-16, 28, -16, 32, 12, 15, fur);
  for (const side of [-1, 1]) {
    const x = side * 14;
    const arm = m.joint(side < 0 ? 'strideL' : 'strideR', x, 34, -10);
    arm(x - 4.5, 16, -15, 9, 21, 10, fur);
    arm(x - 3.5, 4, -19, 7, 14, 10, fur);
    arm(x - 3.5, 0, -21, 7, 5, 10, skin);
    const leg = m.joint(side < 0 ? 'strideR' : 'strideL', side * 7, 21, 9);
    leg(side * 7 - 4, 5, 5, 8, 18, 11, fur);
    leg(side * 7 - 3.5, 0, 4, 7, 6, 10, skin);
  }
  const head = m.joint('head', 0, 34, -12);
  head(-7, 32, -22, 14, 15, 14, fur);
  head(-6, 30, -24, 12, 11, 5, skin);
  head(-4.5, 33, -26, 9, 4, 5, skin);
  head(-6.5, 39.5, -24.2, 13, 2.6, 4, fur);
  eyes(head, 3.6, 38, -24.4, 1.5);
  return m.parts;
}

function pig(coat, dapple, pink) {
  const m = model(),
    body = m.joint('body');
  body(-8.5, 8, -13, 17, 15, 30, coat);
  body(-7, 21, -11, 14, 3, 24, coat);
  for (const side of [-1, 1]) body(side * 8.4 - 0.35, 16, 2, 0.7, 5, 7, dapple);
  legs(m, {
    spread: 5.7,
    front: -9,
    rear: 12,
    width: 4.5,
    height: 11,
    paws: 2,
    thigh: coat,
    foot: 0x695349,
  });
  const head = m.joint('head', 0, 17, -12);
  head(-7.2, 10, -23, 14.4, 12, 13, coat);
  head(-5, 11, -26, 10, 5.5, 5, pink);
  for (const side of [-1, 1]) {
    head(side * 5 - 2, 20, -17, 4, 6, 3.5, dapple);
    head(side * 2 - 0.8, 13, -26.15, 1.6, 2.2, 0.4, 0x884f4e);
  }
  eyes(head, 5.2, 17, -23.3);
  const tail = m.joint('tail', 0, 18, 16);
  tail(-1, 16.5, 15.4, 2, 2, 7, pink);
  tail(-1, 18, 20.5, 2, 3.8, 1.9, pink);
  tail(-1, 20, 18, 2, 1.8, 4.3, pink);
  return m.parts;
}

function cow(hide, patch, muzzle) {
  const m = model(),
    body = m.joint('body');
  body(-12, 23, -27, 24, 22, 55, hide);
  body(-10, 20, -15, 20, 7, 35, hide);
  for (const side of [-1, 1]) {
    const x = side < 0 ? -12.2 : 11.8;
    body(x, 30, -24, 0.4, 14, 14, patch);
    body(x, 25, -18, 0.4, 7, 11, patch);
    body(x, 29, 5, 0.4, 10, 12, patch);
    body(x, 36, 12, 0.4, 9, 14, patch);
  }
  legs(m, {
    spread: 8.3,
    front: -19,
    rear: 21,
    width: 5.2,
    height: 26,
    paws: 3,
    thigh: hide,
    foot: 0x51463c,
  });
  const head = m.joint('head', 0, 39, -22);
  head(-7.3, 33, -42, 14.6, 15, 19, hide);
  head(-6.7, 32, -45.5, 13.4, 6, 7, muzzle);
  for (const side of [-1, 1]) {
    head(side * 10 - 3.4, 41, -32, 6.8, 4, 6.5, patch);
    head(side * 6 - 1.6, 46.5, -33, 3.2, 4, 3.4, 0xd8c098);
    head(side * 7.2 - 1.1, 49.5, -33, 2.2, 3, 2.5, 0xb89e77);
    head(side * 3.4 - 0.9, 34, -45.7, 1.8, 1.3, 0.5, 0x724c49);
  }
  eyes(head, 6.8, 41, -39.5, 2.2);
  longTail(m, 41, 27, hide, patch);
  return m.parts;
}

function horse(coat, mane, sock) {
  const m = model(),
    body = m.joint('body');
  body(-10, 29, -24, 20, 19, 48, coat);
  body(-9, 27, -16, 18, 7, 32, coat);
  // Saddle blanket and seat mark the rider's position in first and third person.
  body(-10.4, 41, -8, 20.8, 7.5, 18, 0x46676a);
  body(-7, 47.5, -7, 14, 2.5, 15, 0x694830);
  legs(m, {
    spread: 6.8,
    front: -17,
    rear: 17,
    width: 4.6,
    height: 32,
    paws: 4.5,
    thigh: coat,
    foot: sock,
  });
  const head = m.joint('head', 0, 43, -18);
  head(-5, 40, -28, 10, 12, 14, coat);
  head(-4.6, 48, -32, 9.2, 10, 12, coat);
  head(-2.1, 48, -22, 4.2, 12, 3.5, mane);
  head(-4.6, 54, -40, 9.2, 9, 12.5, coat);
  head(-3.8, 51, -46, 7.6, 7, 10, coat);
  head(-3.7, 51, -46.5, 7.4, 4, 3.5, mane);
  for (const side of [-1, 1]) head(side * 3 - 1.3, 62, -31, 2.6, 3.5, 3, coat);
  eyes(head, 4.3, 58.8, -38);
  const tail = m.joint('tail', 0, 43, 22);
  tail(-3, 27, 21.5, 6, 18.5, 8, mane);
  tail(-2.7, 16, 24.3, 5.4, 14, 6.8, mane);
  return m.parts;
}

function donkey(hide, mane, pale) {
  const m = model(),
    body = m.joint('body');
  body(-8, 22, -19, 16, 16, 39, hide);
  body(-7.2, 20, -9, 14.4, 5, 22, pale);
  body(-2, 37.9, -17, 4, 0.5, 33, mane);
  body(-8.1, 30, -11, 16.2, 8.5, 2.7, mane);
  body(-8.4, 32, -6, 16.8, 6.5, 14, 0xb4573f);
  body(-5.8, 38.4, -5.5, 11.6, 1.5, 13, 0x654a38);
  legs(m, {
    spread: 5.4,
    front: -13,
    rear: 13,
    width: 4.1,
    height: 24,
    paws: 3.4,
    thigh: hide,
    foot: mane,
  });
  const head = m.joint('head', 0, 32, -15);
  head(-4.8, 29, -23, 9.6, 13.5, 11, hide);
  head(-2.2, 37, -18, 4.4, 10, 5.5, mane);
  head(-4.7, 40, -32, 9.4, 9, 14, hide);
  head(-3.8, 36, -36, 7.6, 7.6, 9.5, pale);
  for (const side of [-1, 1]) {
    head(side * 3.1 - 1.3, 47.5, -23, 2.6, 6.7, 2.8, hide);
    head(side * 4.1 - 1.45, 52.1, -22.6, 2.9, 4.2, 2.6, hide);
    head(side * 4.1 - 0.7, 51.9, -22.75, 1.4, 3.6, 0.4, mane);
  }
  eyes(head, 4.4, 44, -29.3, 1.55);
  longTail(m, 35, 18.5, hide, mane);
  return m.parts;
}

function wildCat(isCheetah, coat, pattern, belly) {
  const m = model(isCheetah ? 1 : 0.63),
    body = m.joint('body');
  const shoulder = isCheetah ? 19 : 16;
  body(-4.4, shoulder - 3, -14, 8.8, 10, 16, coat);
  body(-4, shoulder, 1.5, 8, 7.2, 11.5, coat);
  body(-4.1, shoulder - 1.8, 9, 8.2, 9.2, 7.5, coat);
  body(-3.9, shoulder - 3.2, -13, 7.8, 2.5, 14, belly);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const z = -13 + i * 3.15;
      const x = z < 2 ? 4.42 : z < 9 ? 4.02 : 4.12;
      body(
        side * x - 0.19,
        shoulder + 3.2 + 1.2 * Math.sin(i * 2.1),
        z,
        0.38,
        isCheetah ? 1.4 : 1.7,
        isCheetah ? 1.45 : 2.7,
        pattern,
      );
      if (!isCheetah)
        body(
          side * x - 0.21,
          shoulder + 3.8 + 1.2 * Math.sin(i * 2.1),
          z + 0.5,
          0.42,
          0.45,
          1.3,
          coat,
        );
    }
  }
  legs(m, {
    spread: 3,
    front: -10,
    rear: 12.7,
    width: 2.9,
    height: shoulder,
    paws: 2,
    thigh: coat,
    foot: belly,
  });
  const head = m.joint('head', 0, shoulder + 4, -12.8);
  head(-4.1, shoulder + 3, -21, 8.2, 6.5, 8.8, coat);
  head(-3.4, shoulder + 2.6, -22.6, 6.8, 3, 4.1, belly);
  head(-1.1, shoulder + 4.7, -23, 2.2, 1, 0.8, pattern);
  for (const side of [-1, 1]) {
    head(side * 2.95 - 1.3, shoulder + 9.2, -16.7, 2.6, 2.4, 2.7, pattern);
    if (isCheetah) head(side * 2.5 - 0.6, shoulder + 4.4, -21.3, 1.2, 2.8, 1, pattern);
    else head(side * 2.9 - 0.75, shoulder + 10, -14.2, 1.5, 0.8, 0.5, belly);
  }
  eyes(head, 2.85, shoulder + 7.1, -21.1, 1.05);
  const tail = m.joint('tail', 0, shoulder + 4, 15.5);
  for (let i = 0; i < 7; i++)
    tail(
      -1.2,
      shoulder + 3 - Math.min(i, 4) * 1.05,
      15.4 + i * 3.1,
      2.4,
      2.8,
      3.3,
      (i > 2 || !isCheetah) && i % 2 ? pattern : coat,
    );
  return m.parts;
}

function coyote(coat, saddle, cream) {
  const m = model(),
    body = m.joint('body');
  body(-4.8, 12, -12, 9.6, 10.1, 27, coat);
  body(-4.6, 19.3, -8, 9.2, 3.2, 21, saddle);
  body(-4.45, 12.1, -13.2, 8.9, 5.8, 7.5, cream);
  legs(m, {
    spread: 3.35,
    front: -8.3,
    rear: 11.2,
    width: 2.6,
    height: 14.8,
    thigh: coat,
    foot: cream,
  });
  const head = m.joint('head', 0, 19.5, -10.8);
  head(-3.8, 17.7, -19, 7.6, 6.4, 8.4, coat);
  head(-2.65, 17, -23, 5.3, 3.7, 5.3, cream);
  head(-1.6, 18.9, -23.5, 3.2, 1.8, 1.9, saddle);
  for (const side of [-1, 1]) {
    head(side * 2.8 - 1.3, 23.5, -15.8, 2.6, 3.3, 3.3, coat);
    head(side * 3.1 - 0.8, 26.4, -15.4, 1.6, 1.5, 2.1, saddle);
  }
  eyes(head, 3.35, 21.3, -18.7, 1.4);
  const tail = m.joint('tail', 0, 19, 13);
  tail(-2.2, 14.8, 13.2, 4.4, 5.9, 6.6, saddle);
  tail(-2.6, 11, 17.2, 5.2, 6.1, 7.4, coat);
  tail(-1.95, 8.6, 22, 3.9, 4.4, 5.4, saddle);
  return m.parts;
}

function buffalo(hide, ruff, horn) {
  const m = model(),
    body = m.joint('body');
  body(-14, 24, -29, 28, 24, 59, hide);
  body(-15, 23, -28, 30, 31, 28, ruff);
  body(-13.7, 50, -24, 27.4, 9, 23, ruff);
  body(-11.4, 57, -20, 22.8, 4.6, 14, ruff);
  legs(m, {
    spread: 9.4,
    front: -20,
    rear: 21,
    width: 6.2,
    height: 27,
    paws: 4,
    thigh: hide,
    foot: 0x423a32,
  });
  const head = m.joint('head', 0, 41, -24);
  head(-10, 30, -43, 20, 19, 21, ruff);
  head(-9.2, 28, -47, 18.4, 10, 10, hide);
  head(-7, 21, -42.5, 14, 11, 10, ruff);
  for (const side of [-1, 1]) {
    head(side * 11 - 2.1, 43, -36, 4.2, 4.7, 5, horn);
    head(side * 13 - 1.6, 46, -35.4, 3.2, 5.1, 3.8, horn);
    head(side * 13 - 1, 50, -34.8, 2, 2.8, 2.4, 0x534639);
  }
  eyes(head, 9.2, 38.7, -40.5, 2.15);
  longTail(m, 44, 28.5, hide, ruff);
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
  donkey: [donkey(0x958879, 0x4e4843, 0xd6cdb9), donkey(0xaf9580, 0x645245, 0xe1cfb1)],
  coyote: [coyote(0xb6956e, 0x65594c, 0xe0c9a2), coyote(0xa98c72, 0x5c5149, 0xd9c5af)],
  cheetah: [
    wildCat(true, 0xd3ac66, 0x464036, 0xf1dfb3),
    wildCat(true, 0xc69c58, 0x40382e, 0xebd5aa),
  ],
  ocelot: [
    wildCat(false, 0xbe8b52, 0x4a3931, 0xe8d1ac),
    wildCat(false, 0xcaa06c, 0x553f34, 0xeddbb9),
  ],
  buffalo: [buffalo(0x826347, 0x534237, 0xd0c2a4), buffalo(0x695446, 0x433730, 0xc7b79b)],
  giraffe: [giraffe(0xdbad5f, 0x82502d, 0xe5cea4), giraffe(0xc79751, 0x6b482f, 0xe6c99d)],
  gorilla: [gorilla(0x423e3b, 0x827e77, 0x534b46), gorilla(0x3e3935, 0x625a53, 0x4f4742)],
  pig: [pig(0xdfa094, 0xc58175, 0xc98680), pig(0xb68872, 0x725749, 0xc68c80)],
  cow: [cow(0xe0d8bd, 0x4a4541, 0xc79990), cow(0xb68962, 0x805d45, 0xa58578)],
  horse: [
    horse(0x9c6543, 0x46382e, 0x483c31),
    horse(0xc49f71, 0x775e43, 0xddd1bc),
    horse(0x645c59, 0x343236, 0x493f3a),
  ],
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
