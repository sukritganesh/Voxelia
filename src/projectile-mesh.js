import { aircraftAxes, meshBox, worldPoint } from './aircraft-models.js';

const olive = [0.33, 0.42, 0.24],
  brass = [0.72, 0.61, 0.37],
  dark = [0.21, 0.24, 0.23];
const orange = [0.93, 0.34, 0.12],
  red = [0.8, 0.21, 0.13],
  paper = [0.92, 0.78, 0.55];
const ember = [1.8, 0.85, 0.18],
  smoke = [0.55, 0.57, 0.54];

export function drawProjectile(mesh, eye, shot, sunlight = [-0.48, 0.57, -0.66]) {
  const distance = Math.hypot(shot.x - eye[0], shot.y - eye[1], shot.z - eye[2]);
  if (distance > 120 || distance < 0.36) return;
  const arrow = shot.kind === 'arrow';
  const rocket = shot.kind === 'rocket';
  const spin = shot.resting || rocket || arrow ? 0 : shot.age * 8;
  const heading = Math.atan2(shot.vx, -shot.vz);
  const axes = aircraftAxes({
    yaw: shot.resting && !arrow ? 0.38 : heading,
    pitch: rocket || arrow ? Math.atan2(shot.vy, Math.hypot(shot.vx, shot.vz)) : spin,
    bank: spin * 0.37,
  });
  const position = { x: shot.x, y: shot.y + (shot.resting && !arrow ? 0.095 : 0), z: shot.z };
  const box = (x, y, z, width, height, length, color) =>
    meshBox(
      mesh,
      eye,
      sunlight,
      worldPoint(position, axes, [x, y, z]),
      axes,
      [width / 2, height / 2, length / 2],
      color,
    );
  if (arrow) {
    box(0, 0, 0.26, 0.03, 0.03, 0.57, brass);
    box(0, 0, 0, 0.065, 0.065, 0.09, dark);
    box(0, 0, 0.51, 0.1, 0.021, 0.12, paper);
    box(0, 0, 0.51, 0.021, 0.1, 0.12, paper);
  } else if (rocket) {
    box(0, 0, 0.04, 0.14, 0.14, 0.48, dark);
    box(0, 0, -0.16, 0.24, 0.24, 0.23, olive);
    box(0, 0, -0.3, 0.14, 0.14, 0.12, brass);
    box(0, 0, 0.21, 0.32, 0.04, 0.16, olive);
    box(0, 0, 0.21, 0.04, 0.32, 0.16, olive);
    box(0, 0, 0.39, 0.095, 0.095, 0.19 + 0.08 * Math.sin(shot.age * 57), ember);
    const phase = (shot.age * 12) % 1;
    for (let i = 0; i < 5; i++) {
      const offset = (i + phase) * 0.35;
      if (offset > shot.age * 30) break;
      const drift = Math.sin(i * 1.9 + phase) * offset * 0.035;
      const width = 0.09 + offset * 0.1;
      box(drift, offset * 0.035, 0.55 + offset, width, width, width * 1.3, smoke);
    }
  } else if (shot.kind === 'dynamite') {
    for (const [x, y] of [
      [-0.063, 0],
      [0.063, 0],
      [0, 0.088],
    ])
      box(x, y, 0, 0.115, 0.115, 0.35, red);
    for (const z of [-0.086, 0.086]) box(0, 0.042, z, 0.25, 0.215, 0.048, paper);
    box(0, 0.09, -0.2, 0.035, 0.04, 0.09, dark);
    const glow = 0.05 + 0.025 * Math.sin(shot.age * 31);
    box(0, 0.1, -0.251, glow, glow, glow, ember);
  } else {
    const frag = shot.kind === 'frag';
    box(0, 0, 0, 0.23, frag ? 0.19 : 0.3, 0.23, frag ? olive : orange);
    if (frag) box(0, 0, 0, 0.175, 0.285, 0.175, olive);
    for (const y of [-0.065, 0.065]) box(0, y, 0, 0.237, 0.032, 0.237, frag ? dark : paper);
    box(0.03, 0.146, 0, 0.16, 0.054, 0.09, brass);
    box(0.106, 0.095, 0, 0.036, 0.13, 0.07, dark);
  }
}
