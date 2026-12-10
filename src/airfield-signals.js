// Airfield lights are sparse. Collect lenses from live chunk meshes so a placed,
// erased, reloaded or rebased light always agrees with the visible model.
import { AIRFIELD_BLOCKS as B } from './airfield-materials.js';
import { MATERIALS } from './terrain.js';
import { traceCells } from './voxel-ray.js';

const RANGE = 56,
  MAX_POINTS = 512;
export const BEACON_RATE = Math.PI / 3;
const blocksBeam = (id) => {
  const material = MATERIALS[id];
  return (
    material.solid &&
    (!material.transparent || material.fixture === 'metalSheet' || material.fixture === 'deckPlate')
  );
};

export const beaconGLSL = `
uniform vec4 beaconA, beaconB, beaconLimits;
uniform FRAG_PREC vec2 beaconAxis;
vec3 sweepLight(vec3 offset, vec4 source, vec2 limits) {
  if (source.w < .5) return vec3(0.);
  vec3 ray = offset - source.xyz;
  float dist = max(.05, length(ray));
  if (dist > 56.) return vec3(0.);
  float angle = dot(ray.xz / dist, beaconAxis);
  if (dist > (angle > 0. ? limits.x : limits.y) + .85) return vec3(0.);
  float cone = smoothstep(.978,.998,abs(angle));
  vec3 color = angle > 0. ? vec3(1.,.98,.85) : vec3(.12,1.,.40);
  return color * cone * (2.3 * (1.-smoothstep(1.,56.,dist)));
}
vec3 beaconLight(vec3 offset) {
  return sweepLight(offset,beaconA,beaconLimits.xy) + sweepLight(offset,beaconB,beaconLimits.zw);
}
`;

// A billboard across each cone gives a soft shaft with no fullscreen postprocess.
// Depth-testing uses the already rendered scene. The endpoint sets its spread.
const shaftVS = (camera) => `
attribute vec2 corner;
uniform vec4 source;
uniform vec2 axis;
${camera}
varying FRAG_PREC vec2 uv;
void main() {
  vec3 along = normalize(vec3(axis.x,.025,axis.y));
  vec3 across = cross(along,eye-source.xyz);
  if(dot(across,across) < .001) across = vec3(0.,1.,0.);
  vec3 world = source.xyz + along*(corner.x*source.w) +
    normalize(across)*corner.y*(.10 + corner.x*source.w*.075);
  gl_Position = project(world);
  uv = corner;
}`;
const shaftFS = `precision FRAG_PREC float;
uniform vec3 signalColor;
uniform float strength;
varying FRAG_PREC vec2 uv;
void main(){
  float edge = max(0.,1.-uv.y*uv.y);
  gl_FragColor = vec4(signalColor, strength * edge*edge * (1.-uv.x)*(1.-uv.x));
}`;
const pointVS = (camera) => `
attribute vec4 emitter;
uniform vec2 axis;
uniform float viewportHeight;
${camera}
varying FRAG_PREC vec3 tint;
void main(){
  vec3 delta = eye-emitter.xyz;
  float dist = length(delta);
  float facing = dot(delta.xz / max(dist,.01),axis);
  bool beacon = emitter.w > 1.5;
  tint = emitter.w < .5 ? vec3(1.,.97,.82) : vec3(.12,.42,1.);
  if (beacon) tint = (facing > 0. ? vec3(1.,1.,.9) : vec3(.12,1.,.40)) *
                      (.25 + .75*smoothstep(.81,.997,abs(facing)));
  float size = max(3., viewportHeight * (beacon ? .32 : .14) / max(1.,dist));
  gl_PointSize = min(size, 55.);
  // Start at the front of the lens so its own housing does not mask the glint.
  gl_Position = project(emitter.xyz + delta/max(dist,.01)*min(dist*.4,beacon ? .38 : .12));
}`;
const pointFS = `precision FRAG_PREC float;
uniform float strength;
varying FRAG_PREC vec3 tint;
void main(){
  float r = 2.*length(gl_PointCoord-.5);
  float glow = max(0.,1.-r);
  gl_FragColor = vec4(tint, strength*((1.-smoothstep(.02,.36,r))*.55 + .55*glow*glow));
}`;

export class AirfieldSignals {
  constructor(gl, camera, compile) {
    this.gl = gl;
    this.camera = camera;
    this.compile = compile;
    this.beacons = [];
    this.pointCount = 0;
    this.reach = new Float32Array(4);
  }

