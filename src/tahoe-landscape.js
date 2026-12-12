import { lumaCanalSurface } from './luma-horizon.js';
import { LUMA_CITY_EDGE as cityLimit } from './luma-coast.js';
import { BLOCK, MATERIALS } from './terrain.js';
import { AIRPORT_MAP, KEYS_MAP, TOWN_MAP, TAHOE_BOUNDS } from './tahoe-terrain.js';

// The relief, settlement and airfield layers share the voxel survey’s metre coordinates.
const textureUnits = [1, 2, 4, 6, 7];
const maps = [
  {
    name: 'basin',
    minX: TAHOE_BOUNDS.minX,
    minZ: TAHOE_BOUNDS.minZ,
    width: TAHOE_BOUNDS.maxX - TAHOE_BOUNDS.minX,
    height: TAHOE_BOUNDS.maxZ - TAHOE_BOUNDS.minZ,
  },
  { name: 'emerald', minX: -4608, minZ: 12544, width: 4096, height: 3072 },
  { name: 'airport', ...AIRPORT_MAP },
  { name: 'town', ...TOWN_MAP },
  { name: 'keys', ...KEYS_MAP },
];

export const surveyVaryings =
  'varying FRAG_PREC vec2 basinUV, emeraldUV, airportUV, townUV, keysUV;';
export const surveyVertexUniforms = 'uniform vec2 surveyOrigin;';
export const surveyProjection = maps
  .map(
    ({ name, minX, minZ, width, height }) =>
      `${name}UV=(pos.xz+surveyOrigin-vec2(${minX}.,${minZ}.))/vec2(${width}.,${height}.);`,
  )
  .join('\n');

export const surveyFragmentUniforms = `
uniform sampler2D basinMap, emeraldMap, airportMap, townMap, keysMap;
uniform float airportReady, townReady, keysReady;
uniform vec2 mapReady;
bool insideMap(vec2 uv) { return all(greaterThanEqual(uv,vec2(0.))) && all(lessThanEqual(uv,vec2(1.))); }
`;
export const surveyColor = `
  if (mapReady.x > .5 && insideMap(basinUV)) {
    surface=texture2D(basinMap,basinUV).rgb;
    if (mapReady.y > .5 && insideMap(emeraldUV)) {
      vec2 border=min(emeraldUV,vec2(1.)-emeraldUV)*vec2(4096.,3072.);
      surface=mix(surface,texture2D(emeraldMap,emeraldUV).rgb,smoothstep(0.,96.,min(border.x,border.y)));
    }
  }
  if (townReady>.5 && insideMap(townUV)) {
    vec4 town=texture2D(townMap,townUV);
    surface=mix(surface,town.rgb,town.a);
  }
  if (keysReady>.5 && insideMap(keysUV)) {
    vec4 keys=texture2D(keysMap,keysUV);
    surface=mix(surface,keys.rgb,keys.a);
  }
  if (airportReady>.5 && insideMap(airportUV)) {
    vec4 field=texture2D(airportMap,airportUV);
    surface=mix(surface,field.rgb,field.a);
  }
`;

class SurfaceMapTiles {
  constructor(gl, layers) {
    this.gl = gl;
    const anisotropy = gl.getExtension('EXT_texture_filter_anisotropic');
    this.textures = layers.map((map, i) => {
      const handle = gl.createTexture();
      this.bind(i, handle);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      const format = i >= 2 ? gl.RGBA : gl.RGB;
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        format,
        1,
        1,
        0,
        format,
        gl.UNSIGNED_BYTE,
        new Uint8Array(format === gl.RGBA ? 4 : 3),
      );
      const image = new Image();
      const state = { handle, image, ready: false };
      image.onload = () => {
        state.image = null;
        const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE);
        let pixels = image;
        if (Math.max(image.width, image.height) > limit) {
          const reduced = document.createElement('canvas');
          const ratio = 2 ** Math.floor(Math.log2(limit / Math.max(image.width, image.height)));
          reduced.width = Math.max(1, image.width * ratio);
          reduced.height = Math.max(1, image.height * ratio);
          const context = reduced.getContext('2d');
          if (!context) return;
          context.drawImage(image, 0, 0, reduced.width, reduced.height);
          pixels = reduced;
        }
        this.bind(i, handle);
        gl.texImage2D(gl.TEXTURE_2D, 0, format, format, gl.UNSIGNED_BYTE, pixels);
        gl.generateMipmap(gl.TEXTURE_2D);
        if (anisotropy && (i >= 2 || map.src)) {
          // Keep markings and narrow piers legible at oblique viewing angles.
          const level = Math.min(8, gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT));
          gl.texParameterf(gl.TEXTURE_2D, anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, level);
        }
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        state.ready = true;
        gl.activeTexture(gl.TEXTURE0);
      };
      image.src = new URL(
        map.src ?? '../assets/tahoe/' + map.name + '-surface.webp',
        import.meta.url,
      ).href;
      return state;
    });
    gl.activeTexture(gl.TEXTURE0);
  }

  bind(i, handle) {
    this.gl.activeTexture(this.gl.TEXTURE0 + textureUnits[i]);
    this.gl.bindTexture(this.gl.TEXTURE_2D, handle);
  }

  dispose() {
    for (const { image, handle } of this.textures) {
      if (image) image.onload = null;
      this.gl.deleteTexture(handle);
    }
  }
}

