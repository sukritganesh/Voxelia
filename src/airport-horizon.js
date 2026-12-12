import { MATERIALS, BLOCK } from './terrain.js';

const colors = MATERIALS.map((m) => [1, 3, 5].map((i) => parseInt(m.color.slice(i, i + 2), 16)));
const corners = [
  [0, 0],
  [0, 1],
  [1, 1],
  [0, 0],
  [1, 1],
  [1, 0],
];

// Streamed chunks own the visible editable surface inside the near far-clip plane.
export const liveCoverageGLSL = `
uniform sampler2D chunkMask;
uniform vec2 eyeInChunk;
bool liveSurface(vec3 delta) {
  if (length(delta)>=.435) return false;
  vec2 cell=floor(delta.xz*64.+eyeInChunk)+vec2(16.);
  return all(greaterThanEqual(cell,vec2(0.))) && all(lessThan(cell,vec2(32.))) &&
    texture2D(chunkMask,(cell+.5)/32.).r>.5;
}`;

export class LiveChunkCoverage {
  constructor(gl) {
    this.gl = gl;
  }
  apply(program, meshes, revision, eye) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE5);
    if (!this.chunkMask) {
      this.chunkMask = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.chunkMask);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      this.coverage = new Uint8Array(32 * 32);
    } else gl.bindTexture(gl.TEXTURE_2D, this.chunkMask);
    const cx = Math.floor(eye[0] / 16),
      cz = Math.floor(eye[2] / 16);
    if (this.revision !== revision || this.cx !== cx || this.cz !== cz) {
      this.coverage.fill(0);
      for (const mesh of meshes.values()) {
        const x = mesh.cx - cx + 16,
          z = mesh.cz - cz + 16;
        if (x >= 0 && z >= 0 && x < 32 && z < 32) this.coverage[z * 32 + x] = 255;
      }
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.LUMINANCE,
        32,
        32,
        0,
        gl.LUMINANCE,
        gl.UNSIGNED_BYTE,
        this.coverage,
      );
      this.revision = revision;
      this.cx = cx;
      this.cz = cz;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(program.chunkMask, 5);
    gl.uniform2f(program.eyeInChunk, eye[0] / 16 - cx, eye[2] / 16 - cz);
  }

  dispose() {
    if (this.chunkMask) this.gl.deleteTexture(this.chunkMask);
  }
}

// Compact, static GPU geometry for the buildings beyond the full-detail chunks.
// Positions are small enough for exact signed shorts throughout the Tahoe site.
export class SurveyHorizon {
  constructor(gl, compile, camera, illumination, site = 'airport') {
    this.site = site;
    this.gl = gl;
    this.makeProgram = () =>
      compile(
        gl,
        `
      attribute vec3 pos;
      attribute vec4 tint;
      attribute vec2 facadeUV;
      varying mediump vec2 facade;
      uniform vec2 shift;
      uniform float time;
      varying mediump vec4 color;
      varying mediump vec3 delta;
      ${camera}
      void main() {
        vec3 point=pos+vec3(shift.x,0.,shift.y);
        facade=facadeUV;
        if (tint.a>.1) point+=vec3(.5,.78,.5);
        delta=(point-eye)/1024.;
        color=tint;
        gl_Position=project(point);
        gl_Position.z=gl_Position.w-.08;
        gl_PointSize=tint.a>.9?4.:2.;
        if(tint.a>.9) {
          float facing=dot(normalize(eye.xz-point.xz+vec2(.0001)),vec2(cos(time*1.0472),sin(time*1.0472)));
          color.rgb=mix(vec3(.22,.97,.48),vec3(1.,1.,.89),step(0.,facing))*(.38+.62*pow(abs(facing),18.));
        }
      }`,
        `precision mediump float;
      varying mediump vec2 facade;
      varying mediump vec4 color;
      varying mediump vec3 delta;
      ${liveCoverageGLSL}
      ${illumination}
      void main() {
        if(liveSurface(delta)) discard;
        vec3 lit=color.rgb*terrainTint();
        if (color.a>0. && color.a<.1) {
          vec2 pane=mod(facade,vec2(6.,4.));
          float window=step(1.,pane.x)*step(pane.x,3.)*step(1.2,pane.y)*step(pane.y,2.9);
          lit=mix(lit,vec3(.36,.48,.50)*terrainTint(),window*(1.-smoothstep(.14,.8,length(delta))));
        }
        if (color.a>.1) {
          if (length(gl_PointCoord-vec2(.5))>.51 || length(delta)>5.) discard;
          lit=color.rgb*mix(1.,.64,skyLevels.x);
        }
        gl_FragColor=vec4(mix(lit,horizonColor(),min(.85,length(delta)*.037)),1.);
      }`,
        ['pos', 'tint', 'facadeUV'],
        [
          'eye',
          'lens',
          'rightV',
          'upV',
          'forwardV',
          'sunlight',
          'skyLevels',
          'shift',
          'chunkMask',
          'eyeInChunk',
          'time',
        ],
      );
  }