  init() {
    const gl = this.gl;
    const camera = ['eye', 'rightV', 'upV', 'forwardV', 'lens', 'sunlight', 'skyLevels'];
    this.point = this.compile(
      gl,
      pointVS(this.camera),
      pointFS,
      ['emitter'],
      [...camera, 'axis', 'strength', 'viewportHeight'],
    );
    this.shaft = this.compile(
      gl,
      shaftVS(this.camera),
      shaftFS,
      ['corner'],
      [...camera, 'source', 'axis', 'signalColor', 'strength'],
    );
    this.pointData = gl.createBuffer();
    this.points = new Float32Array(MAX_POINTS * 4);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pointData);
    gl.bufferData(gl.ARRAY_BUFFER, this.points.byteLength, gl.DYNAMIC_DRAW);
    this.ribbon = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ribbon);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 0, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  }

  update(meshes, eye, time, store) {
    this.cx = Math.cos(time * BEACON_RATE);
    this.cz = Math.sin(time * BEACON_RATE);
    this.pointCount = 0;
    this.beacons.length = 0;
    let distanceA = Infinity,
      distanceB = Infinity;
    for (const mesh of meshes.values()) {
      if (!mesh.signals?.length) continue;
      if (!this.point) this.init();
      for (const emitter of mesh.signals) {
        const [x, y, z, id] = emitter;
        if (id === B.BEACON) {
          const distance = (x - eye[0]) ** 2 + (y - eye[1]) ** 2 + (z - eye[2]) ** 2;
          if (distance < distanceA) {
            this.beacons[1] = this.beacons[0];
            this.beacons[0] = emitter;
            distanceB = distanceA;
            distanceA = distance;
          } else if (distance < distanceB) {
            this.beacons[1] = emitter;
            distanceB = distance;
          }
        }
        if (this.pointCount >= MAX_POINTS) continue;
        const i = 4 * this.pointCount++;
        this.points[i] = x;
        this.points[i + 1] = y;
        this.points[i + 2] = z;
        this.points[i + 3] = id === B.BEACON ? 2 : id === B.TAXI_LIGHT ? 1 : 0;
      }
    }
    // Recheck both rotating center rays at 15 Hz. Glass transmits the sweep.
    // Use the same range for both the lit surfaces and the visible shafts.
    const tick = Math.floor(time * 15);
    if (
      this.tick !== tick ||
      this.firstBeacon !== this.beacons[0] ||
      this.secondBeacon !== this.beacons[1]
    ) {
      this.tick = tick;
      this.firstBeacon = this.beacons[0];
      this.secondBeacon = this.beacons[1];
      for (let i = 0; i < this.beacons.length; i++) {
        const b = this.beacons[i];
        if (!b) continue;
        for (let side = 0; side < 2; side++) {
          const sign = side ? -1 : 1;
          const ray = [sign * this.cx, 0.025, sign * this.cz];
          const hit = traceCells(store, b.slice(0, 3), ray, RANGE, blocksBeam);
          this.reach[2 * i + side] = hit?.distance ?? RANGE;
        }
      }
    }
  }

  bind(program, eye) {
    const gl = this.gl;
    for (let i = 0; i < 2; i++) {
      const b = this.beacons[i];
      const uniform = i ? program.beaconB : program.beaconA;
      if (b) gl.uniform4f(uniform, b[0] - eye[0], b[1] - eye[1], b[2] - eye[2], 1);
      else gl.uniform4f(uniform, 0, 0, 0, 0);
    }
    gl.uniform4fv(program.beaconLimits, this.reach);
    gl.uniform2f(program.beaconAxis, this.cx, this.cz);
  }

  draw(setup, daylight) {
    if (!this.pointCount) return;
    const gl = this.gl,
      p = this.point;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    setup(p);
    gl.uniform2f(p.axis, this.cx, this.cz);
    gl.uniform1f(p.viewportHeight, gl.drawingBufferHeight);
    gl.uniform1f(p.strength, 1.1 - 0.78 * daylight);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pointData);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.points.subarray(0, this.pointCount * 4));
    gl.enableVertexAttribArray(p.emitter);
    gl.vertexAttribPointer(p.emitter, 4, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.POINTS, 0, this.pointCount);
    gl.disableVertexAttribArray(p.emitter);
    if (this.beacons[0]) {
      const s = this.shaft;
      setup(s);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.ribbon);
      gl.enableVertexAttribArray(s.corner);
      gl.vertexAttribPointer(s.corner, 2, gl.FLOAT, false, 0, 0);
      gl.uniform1f(s.strength, 0.16 - 0.135 * daylight);
      for (let i = 0; i < this.beacons.length; i++) {
        const b = this.beacons[i];
        if (!b) continue;
        for (const sign of [1, -1]) {
          const dx = this.cx * sign,
            dz = this.cz * sign;
          const end = this.reach[i * 2 + (sign < 0 ? 1 : 0)];
          gl.uniform4f(s.source, b[0], b[1], b[2], end);
          gl.uniform2f(s.axis, dx, dz);
          gl.uniform3f(s.signalColor, sign > 0 ? 1 : 0.14, 1, sign > 0 ? 0.91 : 0.44);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
      }
      gl.disableVertexAttribArray(s.corner);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  dispose() {
    if (!this.point) return;
    this.gl.deleteBuffer(this.pointData);
    this.gl.deleteBuffer(this.ribbon);
    this.gl.deleteProgram(this.point.program);
    this.gl.deleteProgram(this.shaft.program);
  }
}
