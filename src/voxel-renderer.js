import { BLOCK, MATERIALS, WORLD_SIZE, CHUNK_SIZE, SEA_LEVEL } from './terrain.js';
import { SurveyHorizon, LiveChunkCoverage, liveCoverageGLSL } from './airport-horizon.js';
import { LumaGroves } from './luma-groves.js';
import { buildMesh } from './voxel-mesh.js';
import { fixtureBoxes } from './workshop.js';
import { architectureCollisionBoxes } from './architecture-shapes.js';
import {
  buildSurveyMesh,
  surveyInView,
  TahoeSurfaceMaps,
  LumaSurfaceMaps,
  surveyVaryings,
  surveyVertexUniforms,
  surveyProjection,
  surveyFragmentUniforms,
  surveyColor,
} from './tahoe-landscape.js';
import { ShadowVolume, shadowGLSL } from './voxel-shadows.js';
import { materialPatterns } from './material-patterns.js';
import { LampField, lampGLSL } from './lamp-light.js';
import { AirfieldSignals, beaconGLSL } from './airfield-signals.js';
import { lightAt } from './world-clock.js';
export { viewBasis } from './camera.js';

const PROFILES = {
  performance: {
    radius: 4,
    horizon: 192,
    step: 16,
    density: 1,
    scale: 0.72,
    width: 1120,
    height: 720,
    fog: 112,
  },
  balanced: {
    radius: 6,
    horizon: 256,
    step: 8,
    density: 1.25,
    scale: 1,
    width: 1600,
    height: 1000,
    fog: 165,
  },
  high: {
    radius: 7,
    horizon: 320,
    step: 8,
    density: 1.5,
    scale: 1,
    width: 1920,
    height: 1200,
    fog: 185,
  },
};
const FOCAL_LENGTH = 1 / Math.tan((72 * Math.PI) / 360);
const CAMERA = `
uniform vec3 eye, rightV, upV, forwardV;
uniform vec2 lens;
vec4 project(vec3 world) {
  vec3 p = world - eye;
  float depth = dot(p, forwardV);
  return vec4(dot(p,rightV)*lens.x, dot(p,upV)*lens.y, 1.00016*depth - 0.08001, depth);
}`;

const terrainVertex = `
attribute vec3 pos;
attribute vec2 uv;
attribute float face, material, shade;
uniform vec3 origin;
uniform FRAG_PREC vec2 beaconAxis;
uniform vec3 breeze;
${CAMERA}
varying FRAG_PREC vec2 tile;
varying FRAG_PREC vec3 world, offset;
varying FRAG_PREC float side, kind, ao;
void main() {
  vec3 position = pos + origin;
  if (material == ${BLOCK.BEACON_WHITE}. || material == ${BLOCK.BEACON_GREEN}.) {
    vec2 pivot = floor(pos.xz) + .5;
    vec2 d = pos.xz - pivot;
    position.xz = origin.xz + pivot + vec2(dot(d,vec2(beaconAxis.x,-beaconAxis.y)),
                                           dot(d,beaconAxis.yx));
  }
  if (shade < 0.) {
    float bend = max(0., -shade - 1.);
    float ripple = .65 + .35*sin(breeze.z*1.3 + position.x*.48 + position.z*.27);
    position.xz += breeze.xy * (.018 * bend * bend * ripple);
  }
  offset = position - eye;
  #ifdef LIMITED_FRAGMENT_PRECISION
  world = pos + mod(origin, 64.);
  #else
  world = position;
  #endif
  tile = uv;
  side = face;
  kind = material;
  ao = shade < 0. ? 1. : shade;
  gl_Position = project(position);
}`;

function glColor(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return (
    'vec3(' + [n >> 16, (n >> 8) & 255, n & 255].map((c) => (c / 255).toFixed(4)).join(',') + ')'
  );
}
const palette = MATERIALS.filter(
  (m) =>
    (!m.fixture || m.flora) &&
    !m.species &&
    !m.boat &&
    !m.aircraft &&
    !m.action &&
    !m.cart &&
    !m.car,
)
  .map((m) => 'if (id == ' + m.id + ') return ' + glColor(m.color) + ';')
  .join('\n');
// The same sky, twilight and ambient colors reach the horizon, nearby blocks,
// water and actors. Shadow-capable devices also trace along this sun direction.
const CLOCK_LIGHT = `
uniform vec3 sunlight;
uniform vec2 skyLevels;
vec3 horizonColor() {
  vec3 clear = mix(vec3(.115,.15,.23), vec3(.74,.83,.81), skyLevels.x);
  return mix(clear, vec3(.89,.57,.39), skyLevels.y*.84);
}
vec3 ambientLight() {
  vec3 fill = mix(vec3(.19,.23,.33), vec3(.79,.84,.91), skyLevels.x);
  return mix(fill, vec3(.65,.57,.60), skyLevels.y*.65);
}
vec3 ambientWater() {
  return vec3(.15,.43,.48) * mix(vec3(.28,.38,.48), vec3(1.), skyLevels.x);
}
vec3 terrainTint() {
  return mix(vec3(.30,.36,.51), vec3(1.), skyLevels.x) *
    mix(vec3(1.),vec3(1.,.83,.73),skyLevels.y);
}`;
const DEFAULT_LIGHTING = lightAt(840);
const localUniforms = [
  'lampMap',
  'lampOrigin',
  'beamOrigin',
  'beamDirection',
  'beaconA',
  'beaconB',
  'beaconAxis',
  'beaconLimits',
];
const emissiveIds =
  MATERIALS.filter((m) => m.emissive)
    .map((m) => 'id == ' + m.id)
    .join(' || ') || 'false';
