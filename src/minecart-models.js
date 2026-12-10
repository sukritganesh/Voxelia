import { vehicleModels } from './vehicle-paint.js';
import { aircraftAxes, meshBox, worldPoint } from './aircraft-models.js';

function wagon(type, scheme) {
  const parts = [];
  function box(x, y, z, w, h, d, color) {
    parts.push({
      center: [x, y, z],
      half: [w / 2, h / 2, d / 2],
      rgb: [16, 8, 0].map((shift) => ((color >> shift) & 255) / 255),
    });
  }
  const iron = 0x39454a,
    rim = 0xb4bfbf,
    wood = 0x986b44;
  box(0, 0.24, 0, 0.66, 0.13, 0.9, iron);
  for (const z of [-0.29, 0.29]) {
    box(0, 0.18, z, 0.66, 0.057, 0.057, 0x66777b);
    for (const x of [-0.265, 0.265]) {
      // Three stepped sections form flanged steel wheels on the track gauge.
      box(x, 0.176, z, 0.095, 0.154, 0.094, iron);
      box(x, 0.176, z, 0.095, 0.094, 0.154, iron);
      box(x * 1.13, 0.176, z, 0.025, 0.055, 0.055, rim);
    }
  }
  const floor = type === 'inspection' ? (scheme?.[0] ?? wood) : type === 'tub' ? 0x61727a : wood;
  box(0, 0.33, 0, 0.83, 0.08, 0.98, floor);
  if (type === 'inspection') {
    box(0, 0.48, 0.06, 0.49, 0.2, 0.31, 0x67573f);
    box(0, 0.59, 0.06, 0.56, 0.075, 0.34, scheme?.[1] ?? 0xe7b14e);
    for (const z of [-0.43, 0.43]) {
      for (const x of [-0.34, 0.34]) box(x, 0.53, z, 0.04, 0.39, 0.04, rim);
      box(0, 0.72, z, 0.72, 0.045, 0.046, scheme?.[2] ?? 0xe7b14e);
    }
  } else {
    const steel = type === 'tub';
    const bands = scheme ?? (steel ? [0x73858a, 0x87979a, 0xa8b8b8] : [0xb08354, 0xc09663, wood]);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const color = bands[i];
        box(side * (0.37 + i * 0.012), 0.43 + i * 0.127, 0, 0.055, 0.12, 0.96, color);
        box(0, 0.43 + i * 0.127, side * (0.45 + i * 0.012), 0.72, 0.12, 0.058, color);
      }
      for (const z of [-0.32, 0.32]) box(side * 0.412, 0.55, z, 0.025, 0.38, 0.055, iron);
      box(side * 0.39, 0.755, 0, 0.08, 0.045, 1.02, steel ? rim : iron);
    }
    box(0, 0.51, 0.07, 0.69, 0.085, 0.32, wood);
  }
  return parts;
}
const cartModel = vehicleModels(wagon);

export function drawMinecart(mesh, cart, eye, sun) {
  const axes = aircraftAxes(cart);
  for (const part of cartModel(cart.type, cart.paint))
    meshBox(mesh, eye, sun, worldPoint(cart, axes, part.center), axes, part.half, part.rgb);
}
