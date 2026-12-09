import { FluidSimulation, sampleFluid } from './fluids.js';
import { fluidInfo } from './fluid-catalog.js';
import { WorldClock } from './world-clock.js';
import { objectCells, placementCells, inBounds } from './workshop.js';
import { Charges } from './tnt.js';
import {
  createTerrain,
  BLOCK,
  MATERIALS,
  WORLD_SIZE,
  WORLD_HEIGHT,
  isEquippable,
} from './terrain.js';
import { BlockStore } from './voxel-mesh.js';
import { VoxelRenderer } from './voxel-renderer.js';
import { cameraView, viewBasis } from './camera.js';
import { Wildlife, ActorMesh } from './actors.js';

export const HOTBAR = Object.freeze(
  [
    BLOCK.GRASS,
    BLOCK.STONE,
    BLOCK.WOOD,
    BLOCK.PLANKS,
    BLOCK.SAND,
    BLOCK.GRAVEL,
    BLOCK.LEAVES,
    BLOCK.BRICK,
    BLOCK.FLOWER,
  ].map((id) => MATERIALS[id]),
);

const JUMP_SPEED = 8.15;
const HALF_WIDTH = 0.29,
  HEIGHT = 1.76,
  EYE = 1.59;
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const keysUsed = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'Space',
  'ShiftLeft',
  'ShiftRight',
  'KeyF',
  'KeyR',
  'KeyV',
  'KeyE',
  'Escape',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
]);

// Walk the exact sequence of intersected voxels. The last empty cell supplies
// the placement face even at negative-facing or axis-aligned intersections.
export function traceBlock(store, eye, ray, reach = 7, includeLiquids = false) {
  const cell = eye.map(Math.floor),
    step = ray.map(Math.sign);
  const delta = ray.map((d) => (d === 0 ? Infinity : Math.abs(1 / d)));
  const next = ray.map((d, i) =>
    d === 0 ? Infinity : ((d > 0 ? cell[i] + 1 : cell[i]) - eye[i]) / d,
  );
  let previous = null;
  for (let distance = 0; distance <= reach; ) {
    const [x, y, z] = cell;
    const id = store.at(x, y, z);
    if (id !== BLOCK.AIR && (includeLiquids || !fluidInfo(id)))
      return { x, y, z, id, previous, distance };
    previous = { x, y, z };
    const axis = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2;
    distance = next[axis];
    next[axis] += delta[axis];
    cell[axis] += step[axis];
  }
  return null;
}

// Third-person picking starts at the crosshair, but the head must also be able
// to reach that face. Moving the camera never extends building reach through walls.
export function pickBlock(store, eyes, view, includeLiquids = false) {
  const ray = view.basis.forward;
  if (!view.showAvatar) return traceBlock(store, eyes, ray, 7, includeLiquids);
  const offset = Math.hypot(...view.eye.map((n, i) => n - eyes[i]));
  const hit = traceBlock(store, view.eye, ray, 7 + offset, includeLiquids);
  if (!hit) return null;
  const cell = [hit.x, hit.y, hit.z];
  const delta = view.eye.map(
    (n, i) =>
      clamp(n + ray[i] * (hit.distance + 0.0002), cell[i] + 0.0001, cell[i] + 0.9999) - eyes[i],
  );
  const distance = Math.hypot(...delta);
  if (distance > 7.001 || distance === 0) return null;
  const visible = traceBlock(
    store,
    eyes,
    delta.map((n) => n / distance),
    distance + 0.001,
    includeLiquids,
  );
  return visible && visible.x === hit.x && visible.y === hit.y && visible.z === hit.z ? hit : null;
}

// Saved snapshots from earlier builds may omit a loadout or contain obsolete IDs.
export function restoreHotbar(ids) {
  return HOTBAR.map((fallback, i) => (isEquippable(ids?.[i]) ? MATERIALS[ids[i]] : fallback));
}

