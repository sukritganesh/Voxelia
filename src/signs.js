// Rasterize each inscription once. Row spans are baked into the same chunk mesh as the board. Canvas text shaping also supports lowercase and non-Latin text.
const width = 96,
  height = 40;
export function signText(value) {
  return String(value ?? '')
    .replace(/\r/g, '')
    .split('\n')
    .slice(0, 3)
    .map((line) => [...line].slice(0, 20).join(''))
    .join('\n');
}
function lettering(text) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines = text.split('\n');
  lines.forEach((line, i) =>
    ctx.fillText(line, width / 2, height / 2 + (i - (lines.length - 1) / 2) * 12, width - 4),
  );
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const spans = [];
  for (let y = 0; y < height; y++) {
    let left = -1;
    for (let x = 0; x <= width; x++) {
      const ink = x < width && pixels[4 * (width * y + x) + 3] > 95;
      if (ink && left < 0) left = x;
      if (!ink && left >= 0) {
        spans.push([left, x, y]);
        left = -1;
      }
    }
  }
  return spans;
}
export class Signs {
  constructor(saved = []) {
    this.text = new Map();
    this.cache = new Map();
    for (const row of Array.isArray(saved) ? saved : []) {
      if (
        Array.isArray(row) &&
        /^-?\d{1,21},\d{1,4},-?\d{1,21}$/.test(row[0]) &&
        typeof row[1] === 'string'
      )
        this.text.set(row[0], signText(row[1]));
    }
  }
  set(key, value) {
    const text = signText(value);
    if (text.trim()) this.text.set(key, text);
    else this.text.delete(key);
    this.cache.delete(key);
  }
  snapshot() {
    return [...this.text];
  }
  faces(key, board) {
    const text = this.text.get(key);
    if (!text) return [];
    if (this.cache.has(key)) return this.cache.get(key);
    const angle = (board.rotation * Math.PI) / 2;
    const c = Math.round(Math.cos(angle)),
      s = Math.round(Math.sin(angle));
    const depth = (board.fixture === 'wallSign' ? 14 : 6.5) / 16 - 0.502;
    const cx = 0.5 - depth * s,
      cz = 0.5 + depth * c;
    // Facing the board, local +X is screen left on the unrotated -Z face.
    const faces = lettering(text).map(([from, to, row]) =>
      [
        [from, row],
        [from, row + 1],
        [to, row + 1],
        [to, row],
      ].map(([u, v]) => {
        const x = (0.5 - u / width) * 0.89;
        return [cx + x * c, 0.9 - (v / height) * 0.49, cz + x * s];
      }),
    );
    this.cache.set(key, faces);
    return faces;
  }
}