const terrainFragment = (traced, tahoe, luma) => `
precision FRAG_PREC float;
varying FRAG_PREC vec2 tile;
varying FRAG_PREC vec3 world, offset;
varying FRAG_PREC float side, kind, ao;
uniform float time, submerged, fogEnd;
${CLOCK_LIGHT}
${lampGLSL}
${beaconGLSL}
${traced ? shadowGLSL : ''}
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx)*.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 baseColor(int id) {
  ${palette}
  return vec3(0.6);
}
void main() {
  int id = int(kind+.5);
  int f = int(side+.5);
  vec2 pix = floor(clamp(tile, .001, .999) * 16.);
  vec2 block = floor(world.xz+vec2(.001)) + floor(world.y+.001)*vec2(3., 7.);
  #ifdef LIMITED_FRAGMENT_PRECISION
  block = mod(block, 64.);
  #endif
  float grain = hash(pix + block * 12.);
  float fleck = hash(floor(pix*.5) + block * 7.);
  float variation = hash(block) - .5;
  vec3 color = baseColor(id);
  float pattern = (grain-.5)*.10 + (fleck-.5)*.065;
  if (id == ${BLOCK.GRASS} && f != 2) {
    if (f == 3 || pix.y < 9.0 + floor(hash(vec2(pix.x, block.x)) * 4.0)) {
      color = baseColor(${BLOCK.DIRT});
      if (fleck > .96) color = mix(color, baseColor(${BLOCK.STONE}), .33);
    }
  }
  if (id == ${BLOCK.WOOD} || (id >= ${BLOCK.CEDAR_LOG} && id <= ${BLOCK.MAPLE_LOG})) {
    if (f == 2 || f == 3) {
      float ring = mod(floor(max(abs(pix.x-7.5),abs(pix.y-7.5))),3.);
      color = mix(color, vec3(.74,.55,.31), .55);
      pattern += ring*.04;
    } else {
      pattern += (hash(vec2(pix.x, floor((pix.y + block.x)*.2))) - .5)*.19;
    }
  }
  if (id == ${BLOCK.PLANKS}) {
    float row = floor(pix.y/4.);
    float joint = mod(pix.x + row*7.,16.);
    if (mod(pix.y,4.) < .5 || joint < .5) color *= .72;
  }
  if (id == ${BLOCK.BRICK}) {
    float row = floor(pix.y/4.);
    if (mod(pix.y,4.) < .5 || mod(pix.x + row*4.,8.) < .5) color = mix(color,vec3(.65,.59,.50),.68);
  }
  if (id == ${BLOCK.GRAVEL}) pattern *= 2.3;
  if (id == ${BLOCK.LEAVES} || (id >= ${BLOCK.CEDAR_LEAVES} && id <= ${BLOCK.MAPLE_LEAVES})) {
    pattern += (fleck-.5)*.16;
    if (fleck < .1) color *= .80;
  }
  if (f == 6) {
    float x = pix.x-7.5, y = pix.y;
    if (id == ${BLOCK.FERN} || id == ${BLOCK.SCRUB}) {
      float height = 10.5-abs(x-1.)*.5;
      float branch = mod(y-abs(x)*.68+12.,3.);
      if (!(abs(x) < 1.2 && y < 13.) && !(y < height && branch < 1.6 && y > abs(x)*.55)) discard;
      color = id == ${BLOCK.SCRUB} ? baseColor(id)*(.7+.35*tile.y) : mix(vec3(.21,.37,.18), vec3(.46,.66,.25), tile.y);
    } else {
      bool leaf = floor((y+1.)*.5) == floor(abs(x)) && y < 6. && abs(x)<4.;
      bool flower = (abs(x)<1.6 && y > 8. && y < 14.) || (abs(x)<3.6 && y > 9. && y < 13.);
      if (!leaf && !flower && !(abs(x)<1. && y<12.)) discard;
      color = flower ? (abs(x)<1.2 && abs(y-11.)<1.4 ? vec3(.93,.61,.17) : vec3(.97,.88,.60)) : vec3(.27,.44,.20);
    }
  }
  ${materialPatterns}
  ${
    tahoe
      ? `
  if (id == ${BLOCK.GRANITE} || id == ${BLOCK.STONE}) {
    color = mix(vec3(.49,.50,.48),vec3(.65,.64,.60),fleck);
    pattern = (grain-.5)*.095;
  } else if (id == ${BLOCK.LEAVES}) {
    color = vec3(.175,.32,.235);
    pattern *= .75;
  } else if (id == ${BLOCK.GRASS} && f == 2) {
    color = vec3(.405,.485,.32);
  } else if (id == ${BLOCK.SNOW}) {
    color = vec3(.80,.84,.84);
  }`
      : ''
  }
  float distanceToEye = length(offset);
  pattern *= 1.-.83*smoothstep(16.,66.,distanceToEye);
  float emission = (${emissiveIds}) ? 1. : 0.;
  if (id == ${BLOCK.WATER}) {
    vec2 waterPlane = f==2 || f==3 ? world.xz : vec2(world.x+world.z, world.y+time*.7);
    vec2 waterPixel=floor(waterPlane*12.)/12.;
    float drift = sin(waterPixel.x*.62+waterPixel.y*.21+time*.44);
    float ripple = sin(waterPixel.y*4.1+waterPixel.x*.71+drift+time*.85);
    float glint = smoothstep(.86,.98,ripple)*smoothstep(.14,.92,drift);
    color = ${
      tahoe
        ? 'mix(vec3(.27,.56,.54),vec3(.115,.34,.455),ao)'
        : luma
          ? 'mix(vec3(.37,.81,.73),vec3(.065,.54,.60),ao)'
          : 'mix(vec3(.38,.70,.62),vec3(.14,.46,.50),ao)'
    };
    color *= 1.+.035*ripple;
    if (f==2) color+=vec3(.09,.09,.07)*glint;
    pattern *= .15;
  } else if (id == ${BLOCK.LAVA}) {
    vec2 flowPlane = f==2 || f==3 ? world.xz : vec2(world.x+world.z, world.y+time*.24);
    vec2 p = floor(flowPlane*14.)/14.;
    float seam = abs(sin(p.x*4.6 + sin(p.y*4.1 + time*.36))
                   + .72*sin(p.y*5.7 + sin(p.x*3.6 - time*.28)));
    vec3 crust = mix(vec3(.38,.095,.055), vec3(.83,.19,.045), smoothstep(.3,1.4,seam));
    color = mix(vec3(1.,.76,.17), crust, smoothstep(.11,.64,seam));
    emission = .88;
    pattern *= .10;
  }
  vec3 normal = f==0 ? vec3(1,0,0) : f==1 ? vec3(-1,0,0) : f==3 ? vec3(0,-1,0) :
                f==4 ? vec3(0,0,1) : f==5 ? vec3(0,0,-1) : vec3(0,1,0);
  float direct = max(dot(normal, sunlight), 0.) * smoothstep(-.015,.09,sunlight.y);
  float moon = max(dot(normal, -sunlight), 0.) * smoothstep(.02,.32,-sunlight.y);
  ${traced ? 'if (direct > 0.) direct *= skyVisibility(world,sunlight); else if (moon > 0.) moon *= skyVisibility(world,-sunlight);' : ''}
  vec3 sunshine = mix(vec3(.69,.55,.38), vec3(.92,.47,.22), skyLevels.y);
  vec3 light = ambientLight() * (.87 + .12*normal.y) + direct * sunshine;
  light += vec3(.13,.21,.34)*moon + localLight(offset, normal) + beaconLight(offset);
  color *= mix(light, vec3(1.), emission) * (1. + pattern + variation*.054) * mix(.77,1.,ao);
  float fog = smoothstep(30.,fogEnd,distanceToEye)*.92;
  vec3 haze = horizonColor();
  if (submerged > .5) {
    fog = max(fog,smoothstep(1.,20.,distanceToEye));
    haze = ambientWater();
  }
  float alpha = 1.;
  if (id == ${BLOCK.GLASS}) {
    vec2 edge = min(tile,1.-tile);
    float rim = 1.-smoothstep(.012,.033,min(edge.x,edge.y));
    float glancing = pow(1.-abs(dot(normal,normalize(offset))),3.);
    float sheen = .12*(1.-smoothstep(.006,.024,abs(.63*tile.x-tile.y+.18)));
    alpha = .14 + .25*glancing + .55*rim + sheen;
    color = mix(vec3(.53,.75,.79),vec3(.27,.34,.35),rim) * light;
  }
  gl_FragColor = vec4(mix(color, haze, fog), alpha);
}`;