export class TahoeSurfaceMaps extends SurfaceMapTiles {
  constructor(gl) {
    super(gl, maps);
  }

  apply(program, frame, active) {
    // Convert the origin only when it is near the survey. A distant world edge
    // must never be converted to a float for a texture address.
    const gl = this.gl;
    gl.uniform2f(program.surveyOrigin, active ? Number(frame.x) : 0, active ? Number(frame.z) : 0);
    for (const [i, map] of this.textures.entries()) this.bind(i, map.handle);
    gl.uniform1i(program.basinMap, 1);
    gl.uniform1i(program.emeraldMap, 2);
    gl.uniform1i(program.airportMap, 4);
    gl.uniform1i(program.townMap, 6);
    gl.uniform1i(program.keysMap, 7);
    gl.uniform1f(program.keysReady, +(active && this.textures[4].ready));
    gl.uniform1f(program.townReady, +(active && this.textures[3].ready));
    gl.uniform1f(program.airportReady, +(active && this.textures[2].ready));
    gl.uniform2f(
      program.mapReady,
      +(active && this.textures[0].ready),
      +(active && this.textures[1].ready),
    );
    gl.activeTexture(gl.TEXTURE0);
  }
}

// Both coast sheets are baked from the playable terrain. The higher resolution
// city sheet preserves narrow canal walls and streets at a grazing angle.
export class LumaSurfaceMaps extends SurfaceMapTiles {
  constructor(gl) {
    super(gl, [{ src: '../assets/luma/coast.webp' }, { src: '../assets/luma/city.webp' }]);
  }

  apply(program, frame, active) {
    const gl = this.gl;
    gl.uniform2f(program.surveyOrigin, active ? Number(frame.x) : 0, active ? Number(frame.z) : 0);
    this.textures.forEach(({ handle }, i) => this.bind(i, handle));
    gl.uniform1i(program.basinMap, textureUnits[0]);
    gl.uniform1i(program.townMap, textureUnits[1]);
    gl.uniform2f(
      program.mapReady,
      +(active && this.textures[0].ready),
      +(active && this.textures[1].ready),
    );
    gl.activeTexture(gl.TEXTURE0);
  }
}

// The outermost ring reaches 55 km. Check its intersection with the survey
// using local metre offsets, including after travel to the signed world edge.
export function surveyInView(frame, x, z) {
  const center = frame.toLocal(0, 0);
  if (!center) return false;
  const dx = x - center.x,
    dz = z - center.z,
    reach = 64000;
  return (
    dx >= TAHOE_BOUNDS.minX - reach &&
    dx <= TAHOE_BOUNDS.maxX + reach &&
    dz >= TAHOE_BOUNDS.minZ - reach &&
    dz <= TAHOE_BOUNDS.maxZ + reach
  );
}

const colors = MATERIALS.map((m) =>
  [1, 3, 5].map((i) => parseInt(m.color.slice(i, i + 2), 16) / 255),
);

// A cartesian distance grid has long, narrow cells along the two sight axes.
// Sample the actual shore profile across those strips and split the widest
// errors before triangulating. Each split is a shared grid line, including
// across neighbouring cells. Limit both probes and added lines independently of map size.
function shoreAxis(terrain, cx, cz, axis, alongX, limit = 8) {
  const refined = [...axis];
  const candidates = [];
  function evaluate(a, b) {
    if (b - a <= 24 || a < -2500 || b > 2500) return;
    let wet = false,
      dry = false,
      error = 0;
    for (const cross of [-128, -96, -64, -32, 0, 32, 64, 96, 128]) {
      const heights = [];
      for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
        const along = a + (b - a) * fraction;
        const column = terrain.getColumn(
          cx + (alongX ? along : cross),
          cz + (alongX ? cross : along),
        );
        const isWater = column.waterLevel > column.height;
        wet ||= isWater;
        dry ||= !isWater;
        heights.push(isWater ? column.waterLevel : column.height);
      }
      for (let i = 1; i < 4; i++)
        error = Math.max(
          error,
          Math.abs(heights[i] - (heights[0] + ((heights[4] - heights[0]) * i) / 4)),
        );
    }
    if (wet && dry && error > 1.5)
      candidates.push({ a, b, score: error / (1 + Math.abs(a + b) / 2000) });
  }
  for (let i = 1; i < axis.length; i++) evaluate(axis[i - 1], axis[i]);
  for (let count = 0; count < limit && candidates.length; count++) {
    candidates.sort((a, b) => a.score - b.score);
    const { a, b } = candidates.pop(),
      mid = (a + b) / 2;
    refined.push(mid);
    evaluate(a, mid);
    evaluate(mid, b);
  }
  return refined.sort((a, b) => a - b);
}

