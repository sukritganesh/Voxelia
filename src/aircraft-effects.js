import { aircraftAxes, AIRCRAFT_TYPES, meshBox, worldPoint } from './aircraft-models.js';

const profiles = {
  biplane: {
    sources: [
      [0, 0],
      [-0.28, 0],
      [0.28, 0],
    ],
    debris: [0.68, 0.46, 0.27],
    scale: 0.82,
    delay: 0.07,
  },
  monoplane: {
    sources: [
      [0, -0.3],
      [0, 0.1],
    ],
    debris: [0.68, 0.25, 0.16],
    scale: 1.02,
    delay: 0.12,
  },
  floatplane: {
    sources: [
      [0, -0.22],
      [-0.1, 0.15],
      [0.1, 0.15],
    ],
    debris: [0.62, 0.76, 0.72],
    scale: 0.85,
    delay: 0.13,
  },
  trainer: {
    sources: [
      [0, -0.22],
      [0.18, -0.04],
      [-0.18, -0.04],
    ],
    debris: [0.72, 0.77, 0.74],
    scale: 0.92,
    delay: 0.11,
  },
  jet: {
    sources: [
      [0, 0.3],
      [0, -0.1],
      [0, -0.3],
    ],
    debris: [0.46, 0.54, 0.62],
    scale: 1.36,
    delay: 0.08,
  },
  mustang: {
    sources: [
      [0, -0.32],
      [0.23, -0.03],
      [-0.24, -0.03],
    ],
    debris: [0.78, 0.75, 0.67],
    scale: 1.12,
    delay: 0.14,
  },
  fortress: {
    sources: [
      [0, -0.12],
      [-0.14, -0.05],
      [0.14, -0.05],
      [-0.31, -0.03],
      [0.31, -0.03],
    ],
    debris: [0.48, 0.52, 0.34],
    scale: 1.26,
    delay: 0.13,
  },
};

export function crashEffects(effects, plane) {
  const profile = profiles[plane.type],
    d = AIRCRAFT_TYPES[plane.type];
  const axes = aircraftAxes(plane);
  const carry = Math.min(6, plane.speed * 0.14);
  for (const [i, [x, z]] of profile.sources.entries()) {
    const center = worldPoint(plane, axes, [x * d.span, 0.16, z * d.length]);
    for (let j = 0; j < 26 && effects.length < 420; j++) {
      const kind = j < 10 ? 'fire' : j < 15 ? 'smoke' : j < 20 ? 'ember' : 'debris';
      const theta = Math.random() * 2 * Math.PI;
      const launch = (1.7 + Math.random() * (kind === 'ember' ? 10 : 6)) * profile.scale;
      const plume = kind === 'smoke' || kind === 'fire';
      const size =
        (plume ? 0.5 + Math.random() * 0.7 : kind === 'ember' ? 0.09 : 0.3) * profile.scale;
      effects.push({
        x: center[0],
        y: center[1],
        z: center[2],
        vx: Math.cos(theta) * launch - axes[2][0] * carry,
        vy: (plume ? 2 : 3.7) + Math.random() * (kind === 'smoke' ? 3 : 6),
        vz: Math.sin(theta) * launch - axes[2][2] * carry,
        age: -i * profile.delay - (kind === 'smoke' ? 0.2 : 0),
        life: (kind === 'fire' ? 0.68 : kind === 'smoke' ? 1.55 : 1) + Math.random() * 0.93,
        kind,
        flame: kind === 'fire',
        size,
        color: profile.debris,
        angle: theta,
        spin: (Math.random() - 0.5) * (plume ? 3 : 12),
      });
    }
  }
}

export function updateCrashEffects(effects, dt) {
  for (let i = effects.length - 1; i >= 0; i--) {
    const e = effects[i];
    e.age += dt;
    if (e.age >= e.life) {
      effects.splice(i, 1);
      continue;
    }
    if (e.age <= 0) continue;
    const step = Math.min(e.age, dt);
    const plume = e.kind === 'smoke' || e.flame;
    const drag = Math.exp(-(plume ? 2.45 : 0.5) * step);
    e.vx *= drag;
    e.vz *= drag;
    e.vy += (plume ? 1 : -9.8) * step;
    e.x += e.vx * step;
    e.y += e.vy * step;
    e.z += e.vz * step;
    e.angle += e.spin * step;
  }
}

export function drawCrashEffects(effects, mesh, eye, sun) {
  for (const e of effects) {
    if (e.age < 0) continue;
    const t = e.age / e.life,
      fade = (1 - t) ** 0.65;
    let h = e.size * fade,
      rgb;
    if (e.flame) {
      h *= 0.45 + Math.min(1, t * 5);
      rgb = [1.65 - t * 1.2, 1.15 * (1 - t) ** 2, 0.34 * (1 - t) ** 4];
    } else if (e.kind === 'smoke') {
      h *= 0.3 + 3 * t;
      rgb = [0.24 + t * 0.26, 0.23 + t * 0.25, 0.22 + t * 0.24];
    } else if (e.kind === 'ember') {
      rgb = [1.7, 0.58 + fade * 0.4, 0.13];
    } else {
      rgb = e.color;
    }
    const c = Math.cos(e.angle),
      s = Math.sin(e.angle);
    const half = e.kind === 'debris' ? [h * 1.8, h * 0.42, h] : [h, h * 1.15, h];
    meshBox(
      mesh,
      eye,
      sun,
      [e.x, e.y, e.z],
      [
        [c, s, 0],
        [-s, c, 0],
        [0, 0, 1],
      ],
      half,
      rgb,
    );
  }
}
