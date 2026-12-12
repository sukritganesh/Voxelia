// Scheme zero retains the original model. The other schemes selectively repaint
// panels and trim, leaving mechanical parts, glazing and upholstery intact.
const alternatives = {
  // Road vehicles use body paint; glass, lights and interior trim keep their finishes.
  hatchback: [0x688c94, 0xbc5844, 0xd7d6cc],
  sedan: [0x863e3c, 0xc9cdd0, 0x384653],
  wagon: [0x567185, 0xc4b794, 0x874f43],
  pickup: [0x4d6760, 0xd7d4c8, 0x526f89],
  suv: [0x4e6961, 0x8995a2, 0x884f43],
  van: [0x7e99a1, 0xaf6d51, 0x596b75],
  shuttle: [0x946c50, 0x627b9a, 0xa15143],

  // Boats use hull, gunwale, boot stripe and deck colours.
  kayak: [
    [0xba4438, 0xeb7a4d, 0x453e46, 0xd5b68d],
    [0x298a86, 0x68c5af, 0x273f49, 0xa9c6ae],
    [0x5275a9, 0x8ab5d5, 0x293b55, 0xbacdd4],
  ],
  rowboat: [
    [0x466f68, 0xbe9767, 0xe4d4a9, 0xa88050],
    [0x703e34, 0xc28f5f, 0xe7d2aa, 0xab7748],
    [0xd9d3bd, 0x99714d, 0x486176, 0xb68c5d],
  ],
  skiff: [
    [0x667455, 0xb2b79b, 0x46553d, 0x8f947d],
    [0x536d82, 0xb1c0c1, 0x364955, 0x85949a],
    [0xa89572, 0xcec5ac, 0x635c4f, 0x9d9b8a],
  ],
  runabout: [
    [0x2e5368, 0xc59564, 0xe7dbc3, 0xad7950],
    [0x465e48, 0xc89d6e, 0xe7c78f, 0x9e7554],
    [0xcac6ad, 0xb48858, 0x893f35, 0xb38960],
  ],
  launch: [
    [0x7f463d, 0xd3aa75, 0xe8ddc8, 0xa8865d],
    [0x314c62, 0xbf996a, 0xe2d2b0, 0x9d7d5b],
    [0xd6ceaf, 0xbd9561, 0x426359, 0x9b8061],
  ],
  pwc: [
    [0xa63c45, 0xf3674d, 0xf3d78b, 0x3c3940],
    [0x39528c, 0x618dd0, 0xb7ce61, 0x323a48],
    [0x9b6b1b, 0xf5b736, 0x425469, 0x383b3d],
  ],
  airboat: [
    [0x817459, 0xb9a581, 0x514939, 0x96927c],
    [0x536d74, 0xa8babe, 0x3b4d50, 0x849398],
    [0x664d46, 0xa6876e, 0x3d4142, 0x927e68],
  ],
  sailboat: [
    [0x284a65, 0xc49b6a, 0xd6ad64, 0xb18a5f],
    [0x477270, 0xb99368, 0xe5dbbf, 0xb08b60],
    [0x964d42, 0xb99367, 0xf2e6ca, 0xae865b],
  ],
  cruiser: [
    [0x354e69, 0xf0e7d4, 0xc4ac72, 0xb39670],
    [0x96bcb6, 0xeee6d5, 0x44646a, 0xb79c78],
    [0xd2c2a5, 0xe9dfc8, 0x884d48, 0xb29876],
  ],
  speedboat: [
    [0x296796, 0xe5e8df, 0x293f55, 0xbfae93],
    [0x2b7671, 0xe9dfb7, 0x365056, 0xc1ad8c],
    [0xc99645, 0xf3ebd5, 0x57535c, 0xc5ae8c],
  ],
  // Light aircraft use fuselage, wing and stripe colours.
  monoplane: [
    [0xc88c2c, 0xecdaba, 0x455562],
    [0x476f8b, 0xc7d6d4, 0xe0b364],
    [0x476c5b, 0xe2cfaa, 0x81483c],
  ],
  floatplane: [
    [0xe7ddc1, 0xe7e1d3, 0xac503a],
    [0xd5e4e5, 0xe7e8e3, 0x3a6683],
    [0xece2c6, 0xf2de9b, 0x577553],
  ],
  trainer: [
    [0xe9e2d1, 0xe7e3d7, 0xa6473f],
    [0xadc9d4, 0xe4e5dc, 0x31516a],
    [0xe7e4d5, 0xe5e0c8, 0x497366],
  ],
  // Carts use three bands of enamel or stained wood. The inspection trolley
  // has an exposed deck, seat and end rails in place of box sides.
  tub: [
    [0x626e59, 0x808974, 0x9da68c],
    [0x765552, 0x926f67, 0xb19387],
    [0x536d7f, 0x738b98, 0x9eafb6],
  ],
  timber: [
    [0x876c48, 0xa18459, 0x725537],
    [0xa1725d, 0xb98b70, 0x885841],
    [0x797361, 0x97917c, 0x60594b],
  ],
  inspection: [
    [0x7f6851, 0x9a5149, 0xcc6752],
    [0x8d795b, 0x417473, 0x63a59b],
    [0x766559, 0x4d6788, 0x7293b2],
  ],
};

export function savedPaint(type, value) {
  return Number.isInteger(value) && value > 0 && value <= (alternatives[type]?.length ?? 0)
    ? value
    : 0;
}

export function spawnPaint(type) {
  const choices = alternatives[type];
  return choices ? Math.floor(Math.random() * (choices.length + 1)) : 0;
}

// Build a selected model once. Every visible copy of that type and colourway
// shares the same local mesh; the model builder supplies its original palette.
export function vehicleModels(build) {
  const cache = new Map();
  return (type, paint = 0) => {
    if (!cache.has(type)) cache.set(type, []);
    const schemes = cache.get(type);
    const index = savedPaint(type, paint);
    return (schemes[index] ??= build(type, alternatives[type]?.[index - 1]));
  };
}
