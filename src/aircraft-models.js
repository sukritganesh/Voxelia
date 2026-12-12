import { vehicleModels } from './vehicle-paint.js';
// Coordinates are metres from the fuselage centre, with the propeller toward -Z.
const highwing = {
  name: 'Highwing 172',
  span: 11.0,
  length: 8.25,
  gear: 1.25,
  stall: 22,
  cruise: 56,
  power: 3.7,
  rollRate: 0.91,
  pitchRate: 0.48,
  wing: 1.3,
  seatZ: -0.57,
  eye: 0.77,
  mainZ: 0.32,
  tailwheel: false,
};

export const AIRCRAFT_TYPES = Object.freeze({
  biplane: {
    name: 'Harbor Biplane',
    span: 12.8,
    length: 9.3,
    gear: 1.5,
    stall: 18,
    cruise: 43,
    power: 3.4,
    rollRate: 0.74,
    pitchRate: 0.48,
    wing: 1.82,
    seatZ: 0.03,
    eye: 1.05,
    mainZ: -0.82,
    tailwheel: true,
  },
  monoplane: {
    name: 'Courier Monoplane',
    span: 10.5,
    length: 8.4,
    gear: 1.26,
    stall: 21,
    cruise: 65,
    power: 4.7,
    rollRate: 1.32,
    pitchRate: 0.62,
    wing: -0.24,
    seatZ: 0.22,
    eye: 0.94,
    mainZ: -0.64,
    tailwheel: true,
  },
  trainer: highwing,
  floatplane: {
    ...highwing,
    name: 'Highwing 172 Floatplane',
    floats: true,
    draft: 0.21,
    gear: 1.78,
    track: 1.1,
    stall: 23,
    cruise: 48,
    power: 3.5,
    rollRate: 0.78,
  },
  jet: {
    name: 'F-35 Jet',
    span: 12.2,
    length: 15,
    gear: 1.62,
    stall: 33,
    cruise: 152,
    power: 11,
    spool: 0.85,
    rollRate: 1.85,
    pitchRate: 0.8,
    wing: -0.05,
    seatZ: -2.7,
    eye: 1.0,
    mainZ: 0.86,
    track: 1.7,
    payload: 'missile',
    wingRoot: 5.2,
    wingTip: 1.1,
    wingSweep: 2.7,
  },
  mustang: {
    name: 'P-51 Mustang',
    span: 11.4,
    length: 10.2,
    gear: 1.48,
    stall: 26,
    cruise: 99,
    power: 7.2,
    spool: 2.4,
    rollRate: 1.55,
    pitchRate: 0.65,
    wing: -0.32,
    seatZ: -0.03,
    eye: 1.03,
    mainZ: -1.05,
    track: 1.75,
    tailwheel: true,
    payload: 'rocket',
    wingRoot: 2.6,
    wingTip: 1.05,
    wingSweep: 0.56,
  },
  fortress: {
    name: 'B-17 Flying Fortress',
    span: 25.4,
    length: 17.6,
    gear: 1.98,
    stall: 24,
    cruise: 73,
    power: 5.6,
    spool: 1.35,
    rollRate: 0.64,
    pitchRate: 0.35,
    wing: 0.03,
    seatZ: -2.85,
    eye: 1.24,
    mainZ: -0.85,
    track: 3.55,
    tailwheel: true,
    payload: 'bomb',
    wingRoot: 4.6,
    wingTip: 1.13,
    wingSweep: 0.94,
  },
});
const color = (hex) => [16, 8, 0].map((shift) => ((hex >> shift) & 255) / 255);
const rubber = color(0x333330),
  metal = color(0x637375),
  seat = color(0x644634),
  rim = color(0xd8c8a0);
const pilotCoat = color(0x784e35),
  cap = color(0x6d4936),
  skin = color(0xc89065),
  visor = color(0x34484c);
const paint = {
  biplane: [color(0x526963), color(0xd4c49c), color(0x925b37)],
  monoplane: [color(0xb84231), color(0xe6c989), color(0x59423c)],
  floatplane: [color(0xe5e4d3), color(0xf0e8d3), color(0x28797c)],
  trainer: [color(0xe0e2d9), color(0xe8e7df), color(0x37738b)],
  jet: [color(0x687789), color(0x778595), color(0x465165)],
  mustang: [color(0xc1c9ce), color(0xaab7bd), color(0xa83934)],
  fortress: [color(0x6b704c), color(0x818363), color(0xccb474)],
};

