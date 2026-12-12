import { BLOCK } from './terrain.js';
import { LUMA_CITY_EDGE as cityLimit } from './luma-coast.js';

let citySurface;
export function lumaCanalSurface(terrain, origin, colors) {
  if (citySurface) return citySurface;
  const vertices = [],
    indices = [],
    corners = new Map();
  // Negative red keeps the chart's filtered shoreline from tinting a vertical
  // wall or open water. These water tints match five- and seven-metre depths.
  const deep = [-0.073, 0.6, 0.65],
    shallow = [-0.17, 0.67, 0.69];
  const masonry = colors[BLOCK.GRANITE].map((v, i) => v * (i === 0 ? -0.71 : 0.71));
  const rock = colors[BLOCK.STONE].map((v, i) => v * (i === 0 ? -0.67 : 0.67));
  const paving = colors[BLOCK.TERRAZZO],
    roadway = colors[BLOCK.ASPHALT];
  function quad(a, b, c, d, tint) {
    const ids = [a, b, c, d].map(([x, y, z]) => {
      const key = `${x},${y},${z},${tint[0]}`;
      let id = corners.get(key);
      if (id === undefined) {
        id = vertices.length / 6;
        vertices.push(x, y, z, ...tint);
        corners.set(key, id);
      }
      return id;
    });
    indices.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
  }
  function wetAt(x, z) {
    const c = terrain.getColumn(origin.x + x, origin.z + z);
    return Math.max(0, c.waterLevel - c.height);
  }
  // A metre transect through the middles of the town blocks gives the real
  // cell boundaries of every canal. Bridge decks sit above these waterways.
  function cuts(alongX) {
    const points = [-cityLimit];
    const depth = (v) => (alongX ? wetAt(v, 50) : wetAt(50, v));
    let previous = depth(-cityLimit) > 0;
    for (let i = -cityLimit + 1; i < cityLimit; i++) {
      const wet = depth(i) > 0;
      if (wet !== previous) points.push(i);
      previous = wet;
    }
    points.push(cityLimit);
    return points;
  }
  const xs = cuts(true),
    zs = cuts(false);
  const waterY = terrain.seaLevel + 1,
    groundY = terrain.getColumn(origin.x + 50, origin.z + 50).height + 1;
  function wall(x, z, a, b) {
    const middle = waterY + 1;
    quad([x, waterY, z], [a, waterY, b], [a, middle, b], [x, middle, z], rock);
    quad([x, middle, z], [a, middle, b], [a, groundY, b], [x, groundY, z], masonry);
  }
  for (let i = 0; i < xs.length - 1; i++) {
    const x = xs[i],
      a = xs[i + 1],
      mx = Math.floor((x + a) / 2);
    for (let j = 0; j < zs.length - 1; j++) {
      const z = zs[j],
        b = zs[j + 1],
        mz = Math.floor((z + b) / 2);
      const depth = wetAt(mx, mz),
        y = depth ? waterY : groundY;
      quad(
        [x, y, z],
        [x, y, b],
        [a, y, b],
        [a, y, z],
        depth ? (depth >= 7 ? deep : shallow) : paving,
      );
      if (!depth) {
        if (x === -cityLimit || wetAt(x - 1, mz)) wall(x, z, x, b);
        if (a === cityLimit || wetAt(a, mz)) wall(a, b, a, z);
        if (z === -cityLimit || wetAt(mx, z - 1)) wall(a, z, x, z);
        if (b === cityLimit || wetAt(mx, b)) wall(x, b, a, b);
      } else {
        // A canal meeting inland countryside ends against its terrain bank.
        if (x === -cityLimit && !wetAt(x - 1, mz)) wall(x, z, x, b);
        if (a === cityLimit && !wetAt(a, mz)) wall(a, b, a, z);
        if (z === -cityLimit && !wetAt(mx, z - 1)) wall(x, z, a, z);
        if (b === cityLimit && !wetAt(mx, b)) wall(a, b, x, b);
      }
    }
  }
  // Add separate spans above the water. Read the actual bridge roadway and
  // approach heights so cul-de-sacs and quays remain open at the horizon.
  function bridges(edges, eastWestChannel) {
    for (let i = 1; i < edges.length - 1; i += 2) {
      const bank = edges[i],
        farBank = edges[i + 1],
        mid = Math.floor((bank + farBank) / 2);
      for (let line = -1536; line <= 1536; line += 96) {
        const point = (across, h, along) =>
          eastWestChannel ? [line + across, h, along] : [along, h, line + across];
        const [x, , z] = point(0, 0, mid);
        const column = terrain.getColumn(origin.x + x, origin.z + z);
        if (column.biome !== 'Arcaded bridge') continue;
        const deck = column.building.top + 1;
        for (const [s, left, t, right] of [
          [bank - 16, groundY, bank, deck],
          [bank, deck, farBank, deck],
          [farBank, deck, farBank + 16, groundY],
        ])
          quad(
            point(-7, left, s),
            point(-7, right, t),
            point(8, right, t),
            point(8, left, s),
            roadway,
          );
        for (const k of [-7, 8])
          quad(
            point(k, deck - 1, bank),
            point(k, deck - 1, farBank),
            point(k, deck, farBank),
            point(k, deck, bank),
            masonry,
          );
      }
    }
  }
  bridges(xs, false);
  bridges(zs, true);
  citySurface = { vertices, indices };
  return citySurface;
}
