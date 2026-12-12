import { animalIcon } from './animal-icon.js';
import { architectureVariant } from './architecture-catalog.js';
import { BLOCK, MATERIALS } from './terrain.js';
import { fixtureBoxes, objectCells } from './workshop.js';

const cache = new Map();
function fixtureIcon(id) {
  if (cache.has(id)) return cache.get(id);
  const faces = [];
  for (const cell of objectCells(0, 0, 0, id)) {
    for (const { material, lo, hi } of fixtureBoxes(cell.id)) {
      const near = [lo[0] + cell.x, lo[1] + cell.y, lo[2] + cell.z];
      const far = [hi[0] + cell.x, hi[1] + cell.y, hi[2] + cell.z];
      for (const [indices, shade] of [
        [[1, 3, 7, 5], 0.77],
        [[0, 1, 3, 2], 0.91],
        [[2, 3, 7, 6], 1.16],
      ]) {
        let depth = 0;
        const points = indices.map((i) => {
          const x = i & 1 ? far[0] : near[0],
            y = i & 2 ? far[1] : near[1],
            z = i & 4 ? far[2] : near[2];
          depth += x + y * 0.85 - z;
          return [x + z, (x - z) * 0.46 - y * 1.15];
        });
        const value = parseInt(MATERIALS[material].color.slice(1), 16);
        const rgb = [16, 8, 0].map((shift) =>
          Math.min(255, Math.round(((value >> shift) & 255) * shade)),
        );
        faces.push({ depth, points, color: 'rgb(' + rgb.join(',') + ')' });
      }
    }
  }
  const points = faces.flatMap((f) => f.points);
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  const minX = Math.min(...xs),
    minY = Math.min(...ys),
    w = Math.max(...xs) - minX,
    h = Math.max(...ys) - minY;
  const scale = 28 / Math.max(w, h);
  const art = faces
    .sort((a, b) => a.depth - b.depth)
    .map((f) => {
      const p = f.points
        .map(([x, y]) =>
          [
            (16 + (x - minX - w / 2) * scale).toFixed(2),
            (16 + (y - minY - h / 2) * scale).toFixed(2),
          ].join(','),
        )
        .join(' ');
      return '<polygon points="' + p + '" fill="' + f.color + '"/>';
    })
    .join('');
  cache.set(id, art);
  return art;
}

export function workshopIcon(material) {
  const { id, species } = material;
  // Show the risers from downhill, rather than looking over the solid back.
  if (material.architecture === 'stairs')
    return fixtureIcon(architectureVariant(id, { rotation: 2 }));
  if (material.fixture) return fixtureIcon(id);
  if (id === BLOCK.WATER || id === BLOCK.LAVA) {
    const color = id === BLOCK.WATER ? '#62bbcd' : '#ff9b43';
    return (
      '<path fill="none" stroke="#a5ada3" stroke-width="2" d="M6 16V9l4-5h12l4 5v7"/><path fill="#667774" d="m4 13 12 4 12-4-3 13-9 4-9-4z"/><path fill="#93a19a" d="m4 13 12 4v13l-9-4z"/><path fill="' +
      color +
      '" d="m4 13 12-4 12 4-12 5z"/><path fill="#d4e0d5" d="m7 12 9-3 3 1-10 3z"/>'
    );
  }
  if (id === BLOCK.TNT || id === BLOCK.PRIMED_TNT)
    return '<path fill="#b34437" d="m2 9 14 6 14-6v14l-14 7-14-7z"/><path fill="#ec7452" d="m2 9 14-7 14 7-14 7z"/><path fill="#7d332e" d="m16 16 14-7v14l-14 7z"/><path fill="#ead7a3" d="m2 14 14 7 14-7v4l-14 7-14-7z"/><path stroke="#393831" stroke-width="2" fill="none" d="M16 10V6l3-3"/>';
  if (!species) return null;
  const portrait = animalIcon(species);
  if (portrait) return portrait;
  const ears =
    species === 'cat'
      ? '<path fill="#c48653" d="M4 13V3l8 5h8l8-5v10z"/><path fill="#e8ba98" d="M6 7v5l4-3zm20 0-4 2 4 3z"/>'
      : species === 'dog'
        ? '<path fill="#654b3e" d="M2 8h8v13H6l-4-4zm20 0h8v9l-4 4h-4z"/>'
        : '<path fill="#b1a38b" d="M1 13h7v6H3zm23 0h7l-2 6h-5z"/>';
  const fur = species === 'cat' ? '#c78a58' : species === 'dog' ? '#b88458' : '#a4957b';
  const wool =
    species === 'sheep' ? '<path fill="#ede9d7" d="M5 7h4V4h14v2h4v8h-5v-2H10v2H5z"/>' : '';
  return (
    ears +
    '<path fill="' +
    fur +
    '" d="M6 10h20v13l-5 5H11l-5-5z"/>' +
    wool +
    '<path fill="#e8d8b8" d="M10 19h12v7H10z"/><path fill="#332e29" d="M9 15h3v3H9zm11 0h3v3h-3zm-6 5h4v3h-4z"/>'
  );
}