// A shared indexed mesh affords extra shoreline samples without duplicating all
// six attributes for each triangle corner. Adjacent cells share the same shore
// crossing, so a bank meets the horizontal water surface at the surveyed edge.
export function buildSurveyMesh(terrain, cx, cz, coarse) {
  const zones = coarse
    ? [
        [16, 4],
        [32, 4],
        [64, 5],
        [96, 5],
        [192, 5],
        [512, 4],
        [1024, 4],
        [2048, 3],
        [4096, 8],
      ]
    : [
        [8, 8],
        [32, 7],
        [64, 8],
        [96, 5],
        [192, 6],
        [384, 5],
        [768, 4],
        [1536, 4],
        [3072, 5],
        [6144, 4],
      ];
  const outward = [];
  let radius = 0;
  for (const [stride, count] of zones)
    for (let i = 0; i < count; i++) outward.push((radius += stride));
  const axis = [...outward.map((v) => -v).reverse(), 0, ...outward];
  const origin = terrain.preset === 'luma' && terrain.frame.toLocal(0, 0);
  const city = origin && lumaCanalSurface(terrain, origin, colors);
  const cityVertices = city ? city.vertices.length / 6 : 0;
  // Reserve the static city patch, its two borders on each axis, and all four
  // possible dynamic vertices per remaining grid cell before refining shores.
  const maxAxis = Math.floor((Math.sqrt(65536 - cityVertices) + 1) / 2);
  const refinements = city ? Math.min(8, maxAxis - axis.length - 2) : 8;
  const axisX = shoreAxis(terrain, cx, cz, axis, true, refinements);
  const axisZ = shoreAxis(terrain, cx, cz, axis, false, refinements);
  if (city) {
    for (const [grid, offset] of [
      [axisX, origin.x - cx],
      [axisZ, origin.z - cz],
    ]) {
      for (const bound of [-cityLimit, cityLimit])
        if (!grid.includes(bound + offset)) grid.push(bound + offset);
      grid.sort((a, b) => a - b);
    }
  }
  // The flat airport needs explicit edges even when a distant grid cell is
  // hundreds of metres wide. Five extra lines per axis fit the 16-bit mesh.
  const lines = terrain.airport?.meshLines;
  if (lines) {
    const origin = terrain.frame.toLocal(0, 0);
    if (
      origin &&
      lines.x.some((x) => Math.abs(cx - origin.x - x) < 8000) &&
      lines.z.some((z) => Math.abs(cz - origin.z - z) < 8000)
    ) {
      for (const [grid, edges, offset] of [
        [axisX, lines.x, origin.x - cx],
        [axisZ, lines.z, origin.z - cz],
      ]) {
        for (const edge of edges) if (!grid.includes(edge + offset)) grid.push(edge + offset);
        grid.sort((a, b) => a - b);
      }
    }
  }
  const width = axisX.length,
    height = axisZ.length;
  const vertices = [],
    indices = [];
  const points = [],
    right = new Int32Array(width * height).fill(-1),
    down = new Int32Array(width * height).fill(-1);
  const frame = terrain.frame;
  function sample(x, z) {
    // Cells in this hole are rendered by the shared town patch. The frame's
    // regular vertex indices still address them; no voxel sampling is needed.
    if (city && Math.abs(x - origin.x) < cityLimit && Math.abs(z - origin.z) < cityLimit) {
      return { x, z, y: terrain.seaLevel + 1, water: true, color: colors[BLOCK.WATER] };
    }
    const outsideX = x === frame.maxX || (city && x === origin.x - cityLimit);
    const outsideZ = z === frame.maxZ || (city && z === origin.z - cityLimit);
    const column = terrain.getColumn(outsideX ? x - 1 : x, outsideZ ? z - 1 : z);
    const water = column.waterLevel > column.height;
    const color = colors[water ? BLOCK.WATER : column.surface];
    return { x, z, y: (water ? column.waterLevel : column.height) + 1, water, color };
  }
  function vertex(p) {
    const index = vertices.length / 6;
    vertices.push(p.x, p.y, p.z, ...p.color);
    return index;
  }
  for (const dz of axisZ)
    for (const dx of axisX) {
      const point = sample(cx + dx, cz + dz);
      vertex(point);
      points.push(point);
    }

  function splitEdge(a, b, refine) {
    if (a.water !== b.water) {
      let wet = a.water ? a : b,
        dry = a.water ? b : a;
      for (let i = 0; i < 5; i++) {
        const mid = sample((wet.x + dry.x) / 2, (wet.z + dry.z) / 2);
        if (mid.water) wet = mid;
        else dry = mid;
      }
      return vertex(wet);
    }
    if (refine) {
      const mid = sample((a.x + b.x) / 2, (a.z + b.z) / 2);
      if (mid.water !== a.water || Math.abs(mid.y - (a.y + b.y) / 2) > 3) return vertex(mid);
    }
    return -1;
  }
  for (let z = 0; z < height; z++)
    for (let x = 0; x < width; x++) {
      const i = z * width + x;
      const refine = Math.max(Math.abs(axisX[x]), Math.abs(axisZ[z])) < 5000;
      if (x + 1 < width) right[i] = splitEdge(points[i], points[i + 1], refine);
      if (z + 1 < height) down[i] = splitEdge(points[i], points[i + width], refine);
    }

  // A corner, two shared edge points and a center per cell form at most
  // (2*width-1)*(2*height-1) vertices. Reserve them before spending 16-bit indices on relief.
  let shoreDetails = 65536 - cityVertices - (2 * width - 1) * (2 * height - 1);
  function shoreTriangle(a, b, c) {
    if (shoreDetails <= 0) {
      indices.push(a, b, c);
      return;
    }
    const ia = a * 6,
      ib = b * 6,
      ic = c * 6;
    const point = sample(
      (vertices[ia] + vertices[ib] + vertices[ic]) / 3,
      (vertices[ia + 2] + vertices[ib + 2] + vertices[ic + 2]) / 3,
    );
    const plane = (vertices[ia + 1] + vertices[ib + 1] + vertices[ic + 1]) / 3;
    if (Math.abs(point.y - plane) <= 2) {
      indices.push(a, b, c);
      return;
    }
    // A small island or cliff can rise inside a single mixed shoreline triangle.
    // Sampling its interior preserves the edge shared with the next triangle.
    shoreDetails--;
    const mid = vertex(point);
    indices.push(a, b, mid, b, c, mid, c, a, mid);
  }

  for (let z = 0; z < height - 1; z++)
    for (let x = 0; x < width - 1; x++) {
      const a = z * width + x,
        b = a + 1,
        d = a + width,
        c = d + 1;
      const nw = points[a],
        se = points[c];
      if (
        city &&
        nw.x >= origin.x - cityLimit &&
        se.x <= origin.x + cityLimit &&
        nw.z >= origin.z - cityLimit &&
        se.z <= origin.z + cityLimit
      )
        continue;
      if (!frame.contains(nw.x, nw.z) || !frame.contains(se.x - 1, se.z - 1)) continue;
      const split = down[a] >= 0 || right[d] >= 0 || down[b] >= 0 || right[a] >= 0;
      let middle;
      if (split || Math.max(Math.abs(axisX[x]), Math.abs(axisZ[z])) < 5000)
        middle = sample((nw.x + se.x) / 2, (nw.z + se.z) / 2);
      if (split || (middle && Math.abs(middle.y - (nw.y + se.y) / 2) > 4)) {
        const center = vertex(middle);
        const border = [a, down[a], d, right[d], c, down[b], b, right[a]].filter((i) => i >= 0);
        const coast =
          (nw.water !== se.water || nw.water !== points[b].water || nw.water !== points[d].water) &&
          Math.max(Math.abs(axisX[x]), Math.abs(axisZ[z])) < 2500;
        for (let j = 0; j < border.length; j++) {
          const start = border[j],
            end = border[(j + 1) % border.length];
          if (coast) shoreTriangle(center, start, end);
          else indices.push(center, start, end);
        }
      } else indices.push(a, d, c, a, c, b);
    }
  if (city) {
    const offset = vertices.length / 6;
    for (let i = 0; i < city.vertices.length; i += 6) {
      const v = city.vertices;
      vertices.push(v[i] + origin.x, v[i + 1], v[i + 2] + origin.z, v[i + 3], v[i + 4], v[i + 5]);
    }
    for (const index of city.indices) indices.push(index + offset);
  }
  return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) };
}