const skyVertex = `attribute vec2 pos; varying FRAG_PREC vec2 screen; void main() {screen=pos; gl_Position=vec4(pos,1.,1.);}`;
const skyFragment = `
precision FRAG_PREC float;
varying FRAG_PREC vec2 screen;
uniform vec3 rightV, upV, forwardV, eye;
uniform vec2 lens;
uniform float time, submerged;
${CLOCK_LIGHT}
float hash(vec2 p) {
  vec3 v = fract(vec3(p.xyx)*.1031);
  v += dot(v,v.yzx+33.33);
  return fract((v.x+v.y)*v.z);
}
float noise(vec2 p) {
  vec2 a=floor(p), b=fract(p); b=b*b*(3.-2.*b);
  return mix(mix(hash(a),hash(a+vec2(1.,0.)),b.x),mix(hash(a+vec2(0.,1.)),hash(a+1.),b.x),b.y);
}
void main() {
  vec3 ray = normalize(forwardV + rightV*screen.x/lens.x + upV*screen.y/lens.y);
  vec3 zenith = mix(vec3(.035,.050,.11),vec3(.32,.60,.77),skyLevels.x);
  zenith = mix(zenith,vec3(.28,.33,.52),skyLevels.y*.62);
  vec3 sky = mix(horizonColor(),zenith,smoothstep(-.015,.80,ray.y));
  float sun = max(dot(ray,sunlight),0.);
  float disc = 1.-smoothstep(.023,.029,length(ray-sunlight));
  sky += mix(vec3(.17,.13,.06),vec3(.46,.22,.07),skyLevels.y) * pow(sun,18.);
  sky = mix(sky,mix(vec3(1.,.97,.81),vec3(1.,.82,.52),skyLevels.y),
            disc*smoothstep(-.04,.01,sunlight.y));
  if (ray.y > .015) {
    if (sunlight.y < -.02) {
      float night = 1.-smoothstep(-.22,-.02,sunlight.y);
      vec2 stars = ray.xz / (1.+ray.y) * 107.;
      vec2 cell = floor(stars);
      float stellar = hash(cell);
      vec2 center = .2+.6*vec2(hash(cell+2.7),hash(cell-6.1));
      float spot = 1.-smoothstep(.025,.12,length(fract(stars)-center));
      sky += vec3(.73,.79,.90)*spot*step(.94,stellar)*
             night*smoothstep(.02,.3,ray.y);
      float moon = 1.-smoothstep(.019,.024,length(ray+sunlight));
      sky = mix(sky,vec3(.83,.88,.89),moon*(1.-skyLevels.x));
    }
    vec2 cloud = floor((ray.xz * (90./ray.y) + eye.xz + vec2(time*.45,0.))*.20)*.12;
    float field = noise(cloud*.5)*.75 + noise(cloud*1.5)*.25;
    vec3 cloudTint = mix(vec3(.14,.17,.26),vec3(.93,.94,.87),skyLevels.x);
    cloudTint = mix(cloudTint,vec3(.91,.69,.60),skyLevels.y*.60);
    if (field>.62) sky = mix(sky,cloudTint,smoothstep(.62,.74,field)*smoothstep(.02,.19,ray.y)*.75);
  }
  if (submerged>.5) sky=ambientWater();
  gl_FragColor=vec4(sky,1.);
}`;
const lumaVaryings = 'varying FRAG_PREC vec2 coastUV, cityUV;';
const distantVertex = (tahoe, luma) => `
attribute vec3 pos, tint;
${CAMERA}
varying mediump vec3 color;
varying mediump vec3 offset;
${tahoe ? surveyVaryings + surveyVertexUniforms : luma ? lumaVaryings + surveyVertexUniforms : ''}
void main() {
  color=tint;
  ${
    tahoe
      ? surveyProjection
      : luma
        ? `vec2 grid = pos.xz + surveyOrigin;
  coastUV = (grid + vec2(6437.)) / 12874.;
  cityUV = (grid + vec2(1609.)) / 3218.;`
        : ''
  }
  offset=(pos-eye)/1024.;
  gl_Position=project(pos);
  // A separate depth pass lets the horizon reach tens of kilometres while
  // nearby blocks keep their original depth precision.
  gl_Position.z=gl_Position.w-.08;
}`;
const distantFragment = (tahoe, luma) => `
precision mediump float;
varying mediump vec3 color;
varying mediump vec3 offset;
uniform float submerged, innerRadius, fogEnd;
${
  tahoe
    ? surveyVaryings + surveyFragmentUniforms + liveCoverageGLSL
    : luma
      ? lumaVaryings +
        liveCoverageGLSL +
        `