export class Game {
  constructor(canvas, options) {
    this.canvas = canvas;
    this.options = options;
    this.terrain = createTerrain(options.seed, options.preset);
    this.store = new BlockStore(this.terrain, options.edits);
    this.renderer = new VoxelRenderer(canvas, this.store, this.options.quality);
    const spawn = this.terrain.getSpawn();
    const saved = options.player;
    const valid =
      saved &&
      ['x', 'y', 'z', 'yaw', 'pitch'].every((k) => Number.isFinite(saved[k])) &&
      saved.x >= HALF_WIDTH &&
      saved.x <= WORLD_SIZE - HALF_WIDTH &&
      saved.z >= HALF_WIDTH &&
      saved.z <= WORLD_SIZE - HALF_WIDTH &&
      saved.y >= 0 &&
      saved.y <= WORLD_HEIGHT - HEIGHT;
    this.player = valid
      ? { ...saved }
      : {
          x: spawn.x,
          y: spawn.y,
          z: spawn.z,
          yaw: Math.atan2(spawn.lookX ?? 0, -(spawn.lookZ ?? -1)),
          pitch: -0.14,
        };
    this.player.pitch = clamp(this.player.pitch, -1.54, 1.54);
    // Edits to a saved world can change the first-visit spawn cell.
    while (this.collides(this.player) && this.player.y < WORLD_HEIGHT - HEIGHT - 1) this.player.y++;
    this.flying = !!this.player.flying;
    this.clock = new WorldClock(saved?.clock);
    this.pendingEdits = new Map();
    this.charges = new Charges(options.edits);
    this.fluids = new FluidSimulation(this.store, (x, y, z, id) => this.writeCell(x, y, z, id));
    this.hotbar = restoreHotbar(saved?.hotbar);
    this.slot = Number.isInteger(saved?.slot) ? clamp(saved.slot, 0, this.hotbar.length - 1) : 0;
    this.thirdPerson = saved?.thirdPerson === true;
    this.wildlife = new Wildlife(this.store, options.seed, this.player, saved?.wildlife);
    this.actorMesh = new ActorMesh();
    this.velocity = 0;
    this.grounded = false;
    this.eyeOffset = 0;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.keys = new Set();
    this.active = false;
    this.disposed = false;
    this.locked = false;
    this.requestingLock = false;
    this.lastHud = 0;
    this.lastSave = 0;
    this.fps = null;
    this.drag = null;
    this.hold = null;
    this.lastAction = 0;
    this.subscriptions = [];
    this.bindControls();
  }

  listen(target, type, fn, options) {
    target.addEventListener(type, fn, options);
    this.subscriptions.push(() => target.removeEventListener(type, fn, options));
  }

