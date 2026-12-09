// Orthographic specimen renderer. A depth buffer and a second view from the sun
// give the tiny block landscapes proper occlusion and directional shadows.
const SIDE = 38;
const SKY_LIGHT = [1.01, 1.035, 1.065];
const SUN = [-0.48, 0.85, 0.36];
const CAMERA = [0.57, 0.4, 0.72];
const sampleCache = new Map();

function hashSeed(value) {
  let h = 2166136261;
  for (const ch of String(value)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

function sampler(seed) {
  return (x, y, s = 0) => {
    let n =
      Math.imul(x + 2003, 73856093) ^
      Math.imul(y + 5003, 19349663) ^
      Math.imul(s + 31, 83492791) ^
      seed;
    n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
    n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
}

function gradientNoise(random, x, z, salt = 0) {
  const i = Math.floor(x),
    k = Math.floor(z);
  let u = x - i,
    v = z - k;
  u *= u * (3 - 2 * u);
  v *= v * (3 - 2 * v);
  const a = random(i, k, salt),
    b = random(i + 1, k, salt);
  const c = random(i, k + 1, salt),
    d = random(i + 1, k + 1, salt);
  return (a + u * (b - a)) * (1 - v) + (c + u * (d - c)) * v;
}

function tint(rgb, amount) {
  return rgb.map((c) => Math.min(255, Math.max(0, c * amount)));
}

function mix(rgb, target, weight) {
  return rgb.map((c, i) => c + (target[i] - c) * weight);
}

const STYLES = {
  highlands: {
    turf: [106, 162, 76],
    moss: [162, 177, 84],
    slope: [109, 141, 68],
    rock: [121, 133, 124],
    deep: [83, 99, 98],
    vein: [158, 157, 132],
    soil: [128, 103, 69],
    gravel: [163, 156, 115],
    water: [32, 149, 161],
    edge: [108, 212, 186],
    foliage: [42, 104, 77],
    tips: [113, 164, 89],
    trunk: [110, 82, 55],
  },
  alpine: {
    turf: [215, 230, 224],
    moss: [189, 211, 207],
    slope: [179, 199, 197],
    rock: [122, 140, 153],
    deep: [88, 106, 124],
    vein: [170, 183, 190],
    soil: [132, 131, 130],
    gravel: [163, 180, 184],
    water: [65, 164, 187],
    edge: [128, 203, 213],
    foliage: [65, 105, 111],
    tips: [183, 203, 197],
    trunk: [108, 92, 83],
  },
  mesa: {
    turf: [200, 135, 71],
    moss: [224, 156, 82],
    slope: [186, 107, 62],
    rock: [177, 99, 66],
    deep: [146, 84, 65],
    vein: [219, 144, 94],
    soil: [183, 113, 74],
    gravel: [222, 167, 107],
    water: [63, 152, 143],
    edge: [117, 179, 147],
    foliage: [86, 137, 95],
    tips: [128, 159, 108],
    trunk: [124, 93, 62],
  },
};

// A face uses an origin and two edge vectors. Axis-aligned shared faces can
// be culled when generating terrain, well before rasterization.
function makeScene(seed, kind) {
  const random = sampler(seed);
  const noise = (x, z, s) => gradientNoise(random, x, z, s);
  const pal = STYLES[kind];
  const faces = [];
  function horizontal(x, y, z, w, d, color) {
    faces.push([x, y, z, w, 0, 0, 0, 0, d, 0, 1, 0, color]);
  }
  function sideX(x, y, z, h, d, sign, color) {
    faces.push([x, y, z, 0, h, 0, 0, 0, d, sign, 0, 0, color]);
  }
  function sideZ(x, y, z, w, h, sign, color) {
    faces.push([x, y, z, w, 0, 0, 0, h, 0, 0, 0, sign, color]);
  }
  function box(x, y, z, w, h, d, color) {
    horizontal(x, y + h, z, w, d, color);
    sideX(x + w, y, z, h, d, 1, color);
    sideX(x, y, z, h, d, -1, color);
    sideZ(x, y, z + d, w, h, 1, color);
  }
  const terrain = [],
    river = [],
    bottoms = [],
    trees = [];
  const phase = random(4, 8) * Math.PI * 2;
  const riverX = (z) =>
    16.7 +
    5.7 * Math.sin((z - 3) * 0.115 + 0.35 * Math.sin(phase)) +
    2.7 * Math.cos(z * 0.184 + phase * 0.3);
  const waterY = (z) => (z < 9 ? 6.0 : z < 23 ? 4.0 : 2.0);
  const dist = (x, z) => Math.abs(x - riverX(z));
  const width = (z) =>
    3.1 +
    1.4 * (1 + Math.cos(z * 0.34 - 1.0)) +
    1.8 * Math.exp(-((z - 27) ** 2) / 48) +
    0.42 * Math.sin(phase + 0.17 * z);
  const id = (x, z) => x + z * SIDE;
  function raised(x, z, cx, cz, rx, rz, power) {
    const d = ((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2;
    return Math.max(0, 1 - d) ** power;
  }

  for (let z = 0; z < SIDE; z++)
    for (let x = 0; x < SIDE; x++) {
      const idx = id(x, z),
        channel = dist(x, z) - width(z);
      const n = noise(x * 0.19, z * 0.19, 13),
        detail = noise(x * 0.44, z * 0.44, 8);
      const edge = Math.min(SIDE - x - 1, x, SIDE - z - 1, z);
      const bank = Math.min(1, Math.max(0, (channel + 0.4) / 5));
      let relief =
        1.9 + 4.5 * raised(x, z, 7, 10, 12, 15, 0.76) + 4.8 * raised(x, z, 30, 9, 12, 17, 0.9);
      relief += 1.7 * raised(x, z, 30, 30, 12, 12, 0.78) + 3.0 * (n - 0.33) + 1.4 * (detail - 0.36);
      if (kind === 'alpine') relief = 1.25 * relief + 5.8 * raised(x, z, 28, 8, 8, 12, 1.28);
      if (kind === 'mesa')
        relief = 1 + Math.round(relief / 2.65) * 2.7 + 6 * raised(x, z, 5, 14, 5, 5, 0.22);
      terrain[idx] = channel <= 0 ? waterY(z) : Math.floor(waterY(z) + relief * bank + 0.3);
      river[idx] = channel <= 0;
      bottoms[idx] =
        -1.0 - Math.floor(2.15 * noise(x * 0.25, z * 0.25, 91) + 1.7 * noise(x * 0.1, z * 0.1, 64));
      if (edge === 0 && random(x, z, 88) < 0.11) bottoms[idx]--;
    }
  const height = (x, z) => (x < 0 || z < 0 || x >= SIDE || z >= SIDE ? -99 : terrain[id(x, z)]);
  function sideColor(x, y, z, top) {
    const strat = noise(x * 0.17, z * 0.17, 42) * 1.9 + Math.sin((x + z) * 0.19) * 0.48;
    let color;
    if (kind === 'mesa') {
      const bands = [pal.deep, pal.rock, pal.rock, pal.vein, pal.soil, pal.deep, pal.rock];
      color = bands[((Math.floor(y + strat) % 7) + 7) % 7];
    } else if (y >= top - 1 && !river[id(x, z)]) color = pal.soil;
    else if (y > top - 3 && noise(x * 0.17, z * 0.17, 108) > 0.43) color = pal.soil;
    else if ((Math.round(y + strat) + 42) % 8 === 0 && noise(x * 0.13, z * 0.13, 17) > 0.27)
      color = pal.vein;
    else color = y + strat > 2 ? pal.rock : pal.deep;
    return tint(
      color,
      0.89 + 0.18 * random(x + y * 31, z, 4) + 0.09 * noise(x * 0.37, (y + z) * 0.22, 22),
    );
  }
  for (let z = 0; z < SIDE; z++)
    for (let x = 0; x < SIDE; x++) {
      const idx = id(x, z),
        y = terrain[idx],
        wet = river[idx],
        channel = dist(x, z) - width(z);
      const exposed =
        kind === 'alpine' && y > 12 && (random(x, z, 63) < 0.45 || height(x + 1, z) < y - 1);
      let color = mix(pal.turf, pal.moss, noise(x * 0.16, z * 0.16, 28) ** 1.4);
      const brokenRock =
        kind === 'highlands' &&
        channel > 1.6 &&
        channel < 7 &&
        noise(x * 0.16, z * 0.16, 102) > 0.49 &&
        (height(x + 1, z) < y || height(x, z + 1) < y);
      if (exposed || brokenRock)
        color = mix(pal.rock, pal.moss, kind === 'highlands' ? 0.23 : 0.04);
      if (channel < 1.85 && !wet) color = pal.gravel;
      if (wet) {
        const depthTint = tint(pal.water, 0.9 + 0.14 * noise(x * 0.22, z * 0.19, 54));
        color = mix(depthTint, pal.edge, Math.max(0, 1 + channel / 3.15) * 0.86);
      }
      color = tint(color, 0.95 + random(x, z, 14) * 0.09 + 0.04 * noise(x * 0.28, z * 0.28, 2));
      horizontal(x, y, z, 1, 1, color);
      // Tiny patches of aggregate keep broad surfaces textured at any scale.
      const speck = random(x, z, 18);
      if (wet && speck > 0.7) {
        const px = random(x, z, 9) * 0.35,
          pz = random(x, z, 5) * 0.65;
        horizontal(
          x + px,
          y + 0.014,
          z + pz,
          0.35 + speck * 0.2,
          0.09 + speck * 0.06,
          mix(color, pal.edge, 0.75),
        );
      } else if (!wet && speck > 0.63) {
        horizontal(
          x + 0.11 + random(x, z, 9) * 0.39,
          y + 0.012,
          z + 0.17 + random(x, z, 5) * 0.33,
          0.23,
          0.21,
          tint(color, 0.87),
        );
      }
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
      ]) {
        const other = height(x + dx, z + dz);
        const minY = Math.max(bottoms[idx], other);
        for (let k = minY; k < y; k++) {
          const waterfall = wet && dz === 1 && (z === SIDE - 1 || river[id(x, z + 1)]) && other < y;
          let col =
            brokenRock && k > y - 4
              ? tint(pal.rock, 0.96 + 0.1 * random(x + k, z, 17))
              : sideColor(x, k, z, y);
          if (waterfall) {
            col = mix(
              pal.water,
              [185, 228, 204],
              0.21 + 0.4 * random(x, 8, 94) + 0.13 * noise(x * 0.65, k * 0.21, 4),
            );
          }
          if (dx) sideX(x + (dx > 0 ? 1 : 0), k, z, 1, 1, dx, col);
          else sideZ(x, k, z + 1, 1, 1, 1, col);
          if (!wet && !exposed && !brokenRock && k === y - 1) {
            const lip = tint(kind === 'mesa' ? color : pal.slope, 0.98 + random(x, z, 6) * 0.07);
            if (dx) sideX(x + (dx > 0 ? 1.002 : -0.002), y - 0.27, z, 0.27, 1, dx, lip);
            else sideZ(x, y - 0.27, z + 1.002, 1, 0.27, 1, lip);
          }
          if (waterfall && random(x, k, 79) > 0.38) {
            sideZ(
              x + 0.13 + random(x, k, 81) * 0.37,
              k + 0.08,
              z + 1.007,
              0.13,
              0.59,
              1,
              mix(col, [206, 239, 218], 0.48),
            );
          }
        }
      }
      if (wet && z === SIDE - 1) {
        const lip = 0.16 + 0.22 * random(x, 7, 261);
        const sheet = tint(mix(pal.water, [169, 228, 212], 0.46), 0.96 + 0.14 * random(x, 1, 12));
        horizontal(x, y, z + 1, 1, lip, mix(color, pal.edge, 0.35));
        const floor = bottoms[idx] + 0.15 + random(x, 43) * 0.85;
        sideZ(x, floor, z + 1 + lip, 1, y - floor, 1, sheet);
        sideZ(x + 0.13, y - 0.79, z + 1 + lip + 0.004, 0.29, 0.74, 1, tint(sheet, 1.15));
        sideZ(x + 0.5, y - 0.26, z + 1 + lip + 0.005, 0.3, 0.21, 1, tint(sheet, 1.14));
        const strand = 0.11 + 0.15 * random(x, 4),
          length = 0.43 + 0.84 * random(x, 31);
        box(
          x + 0.2,
          floor - length,
          z + 1 + lip - 0.02,
          strand,
          length + 0.47,
          0.12,
          tint(sheet, 1.2),
        );
        if (random(x, 17) > 0.45)
          box(x + 0.21, floor - length - 0.51, z + 1 + lip, 0.1, 0.21, 0.1, tint(sheet, 1.24));
        sideZ(x + 0.46, floor + 0.32, z + 1 + lip + 0.003, 0.12, 0.95, 1, tint(sheet, 1.13));
      }
      if (wet && z > 0 && height(x, z - 1) > y && river[id(x, z - 1)]) {
        horizontal(x + 0.01, y + 0.025, z + 0.03, 0.94, 0.28, mix(pal.edge, [223, 236, 208], 0.6));
      }
    }
  function fir(x, y, z, size, salt) {
    const treeColor = mix(pal.foliage, pal.tips, 0.05 + 0.29 * random(salt, 2, 8));
    const twig = (cx, cy, cz, rx, h, rz, c) =>
      box(
        x + (cx - rx) * size,
        y + cy * size,
        z + (cz - rz) * size,
        2 * rx * size,
        h * size,
        2 * rz * size,
        c,
      );
    twig(0, 0, 0, 0.26, 4.7, 0.26, tint(pal.trunk, 0.9));
    // Overlapping whorls form a pine silhouette with visible branch tips.
    for (let k = 0; k < 4; k++) {
      const r = [1.72, 1.33, 0.93, 0.5][k];
      const base = [1.42, 2.68, 3.84, 4.92][k];
      const c = mix(tint(treeColor, 0.88 + 0.065 * k), pal.tips, 0.05 + k * 0.035);
      twig(0, base, 0, r * 0.8, 0.86, r * 0.83, c);
      twig(-0.05, base + 0.12, 0.06, r * 0.52, 1.1, r, c);
      twig(0.06, base + 0.06, -0.04, r, 0.88, r * 0.43, c);
      twig(-0.04, base + 0.8, 0.01, r * 0.69, 0.47, r * 0.64, tint(c, 1.06));
      if (k < 3) {
        const ex = random(salt, k, 31) > 0.5 ? -0.3 : 0.3;
        twig(ex * r, base + 0.06, 0.7 * r, r * 0.28, 0.42, r * 0.43, tint(c, 1.1));
        twig(0.72 * r, base - 0.07, ex * r, r * 0.38, 0.43, r * 0.26, tint(c, 1.04));
      }
      if (kind === 'alpine' || (k === 3 && random(salt, k, 58) > 0.5)) {
        const snow = kind === 'alpine' ? pal.turf : tint(c, 1.09);
        twig(-0.05, base + 1.23, 0.01, r * 0.51, 0.095, r * 0.47, snow);
      }
    }
    twig(-0.02, 5.9, 0, 0.21, 0.66, 0.2, tint(treeColor, 1.11));
  }
  function broadleaf(x, y, z, size, salt) {
    const trunk = mix(pal.trunk, [182, 169, 128], random(salt, 7, 25) * 0.74);
    box(x - 0.23 * size, y, z - 0.23 * size, 0.46 * size, 3.1 * size, 0.46 * size, trunk);
    const fmt = mix([99, 148, 66], [164, 177, 79], random(salt, 2, 5));
    const branches = [
      [-0.1, 2.23, -0.08, 1.0, 1.49],
      [-0.84, 2.56, -0.12, 0.73, 0.99],
      [0.62, 2.54, 0.63, 0.68, 1.09],
      [0.17, 3.31, -0.35, 0.9, 1.04],
      [-0.38, 3.88, -0.08, 0.55, 0.63],
      [0.27, 2.8, -0.89, 0.5, 0.85],
    ];
    for (const [px, py, pz, r, h] of branches) {
      const c = tint(fmt, 0.91 + 0.025 * py + 0.09 * random(Math.round(px * 100), salt, 14));
      box(
        x + (px - r) * size,
        y + py * size,
        z + (pz - r) * size,
        2 * r * size,
        h * size,
        2 * r * size,
        c,
      );
      if (random(Math.round(px * 100), salt, 45) > 0.4) {
        box(
          x + (px - r * 0.65) * size,
          y + (py + h) * size,
          z + (pz - r * 0.65) * size,
          r * 0.68 * size,
          0.11 * size,
          r * 0.94 * size,
          tint(c, 1.06),
        );
      }
    }
  }
  function cactus(x, y, z, size, salt) {
    const c = tint(pal.foliage, 0.88 + 0.22 * random(salt, 3));
    box(x - 0.31 * size, y, z - 0.31 * size, 0.62 * size, 2.85 * size, 0.62 * size, c);
    box(
      x - 0.83 * size,
      y + 1.13 * size,
      z - 0.22 * size,
      0.54 * size,
      0.37 * size,
      0.43 * size,
      c,
    );
    box(
      x - 0.89 * size,
      y + 1.14 * size,
      z - 0.22 * size,
      0.35 * size,
      0.95 * size,
      0.43 * size,
      c,
    );
    if (random(salt, 1) > 0.4) {
      box(
        x + 0.24 * size,
        y + 1.48 * size,
        z - 0.17 * size,
        0.54 * size,
        0.32 * size,
        0.34 * size,
        c,
      );
      box(
        x + 0.54 * size,
        y + 1.5 * size,
        z - 0.17 * size,
        0.3 * size,
        0.73 * size,
        0.34 * size,
        c,
      );
    }
  }
  for (let trial = 0; trial < 580; trial++) {
    const x = Math.floor(1 + random(trial, 3, 51) * (SIDE - 2));
    const z = Math.floor(1 + random(trial, 4, 51) * (SIDE - 2));
    const y = height(x, z),
      central = dist(x, z);
    if (
      central < width(z) + 2.5 ||
      (kind === 'alpine' && y > 16) ||
      trees.some((t) => (x - t.x) ** 2 + (z - t.z) ** 2 < t.clearance)
    )
      continue;
    const density = noise(x * 0.13, z * 0.13, 65);
    if (density < 0.35 || (x + z > SIDE * 1.48 && random(trial, 7) < 0.68)) continue;
    const size = 0.57 + 0.67 * random(x, z, 95) + 0.33 * Math.max(0, density - 0.35);
    trees.push({ x, z, clearance: (2.8 + size * 0.65) ** 2 });
    if (kind === 'mesa') cactus(x + 0.5, y, z + 0.5, size * 1.05, trial);
    else if (kind === 'highlands' && density < 0.65 && random(x, z, 6) > 0.43)
      broadleaf(x + 0.5, y, z + 0.5, size * 0.91, trial);
    else fir(x + 0.5, y, z + 0.5, size, trial);
  }
  for (let z = 0; z < SIDE; z++)
    for (let x = 0; x < SIDE; x++) {
      const y = height(x, z),
        channel = dist(x, z) - width(z),
        r = random(x, z, 317),
        idx = id(x, z);
      if (river[idx]) {
        if (channel < -0.65 || r < 0.86) continue;
      } else if (r < 0.73) continue;
      const px = x + 0.22 + 0.53 * random(x, z, 84),
        pz = z + 0.22 + 0.53 * random(x, z, 85);
      if (channel < 1.4 || r > 0.956) {
        const s = 0.21 + 0.59 * random(x, z, 46),
          c = tint(pal.rock, 0.92 + 0.18 * random(x, z, 47));
        box(px - s * 0.6, y, pz - s * 0.48, s * 1.2, s * 0.47, s * 0.96, c);
        box(
          px - s * 0.43,
          y + s * 0.43,
          pz - s * 0.27,
          s * 0.72,
          0.2 * s,
          s * 0.58,
          tint(c, 1.035),
        );
      } else if (kind !== 'alpine') {
        const flower = kind === 'highlands' && r > 0.934;
        const c =
          kind === 'mesa' ? [147, 137, 70] : mix([94, 126, 52], [173, 181, 79], random(x, z, 49));
        box(px - 0.08, y, pz - 0.05, 0.13, 0.35, 0.1, c);
        box(px + 0.07, y, pz - 0.02, 0.13, 0.22, 0.13, tint(c, 1.1));
        if (flower)
          box(
            px - 0.13,
            y + 0.31,
            pz - 0.09,
            0.22,
            0.13,
            0.18,
            random(x, z, 16) < 0.68 ? [240, 205, 109] : [222, 179, 137],
          );
      }
    }
  // Glacial erratics and sunlit stones set the scale of clearings and riverbanks.
  for (let t = 0; t < 18; t++) {
    const x = 2 + Math.floor(random(t, 1, 211) * (SIDE - 4)),
      z = 2 + Math.floor(random(t, 2, 211) * (SIDE - 4));
    const y = height(x, z),
      channel = dist(x, z) - width(z);
    if (channel < -1.3 || trees.some((a) => (x - a.x) ** 2 + (z - a.z) ** 2 < 4.7)) continue;
    const r = 0.6 + 0.69 * random(t, 3, 211),
      c = tint(pal.rock, 1.04 + 0.11 * random(t, 4, 211));
    box(x + 0.48 - r, y, z + 0.52 - r * 0.68, 2 * r, 0.79 * r, 1.36 * r, c);
    box(
      x + 0.48 - r * 0.71,
      y + 0.78 * r,
      z + 0.53 - r * 0.58,
      1.48 * r,
      0.32 * r,
      1.11 * r,
      tint(c, 1.065),
    );
    box(x + 0.68 + r * 0.44, y, z + 0.4 - r * 0.61, 0.88 * r, 0.4 * r, 1.0 * r, tint(c, 0.94));
    if (kind === 'alpine')
      box(
        x + 0.51 - r * 0.62,
        y + 1.1 * r,
        z + 0.52 - r * 0.52,
        1.25 * r,
        0.08,
        0.88 * r,
        pal.turf,
      );
  }
  if (kind === 'highlands') {
    for (let t = 0; t < 20; t++) {
      const x = 2 + Math.floor(random(t, 1, 338) * (SIDE - 4)),
        z = 2 + Math.floor(random(t, 2, 338) * (SIDE - 4));
      if (dist(x, z) < width(z) + 1.6 || trees.some((a) => (x - a.x) ** 2 + (z - a.z) ** 2 < 2.6))
        continue;
      const c = random(t, 4, 338) > 0.57 ? [235, 159, 82] : [223, 190, 97];
      for (let i = 0; i < 5; i++) {
        const px = x + random(t, i, 436) * 1.6,
          pz = z + random(t, i, 634) * 1.4;
        const y = height(Math.floor(px), Math.floor(pz)),
          h = 0.4 + 0.27 * random(t, i, 439);
        box(px - 0.045, y, pz - 0.045, 0.09, h, 0.09, [104, 142, 68]);
        box(px - 0.13, y + h - 0.05, pz - 0.13, 0.26, 0.17, 0.26, c);
      }
    }
  }
  return faces;
}

function view(direction) {
  const len = Math.hypot(...direction),
    [x, y, z] = direction.map((c) => c / len);
  const h = Math.hypot(x, z);
  return [
    [z / h, 0, -x / h],
    [(y * x) / h, -h, (y * z) / h],
    [x, y, z],
  ];
}

function limits(faces, basis) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  const [ux, vy] = basis;
  for (const f of faces) {
    const bx = f[0] * ux[0] + f[1] * ux[1] + f[2] * ux[2],
      by = f[0] * vy[0] + f[1] * vy[1] + f[2] * vy[2];
    const dx = f[3] * ux[0] + f[4] * ux[1] + f[5] * ux[2],
      dy = f[3] * vy[0] + f[4] * vy[1] + f[5] * vy[2];
    const ex = f[6] * ux[0] + f[7] * ux[1] + f[8] * ux[2],
      ey = f[6] * vy[0] + f[7] * vy[1] + f[8] * vy[2];
    x0 = Math.min(x0, bx + Math.min(0, dx) + Math.min(0, ex));
    x1 = Math.max(x1, bx + Math.max(0, dx) + Math.max(0, ex));
    y0 = Math.min(y0, by + Math.min(0, dy) + Math.min(0, ey));
    y1 = Math.max(y1, by + Math.max(0, dy) + Math.max(0, ey));
  }
  return [x0, y0, x1, y1];
}

function project(basis, x, y, z) {
  return basis.map((a) => a[0] * x + a[1] * y + a[2] * z);
}

function raster(faces, basis, width, height, opts = {}) {
  const [loX, loY, hiX, hiY] = limits(faces, basis);
  const scale = Math.min((width - 4) / (hiX - loX), (height - 4) / (hiY - loY));
  const ox = (width - (hiX + loX) * scale) * 0.5,
    oy = (height - (hiY + loY) * scale) * 0.5;
  const zbuf = new Float32Array(width * height).fill(-Infinity);
  const data = opts.image?.data,
    shadow = opts.shadow;
  for (const f of faces) {
    const normal = [f[9], f[10], f[11]];
    const facing = normal[0] * basis[2][0] + normal[1] * basis[2][1] + normal[2] * basis[2][2];
    if (facing <= 0) continue;
    const [px, py, pd] = project(basis, f[0], f[1], f[2]);
    const [ex, ey, ed] = project(basis, f[3], f[4], f[5]);
    const [fx, fy, fd] = project(basis, f[6], f[7], f[8]);
    const x = px * scale + ox,
      y = py * scale + oy,
      ax = ex * scale,
      ay = ey * scale,
      bx = fx * scale,
      by = fy * scale;
    const det = ax * by - ay * bx;
    if (Math.abs(det) < 1e-9) continue;
    const i0 = Math.max(0, Math.ceil(x + Math.min(0, ax) + Math.min(0, bx) - 0.5001));
    const i1 = Math.min(width - 1, Math.floor(x + Math.max(0, ax) + Math.max(0, bx) - 0.4999));
    const j0 = Math.max(0, Math.ceil(y + Math.min(0, ay) + Math.min(0, by) - 0.5001));
    const j1 = Math.min(height - 1, Math.floor(y + Math.max(0, ay) + Math.max(0, by) - 0.4999));
    const ux = by / det,
      uy = -bx / det,
      vx = -ay / det,
      vy = ax / det;
    const lit = Math.max(0, normal[0] * SUN[0] + normal[1] * SUN[1] + normal[2] * SUN[2]);
    let sp, sa, sb, col, shaded;
    if (data) {
      sp = project(shadow.basis, f[0], f[1], f[2]);
      sa = project(shadow.basis, f[3], f[4], f[5]);
      sb = project(shadow.basis, f[6], f[7], f[8]);
      // A blue-green ambient light keeps shaded rock and boughs legible.
      const ambient = normal[1] ? 0.81 : normal[0] ? 0.62 : 0.73;
      col = f[12].map((c, k) =>
        Math.min(255, c * (ambient * SKY_LIGHT[k] + lit * [0.36, 0.31, 0.227][k])),
      );
      shaded = f[12].map((c, k) => c * (ambient * SKY_LIGHT[k] - [0.075, 0.052, 0.025][k]));
    }
    for (let j = j0; j <= j1; j++) {
      const row = j * width;
      const rowX = i0 + 0.5 - x,
        rowY = j + 0.5 - y;
      let u = rowX * ux + rowY * uy,
        v = rowX * vx + rowY * vy;
      for (let i = i0; i <= i1; i++, u += ux, v += vx) {
        if (u < -0.00005 || v < -0.00005 || u > 1.00005 || v > 1.00005) continue;
        const ptr = row + i,
          depth = pd + u * ed + v * fd;
        if (depth < zbuf[ptr] - 0.00001) continue;
        zbuf[ptr] = depth;
        if (!data) continue;
        let rgb = col;
        if (lit > 0) {
          const sx = Math.floor(shadow.ox + shadow.scale * (sp[0] + u * sa[0] + v * sb[0]));
          const sy = Math.floor(shadow.oy + shadow.scale * (sp[1] + u * sa[1] + v * sb[1]));
          if (
            shadow.zbuf[sy * shadow.width + sx] >
            sp[2] + u * sa[2] + v * sb[2] + (normal[1] ? 0.15 : 0.32)
          )
            rgb = shaded;
        }
        const b = ptr * 4;
        data[b] = rgb[0];
        data[b + 1] = rgb[1];
        data[b + 2] = rgb[2];
        data[b + 3] = 255;
      }
    }
  }
  return { zbuf, scale, ox, oy, width, basis };
}

function specimen(seed, kind, density) {
  const key = [seed, kind, density].join('/');
  if (sampleCache.has(key)) return sampleCache.get(key);
  const faces = makeScene(seed, kind),
    basis = view(CAMERA),
    bounds = limits(faces, basis);
  const aspect = (bounds[2] - bounds[0]) / (bounds[3] - bounds[1]);
  const surface = document.createElement('canvas');
  surface.width = density;
  surface.height = Math.ceil(density / aspect);
  const ctx = surface.getContext('2d'),
    pixels = ctx.createImageData(surface.width, surface.height);
  const shadow = raster(faces, view(SUN), 480, 480);
  raster(faces, basis, surface.width, surface.height, { image: pixels, shadow });
  ctx.putImageData(pixels, 0, 0);
  sampleCache.set(key, surface);
  if (sampleCache.size > 9) sampleCache.delete(sampleCache.keys().next().value);
  return surface;
}

export function renderDiorama(
  canvas,
  { seed = 'Alder Reach', biome = 'highlands', variant = '' } = {},
) {
  const style = String(biome) + ' ' + String(variant);
  const kind = /mesa|desert|arid|canyon|badland/i.test(style)
    ? 'mesa'
    : /snow|glaci|alpine|frost|tundra/i.test(style)
      ? 'alpine'
      : 'highlands';
  const bounds = canvas.getBoundingClientRect();
  const w = Math.round(bounds.width || canvas.width),
    h = Math.round(bounds.height || canvas.height);
  if (!w || !h) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  const density = w < 180 ? 180 : 850;
  const artwork = specimen(hashSeed(seed), kind, density);
  const widthFactor = 1.19;
  const scale = Math.min((w * 0.96) / (artwork.width * widthFactor), (h * 0.945) / artwork.height);
  const sw = artwork.width * scale * widthFactor,
    sh = artwork.height * scale;
  const left = (w - sw) * 0.5,
    top = (h - sh) * 0.44;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.save();
  ctx.translate(w * 0.51, top + sh * 0.82);
  ctx.scale(sw * 0.48, sh * 0.17);
  const shade = ctx.createRadialGradient(0, 0, 0.08, 0, 0, 1);
  shade.addColorStop(0, 'rgba(0,0,0,0.45)');
  shade.addColorStop(0.66, 'rgba(0,0,0,0.19)');
  shade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
  ctx.drawImage(artwork, left, top, sw, sh);
}