// Sample the same stepped taper for visual wing panels and collision feelers.
export function wingSection(d, fraction) {
  const t = Math.min(0.9375, (Math.floor(fraction * 8) + 0.5) / 8);
  return { z: -0.64 + d.wingSweep * t, chord: d.wingRoot + (d.wingTip - d.wingRoot) * t };
}

function buildNewAirframe(type, d, box, strut) {
  const [body, wing, stripe] = paint[type];
  const jet = type === 'jet',
    heavy = type === 'fortress';
  const nose = -d.length * 0.43,
    tail = d.length * 0.57;
  const width = heavy ? 2.12 : jet ? 1.78 : 1.18;
  const top = heavy ? 0.8 : 0.52;
  const halfSpan = d.span * 0.5,
    tailSpan = d.span * (jet ? 0.58 : 0.37);
  const glazed = color(heavy ? 0x72969c : 0x91b5c4);
  // The cockpit is hollow. Thin posts and a raised canopy bow frame the pilot's view.
  box(0, -0.25, d.seatZ, width, top + 0.19, 2.55, body);
  for (const side of [-1, 1]) {
    box(side * width * 0.46, 0.18, d.seatZ, width * 0.08, 0.61, 2.55, body);
    for (const z of [-0.83, 0.8]) {
      strut(
        side * width * 0.46,
        top - 0.06,
        side * width * (heavy ? 0.4 : 0.33),
        top + 0.78,
        d.seatZ + z,
        heavy ? 0.069 : 0.05,
      );
    }
    box(side * width * 0.45, top + 0.07, d.seatZ, 0.055, 0.11, 1.85, glazed);
  }
  for (const z of [-0.83, 0.8])
    box(0, top + 0.8, d.seatZ + z, width * (heavy ? 0.82 : 0.68), 0.05, 0.06, metal);
  box(0, top + 0.81, d.seatZ, 0.075, 0.055, 1.78, metal);
  const dial = d.eye - 0.36,
    face = d.seatZ - 0.89;
  box(0, dial - 0.11, face - 0.1, width * 0.85, 0.53, 0.17, rubber);
  if (jet) {
    for (const side of [-1, 1]) {
      const x = side * width * 0.19;
      box(x, dial, face, width * 0.3, 0.19, 0.024, color(0x285353));
      if (side < 0)
        box(x, dial, face + 0.026, 0.23, 0.012, 0.012, color(0x9be5cb), 'bankDisplay', [
          x,
          dial,
          face + 0.026,
        ]);
      else
        for (let i = 0; i < 4; i++)
          box(
            x + 0.04 * i - 0.06,
            dial - 0.025 + 0.012 * i,
            face + 0.026,
            0.028,
            0.052 + 0.023 * i,
            0.012,
            color(0x7ab5ba),
          );
    }
  } else {
    const gauges = ['speedDial', 'altitudeDial', 'bankDisplay', 'throttleDial'];
    for (const [i, gauge] of gauges.entries()) {
      const x = (i - 1.5) * width * 0.18;
      box(x, dial, face, 0.143, 0.143, 0.026, rim);
      box(x, dial, face + 0.017, 0.117, 0.117, 0.012, rubber);
      box(x, dial + 0.022, face + 0.031, 0.012, 0.067, 0.01, rim, gauge, [x, dial, face + 0.031]);
    }
  }
  box(0, 0.26, d.seatZ + 0.3, 0.64, 0.7, 0.16, seat);
  box(0, 0.05, d.seatZ, 0.66, 0.12, 0.72, seat);
  const front = d.seatZ - 1.24,
    rear = d.seatZ + 1.24;
  for (let i = 0; i < 5; i++) {
    const t = (i + 0.5) / 5,
      l = (front - nose) / 5;
    box(
      0,
      -0.015,
      nose + (i + 0.5) * l,
      width * (0.19 + 0.81 * t),
      top * (0.56 + 1.4 * t),
      l + 0.01,
      heavy && i < 2 ? glazed : !jet && !heavy && i < 1 ? stripe : body,
    );
  }
  for (let i = 0; i < 7; i++) {
    const t = i / 7,
      l = (tail - rear) / 7;
    box(
      0,
      t * 0.24,
      rear + (i + 0.5) * l,
      width * (1 - t * (jet ? 0.44 : 0.86)),
      top * (2 - t * 1.16),
      l + 0.01,
      body,
    );
  }
  const propeller = (x, z, radius, blades, badge) => {
    const hub = [x, 0.02, z];
    for (let i = 0; i < blades; i++) {
      const angle = (Math.PI * 2 * i) / blades;
      box(x, radius * 0.52, z, radius * 0.15, radius, 0.09, rubber, 'prop', hub, angle);
      box(x, radius * 0.96, z - 0.004, radius * 0.16, radius * 0.13, 0.1, rim, 'prop', hub, angle);
    }
    box(x, 0.02, z - 0.12, radius * 0.37, radius * 0.37, 0.37, badge);
  };
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const t = (i + 0.5) / 8,
        { chord, z } = wingSection(d, t);
      box(side * halfSpan * t, d.wing, z, halfSpan / 8 + 0.008, 0.23 - 0.12 * t, chord, wing);
      if (i === 6)
        box(
          side * halfSpan * t,
          d.wing + 0.09,
          z,
          halfSpan * 0.1,
          0.032,
          chord * 0.65,
          jet ? stripe : heavy ? rim : color(0x314965),
        );
      if (i >= 4)
        box(
          side * halfSpan * t,
          d.wing,
          z + chord * 0.53,
          halfSpan / 8,
          0.115,
          0.33,
          body,
          side > 0 ? 'rightAileron' : 'leftAileron',
          [0, d.wing, z + chord * 0.43],
          0,
          0,
        );
    }
    box(side * tailSpan * 0.25, 0.29, tail - 1.55, tailSpan * 0.55, 0.14, 1.28, wing);
    box(
      side * tailSpan * 0.25,
      0.29,
      tail - 0.76,
      tailSpan * 0.49,
      0.095,
      0.43,
      stripe,
      'elevator',
      [0, 0.29, tail - 0.97],
      0,
      0,
    );
    if (jet) {
      box(side * 0.91, -0.035, 0.13, 0.63, 0.69, 4.1, body);
      box(side * 0.91, -0.035, -1.94, 0.46, 0.45, 0.11, rubber);
      box(side * 0.9, 1.04, tail - 2.22, 0.21, 1.76, 1.75, body, null, undefined, -side * 0.46);
      box(side * 1.24, 1.77, tail - 1.85, 0.21, 0.82, 1.02, stripe, null, undefined, -side * 0.46);
    } else if (heavy) {
      for (const factor of [0.28, 0.61]) {
        const x = side * halfSpan * factor,
          z = -0.75 + factor;
        box(x, 0.0, z, 0.99, 1.05, 2.67, body);
        box(x, 0.0, z - 1.23, 1.07, 0.93, 0.52, metal);
        propeller(x, z - 1.57, 1.31, 3, rubber);
      }
      for (let i = 0; i < 4; i++)
        box(side * (width / 2 - 0.105 * i), 0.37, 0.12 + 1.15 * i, 0.095, 0.41, 0.5, glazed);
    } else {
      box(side * 0.51, 0.24, nose + 1.53, 0.09, 0.13, 1.13, metal);
    }
    strut(side * width * 0.35, -0.32, side * d.track, -d.gear + 0.33, d.mainZ, 0.14);
    box(side * d.track, -d.gear + 0.35, d.mainZ, 0.25, 0.7, 0.55, rubber);
    box(side * d.track, -d.gear + 0.35, d.mainZ, 0.28, 0.31, 0.31, metal);
  }
  if (!jet) {
    const fin = heavy ? 2.8 : 1.58;
    box(0, fin * 0.48, tail - 1.52, 0.2, fin, 1.71, body);
    box(0, fin * 0.72, tail - 0.93, 0.21, fin * 0.67, 0.83, stripe);
    box(0, fin * 0.52, tail - 0.48, 0.14, fin, 0.42, stripe, 'rudder', [0, 0, tail - 0.69], 0, 1);
    if (!heavy) {
      box(0, -0.52, 1.26, 0.72, 0.47, 1.81, metal);
      propeller(0, nose - 0.16, 1.27, 4, stripe);
    }
  } else {
    box(0, 0.12, tail - 0.08, 0.93, 0.73, 0.61, rubber);
    box(0, 0.12, tail + 0.23, 0.58, 0.49, 0.035, color(0xbe875b), 'exhaust');
  }
  const smallGear = d.gear - (d.tailwheel ? 0.56 : 0);
  const thirdZ = d.tailwheel ? tail - 0.62 : nose + 0.67;
  box(0, -smallGear / 2, thirdZ, 0.1, smallGear * 0.93, 0.11, metal);
  box(0, -smallGear + 0.22, thirdZ, 0.17, 0.44, 0.41, rubber);
}
function makeModel(type, scheme) {
  const d = AIRCRAFT_TYPES[type],
    [body, wing, stripe] = scheme ? scheme.map(color) : paint[type];
  const nose = -d.length * 0.43,
    tail = d.length * 0.57,
    semi = d.span / 2;
  const parts = [];
  // A joint rotates each box about an optional hinge, in its local frame.
  function box(x, y, z, w, h, l, rgb, joint = null, pivot = [x, y, z], angle = 0, axis = 2) {
    parts.push({
      center: [x, y, z],
      half: [w / 2, h / 2, l / 2],
      rgb,
      joint,
      pivot,
      angle,
      axis,
    });
  }
  function strut(x1, y1, x2, y2, z, width) {
    box(
      (x1 + x2) / 2,
      (y1 + y2) / 2,
      z,
      width,
      Math.hypot(x2 - x1, y2 - y1),
      width,
      metal,
      null,
      undefined,
      -Math.atan2(x2 - x1, y2 - y1),
    );
  }
  const enclosed = type === 'trainer' || d.floats;
  const seated = d.payload ? d.eye - 0.685 : 0;
  box(0, seated + 0.25, d.seatZ + 0.1, 0.46, 0.49, 0.29, pilotCoat, 'pilot');
  box(0, seated + 0.645, d.seatZ + 0.075, 0.32, 0.34, 0.31, skin, 'pilot');
  box(0, seated + 0.8, d.seatZ + 0.06, 0.36, 0.16, 0.35, cap, 'pilot');
  box(0, seated + 0.685, d.seatZ - 0.092, 0.34, 0.09, 0.045, visor, 'pilot');
  if (d.payload) {
    buildNewAirframe(type, d, box, strut);
    return parts;
  }
  // Leave the cockpit open inside the coaming and behind the instrument panel.
  box(0, -0.28, 0.02, 1.02, 0.35, 2.95, body);
  const firewall = Math.min(-1.08, d.seatZ - 1.0);
  box(0, 0.02, (nose + firewall) / 2, 1.14, 0.96, firewall - nose, body);
  box(0, 0.03, nose + 0.12, 1.22, 1.04, 0.35, enclosed ? stripe : metal);
  box(0, -0.04, nose - 0.12, 0.34, 0.34, 0.47, metal);
  for (const s of [-1, 1]) {
    box(s * 0.525, 0.04, 0.16, 0.13, 0.62, 2.72, body);
    box(s * 0.595, 0.04, 0.16, 0.018, 0.095, 2.63, stripe);
    box(s * 0.515, 0.355, 0.16, 0.15, 0.065, 2.72, enclosed ? body : seat);
  }
  const panelZ = d.seatZ - 0.87;
  box(0, 0.34, panelZ, 0.98, 0.46, 0.14, rubber);
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.205;
    box(x, 0.457, panelZ + 0.08, 0.13, 0.13, 0.025, rim);
    box(x, 0.457, panelZ + 0.095, 0.105, 0.105, 0.015, rubber);
    box(
      x - 0.014,
      0.471,
      panelZ + 0.106,
      0.014,
      0.075,
      0.009,
      rim,
      null,
      undefined,
      (i - 1.1) * 0.62,
    );
  }
  box(0, -0.05, d.seatZ + 0.17, 0.66, 0.14, 0.69, seat);
  box(0, 0.16, d.seatZ + 0.44, 0.65, 0.46, 0.12, seat);
  box(0, -0.025, d.seatZ - 0.22, 0.055, 0.39, 0.055, metal);
  for (let i = 0; i < 5; i++) {
    const l = (tail - 1.5) / 5;
    box(
      0,
      -0.025 + i * 0.037,
      1.5 + (i + 0.5) * l,
      1.12 - i * 0.2,
      0.74 - i * 0.11,
      l + 0.012,
      body,
    );
  }
  box(0, 0.57, tail - 0.58, 0.14, 1.03, 0.96, body);
  box(0, 0.87, tail - 0.38, 0.15, 0.71, 0.53, stripe);
  box(0, 0.64, tail - 0.07, 0.13, 1.05, 0.38, wing, 'rudder', [0, 0.64, tail - 0.26], 0, 1);
  box(0, 0.22, tail - 1.04, 3.92, 0.14, 0.66, wing);
  box(0, 0.22, tail - 0.55, 3.72, 0.11, 0.38, stripe, 'elevator', [0, 0.22, tail - 0.74], 0, 0);
  const wingAt = (height, halfSpan, offset) => {
    for (const s of [-1, 1]) {
      // Three chord lengths give each wing a stepped, tapered planform.
      const spans = [0, 0.49, 0.88, 1];
      for (let i = 0; i < 3; i++) {
        const from = halfSpan * spans[i],
          to = halfSpan * spans[i + 1];
        const chord = [1.64, 1.42, 0.98][i];
        box((s * (from + to)) / 2, height, offset + i * 0.09, to - from, 0.15, chord, wing);
      }
      box(
        s * halfSpan * 0.72,
        height,
        offset + 0.9,
        halfSpan * 0.41,
        0.095,
        0.35,
        body,
        s > 0 ? 'rightAileron' : 'leftAileron',
        [0, height, offset + 0.72],
        0,
        0,
      );
      box(
        s * halfSpan * 0.928,
        height + 0.081,
        offset + 0.18,
        halfSpan * 0.065,
        0.025,
        1.02,
        stripe,
      );
    }
  };
  wingAt(d.wing, semi, type === 'biplane' ? -0.92 : -0.52);
  if (type === 'biplane') {
    wingAt(-0.45, semi * 0.93, -0.45);
    for (const s of [-1, 1])
      for (const z of [-1.09, 0.04]) {
        strut(s * 3.88, -0.4, s * 4.45, d.wing, z, 0.087);
        strut(s * 0.46, 0.34, s * 1.25, d.wing, z, 0.078);
      }
  } else if (enclosed) {
    for (const s of [-1, 1]) {
      strut(s * 0.53, -0.33, s * 3.73, d.wing, -0.34, 0.092);
      for (const z of [-1.14, 0.28, 1.19]) box(s * 0.55, 0.795, z, 0.075, 1.02, 0.085, body);
    }
    box(0, d.wing, 0.05, 1.31, 0.15, 2.54, body);
  }
  if (d.floats) {
    // The forward keel ends at the step. The afterbody rises clear of the
    // water as the aircraft planes, with a hinged rudder at each stern.
    for (const side of [-1, 1]) {
      const x = side * d.track;
      for (const z of [-1.27, 1.02]) {
        strut(side * 0.43, -0.28, x, -1.22, z, 0.1);
        if (side === 1) box(0, -1.27, z, 2 * d.track, 0.09, 0.1, metal);
      }
      box(x, -1.39, -0.24, 0.69, 0.31, 4.56, body);
      box(x, -1.53, -0.82, 0.54, 0.29, 3.23, metal);
      box(x, -1.68, -0.82, 0.29, 0.2, 3.23, metal);
      box(x, -1.42, -2.73, 0.48, 0.26, 0.48, body);
      box(x, -1.32, -3.11, 0.28, 0.18, 0.36, body);
      box(x, -1.47, 1.44, 0.46, 0.26, 1.29, metal);
      box(x, -1.34, 2.29, 0.39, 0.22, 0.6, body);
      box(x, -1.53, 2.58, 0.075, 0.42, 0.39, stripe, 'rudder', [x, -1.44, 2.4], 0, 1);
      box(x + side * 0.35, -1.35, -0.2, 0.028, 0.065, 4.1, stripe);
    }
  } else {
    const tire = (x, y, z, r) => {
      box(x, y, z, r * 0.7, r * 2, r * 1.26, rubber);
      box(x, y, z, r * 0.7, r * 1.28, r * 2, rubber);
      box(x, y, z, r * 0.75, r * 0.81, r * 0.81, metal);
    };
    for (const s of [-1, 1]) {
      strut(s * 0.4, -0.24, s * 1.21, -d.gear + 0.29, d.mainZ, 0.11);
      tire(s * 1.22, -d.gear + 0.32, d.mainZ, 0.32);
    }
    const thirdZ = d.tailwheel ? tail - 0.62 : nose + 0.67;
    const thirdGear = d.gear - (d.tailwheel ? 0.56 : 0);
    box(0, -(thirdGear + 0.08) / 2, thirdZ, 0.09, thirdGear - 0.25, 0.11, metal);
    tire(0, -thirdGear + 0.21, thirdZ, 0.21);
  }
  for (const s of [-1, 1]) {
    const hub = [0, 0.0, nose - 0.32];
    box(0, s * 0.62, hub[2], 0.145, 1.2, 0.085, rubber, 'prop', hub);
    box(0, s * 1.18, hub[2], 0.15, 0.13, 0.091, rim, 'prop', hub);
  }
  box(0, 0, nose - 0.38, 0.22, 0.22, 0.24, stripe);
  return parts;
}
const aircraftModel = vehicleModels(makeModel);