  bindControls() {
    const canvas = this.canvas;
    this.listen(document, 'keydown', (e) => {
      if (!this.active || e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^Digit[1-9]$/.test(e.code)) {
        e.preventDefault();
        this.selectSlot(Number(e.code.slice(-1)) - 1);
        return;
      }
      if (!keysUsed.has(e.code)) return;
      e.preventDefault();
      this.keys.add(e.code);
      if (e.repeat) return;
      if (e.code === 'Escape') this.pause();
      if (e.code === 'KeyE') this.pause('materials');
      if (e.code === 'KeyR') {
        const hit = this.getTarget();
        if (hit?.id === BLOCK.TNT) {
          this.editCell(hit.x, hit.y, hit.z, BLOCK.PRIMED_TNT);
          this.flushEdits();
        }
      }
      if (e.code === 'KeyV') this.toggleView();
      if (e.code === 'KeyF') {
        this.flying = !this.flying;
        this.velocity = 0;
        this.grounded = false;
      }
      if (e.code === 'Space' && this.grounded && !this.flying) {
        this.velocity = JUMP_SPEED;
        this.grounded = false;
      }
    });
    this.listen(document, 'keyup', (e) => this.keys.delete(e.code));
    this.listen(document, 'pointerlockchange', () => {
      const wasLocked = this.locked;
      this.locked = document.pointerLockElement === canvas;
      if (this.locked && !this.active) document.exitPointerLock();
      if (wasLocked && !this.locked && this.active) this.pause();
    });
    this.listen(document, 'mousemove', (e) => {
      if (!this.active) return;
      if (this.locked) this.look(e.movementX, e.movementY);
      else if (this.drag) {
        const dx = e.clientX - this.drag.x,
          dy = e.clientY - this.drag.y;
        this.drag.x = e.clientX;
        this.drag.y = e.clientY;
        this.drag.travel += Math.abs(dx) + Math.abs(dy);
        this.look(dx, dy);
      }
    });
    this.listen(canvas, 'mousedown', (e) => {
      if (!this.active || ![0, 2].includes(e.button)) return;
      e.preventDefault();
      if (this.locked) {
        this.hold = this.act(e.button) ? e.button : null;
        this.lastAction = performance.now() + 160;
      } else {
        this.drag = { x: e.clientX, y: e.clientY, button: e.button, travel: 0 };
      }
    });
    this.listen(document, 'mouseup', (e) => {
      if (!this.active) return;
      if (this.drag && this.drag.button === e.button) {
        if (this.drag.travel < 5) this.act(e.button);
        this.drag = null;
      }
      this.hold = null;
    });
    this.listen(canvas, 'contextmenu', (e) => e.preventDefault());
    this.listen(
      canvas,
      'wheel',
      (e) => {
        if (!this.active || e.deltaY === 0) return;
        e.preventDefault();
        this.selectSlot(this.slot + Math.sign(e.deltaY));
      },
      { passive: false },
    );
    this.listen(window, 'blur', () => this.pause());
    this.listen(document, 'visibilitychange', () => {
      if (document.hidden) this.pause();
    });
    this.listen(window, 'pagehide', () => this.save());
    this.listen(canvas, 'webglcontextlost', (e) => {
      e.preventDefault();
      this.pause();
    });
    this.listen(canvas, 'webglcontextrestored', () => {
      // Context loss already invalidated every GPU resource on the old renderer.
      this.renderer = new VoxelRenderer(canvas, this.store, this.options.quality);
    });
  }

  look(dx, dy) {
    const gain = 0.0024 * clamp(Number(this.options.sensitivity) || 1, 0.5, 2);
    this.player.yaw = (this.player.yaw + (dx || 0) * gain) % (Math.PI * 2);
    this.player.pitch = clamp(this.player.pitch - (dy || 0) * gain, -1.54, 1.54);
  }

  start() {
    this.resume();
  }

  resume() {
    if (this.disposed || this.active) return;
    if (this.renderer.gl.isContextLost()) {
      this.options.onPause?.();
      return;
    }
    this.active = true;
    this.lastTime = performance.now();
    this.fps = null;
    this.fpsStart = this.lastTime;
    this.frameCount = 0;
    this.lastHud = 0;
    this.lastSave = this.lastTime;
    this.canvas.focus({ preventScroll: true });
    if (!this.locked && this.canvas.requestPointerLock && !this.requestingLock) {
      this.requestingLock = true;
      try {
        const request = this.canvas.requestPointerLock();
        Promise.resolve(request)
          .catch(() => {})
          .finally(() => {
            this.requestingLock = false;
          });
      } catch {
        this.requestingLock = false;
      }
    }
    this.frameId = requestAnimationFrame((t) => this.frame(t));
  }

  save() {
    this.flushEdits();
    this.options.onPlayerSave?.({
      ...this.player,
      flying: this.flying,
      thirdPerson: this.thirdPerson,
      clock: this.clock.snapshot(),
      wildlife: this.wildlife.snapshot(),
      hotbar: this.hotbar.map((m) => m.id),
      slot: this.slot,
    });
  }