uniform sampler2D basinMap, townMap;
uniform vec2 mapReady;
bool insideMap(vec2 uv) { return all(greaterThanEqual(uv,vec2(0.))) && all(lessThanEqual(uv,vec2(1.))); }
`
      : ''
}
${CLOCK_LIGHT}
void main() {
  float dist=length(offset);
  ${
    tahoe
      ? 'if ((airportReady>.5 && insideMap(airportUV)) || (townReady>.5 && insideMap(townUV))) { if(liveSurface(offset)) discard; } else if(dist<innerRadius/1024.) discard;'
      : luma
        ? 'if(liveSurface(offset)) discard;'
        : 'if(dist<innerRadius/1024.) discard;'
  }
  vec3 haze=horizonColor();
  float fog=smoothstep(.0293,fogEnd,dist)*.92;
  vec3 surface=color;
  ${
    tahoe
      ? surveyColor +
        `
  float aerial = 1.-exp(-dist*.029);
  fog = max(fog, aerial*.80);
  haze = mix(haze, vec3(.65,.75,.80)*terrainTint(),.38);
  `
      : luma
        ? `
    if (mapReady.x > .5 && insideMap(coastUV)) surface=texture2D(basinMap,coastUV).rgb;
    if (mapReady.y > .5 && insideMap(cityUV)) surface=texture2D(townMap,cityUV).rgb;
    if (color.r < 0.) surface=abs(color);
    fog=max(fog, .72*(1.-exp(-dist*.24)));
    `
        : ''
  }
  if (submerged>.5) {haze=ambientWater(); fog=1.;}
  gl_FragColor=vec4(mix(surface*terrainTint(),haze,fog),1.);
}`;