export function aircraftAxes(a) {
  const s = Math.sin(a.yaw),
    c = Math.cos(a.yaw),
    p = Math.sin(a.pitch),
    h = Math.cos(a.pitch),
    r = Math.sin(a.bank),
    b = Math.cos(a.bank);
  return [
    [c * b + s * p * r, -h * r, s * b - c * p * r],
    [c * r - s * p * b, h * b, s * r + c * p * b],
    [-s * h, -p, c * h],
  ];
}

export function worldPoint(a, axes, local) {
  const [x, y, z] = local,
    [xx, yy, zz] = axes;
  return [
    a.x + xx[0] * x + yy[0] * y + zz[0] * z,
    a.y + xx[1] * x + yy[1] * y + zz[1] * z,
    a.z + xx[2] * x + yy[2] * y + zz[2] * z,
  ];
}
const FACES = [
  [1, 3, 7, 5],
  [4, 6, 2, 0],
  [6, 7, 3, 2],
  [0, 1, 5, 4],
  [5, 7, 6, 4],
  [0, 2, 3, 1],
];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function rotate(axes, axis, angle) {
  const i = (axis + 1) % 3,
    j = (axis + 2) % 3,
    c = Math.cos(angle),
    s = Math.sin(angle),
    out = axes.slice();
  out[i] = axes[i].map((v, k) => v * c + axes[j][k] * s);
  out[j] = axes[j].map((v, k) => v * c - axes[i][k] * s);
  return out;
}