  pause(reason = 'pause') {
    if (!this.active) return;
    this.active = false;
    cancelAnimationFrame(this.frameId);
    this.keys.clear();
    this.hold = this.drag = null;
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.save();
    this.options.onPause?.(reason);
  }

  selectSlot(index) {
    if (!Number.isInteger(index)) return;
    this.slot = ((index % HOTBAR.length) + HOTBAR.length) % HOTBAR.length;
    this.options.onSlot?.(this.slot);
    this.lastHud = 0;
  }

  equip(id, slot) {
    if (!isEquippable(id) || !Number.isInteger(slot) || slot < 0 || slot >= this.hotbar.length)
      return;
    this.hotbar[slot] = MATERIALS[id];
    this.selectSlot(slot);
    this.save();
  }

  toggleView() {
    this.thirdPerson = !this.thirdPerson;
    this.lastHud = 0;
    this.save();
  }

  setQuality(quality) {
    this.options.quality = quality;
    return this.renderer.setQuality(quality);
  }

  collides({ x, y, z }) {
    if (
      y < 0 ||
      y + HEIGHT > WORLD_HEIGHT ||
      x < HALF_WIDTH ||
      z < HALF_WIDTH ||
      x > WORLD_SIZE - HALF_WIDTH ||
      z > WORLD_SIZE - HALF_WIDTH
    )
      return true;
    for (let cy = Math.floor(y + 0.00001); cy <= Math.floor(y + HEIGHT - 0.00001); cy++) {
      for (let cz = Math.floor(z - HALF_WIDTH); cz <= Math.floor(z + HALF_WIDTH); cz++) {
        for (let cx = Math.floor(x - HALF_WIDTH); cx <= Math.floor(x + HALF_WIDTH); cx++) {
          if (MATERIALS[this.store.at(cx, cy, cz)].solid) return true;
        }
      }
    }
    return false;
  }

  move(axis, amount) {
    if (!amount) return true;
    const p = this.player,
      from = p[axis];
    p[axis] = from + amount;
    if (!this.collides(p)) return true;
    let clear = 0,
      hit = 1;
    for (let i = 0; i < 9; i++) {
      const mid = (clear + hit) / 2;
      p[axis] = from + amount * mid;
      if (this.collides(p)) hit = mid;
      else clear = mid;
    }
    p[axis] = from + amount * clear;
    return false;
  }

  step(dt) {
    const p = this.player,
      k = this.keys;
    const shift = k.has('ShiftLeft') || k.has('ShiftRight');
    const liquid = this.flying ? null : sampleFluid(this.store, p.x, p.y + 0.05, p.z);
    const swim = !!liquid;
    const speed = this.flying
      ? 11
      : swim
        ? liquid.kind === 'lava'
          ? 1.9
          : 3.4
        : shift
          ? 7.4
          : 4.6;
    const ahead = Number(k.has('KeyW')) - Number(k.has('KeyS'));
    const strafe = Number(k.has('KeyD')) - Number(k.has('KeyA'));
    const norm = Math.hypot(ahead, strafe) || 1;
    p.yaw += (Number(k.has('ArrowRight')) - Number(k.has('ArrowLeft'))) * dt * 1.65;
    p.pitch = clamp(
      p.pitch + (Number(k.has('ArrowUp')) - Number(k.has('ArrowDown'))) * dt * 1.4,
      -1.54,
      1.54,
    );
    const sx = Math.sin(p.yaw),
      cz = Math.cos(p.yaw);
    this.running = shift && !swim && !this.flying && !!(ahead || strafe);
    const clearX = this.move(
      'x',
      (((ahead * sx + strafe * cz) * speed) / norm + (liquid?.currentX ?? 0)) * dt,
    );
    const clearZ = this.move(
      'z',
      (((strafe * sx - ahead * cz) * speed) / norm + (liquid?.currentZ ?? 0)) * dt,
    );
    if (this.flying) {
      this.move('y', (Number(k.has('Space')) - Number(shift)) * speed * dt);
    } else {
      if (swim) {
        // Keep propulsion until the feet breach the water. At a bank, a surface
        // kick supplies the same clearance as a land jump. Head collisions still apply.
        if (k.has('Space')) {
          const surfaceKick = (!clearX || !clearZ) && !sampleFluid(this.store, p.x, p.y + 0.9, p.z);
          this.velocity = surfaceKick ? JUMP_SPEED : 4.6;
        } else {
          this.velocity = Math.max(this.velocity - 6 * dt, -2.2);
        }
      } else {
        this.velocity = Math.max(this.velocity - 23 * dt, -34);
      }
      const moved = this.move('y', (this.velocity + (liquid?.currentY ?? 0)) * dt);
      this.grounded = !moved && this.velocity < 0;
      if (!moved) this.velocity = 0;
    }
  }

