import { aircraftAxes, meshBox, worldPoint } from './aircraft-models.js';
import { vehicleModels } from './vehicle-paint.js';
import { CAR_TYPES } from './car-types.js';

const rgb = (n) => [16, 8, 0].map((s) => ((n >>> s) & 255) / 255);
const rubber = rgb(0x323838),
  trim = rgb(0x485051),
  chrome = rgb(0xafbaba);
const glass = rgb(0x60808a),
  inside = rgb(0x4f5755);
const headlamp = rgb(0xe7dfba),
  tail = rgb(0xa44838);

function body(type, t, paintHex) {
  const parts = [],
    paint = rgb(paintHex);
  const box = (x, y, z, w, h, l, color, exteriorWindow = false) =>
    parts.push({ local: [x, y, z], half: [w / 2, h / 2, l / 2], color, exteriorWindow });
  const w = t.width,
    l = t.length,
    h = t.height,
    f = -l / 2,
    r = l / 2;
  const pickup = type === 'pickup',
    van = type === 'van',
    bus = type === 'shuttle';
  const tall = bus || van,
    belt = tall ? h * 0.48 : h * 0.62;
  const bottom = tall || pickup || type === 'suv' ? 0.38 : 0.28;
  const [driverX, eyeY, driverZ] = driverOffset(type);
  const windshield = driverZ - 0.74;
  const rear = pickup ? l * 0.06 : type === 'sedan' ? l * 0.28 : r - 0.17;
  const cabWidth = w - 0.16,
    roofFront = windshield + 0.15;
  box(0, bottom, 0, w - 0.32, 0.16, l - 0.3, trim);
  const floor = Math.min(bottom + 0.17, belt - 0.16);
  box(0, (bottom + floor) / 2, 0, w, floor - bottom, l - 0.14, trim);
  // The driver sits inside a hollow cabin between full-height doors and sills.
  for (const side of [-1, 1])
    box(side * (w / 2 - 0.045), (bottom + belt) / 2, 0, 0.09, belt - bottom, l - 0.14, paint);
  const lower = (start, end) => {
    if (end > start)
      box(0, (floor + belt) / 2, (start + end) / 2, w, belt - floor, end - start, paint);
  };
  lower(f + 0.07, windshield);
  lower(rear - 0.09, r - 0.07);
  box(0, bottom + 0.035, 0, w + 0.025, 0.08, l - 0.3, trim);
  // The rear tub stays open. A separate bed liner, tailgate and bed rails catch the light.
  if (pickup) {
    const bed = r - rear - 0.1;
    box(0, belt + 0.015, rear + bed / 2, w - 0.16, 0.045, bed, trim);
    for (const s of [-1, 1])
      box(s * (w / 2 - 0.065), belt + 0.12, rear + bed / 2, 0.13, 0.24, bed, paint);
    box(0, belt + 0.11, r - 0.11, w - 0.06, 0.22, 0.11, paint);
  }
  box(0, belt + 0.018, (f + windshield) / 2, w - 0.15, 0.07, windshield - f, paint);
  box(0, h - 0.055, (roofFront + rear) / 2, cabWidth, 0.11, rear - roofFront, paint);
  const mid = (belt + h - 0.11) / 2,
    win = h - 0.11 - belt;
  box(0, mid, windshield, cabWidth - 0.14, win, 0.055, glass, true);
  for (const s of [-1, 1]) {
    const side = s * (cabWidth / 2 - 0.045);
    for (const zz of [windshield + 0.04, rear - 0.04]) box(side, mid, zz, 0.09, win, 0.1, paint);
    // Slender stepped A pillars keep the windscreen open in the driver camera.
    box(side, h - 0.16, windshield + 0.1, 0.085, 0.23, 0.15, paint);
    if (van) {
      box(side, mid, (rear + 0.05) / 2, 0.11, win, rear - 0.05, paint);
      box(side, mid, (windshield + 0.05) / 2, 0.05, win * 0.86, 0.05 - windshield, glass, true);
    } else {
      box(
        side,
        mid,
        (windshield + rear) / 2,
        0.05,
        win - 0.1,
        rear - windshield - 0.09,
        glass,
        true,
      );
      const panes = bus ? 6 : pickup || type === 'hatchback' || type === 'sedan' ? 2 : 3;
      for (let i = 1; i < panes; i++) {
        const zz = windshield + ((rear - windshield) * i) / panes;
        box(side, mid, zz, 0.085, win, 0.09, trim);
        if (!bus) box(s * (w / 2 + 0.008), belt - 0.14, zz - 0.12, 0.035, 0.045, 0.15, chrome);
      }
    }
    box(s * (w / 2 + 0.085), belt + 0.12, windshield + 0.1, 0.18, 0.12, 0.18, trim);
    box(s * w * 0.32, belt - 0.095, f + 0.02, w * 0.22, 0.15, 0.1, headlamp);
    box(s * w * 0.38, belt - 0.12, r - 0.05, 0.16, 0.21, 0.08, tail);
  }
  box(0, mid, rear - 0.045, cabWidth - 0.18, win * 0.88, 0.06, glass, true);
  box(0, belt * 0.76, f + 0.015, w * 0.4, 0.2, 0.07, trim);
  for (const z of [f + 0.07, r - 0.07]) box(0, bottom + 0.04, z, w - 0.06, 0.14, 0.16, chrome);
  box(0, bottom + 0.13, r - 0.045, 0.35, 0.13, 0.05, headlamp);
  const dash = Math.max(belt + 0.02, eyeY - 0.32);
  box(0, dash, windshield + 0.04, cabWidth - 0.16, 0.14, 0.3, inside);
  box(driverX, dash + 0.085, windshield + 0.15, 0.4, 0.12, 0.08, trim);
  for (const dx of [-0.1, 0.1]) {
    box(driverX + dx, dash + 0.087, windshield + 0.195, 0.12, 0.07, 0.014, rubber);
    box(driverX + dx + 0.022, dash + 0.09, windshield + 0.205, 0.012, 0.044, 0.012, headlamp);
  }
  const wheelY = eyeY - 0.26,
    wheelZ = driverZ - 0.43;
  // The square-edged rim and two spokes read clearly at voxel scale.
  for (const side of [-1, 1]) {
    box(driverX, wheelY + side * 0.124, wheelZ, 0.23, 0.036, 0.045, rubber);
    box(driverX + side * 0.127, wheelY, wheelZ, 0.036, 0.23, 0.045, rubber);
  }
  box(driverX, wheelY, wheelZ, 0.23, 0.025, 0.04, chrome);
  box(driverX, wheelY - 0.035, wheelZ + 0.016, 0.082, 0.078, 0.036, trim);
  for (const x of [-w * 0.22, w * 0.22]) {
    box(x, belt - 0.13, driverOffset(type)[2] + 0.18, 0.44, 0.47, 0.14, inside);
  }
  if (type === 'wagon' || type === 'suv')
    for (const s of [-1, 1]) box(s * w * 0.31, h + 0.043, 0.18, 0.055, 0.08, l * 0.43, chrome);
  if (bus) {
    box(0, h + 0.09, 0.55, w * 0.59, 0.19, l * 0.27, chrome);
    for (const s of [-1, 1])
      box(s * (w / 2 + 0.006), belt - 0.19, 0.08, 0.02, 0.1, l * 0.88, headlamp);
  }
  return parts;
}