export function meshBox(mesh, eye, sun, center, axes, half, rgb) {
  const delta = eye.map((v, i) => v - center[i]);
  for (let corner = 0; corner < 8; corner++) {
    for (let n = 0; n < 3; n++)
      mesh.corners[corner * 3 + n] =
        center[n] +
        (corner & 1 ? 1 : -1) * half[0] * axes[0][n] +
        (corner & 2 ? 1 : -1) * half[1] * axes[1][n] +
        (corner & 4 ? 1 : -1) * half[2] * axes[2][n];
  }
  for (let axis = 0; axis < 3; axis++) {
    const facing = dot(axes[axis], delta),
      sign = Math.sign(facing);
    if (Math.abs(facing) <= half[axis]) continue;
    const light =
      0.76 + 0.31 * Math.max(0, sign * dot(axes[axis], sun)) + 0.065 * sign * axes[axis][1];
    mesh.face(mesh.corners, FACES[axis * 2 + Number(sign < 0)], rgb, light);
  }
}

export function drawAircraft(mesh, a, eye, sun, drawPilot) {
  const axes = aircraftAxes(a);
  const states = {
    rudder: -0.48 * a.rudder,
    elevator: 0.38 * a.stickPitch,
    rightAileron: 0.38 * a.stickRoll,
    leftAileron: -0.38 * a.stickRoll,
    prop: a.prop,
    bankDisplay: -a.bank,
    throttleDial: 2.1 - a.throttle * 4.2,
    altitudeDial: -(a.y % 1000) * ((2 * Math.PI) / 1000),
    speedDial: 2.1 - Math.min(1, a.speed / (1.45 * AIRCRAFT_TYPES[a.type].cruise)) * 4.2,
  };
  for (const part of aircraftModel(a.type, a.paint)) {
    if (part.joint === 'pilot' && !drawPilot) continue;
    if (part.joint === 'exhaust') {
      const length = 0.026 + a.engine * (0.56 + 0.13 * Math.sin(3 * a.prop));
      const center = [part.center[0], part.center[1], part.center[2] + length / 2];
      meshBox(
        mesh,
        eye,
        sun,
        worldPoint(a, axes, center),
        axes,
        [part.half[0], part.half[1], length / 2],
        [0.57 + a.engine * 0.9, 0.39 + a.engine * 0.41, 0.32 + a.engine * 0.74],
      );
      continue;
    }
    const angle = part.angle + (states[part.joint] ?? 0);
    if (!angle)
      meshBox(mesh, eye, sun, worldPoint(a, axes, part.center), axes, part.half, part.rgb);
    else {
      const rotated = rotate(axes, part.axis, angle),
        [x, y, z] = worldPoint(a, axes, part.pivot);
      const offset = part.center.map((v, i) => v - part.pivot[i]);
      meshBox(
        mesh,
        eye,
        sun,
        worldPoint(
          {
            x,
            y,
            z,
          },
          rotated,
          offset,
        ),
        rotated,
        part.half,
        part.rgb,
      );
    }
  }
}