  getEye() {
    const { x, y, z } = this.player;
    return [x, y + EYE + (this.thirdPerson ? 0 : (this.eyeOffset ?? 0)), z];
  }

  getView(eyes) {
    return cameraView(
      this.store,
      eyes,
      viewBasis(this.player.yaw, this.player.pitch),
      this.thirdPerson,
    );
  }

  getTarget(includeLiquids = false) {
    const eyes = this.getEye();
    return pickBlock(this.store, eyes, this.getView(eyes), includeLiquids);
  }

  writeCell(x, y, z, id) {
    this.store.remember(x, y, z, id);
    this.charges.track(x, y, z, id);
    this.renderer.invalidate(x, z);
    this.pendingEdits.set([x, y, z].join(','), id);
    this.lastHud = 0;
  }

  editCell(x, y, z, id) {
    this.writeCell(x, y, z, id);
    this.fluids.changed(x, y, z);
  }

  flushEdits() {
    if (!this.pendingEdits.size) return;
    this.options.onEdits?.([...this.pendingEdits]);
    this.pendingEdits.clear();
  }

  removeAt({ x, y, z, id }) {
    // Remove the companion only if it still belongs to this fixture.
    for (const cell of objectCells(x, y, z, id))
      if (inBounds(cell) && this.store.at(cell.x, cell.y, cell.z) === cell.id)
        this.editCell(cell.x, cell.y, cell.z, BLOCK.AIR);
  }

  canPlace(cell) {
    if (!inBounds(cell)) return false;
    const previous = this.store.at(cell.x, cell.y, cell.z);
    if (previous !== BLOCK.AIR && !fluidInfo(previous)) return false;
    const p = this.player,
      { x, y, z } = cell;
    return !(
      MATERIALS[cell.id].solid &&
      x + 1 > p.x - HALF_WIDTH &&
      x < p.x + HALF_WIDTH &&
      z + 1 > p.z - HALF_WIDTH &&
      z < p.z + HALF_WIDTH &&
      y + 1 > p.y + 0.00001 &&
      y < p.y + HEIGHT
    );
  }

  act(button, repeating = false) {
    const eyes = this.getEye(),
      view = this.getView(eyes);
    const tool = this.hotbar[this.slot];
    const target = pickBlock(this.store, eyes, view, !!fluidInfo(tool.id));
    if (button === 0) {
      const animal = this.wildlife.pick(eyes, view, target?.distance);
      if (animal) {
        if (repeating) return false;
        this.wildlife.dismiss(animal);
        this.save();
        return false;
      }
    }
    if (!target) return false;
    if (button === 0) this.removeAt(target);
    else {
      const cell = target.previous;
      if (!cell) return false;
      if (tool.species) {
        if (this.wildlife.spawn(tool.species, cell, this.player)) this.save();
        return false;
      }
      const cells = placementCells(cell.x, cell.y, cell.z, tool.id, this.player.yaw);
      if (!cells.every((part) => this.canPlace(part))) return false;
      for (const part of cells) this.editCell(part.x, part.y, part.z, part.id);
    }
    this.flushEdits();
    return !fluidInfo(tool.id) && !tool.fixture && tool.id !== BLOCK.TNT;
  }