  upload(model) {
    const { gl } = this;
    this.program = this.makeProgram();
    if (model.mesh) {
      this.faceCount = model.mesh.length / 12;
      this.lightCount = 0;
      this.buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, model.mesh, gl.STATIC_DRAW);
      return;
    }
    this.faceCount = (model.quads.length / 7) * 6;
    this.lightCount = model.lights.length / 4;
    const bytes = new ArrayBuffer((this.faceCount + this.lightCount) * 12);
    const pos = new Int16Array(bytes),
      paint = new Uint8Array(bytes);
    let n = 0;
    function vertex(x, y, z, id, shade, kind = 0) {
      pos[n * 6] = x;
      pos[n * 6 + 1] = y;
      pos[n * 6 + 2] = z;
      for (let k = 0; k < 3; k++) paint[n * 12 + 6 + k] = Math.round(colors[id][k] * shade);
      paint[n * 12 + 9] = kind;
      n++;
    }
    for (let i = 0; i < model.quads.length; i += 7) {
      const [plane, u, v, w, h, dir, id] = model.quads.subarray(i, i + 7);
      const axis = dir >> 1,
        shade = [0.83, 0.78, 1, 0.57, 0.85, 0.91][dir];
      for (const [du, dv] of corners) {
        const a = u + w * du,
          b = v + h * dv;
        vertex(
          axis === 0 ? plane : a,
          axis === 1 ? plane : b,
          axis === 0 ? a : axis === 1 ? b : plane,
          id,
          shade,
        );
      }
    }
    for (let i = 0; i < model.lights.length; i += 4) {
      const [x, y, z, id] = model.lights.subarray(i, i + 4);
      vertex(x, y, z, id, 1, id === BLOCK.BEACON ? 255 : 128);
    }
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(bytes), gl.STATIC_DRAW);
  }

  draw(terrain, eye, time, setup, bindCoverage, forward) {
    const town = this.site === 'town';
    const [anchorX, anchorZ, elevation] = town
      ? (terrain.town?.horizonCenter ?? [8000, 16500, 575])
      : [6500, 20500, 575];
    const center = terrain.frame.toLocal(anchorX, anchorZ);
    if (!terrain[this.site] || !center || Math.hypot(center.x - eye[0], center.z - eye[2]) > 12000)
      return;
    const model = town ? terrain.town.horizon : terrain.airport;
    if (!this.buffer) this.upload(model);
    const { gl, program: p } = this;
    setup(p);
    gl.uniform2f(p.shift, center.x - anchorX, center.z - anchorZ);
    bindCoverage(p);
    gl.uniform1f(p.time, time);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.enableVertexAttribArray(p.pos);
    gl.enableVertexAttribArray(p.tint);
    gl.enableVertexAttribArray(p.facadeUV);
    gl.vertexAttribPointer(p.facadeUV, 2, gl.UNSIGNED_BYTE, false, 12, 10);
    gl.vertexAttribPointer(p.pos, 3, gl.SHORT, false, 12, 0);
    gl.vertexAttribPointer(p.tint, 4, gl.UNSIGNED_BYTE, true, 12, 6);
    if (model.tiles) {
      const x = eye[0] - center.x + anchorX,
        z = eye[2] - center.z + anchorZ;
      for (const tile of model.tiles)
        if (
          Math.hypot(tile.x - x, tile.z - z) < 4600 &&
          (!forward ||
            (tile.x - x) * forward[0] +
              (tile.z - z) * forward[2] +
              (elevation - eye[1]) * forward[1] >
              -550)
        )
          gl.drawArrays(gl.TRIANGLES, tile.first, tile.count);
    } else gl.drawArrays(gl.TRIANGLES, 0, this.faceCount);
    if (this.lightCount) gl.drawArrays(gl.POINTS, this.faceCount, this.lightCount);
    gl.disableVertexAttribArray(p.pos);
    gl.disableVertexAttribArray(p.tint);
    gl.disableVertexAttribArray(p.facadeUV);
  }

  dispose() {
    if (this.buffer) this.gl.deleteBuffer(this.buffer);
    if (this.program) this.gl.deleteProgram(this.program.program);
  }
}
