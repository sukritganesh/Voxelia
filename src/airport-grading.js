import { GRADING_FIELDS, GRADING_RADIUS, GRADING_STEP } from './airport-grading-data.js';

const decoded = new Map();

function distances(field) {
  if (decoded.has(field)) return decoded.get(field);
  const runs = atob(field.runs),
    values = new Uint8Array(field.cols * field.rows);
  let index = 0;
  for (let i = 0; i < runs.length; i += 2) {
    const stop = index + runs.charCodeAt(i),
      delta = runs.charCodeAt(i + 1);
    while (index < stop) {
      values[index] = delta + (index >= field.cols ? values[index - field.cols] : 0);
      index++;
    }
  }
  decoded.set(field, values);
  return values;
}

// Apply cut or fill only to dry, unbuilt land. The permitted height difference
// starts flat at the slab, then rises by at most half a metre per metre. Clamping
// the surveyed elevation to that envelope leaves already suitable ground alone.
export function gradeAirportSurroundings(x, z, natural) {
  if (natural.waterLevel > natural.height) return null;
  let height = natural.height;
  for (const field of GRADING_FIELDS) {
    const u = (Math.floor(x) - field.x0) / GRADING_STEP;
    const v = (Math.floor(z) - field.z0) / GRADING_STEP;
    if (u < 0 || u >= field.cols - 1 || v < 0 || v >= field.rows - 1) continue;
    const dx = u % 1,
      dz = v % 1,
      index = Math.floor(v) * field.cols + Math.floor(u);
    const values = distances(field),
      next = index + field.cols;
    const a = values[index] * (1 - dx) + values[index + 1] * dx;
    const b = values[next] * (1 - dx) + values[next + 1] * dx;
    // Four-metre samples interpolate across thin corners. A small level verge
    // absorbs the sub-cell uncertainty and prevents a lip against the pavement.
    const distance = Math.max(0, a * (1 - dz) + b * dz - 2);
    if (distance >= GRADING_RADIUS - 2) continue;
    const allowance = (distance * distance) / (2 * (distance + 2));
    height = Math.min(field.base + allowance, Math.max(field.base - allowance, height));
  }
  if (height === natural.height) return null;
  // A dry surveyed bank may carry an explicit water level. Keep it dry.
  height = Math.max(natural.waterLevel ?? -1, Math.round(height));
  if (height === natural.height) return null;
  return { ...natural, height };
}