  frame(now) {
    if (!this.active) return;
    const elapsed = Math.max(0.001, (now - this.lastTime) / 1000);
    this.lastTime = now;
    // Sample wall-clock frames independently of the capped physics timestep.
    this.frameCount++;
    if (now - this.fpsStart >= 500) {
      this.fps = Math.round((1000 * this.frameCount) / (now - this.fpsStart));
      this.fpsStart = now;
      this.frameCount = 0;
    }
    // Small collision steps prevent a slow frame from carrying the player through a block.
    const simulationTime = Math.min(0.07, elapsed);
    const wasGrounded = this.grounded;
    const wasFalling = this.velocity < -2;
    let dt = simulationTime;
    while (dt > 0) {
      const slice = Math.min(1 / 100, dt);
      this.step(slice);
      dt -= slice;
    }
    if (!this.reducedMotion) {
      // Ease the first-person view through lift, descent and landing.
      if (this.grounded && !wasGrounded && wasFalling) this.eyeOffset = -0.065;
      const lift = this.flying
        ? Number(this.keys.has('Space')) -
          Number(this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'))
        : clamp(this.velocity / JUMP_SPEED, -1, 1);
      this.eyeOffset += (lift * 0.04 - this.eyeOffset) * (1 - Math.exp(-10 * simulationTime));
    }
    if (this.hold !== null && now - this.lastAction > 185) {
      if (!this.act(this.hold, true)) this.hold = null;
      this.lastAction = now;
    }
    const eyes = this.getEye();
    const view = this.getView(eyes);
    this.clock.advance(elapsed);
    this.charges.update(simulationTime, this);
    this.fluids.update(simulationTime, this.player);
    this.flushEdits();
    const target = pickBlock(this.store, eyes, view, !!fluidInfo(this.hotbar[this.slot].id));
    const submerged = sampleFluid(this.store, ...view.eye)?.kind === 'water';
    this.wildlife.update(simulationTime, this.player);
    const lighting = this.clock.lighting();
    const actors = this.actorMesh.build(
      this.wildlife.animals,
      view.showAvatar ? this.player : null,
      simulationTime,
      view.eye,
      {
        flying: this.flying,
        grounded: this.grounded,
        velocity: this.velocity,
        running: this.running,
        sunlight: lighting.sunlight,
      },
    );
    const underCrosshair = this.wildlife.pick(eyes, view, target?.distance);
    this.renderer.draw(
      view.eye,
      view.basis,
      underCrosshair ? null : target,
      now / 1000,
      submerged,
      actors,
      lighting,
    );
    if (now - this.lastHud > 120) {
      const { x, y, z, yaw } = this.player;
      const degrees = ((((yaw * 180) / Math.PI) % 360) + 360) % 360;
      const heading = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(degrees / 45) % 8];
      this.options.onHud?.({
        x: Math.floor(x),
        y: Math.floor(y),
        z: Math.floor(z),
        heading,
        degrees,
        target: underCrosshair
          ? underCrosshair.species + ' · click to dismiss'
          : target?.id === BLOCK.TNT
            ? 'TNT · R to prime'
            : target
              ? MATERIALS[target.id].name
              : null,
        slot: this.slot,
        fps: this.fps,
        biome: this.terrain.getColumn(x, z).biome,
        flying: this.flying,
        thirdPerson: this.thirdPerson,
      });
      this.lastHud = now;
    }
    if (now - this.lastSave > 2000) {
      this.save();
      this.lastSave = now;
    }
    this.frameId = requestAnimationFrame((t) => this.frame(t));
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.active = false;
    cancelAnimationFrame(this.frameId);
    this.save();
    for (const remove of this.subscriptions) remove();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.renderer.dispose();
    this.store.chunks.clear();
  }
}