// A coarse height mesh carries the horizon beyond the full-resolution chunks.
function distantLandscape(terrain, cx, cz, { horizon: span, step }) {
  const axis = [];
  for (let offset = -span; offset <= span; offset += step) axis.push(offset);
  const width = axis.length;
  const waterline = terrain.seaLevel ?? SEA_LEVEL;
  const samples = [],
    output = [];
  for (let iz = 0; iz < width; iz++)
    for (let ix = 0; ix < width; ix++) {
      const x = cx + axis[ix],
        z = cz + axis[iz];
      const column = terrain.getColumn(
        x === terrain.frame?.maxX ? x - 1 : x,
        z === terrain.frame?.maxZ ? z - 1 : z,
      );
      samples.push({
        x,
        z,
        y: Math.max(column.waterLevel ?? waterline, column.height) + 1,
        id: column.height < (column.waterLevel ?? waterline) ? BLOCK.WATER : column.surface,
      });
    }
  const colors = MATERIALS.map((m) =>
    [1, 3, 5].map((i) => parseInt(m.color.slice(i, i + 2), 16) / 255),
  );
  for (let z = 0; z < width - 1; z++)
    for (let x = 0; x < width - 1; x++) {
      const i = z * width + x;
      const a = samples[i],
        b = samples[i + 1],
        c = samples[i + width + 1],
        d = samples[i + width];
      if (
        terrain.frame
          ? !terrain.frame.contains(a.x, a.z) || !terrain.frame.contains(c.x - 1, c.z - 1)
          : a.x < 0 || a.z < 0 || c.x > WORLD_SIZE || c.z > WORLD_SIZE
      )
        continue;
      const slopeX = (b.y - a.y) / (b.x - a.x),
        slopeZ = (d.y - a.y) / (d.z - a.z);
      const shade =
        0.73 +
        0.36 * Math.max(0, (0.9 + 0.32 * slopeX + 0.29 * slopeZ) / Math.hypot(1, slopeX, slopeZ));
      for (const v of [a, d, c, a, c, b]) {
        const col = colors[v.id];
        output.push(v.x, v.y, v.z, col[0] * shade, col[1] * shade, col[2] * shade);
      }
    }
  return new Float32Array(output);
}
// Actors share a world-space, pre-shaded triangle stream; one draw handles the herd and avatar.
const actorVertex = `
attribute vec3 pos, tint;
${CAMERA}
varying FRAG_PREC vec3 color, offset;
void main() { color=tint; offset=pos-eye; gl_Position=project(pos); }`;
const actorFragment = (traced) => `
precision FRAG_PREC float;
varying FRAG_PREC vec3 color, offset;
uniform float submerged, fogEnd;
${CLOCK_LIGHT}
${lampGLSL}
${beaconGLSL}
${traced ? 'uniform highp vec3 eye;\n' + shadowGLSL : ''}
void main() {
  float dist = length(offset);
  float fog = smoothstep(30.,fogEnd,dist)*.92;
  vec3 haze = horizonColor();
  if (submerged>.5) { fog=max(fog,smoothstep(1.,20.,dist)); haze=ambientWater(); }
  vec3 lit = color * (terrainTint() + vec3(.035,.07,.12)*smoothstep(.02,.32,-sunlight.y));
  ${traced ? 'if (sunlight.y > .01) lit *= mix(vec3(.66,.72,.80),vec3(1.05,1.02,.97),skyVisibility(offset+eye,sunlight));' : ''}
  lit += color * (localLight(offset, vec3(0.,0.,0.)) + beaconLight(offset));
  gl_FragColor=vec4(mix(lit,haze,fog),1.);
}`;
const lineVertex = `attribute vec3 pos; uniform vec3 origin, extent; ${CAMERA}
void main(){gl_Position=project(origin+pos*extent+(pos-.5)*.006);}`;
const lineFragment = `precision mediump float; void main(){gl_FragColor=vec4(1.,.89,.56,.94);}`;

function createProgram(gl, vs, fs, attributes, uniforms) {
  // Vertex highp is mandatory in WebGL 1. Keep projection at that precision:
  // mediump world coordinates can round two adjacent blocks to the same point.
  const highp = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision;
  const header = highp
    ? '#define FRAG_PREC highp\n'
    : '#define FRAG_PREC mediump\n#define LIMITED_FRAGMENT_PRECISION\n';
  vs = header + 'precision highp float;\n' + vs;
  fs = header + fs;
  const shaders = [];
  const program = gl.createProgram();
  try {
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const shader = gl.createShader(type);
      shaders.push(shader);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(program));
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  } finally {
    for (const s of shaders) gl.deleteShader(s);
  }
  const result = { program };
  for (const a of attributes) result[a] = gl.getAttribLocation(program, a);
  for (const u of uniforms) result[u] = gl.getUniformLocation(program, u);
  return result;
}

function makeBuffer(gl, data, target = gl.ARRAY_BUFFER) {
  const buffer = gl.createBuffer();
  gl.bindBuffer(target, buffer);
  gl.bufferData(target, data, gl.STATIC_DRAW);
  return buffer;
}

function lineVertices() {
  const points = [];
  for (let a = 0; a < 3; a++)
    for (let b = 0; b < 2; b++)
      for (let c = 0; c < 2; c++) {
        const p = [0, 0, 0];
        p[(a + 1) % 3] = b;
        p[(a + 2) % 3] = c;
        points.push(...p);
        p[a] = 1;
        points.push(...p);
      }
  return new Float32Array(points);
}