export function driverOffset(type) {
  const t = CAR_TYPES[type];
  const cabFront = type === 'shuttle' ? -0.35 : type === 'van' ? -0.27 : -0.1;
  return [-t.width * 0.22, Math.min(t.height - 0.3, t.height * 0.68 + 0.2), t.length * cabFront];
}

const model = vehicleModels((type, paint) => {
  const spec = CAR_TYPES[type];
  return body(type, spec, paint ?? parseInt(spec.color.slice(1), 16));
});
function wheelFrame(axes, angle) {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const [x, y, z] = axes;
  return [x, y.map((v, i) => v * c + z[i] * s), z.map((v, i) => v * c - y[i] * s)];
}
export function drawCar(mesh, car, eye, sun, driverView) {
  const t = CAR_TYPES[car.type];
  if (Math.hypot(car.x - eye[0], car.y - eye[1], car.z - eye[2]) > 135) return;
  const axes = aircraftAxes(car);
  for (const p of model(car.type, car.paint)) {
    if (driverView && p.exteriorWindow) continue;
    meshBox(mesh, eye, sun, worldPoint(car, axes, p.local), axes, p.half, p.color);
  }
  const radius = t.height < 1.6 ? 0.3 : car.type === 'shuttle' ? 0.44 : 0.36;
  for (const z of [-t.wheelbase / 2, t.wheelbase / 2]) {
    const yaw = car.yaw + (z < 0 ? car.steer || 0 : 0),
      spin = car.wheelAngle || 0;
    const wheelAxes = aircraftAxes({ yaw, pitch: car.pitch, bank: car.bank });
    const hubFrame = wheelFrame(wheelAxes, spin);
    const rimFrame = wheelFrame(wheelAxes, spin + Math.PI / 4);
    for (const s of [-1, 1]) {
      const x = s * (t.width / 2 - 0.05);
      const center = worldPoint(car, axes, [x, radius, z]);
      for (const frame of [hubFrame, rimFrame])
        meshBox(mesh, eye, sun, center, frame, [0.11, radius * 0.92, radius * 0.64], rubber);
      const hub = worldPoint(car, axes, [x + s * 0.115, radius, z]);
      meshBox(mesh, eye, sun, hub, hubFrame, [0.018, radius * 0.48, radius * 0.48], chrome);
    }
  }
}
