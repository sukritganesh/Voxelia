import { MATERIALS } from './terrain.js';

// Distant roofs are grouped into half-kilometre tiles. Near chunks take over
// cell by cell so openings and player edits remain visible at street level.
export function skyline(roofs) {
  const groups = new Map();
  let vertices = 0;
  for (const r of roofs) {
    const key = Math.floor(r.x0 / 512) + ',' + Math.floor(r.z0 / 512);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
    vertices += r.pitch ? 42 : 30;
  }
  const packed = new ArrayBuffer(vertices * 12),
    pos = new Int16Array(packed),
    data = new Uint8Array(packed);
  const colors = MATERIALS.map((m) => [1, 3, 5].map((i) => parseInt(m.color.slice(i, i + 2), 16)));
  let n = 0;
  const tiles = [];
  for (const [key, group] of groups) {
    const first = n;
    for (const r of group) {
      const { x0, z0, x1, z1, base, top, wall, roof } = r;
      const pitched = r.pitch > 0,
        eave = pitched ? top - r.pitch : top;
      const acrossX = x1 - x0 < z1 - z0;
      // Rotate the building's short axis onto local U; the ridge runs along V.
      const w = acrossX ? x1 - x0 : z1 - z0,
        d = acrossX ? z1 - z0 : x1 - x0;
      function vertex([u, y, v], id, shade, facade) {
        pos[n * 6] = x0 + (acrossX ? u : v);
        pos[n * 6 + 1] = y;
        pos[n * 6 + 2] = z0 + (acrossX ? v : u);
        for (let i = 0; i < 3; i++) data[n * 12 + 6 + i] = Math.round(colors[id][i] * shade);
        data[n * 12 + 9] = facade ? 1 : 0;
        data[n * 12 + 10] = Math.min(255, u + v);
        data[n * 12 + 11] = y - base + 2;
        n++;
      }
      function face(a, b, c, d, id, shade, facade = false) {
        for (const p of [a, b, c, a, c, d]) vertex(p, id, shade, facade);
      }
      const a = [0, eave, 0],
        b = [w, eave, 0],
        c = [w, eave, d],
        e = [0, eave, d];
      const floor = (p) => [p[0], base - 2, p[2]];
      for (const [from, to, shade] of [
        [a, b, 0.84],
        [b, c, 0.9],
        [c, e, 0.78],
        [e, a, 0.82],
      ])
        face(floor(from), floor(to), to, from, wall, shade, true);
      if (pitched) {
        const ridge1 = [Math.floor(w / 2), top, 0],
          ridge2 = [Math.floor(w / 2), top, d];
        face(a, e, ridge2, ridge1, roof, 0.93);
        face(ridge1, ridge2, c, b, roof, 1.03);
        for (const p of [a, b, ridge1, e, c, ridge2]) vertex(p, wall, 0.81, false);
      } else face(a, b, c, e, roof, 1);
    }
    const [cx, cz] = key.split(',').map(Number);
    tiles.push({
      x: (cx + 0.5) * 512,
      z: (cz + 0.5) * 512,
      first,
      count: n - first,
    });
  }
  return { mesh: data, tiles };
}