export class VoxelRenderer {
  constructor(canvas, store, quality = 'balanced') {
    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      powerPreference: quality === 'performance' ? 'low-power' : 'default',
    });
    if (!gl)
      throw new Error(
        'Voxelia needs WebGL. Enable hardware acceleration in your browser, then reload.',
      );
    this.canvas = canvas;
    this.gl = gl;
    this.store = store;
    this.meshes = new Map();
    this.lamps = new LampField(gl);
    this.signals = new AirfieldSignals(gl, CAMERA, createProgram);
    const tahoe = store.terrain.preset === 'tahoe';
    const luma = store.terrain.preset === 'luma';
    this.queue = [];
    this.center = '';
    const camera = ['eye', 'lens', 'rightV', 'upV', 'forwardV', 'sunlight', 'skyLevels'];
    this.materialProgram = (traced) =>
      createProgram(
        gl,
        terrainVertex,
        terrainFragment(traced, tahoe, luma),
        ['pos', 'uv', 'face', 'material', 'shade'],
        [
          ...camera,
          'origin',
          'breeze',
          'time',
          'submerged',
          'fogEnd',
          'occupancy',
          'shadowOrigin',
          ...localUniforms,
        ],
      );
    this.actorProgram = (traced) =>
      createProgram(
        gl,
        actorVertex,
        actorFragment(traced),
        ['pos', 'tint'],
        [...camera, 'submerged', 'fogEnd', 'occupancy', 'shadowOrigin', ...localUniforms],
      );
    this.terrain = this.materialProgram(false);
    this.actor = this.actorProgram(false);
    this.actorData = gl.createBuffer();
    this.sky = createProgram(gl, skyVertex, skyFragment, ['pos'], [...camera, 'time', 'submerged']);
    this.line = createProgram(
      gl,
      lineVertex,
      lineFragment,
      ['pos'],
      [...camera, 'origin', 'extent'],
    );
    this.distant = createProgram(
      gl,
      distantVertex(tahoe, luma),
      distantFragment(tahoe, luma),
      ['pos', 'tint'],
      [
        ...camera,
        'submerged',
        'innerRadius',
        'fogEnd',
        'surveyOrigin',
        'basinMap',
        'emeraldMap',
        'airportMap',
        'airportReady',
        'townMap',
        'townReady',
        'keysMap',
        'keysReady',
        'chunkMask',
        'eyeInChunk',
        'mapReady',
      ],
    );
    this.landscape = null;
    this.coverage = tahoe || luma ? new LiveChunkCoverage(gl) : null;
    this.groves = luma ? new LumaGroves(gl, createProgram, CAMERA, CLOCK_LIGHT) : null;
    this.airportHorizon = tahoe ? new SurveyHorizon(gl, createProgram, CAMERA, CLOCK_LIGHT) : null;
    this.townHorizon =
      tahoe || luma ? new SurveyHorizon(gl, createProgram, CAMERA, CLOCK_LIGHT, 'town') : null;
    this.surveyMaps = tahoe ? new TahoeSurfaceMaps(gl) : luma ? new LumaSurfaceMaps(gl) : null;
    this.skyData = makeBuffer(gl, new Float32Array([-1, -1, 3, -1, -1, 3]));
    this.lineData = makeBuffer(gl, lineVertices());
    this.canTrace = !!gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision;
    this.setQuality(quality);
  }

  // Compile the heavier programs only on request. A driver may accept the base
  // shaders but reject the texture-walking fragment shader under its own limits.
  setQuality(requested) {
    let quality = Object.hasOwn(PROFILES, requested) ? requested : 'balanced';
    if (quality === 'high' && this.canTrace && !this.shadows) {
      try {
        this.tracedTerrain = this.materialProgram(true);
        this.tracedActor = this.actorProgram(true);
        this.shadows = new ShadowVolume(this.gl);
      } catch {
        if (this.tracedTerrain) this.gl.deleteProgram(this.tracedTerrain.program);
        if (this.tracedActor) this.gl.deleteProgram(this.tracedActor.program);
        this.tracedTerrain = this.tracedActor = null;
        this.canTrace = false;
      }
    }
    if (quality === 'high' && !this.canTrace) quality = 'balanced';
    if (this.quality !== quality) {
      this.quality = quality;
      this.profile = PROFILES[quality];
      this.center = '';
      this.clearLandscape();
    }
    return quality;
  }

  invalidate(x, z, relight = true) {
    this.groves?.invalidate(x, z);
    if (relight) this.lamps.invalidate(x, z);
    this.signals.tick = undefined;
    if (this.shadows) this.shadows.dirty = true;
    const cx = Math.floor(x / CHUNK_SIZE),
      cz = Math.floor(z / CHUNK_SIZE);
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        if (dx && (x & (CHUNK_SIZE - 1)) !== (dx < 0 ? 0 : CHUNK_SIZE - 1)) continue;
        if (dz && (z & (CHUNK_SIZE - 1)) !== (dz < 0 ? 0 : CHUNK_SIZE - 1)) continue;
        const key = cx + dx + ',' + (cz + dz),
          existing = this.meshes.get(key);
        if (existing) {
          this.gl.deleteBuffer(existing.buffer);
          this.meshes.delete(key);
        }
      }
    this.center = '';
  }

  clearLandscape() {
    if (this.landscape) {
      this.gl.deleteBuffer(this.landscape.buffer);
      if (this.landscape.elements) this.gl.deleteBuffer(this.landscape.elements);
      this.landscape = null;
    }
  }

  resetWorld() {
    this.lamps.dirty = true;
    for (const m of this.meshes.values()) this.gl.deleteBuffer(m.buffer);
    this.clearLandscape();
    this.meshes.clear();
    this.center = '';
    this.queue.length = 0;
    if (this.shadows) this.shadows.dirty = true;
  }

  stream(eye, forward) {
    const { radius } = this.profile;
    const cx = Math.floor(eye[0] / CHUNK_SIZE),
      cz = Math.floor(eye[2] / CHUNK_SIZE);
    const farX = Math.floor(cx / 4) * 64,
      farZ = Math.floor(cz / 4) * 64;
    if (this.landscape?.x !== farX || this.landscape?.z !== farZ) {
      this.clearLandscape();
      const terrain = this.store.terrain;
      const center = terrain.preset === 'luma' && terrain.frame.toLocal(0, 0);
      const nearSurvey =
        (terrain.preset === 'tahoe' && surveyInView(terrain.frame, farX, farZ)) ||
        (center && Math.abs(farX - center.x) < 10000 && Math.abs(farZ - center.z) < 10000);
      const survey =
        nearSurvey && buildSurveyMesh(terrain, farX, farZ, this.quality === 'performance');
      const data = survey ? survey.vertices : distantLandscape(terrain, farX, farZ, this.profile);
      this.landscape = {
        x: farX,
        z: farZ,
        buffer: makeBuffer(this.gl, data),
        elements: survey ? makeBuffer(this.gl, survey.indices, this.gl.ELEMENT_ARRAY_BUFFER) : null,
        count: survey ? survey.indices.length : data.length / 6,
      };
    }
    const center = cx + ',' + cz;
    const centerChanged = center !== this.center;
    if (centerChanged) {
      this.center = center;
      this.queue = [];
      for (const [key, mesh] of this.meshes)
        if (Math.hypot(mesh.cx - cx, mesh.cz - cz) > radius + 1) {
          this.gl.deleteBuffer(mesh.buffer);
          this.meshes.delete(key);
        }
      this.store.trim(cx, cz, radius + 2);
      for (let dz = -radius; dz <= radius; dz++)
        for (let dx = -radius; dx <= radius; dx++) {
          const x = cx + dx,
            z = cz + dz,
            d = Math.hypot(dx, dz);
          const key = x + ',' + z;
          if (
            d > radius + 0.2 ||
            this.meshes.has(key) ||
            !this.store.contains(x * CHUNK_SIZE, 0, z * CHUNK_SIZE)
          )
            continue;
          this.queue.push({
            cx: x,
            cz: z,
            key,
            priority: d - (dx * forward[0] + dz * forward[2]) * 0.41,
          });
        }
      this.queue.sort((a, b) => b.priority - a.priority);
    }
    const deadline = performance.now() + 4;
    let added = 0;
    while (this.queue.length && added < 3 && (added === 0 || performance.now() < deadline)) {
      const chunk = this.queue.pop();
      const data = buildMesh(this.store, chunk.cx, chunk.cz);
      this.meshes.set(chunk.key, {
        ...chunk,
        buffer: makeBuffer(this.gl, data),
        count: data.length / 8,
        glassStart: data.glassStart ?? data.length / 8,
        signals: data.signals,
      });
      added++;
    }
    if (added || centerChanged) this.meshRevision = (this.meshRevision ?? 0) + 1;
  }

  draw(
    eye,
    basis,
    target,
    time,
    submerged,
    actorVertices,
    lighting = DEFAULT_LIGHTING,
    beam = null,
    wind = null,
  ) {
    const { gl, canvas, profile } = this;
    const traced = this.quality === 'high';
    const ratio = Math.min(
      Math.min(window.devicePixelRatio || 1, profile.density) * profile.scale,
      profile.width / Math.max(1, canvas.clientWidth),
      profile.height / Math.max(1, canvas.clientHeight),
    );
    const w = Math.max(1, Math.round(canvas.clientWidth * ratio)),
      h = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    this.stream(eye, basis.forward);
    this.signals.update(this.meshes, eye, time, this.store);
    this.lamps.update(this.store, eye);
    if (traced) this.shadows.update(this.store, eye);
    const setup = (p) => {
      gl.useProgram(p.program);
      gl.uniform3fv(p.eye, eye);
      gl.uniform3fv(p.sunlight, lighting.sunlight);
      gl.uniform2f(p.skyLevels, lighting.daylight, lighting.twilight);
      gl.uniform3fv(p.rightV, basis.right);
      gl.uniform3fv(p.upV, basis.up);
      gl.uniform3fv(p.forwardV, basis.forward);
      gl.uniform2f(p.lens, (FOCAL_LENGTH * h) / w, FOCAL_LENGTH);
    };
    const bindLocalLight = (p) => {
      this.lamps.bind(p, eye);
      this.signals.bind(p, eye);
      if (beam) {
        gl.uniform4f(
          p.beamOrigin,
          beam.eye[0] - eye[0],
          beam.eye[1] - eye[1],
          beam.eye[2] - eye[2],
          1,
        );
        gl.uniform3fv(p.beamDirection, beam.forward);
      } else gl.uniform4f(p.beamOrigin, 0, 0, 0, 0);
    };
    const bind = (index, n, stride, offset) => {
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, n, gl.FLOAT, false, stride, offset);
    };
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    setup(this.sky);
    gl.uniform1f(this.sky.time, time);
    gl.uniform1f(this.sky.submerged, +submerged);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyData);
    bind(this.sky.pos, 2, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(this.sky.pos);
    gl.enable(gl.DEPTH_TEST);
    const far = this.distant;
    setup(far);
    const bindCoverage = (p) => this.coverage?.apply(p, this.meshes, this.meshRevision, eye);
    bindCoverage(far);
    this.surveyMaps?.apply(far, this.store.terrain.frame, !!this.landscape.elements);
    gl.uniform1f(far.submerged, +submerged);
    gl.uniform1f(far.innerRadius, (profile.radius - 2) * CHUNK_SIZE);
    const fogEnd = this.landscape.elements ? 44000 : profile.fog;
    gl.uniform1f(far.fogEnd, fogEnd / 1024);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.landscape.buffer);
    bind(far.pos, 3, 24, 0);
    bind(far.tint, 3, 24, 12);
    if (this.landscape.elements) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.landscape.elements);
      gl.drawElements(gl.TRIANGLES, this.landscape.count, gl.UNSIGNED_SHORT, 0);
    } else gl.drawArrays(gl.TRIANGLES, 0, this.landscape.count);
    gl.disableVertexAttribArray(far.pos);
    gl.disableVertexAttribArray(far.tint);
    if (!submerged) this.airportHorizon?.draw(this.store.terrain, eye, time, setup, bindCoverage);
    if (!submerged)
      this.townHorizon?.draw(this.store.terrain, eye, time, setup, bindCoverage, basis.forward);
    if (!submerged)
      this.groves?.draw(this.store, eye, basis.forward, this.quality, setup, bindCoverage);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const t = traced ? this.tracedTerrain : this.terrain;
    setup(t);
    bindLocalLight(t);
    if (traced) this.shadows.bind(t);
    gl.uniform1f(t.fogEnd, Math.min(4096, fogEnd));
    gl.uniform1f(t.time, time);
    gl.uniform3f(t.breeze, wind?.x ?? 0, wind?.z ?? 0, time % 4096);
    gl.uniform1f(t.submerged, +submerged);
    const drawChunk = (m, start, count) => {
      gl.uniform3f(t.origin, m.cx * CHUNK_SIZE, 0, m.cz * CHUNK_SIZE);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.buffer);
      bind(t.pos, 3, 32, 0);
      bind(t.uv, 2, 32, 12);
      bind(t.face, 1, 32, 20);
      bind(t.material, 1, 32, 24);
      bind(t.shade, 1, 32, 28);
      gl.drawArrays(gl.TRIANGLES, start, count);
    };
    const glazing = [];
    const attrs = [t.pos, t.uv, t.face, t.material, t.shade];
    for (const m of this.meshes.values()) {
      if (!m.count) continue;
      const dx = (m.cx + 0.5) * CHUNK_SIZE - eye[0],
        dz = (m.cz + 0.5) * CHUNK_SIZE - eye[2];
      if (Math.abs(basis.forward[1]) < 0.45 && dx * basis.forward[0] + dz * basis.forward[2] < -18)
        continue;
      if (m.glassStart) drawChunk(m, 0, m.glassStart);
      if (m.count > m.glassStart) glazing.push({ m, distance: dx * dx + dz * dz });
    }
    for (const a of attrs) gl.disableVertexAttribArray(a);
    if (actorVertices?.length) {
      const actor = traced ? this.tracedActor : this.actor;
      setup(actor);
      bindLocalLight(actor);
      if (traced) this.shadows.bind(actor);
      gl.uniform1f(actor.fogEnd, Math.min(4096, fogEnd));
      gl.uniform1f(actor.submerged, +submerged);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.actorData);
      gl.bufferData(gl.ARRAY_BUFFER, actorVertices, gl.STREAM_DRAW);
      bind(actor.pos, 3, 24, 0);
      bind(actor.tint, 3, 24, 12);
      gl.drawArrays(gl.TRIANGLES, 0, actorVertices.length / 6);
      gl.disableVertexAttribArray(actor.pos);
      gl.disableVertexAttribArray(actor.tint);
    }
    this.signals.draw(setup, lighting.daylight);
    if (glazing.length) {
      setup(t);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.enable(gl.CULL_FACE);
      glazing.sort((a, b) => b.distance - a.distance);
      for (const { m } of glazing) drawChunk(m, m.glassStart, m.count - m.glassStart);
      for (const a of attrs) gl.disableVertexAttribArray(a);
      gl.disable(gl.CULL_FACE);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    if (target) {
      setup(this.line);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lineData);
      bind(this.line.pos, 3, 0, 0);
      const outline = (lo, hi) => {
        gl.uniform3f(this.line.origin, target.x + lo[0], target.y + lo[1], target.z + lo[2]);
        gl.uniform3f(this.line.extent, hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
        gl.drawArrays(gl.LINES, 0, 24);
      };
      if (MATERIALS[target.id]?.architecture) {
        for (const { lo, hi } of architectureCollisionBoxes(target.id)) outline(lo, hi);
      } else if (MATERIALS[target.id]?.thinAxis !== undefined) {
        const [{ lo, hi }] = fixtureBoxes(target.id);
        outline(lo, hi);
      } else outline([0, 0, 0], [1, 1, 1]);
      gl.disableVertexAttribArray(this.line.pos);
    }
  }

  dispose() {
    for (const m of this.meshes.values()) this.gl.deleteBuffer(m.buffer);
    this.shadows?.dispose();
    this.lamps.dispose();
    this.signals.dispose();
    this.surveyMaps?.dispose();
    this.airportHorizon?.dispose();
    this.townHorizon?.dispose();
    this.groves?.dispose();
    this.coverage?.dispose();
    this.gl.deleteBuffer(this.actorData);
    this.gl.deleteBuffer(this.skyData);
    this.gl.deleteBuffer(this.lineData);
    this.clearLandscape();
    for (const p of [
      this.terrain,
      this.sky,
      this.line,
      this.distant,
      this.actor,
      this.tracedTerrain,
      this.tracedActor,
    ])
      if (p) this.gl.deleteProgram(p.program);
    this.meshes.clear();
    this.queue.length = 0;
  }
}
