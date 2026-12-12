import { traceCells } from './voxel-ray.js';
import { architectureVariant } from './architecture-catalog.js';
import { cellOverlapsBody, CONTACT_EPSILON, walkingSurface } from './step-collision.js';
import { overlapsPanel } from './airfield-materials.js';
import { FluidSimulation, sampleFluid } from './fluids.js';
import { fluidInfo } from './fluid-catalog.js';
import { Signs } from './signs.js';
import { Minecarts } from './rails.js';
import { WorldWind } from './wind.js';
import { WorldClock, formatTime } from './world-clock.js';
import {
  objectCells,
  placementCells,
  inBounds,
  supportsAttachment,
  attachedCells,
} from './workshop.js';
import { Charges } from './tnt.js';
import {
  createTerrain,
  BLOCK,
  MATERIALS,
  WORLD_SIZE,
  WORLD_HEIGHT,
  isEquippable,
} from './terrain.js';
import { exactInteger, floorDiv } from './world-coordinates.js';
import { editRegionKey, editRegion, EDIT_REGION_SIZE } from './edit-regions.js';
import { BlockStore } from './voxel-mesh.js';
import { VoxelRenderer } from './voxel-renderer.js';
import { cameraView, viewBasis } from './camera.js';
import { Wildlife, ActorMesh } from './actors.js';
import { Cars } from './cars.js';
import { Boats } from './boats.js';
import { AircraftFleet, AIRCRAFT_TYPES } from './aircraft.js';
import { Fires } from './fires.js';
import { FieldTools, THROW_SPEEDS } from './field-tools.js';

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
export const FLIGHT_SPEED = Object.freeze({ min: 2, default: 11, max: 80 });
export function flightSpeed(value) {
  return Number.isFinite(value)
    ? Math.min(FLIGHT_SPEED.max, Math.max(FLIGHT_SPEED.min, Math.round(value)))
    : FLIGHT_SPEED.default;
}
const HALF_WIDTH = 0.29,
  HEIGHT = 1.76,
  EYE = 1.59;
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const isHinged = (m) => m?.architecture === 'door' || m?.architecture === 'trapdoor';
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
  'KeyL',
  'KeyG',
  'KeyX',
  'KeyB',
  'KeyH',
  'KeyP',
  'BracketLeft',
  'BracketRight',
  'KeyE',
  'KeyM',
  'Escape',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
]);

export function traceBlock(store, eye, ray, reach = 7, includeLiquids = false) {
  return traceCells(store, eye, ray, reach, (id) => includeLiquids || !fluidInfo(id));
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

function entry(options) {
  const saved = options.player;
  const terrain = createTerrain(options.seed, options.preset, options);
  if (options.format === 2 && saved?.originX != null && saved?.originZ != null) {
    try {
      terrain.setOrigin({ x: saved.originX, z: saved.originZ });
    } catch {
      return { terrain, player: spawnPosition(terrain) };
    }
  }
  const valid =
    saved &&
    ['x', 'y', 'z', 'yaw', 'pitch'].every((k) => Number.isFinite(saved[k])) &&
    Math.abs(saved.x) < 8192 &&
    Math.abs(saved.z) < 8192 &&
    terrain.frame.contains(saved.x - HALF_WIDTH, saved.z - HALF_WIDTH) &&
    terrain.frame.contains(saved.x + HALF_WIDTH, saved.z + HALF_WIDTH) &&
    saved.y >= 0 &&
    saved.y <= terrain.height - HEIGHT;
  if (valid)
    return {
      terrain,
      player: {
        x: saved.x,
        y: saved.y,
        z: saved.z,
        yaw: saved.yaw,
        pitch: saved.pitch,
        flying: saved.flying,
      },
    };
  if (options.format === 2) terrain.setOrigin({ x: 0n, z: 0n });
  return { terrain, player: spawnPosition(terrain) };
}
function spawnPosition(terrain) {
  const spawn = terrain.getSpawn();
  if (Math.abs(spawn.x) >= 4096 || Math.abs(spawn.z) >= 4096) {
    const dx = 16 * Math.floor(spawn.x / 16),
      dz = 16 * Math.floor(spawn.z / 16);
    terrain.setOrigin({ x: terrain.frame.x + BigInt(dx), z: terrain.frame.z + BigInt(dz) });
    spawn.x -= dx;
    spawn.z -= dz;
  }
  return {
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    yaw: Math.atan2(spawn.lookX ?? 0, -(spawn.lookZ ?? -1)),
    pitch: -0.14,
  };
}
function coordinate(value, frame) {
  let n;
  try {
    n = exactInteger(typeof value === 'string' ? value.trim() : value);
  } catch {
    throw new RangeError('Enter a whole block coordinate.');
  }
  if (n < frame.min || n >= frame.max)
    throw new RangeError(`Coordinates must be between ${frame.min} and ${frame.max - 1n}.`);
  return n;
}
// Sample the destination before moving the live simulation. A sealed column
// can have underground rooms, or a clear landing in the next column.
function findLanding(store, x, z) {
  for (let radius = 0; radius <= 8; radius++)
    for (let dz = -radius; dz <= radius; dz++)
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius || !store.contains(x + dx, 0, z + dz))
          continue;
        const px = x + dx,
          pz = z + dz;
        const chunk = store.chunk(Math.floor(px / 16), Math.floor(pz / 16));
        const index = (pz & 15) * 16 + (px & 15);
        const top = Math.min(store.height - 1, chunk.maxY);
        let clear = store.height - top - 1;
        for (let cy = top; cy >= 0; cy--) {
          const id = chunk.at(cy * 256 + index);
          if (MATERIALS[id].solid || fluidInfo(id)) {
            if (clear >= 2) return { x: px + 0.5, y: cy + 1, z: pz + 0.5 };
            clear = 0;
          } else clear++;
        }
        if (clear >= 2) return { x: px + 0.5, y: 0, z: pz + 0.5 };
      }
  throw new RangeError('The destination has no clear landing within eight blocks.');
}

export class Game {
  static async open(canvas, options) {
    const start = entry(options);
    if (options.loadEdits) {
      const { x, z } = start.terrain.frame.absolute(
        Math.floor(start.player.x),
        Math.floor(start.player.z),
      );
      options = { ...options, edits: await options.loadEdits(String(x), String(z)) };
    }
    return new Game(canvas, options, start);
  }

  constructor(canvas, options, start = entry(options)) {
    this.canvas = canvas;
    const { edits, ...settings } = options;
    this.options = settings;
    this.options.flightSpeed = flightSpeed(settings.flightSpeed);
    this.terrain = start.terrain;
    this.store = new BlockStore(this.terrain, edits);
    this.renderer = new VoxelRenderer(canvas, this.store, this.options.quality);
    this.player = start.player;
    const saved = options.player;
    this.player.pitch = clamp(this.player.pitch, -1.54, 1.54);
    // Edits to a saved world can change the first-visit spawn cell.
    while (this.collides(this.player) && this.player.y < this.terrain.height - HEIGHT - 1)
      this.player.y++;
    this.flying = !!this.player.flying;
    this.clock = new WorldClock(saved?.clock);
    this.wind = new WorldWind(options.seed, saved?.wind);
    this.hudCollapsed = saved?.hudCollapsed === true;
    this.signs = this.store.signs = new Signs(saved?.signs);
    this.pendingEdits = new Map();
    this.charges = new Charges(edits, this.store.frame);
    this.writeRequest = null;
    this.writeRetry = 0;
    this.loading = false;
    this.travelId = 0;
    this.pageRetry = 0;
    const { x, z } = this.worldPosition();
    this.setLoadedRegion(x, z);
    this.lastPageCheck = null;
    this.fluids = new FluidSimulation(this.store, (x, y, z, id) => this.writeCell(x, y, z, id));
    this.hotbar = restoreHotbar(saved?.hotbar);
    this.slot = Number.isInteger(saved?.slot) ? clamp(saved.slot, 0, this.hotbar.length - 1) : 0;
    this.thirdPerson = saved?.thirdPerson === true;
    this.flashlight = saved?.flashlight === true;
    this.wildlife = new Wildlife(this.store, options.seed, this.player, saved?.wildlife);
    this.boats = new Boats(this.store, saved?.boats, this.terrain.town?.moored);
    this.cars = new Cars(this.store, saved?.cars, this.terrain.town?.parked);
    this.minecarts = new Minecarts(this.store, saved?.minecarts);
    this.aircraft = new AircraftFleet(
      this.store,
      saved?.aircraft ?? { planes: this.terrain.town?.aircraft },
    );
    this.fires = this.store.fires = new Fires(this.store, saved?.fires);
    this.tools = new FieldTools(this.store, saved?.projectiles);
    this.throwPower = Number.isInteger(saved?.throwPower)
      ? clamp(saved.throwPower, 0, THROW_SPEEDS.length - 1)
      : 2;
    this.actorMesh = new ActorMesh();
    this.velocity = 0;
    this.knockback = { x: 0, y: 0, z: 0 };
    this.integrity = Number.isFinite(saved?.integrity) ? clamp(saved.integrity, 0, 100) : 100;
    this.recoveryDelay = this.integrity < 100 ? 4 : 0;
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
      if (e.code === 'KeyM' && this.options.format === 2) this.pause('atlas');
      if (e.code === 'KeyR' && !this.loading) {
        const hit = this.getTarget();
        if (hit?.id === BLOCK.TNT) {
          this.editCell(hit.x, hit.y, hit.z, BLOCK.PRIMED_TNT);
          this.flushEdits();
        }
      }
      if (!this.loading) {
        if (e.code === 'KeyG') this.interact();
        if (e.code === 'KeyX' && this.boats.aboard && this.boats.leave(this.player)) {
          this.knockback = { x: 0, y: 0, z: 0 };
          this.lastHud = 0;
          this.save();
        }
        if (e.code === 'KeyP' && !this.riding()) {
          const eyes = this.getEye();
          const animal = this.wildlife.pick(eyes, this.getView(eyes), this.getTarget()?.distance);
          if (animal) this.wildlife.pester(animal, this.player);
        }
        if (e.code === 'KeyH') this.toggleHud();
        if (e.code === 'KeyB') this.extinguish();
        if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
          this.throwPower = clamp(
            this.throwPower + (e.code === 'BracketRight' ? 1 : -1),
            0,
            THROW_SPEEDS.length - 1,
          );
          this.lastHud = 0;
        }
      }
      if (e.code === 'KeyL') {
        this.flashlight = !this.flashlight;
        this.lastHud = 0;
      }
      if (e.code === 'KeyV') this.toggleView();
      if (e.code === 'KeyF' && !this.riding()) {
        this.flying = !this.flying;
        this.velocity = 0;
        this.grounded = false;
      }
      if (e.code === 'Space' && this.grounded && !this.flying && !this.riding()) {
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
      if (
        !this.riding() &&
        !this.loading &&
        this.hotbar[this.slot].action === 'arrow' &&
        e.button === 2 &&
        !isHinged(MATERIALS[this.getTarget()?.id])
      ) {
        this.bowDraw = performance.now();
        if (!this.locked) this.drag = { x: e.clientX, y: e.clientY, button: 2, travel: 0 };
        return;
      }
      if (this.locked) {
        this.hold = this.act(e.button) ? e.button : null;
        this.lastAction = performance.now() + 160;
      } else {
        this.drag = { x: e.clientX, y: e.clientY, button: e.button, travel: 0 };
      }
    });
    this.listen(document, 'mouseup', (e) => {
      if (!this.active) return;
      if (e.button === 2 && this.bowDraw != null) {
        const elapsed = performance.now() - this.bowDraw;
        this.bowDraw = this.drag = null;
        if (!this.loading && !this.riding() && this.hotbar[this.slot].action === 'arrow') {
          const eyes = this.getEye();
          this.tools.launch('arrow', eyes, this.getView(eyes), clamp(elapsed / 900, 0, 1));
        }
        return;
      }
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

  riding() {
    return (
      this.cars?.rider ||
      this.minecarts?.rider ||
      this.boats?.aboard ||
      this.aircraft?.pilot ||
      this.wildlife?.ridden
    );
  }

  interact() {
    const p = this.player;
    let changed;
    if (this.cars?.rider) changed = this.cars.interact(p);
    else if (this.minecarts?.rider) changed = this.minecarts.interact(p);
    else if (this.aircraft.pilot) changed = this.aircraft.interact(p);
    else if (this.boats.aboard) changed = this.boats.interact(p);
    else if (this.wildlife.ridden) changed = this.wildlife.dismount(p);
    else {
      const eyes = this.getEye(),
        view = this.getView(eyes);
      const target = this.getTarget();
      const mount = this.wildlife.pick(eyes, view, target?.distance);
      if (!mount && MATERIALS[target?.id]?.sign) return this.openSign(target);
      if (!mount && isHinged(MATERIALS[target?.id])) return this.toggleHinge(target);
      changed =
        (mount && this.wildlife.mount(mount, p)) ||
        this.cars?.interact(p) ||
        this.minecarts?.interact(p) ||
        this.aircraft.interact(p) ||
        this.boats.interact(p);
    }
    if (changed) {
      this.flying = false;
      this.velocity = 0;
      this.eyeOffset = 0;
      this.knockback = { x: 0, y: 0, z: 0 };
      this.lastHud = 0;
      this.save();
    }
  }

  openSign(target) {
    this.editingSign = target;
    this.pause('sign');
    return false;
  }

  toggleHinge({ x, y, z, id }) {
    const material = MATERIALS[id];
    const parts = objectCells(x, y, z, id);
    // A saved edit can replace just one half of a procedurally generated door.
    // Never overwrite that edit when another player interaction reaches its mate.
    if (!parts.every((p) => this.store.at(p.x, p.y, p.z) === p.id)) return false;
    const moved = parts.map((part) => ({
      ...part,
      id: architectureVariant(part.id, { open: !material.open }),
    }));
    if (moved.some((part) => this.fixtureOverlapsPlayer(part))) {
      this.options.onNotice?.('Step clear to swing it.');
      return false;
    }
    for (const part of moved) this.editCell(part.x, part.y, part.z, part.id);
    this.flushEdits();
    return false;
  }

  extinguish() {
    const count = this.fires.extinguish(
      this.getView(this.getEye()),
      this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight),
      112,
    );
    this.options.onNotice?.(
      count
        ? `Extinguished ${count} burning tile${count === 1 ? '' : 's'}.`
        : 'No burning tiles in view.',
    );
    if (count) this.save();
  }

  look(dx, dy) {
    if (this.aircraft?.pilot) {
      const gain = clamp(Number(this.options.sensitivity) || 1, 0.5, 2);
      this.aircraft.look(dx * gain, dy * gain);
      return;
    }
    const gain = 0.0024 * clamp(Number(this.options.sensitivity) || 1, 0.5, 2);
    this.player.yaw = (this.player.yaw + (dx || 0) * gain) % (Math.PI * 2);
    this.player.pitch = clamp(this.player.pitch - (dy || 0) * gain, -1.54, 1.54);
    this.minecarts?.constrainLook(this.player);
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

  async save(wait = false) {
    const edits = this.flushEdits(wait);
    const snapshot = {
      ...this.player,
      ...(this.options.format === 2
        ? { originX: String(this.store.frame.x), originZ: String(this.store.frame.z) }
        : {}),
      flying: this.flying,
      thirdPerson: this.thirdPerson,
      flashlight: this.flashlight,
      clock: this.clock.snapshot(),
      wind: this.wind?.snapshot(),
      hudCollapsed: this.hudCollapsed,
      signs: this.signs?.snapshot(),
      minecarts: this.minecarts?.snapshot(),
      cars: this.cars?.snapshot(),
      wildlife: this.wildlife.snapshot(),
      boats: this.boats?.snapshot(),
      aircraft: this.aircraft?.snapshot(),
      fires: this.fires?.snapshot(),
      projectiles: this.tools?.snapshot(),
      throwPower: this.throwPower,
      hotbar: this.hotbar.map((m) => m.id),
      integrity: this.integrity,
      slot: this.slot,
    };
    try {
      await this.options.onPlayerSave?.(snapshot);
      return await edits;
    } catch {
      this.options.onSaveError?.();
      return false;
    }
  }

  pause(reason = 'pause') {
    if (!this.active) return;
    this.active = false;
    cancelAnimationFrame(this.frameId);
    this.keys.clear();
    this.hold = this.drag = this.bowDraw = null;
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.save();
    this.options.onPause?.(reason);
  }

  selectSlot(index) {
    if (!Number.isInteger(index)) return;
    this.bowDraw = null;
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

  toggleHud() {
    this.hudCollapsed = !this.hudCollapsed;
    this.lastHud = 0;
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

  worldPosition() {
    const { x, z } = this.store.frame.absolute(
      Math.floor(this.player.x),
      Math.floor(this.player.z),
    );
    return { x: String(x), z: String(z) };
  }

  setLoadedRegion(x, z) {
    this.loadedRegion = editRegionKey(x, z);
    if (!this.options.loadEdits) return;
    const local = this.store.frame.toLocal(
      editRegion(x) * EDIT_REGION_SIZE,
      editRegion(z) * EDIT_REGION_SIZE,
    );
    // Keep physics and simulation inside the last readable save window during
    // a storage outage. Normal play refreshes the window at its middle boundary.
    this.pageBounds = { x: local.x, z: local.z };
  }

  async loadRegion(x, z) {
    // Await previous commits before reading a replacement window. Pausing
    // simulation during the read prevents stale pages overwriting newer edits.
    if (!(await this.flushEdits(true)))
      throw new Error('Could not save the current area before travel.');
    return this.options.loadEdits?.(String(x), String(z));
  }

  replaceEditWindow(edits, onChange, prepared) {
    if (prepared) this.store.edits = prepared;
    else this.store.replaceEdits(edits, onChange);
    const charges = new Charges(edits, this.store.frame);
    for (const key of charges.fuses.keys())
      if (this.charges.fuses.has(key)) charges.fuses.set(key, this.charges.fuses.get(key));
    this.charges = charges;
  }

  switchFrame(origin, x, z, shift) {
    if (!shift) {
      this.boats?.detach();
      this.cars?.leaveForTravel();
      this.minecarts?.leaveForTravel(this.player);
      this.aircraft?.leaveForTravel();
      this.wildlife.releaseRide?.();
    }
    const savedAnimals = this.wildlife.snapshot();
    const boats = this.boats?.snapshot(),
      aircraft = this.aircraft?.snapshot(),
      shots = this.tools?.snapshot();
    const carts = this.minecarts?.snapshot(),
      cars = this.cars?.snapshot();
    const previousAircraft = this.aircraft;
    const sparks = this.tools?.sparks;
    this.lastPageCheck = null;
    this.terrain.setOrigin(origin);
    this.fires?.rebase();
    if (this.cars) this.cars = new Cars(this.store, cars);
    if (this.minecarts) this.minecarts = new Minecarts(this.store, carts);
    if (this.boats) this.boats = new Boats(this.store, boats);
    if (this.aircraft) {
      this.aircraft = new AircraftFleet(this.store, aircraft);
      if (shift) this.aircraft.rebaseEffects?.(shift.dx, shift.dz, previousAircraft);
    }
    if (this.tools) {
      this.tools = new FieldTools(this.store, shots);
      if (shift) {
        this.tools.sparks = sparks;
        for (const particle of sparks) {
          particle.x -= shift.dx;
          particle.z -= shift.dz;
        }
      }
    }
    if (this.pageBounds && this.loadedRegion) {
      const [rx, rz] = this.loadedRegion.split(',').map(BigInt);
      this.pageBounds = this.store.frame.toLocal(rx * EDIT_REGION_SIZE, rz * EDIT_REGION_SIZE);
    }
    this.store.chunks.clear();
    this.renderer.resetWorld();
    if (shift && this.fluids) this.fluids.rebase(shift.dx, shift.dz);
    else
      this.fluids = new FluidSimulation(this.store, (x, y, z, id) => this.writeCell(x, y, z, id));
    this.player.x = x;
    this.player.z = z;
    this.actorMesh.lastPlayer = null;
    return savedAnimals;
  }

  async travelTo(xValue, zValue, yaw, pitch = -0.14) {
    const frame = this.store.frame;
    const x = coordinate(xValue, frame),
      z = coordinate(zValue, frame);
    const request = ++this.travelId;
    this.loading = true;
    try {
      const edits = await this.loadRegion(x, z);
      if (request !== this.travelId || this.disposed) return;
      const moving = this.options.format === 2;
      const origin = moving
        ? { x: floorDiv(x, 16n) * 16n, z: floorDiv(z, 16n) * 16n }
        : { x: 0n, z: 0n };
      const terrain = createTerrain(this.options.seed, this.options.preset, {
        ...this.options,
        origin,
      });
      const preview = new BlockStore(terrain, edits);
      if (!edits) preview.edits = this.store.edits;
      const landing = findLanding(preview, Number(x - origin.x), Number(z - origin.z));
      const animals = this.switchFrame(origin, landing.x, landing.z);
      if (edits) this.replaceEditWindow(edits, null, preview.edits);
      const p = this.player;
      p.y = landing.y;
      if (Number.isFinite(yaw)) {
        p.yaw = yaw;
        p.pitch = pitch;
      }
      this.velocity = 0;
      this.grounded = false;
      this.eyeOffset = 0;
      this.knockback = { x: 0, y: 0, z: 0 };
      this.wildlife = new Wildlife(this.store, this.options.seed, p, animals);
      this.setLoadedRegion(x, z);
      this.lastHud = 0;
      this.save();
    } finally {
      if (request === this.travelId) this.loading = false;
    }
  }

  updateRegion() {
    if (this.options.format !== 2) return;
    const p = this.player;
    if (Math.abs(p.x) >= 4096 || Math.abs(p.z) >= 4096) {
      const dx = 16 * Math.floor(p.x / 16),
        dz = 16 * Math.floor(p.z / 16);
      const frame = this.store.frame;
      const previous = this.wildlife;
      const animals = this.switchFrame(
        { x: frame.x + BigInt(dx), z: frame.z + BigInt(dz) },
        p.x - dx,
        p.z - dz,
        { dx, dz },
      );
      this.wildlife = new Wildlife(this.store, this.options.seed, p, animals);
      this.wildlife.continueMotion(previous, dx, dz);
    }
    if (!this.options.loadEdits || this.loading) return;
    // Paging boundaries align with chunks. Avoid BigInt conversion every frame.
    const cell = Math.floor(p.x / 16) + ',' + Math.floor(p.z / 16);
    if (this.lastPageCheck === cell && !this.pageRetry) return;
    this.lastPageCheck = cell;
    const { x, z } = this.worldPosition();
    const key = editRegionKey(x, z);
    if (key === this.loadedRegion) {
      this.pageRetry = 0;
      return;
    }
    if (performance.now() < this.pageRetry) return;
    const request = ++this.travelId;
    this.loading = true;
    this.loadRegion(x, z)
      .then((edits) => {
        if (request !== this.travelId || this.disposed) return;
        this.replaceEditWindow(edits, (x, y, z) => {
          this.renderer.invalidate(x, z);
          this.fluids.changed(x, y, z);
        });
        this.setLoadedRegion(x, z);
        this.pageRetry = 0;
      })
      .catch(() => {
        this.options.onSaveError?.();
        this.pageRetry = performance.now() + 5000;
      })
      .finally(() => {
        if (request === this.travelId) this.loading = false;
      });
  }

  fixtureOverlapsPlayer({ x, y, z, id }, player = this.player) {
    return cellOverlapsBody(
      this.store,
      id,
      x,
      y,
      z,
      player.x,
      player.y,
      player.z,
      HALF_WIDTH,
      HEIGHT,
    );
  }

  collides({ x, y, z }, includeAnimals = true) {
    const bounds = this.pageBounds;
    if (
      bounds &&
      (x < bounds.x - 384 || x > bounds.x + 896 || z < bounds.z - 384 || z > bounds.z + 896)
    )
      return true;
    const height = this.store.height ?? WORLD_HEIGHT;
    if (y < 0 || y + HEIGHT > height) return true;
    if (this.store.frame) {
      if (
        !this.store.frame.contains(x - HALF_WIDTH, z - HALF_WIDTH) ||
        !this.store.frame.contains(x + HALF_WIDTH - 1e-10, z + HALF_WIDTH - 1e-10)
      )
        return true;
    } else if (
      x < HALF_WIDTH ||
      z < HALF_WIDTH ||
      x > WORLD_SIZE - HALF_WIDTH ||
      z > WORLD_SIZE - HALF_WIDTH
    )
      return true;
    for (
      let cy = Math.floor(y + CONTACT_EPSILON);
      cy <= Math.floor(y + HEIGHT - CONTACT_EPSILON);
      cy++
    ) {
      for (let cz = Math.floor(z - HALF_WIDTH); cz <= Math.floor(z + HALF_WIDTH); cz++) {
        for (let cx = Math.floor(x - HALF_WIDTH); cx <= Math.floor(x + HALF_WIDTH); cx++) {
          if (
            cellOverlapsBody(
              this.store,
              this.store.at(cx, cy, cz),
              cx,
              cy,
              cz,
              x,
              y,
              z,
              HALF_WIDTH,
              HEIGHT,
            )
          )
            return true;
        }
      }
    }
    return !!(
      includeAnimals &&
      (this.wildlife?.blocksPlayer({ x, y, z }) ||
        this.minecarts?.blocksPlayer({ x, y, z }) ||
        this.cars?.blocksPlayer({ x, y, z }))
    );
  }

  // Only follow half-metre ledges belonging to stairs or a closed hatch.
  // Check headroom on both sides of the riser before raising the player.
  walkStep(fromX, fromZ, ascending) {
    const p = this.player,
      y = p.y;
    const tol = 0.001,
      reach = 0.5 + tol;
    const surface = walkingSurface(
      this.store,
      p.x,
      p.z,
      HALF_WIDTH,
      ascending ? y + tol : y - reach,
      ascending ? y + reach : y + tol,
    );
    if (!surface || Math.abs(surface.top - y) <= tol) return false;
    if (
      !surface.step &&
      !walkingSurface(this.store, fromX, fromZ, HALF_WIDTH, y - tol, y + tol)?.step
    )
      return false;
    if (ascending && this.collides({ x: fromX, y: surface.top, z: fromZ })) return false;
    if (this.collides({ x: p.x, y: surface.top, z: p.z })) return false;
    p.y = surface.top;
    if (!this.reducedMotion) this.eyeOffset = clamp((this.eyeOffset ?? 0) + y - p.y, -0.42, 0.1);
    return true;
  }

  move(axis, amount, walk = false) {
    if (!amount) return true;
    // Test intermediate cells when high-speed flight and a blast coincide.
    while (Math.abs(amount) > 0.5) {
      const segment = 0.5 * Math.sign(amount);
      if (!this.move(axis, segment, walk)) return false;
      amount -= segment;
    }
    const p = this.player,
      from = p[axis];
    p[axis] = from + amount;
    if (!this.collides(p, false)) {
      if (axis !== 'y') {
        if (this.wildlife?.blocksPlayer(p)) this.wildlife.pushPlayerStep(p, axis, amount);
        if (this.minecarts?.blocksPlayer(p)) this.minecarts.pushPlayerStep(p, axis, amount);
      }
      if (
        !this.wildlife?.blocksPlayer(p) &&
        !this.minecarts?.blocksPlayer(p) &&
        !this.cars?.blocksPlayer(p)
      )
        return true;
    } else if (walk && this.walkStep(axis === 'x' ? from : p.x, axis === 'z' ? from : p.z, true)) {
      return true;
    }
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
    // A mount moves the player directly, outside the walking collision guard.
    // Hold its pose through an unreadable page. Dismount and retry still work.
    if (this.pageRetry && this.riding()) return;
    this.wind?.advance(dt);
    this.tools?.step(dt, this);
    const wasPiloting = this.aircraft?.pilot;
    const event = this.aircraft?.update(dt, p, k, this.wind, this);
    if (event?.ejected) {
      this.flying = this.grounded = false;
      this.knockback = { x: event.velocity.x, y: 0, z: event.velocity.z };
      this.velocity = event.velocity.y;
      this.options.onNotice?.('Aircraft lost · pilot ejected');
    }
    const onBoat = this.boats?.step(dt, p, k, this.wind);
    if (!wasPiloting) {
      p.yaw += (Number(k.has('ArrowRight')) - Number(k.has('ArrowLeft'))) * dt * 1.65;
      p.pitch = clamp(
        p.pitch + (Number(k.has('ArrowUp')) - Number(k.has('ArrowDown'))) * dt * 1.4,
        -1.54,
        1.54,
      );
    }
    const inCart = this.minecarts?.update(dt, p, k);
    this.cars?.step(dt, p, k, this.wildlife);
    if (this.wildlife?.ridden) this.wildlife.ride(dt, p, k);
    if (this.recoveryDelay > 0) this.recoveryDelay -= dt;
    else if (this.integrity < 100) this.integrity = Math.min(100, this.integrity + 9 * dt);
    if (this.cars?.rider || inCart || wasPiloting || onBoat || this.wildlife?.ridden) {
      this.running = false;
      this.flying = false;
      if (!event?.ejected) this.velocity = 0;
      this.grounded = !wasPiloting;
      return;
    }
    const shift = k.has('ShiftLeft') || k.has('ShiftRight');
    const sprint = shift && !(this.integrity < 25);
    const liquid = this.flying ? null : sampleFluid(this.store, p.x, p.y + 0.05, p.z);
    const swim = !!liquid;
    const speed = this.flying
      ? (this.options?.flightSpeed ?? FLIGHT_SPEED.default)
      : swim
        ? liquid.kind === 'lava'
          ? 1.9
          : 3.4
        : sprint
          ? 7.4
          : 4.6;
    const ahead = Number(k.has('KeyW')) - Number(k.has('KeyS'));
    const strafe = Number(k.has('KeyD')) - Number(k.has('KeyA'));
    const lift = this.flying ? Number(k.has('Space')) - Number(shift) : 0;
    const norm = Math.hypot(ahead, strafe, lift) || 1;
    const sx = Math.sin(p.yaw),
      cz = Math.cos(p.yaw);
    this.running = sprint && !swim && !this.flying && !!(ahead || strafe);
    const kick = this.knockback;
    const walk =
      this.grounded &&
      !this.flying &&
      !swim &&
      !!(ahead || strafe) &&
      !(this.velocity > 0 || kick?.y > 0);
    const fromX = p.x,
      fromZ = p.z;
    const clearX = this.move(
      'x',
      (((ahead * sx + strafe * cz) * speed) / norm + (liquid?.currentX ?? 0) + (kick?.x ?? 0)) * dt,
      walk,
    );
    const clearZ = this.move(
      'z',
      (((strafe * sx - ahead * cz) * speed) / norm + (liquid?.currentZ ?? 0) + (kick?.z ?? 0)) * dt,
      walk,
    );
    if (this.flying) {
      if (!this.move('y', ((lift * speed) / norm + (kick?.y ?? 0)) * dt) && kick) kick.y = 0;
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
      const vertical = this.velocity + (liquid?.currentY ?? 0) + (kick?.y ?? 0);
      const fromY = p.y;
      let moved = this.move('y', vertical * dt);
      if (walk && moved && vertical < 0 && (p.x !== fromX || p.z !== fromZ)) {
        const fallingY = p.y;
        p.y = fromY;
        if (this.walkStep(fromX, fromZ, false)) moved = false;
        else p.y = fallingY;
      }
      this.grounded = !moved && vertical < 0;
      if (!moved) {
        this.velocity = 0;
        if (kick) kick.y = 0;
      }
    }
    if (kick && (kick.x || kick.y || kick.z)) {
      const decay = Math.exp(-(swim ? 4 : 1.6) * dt);
      kick.x = clearX && Math.abs(kick.x) > 0.02 ? kick.x * decay : 0;
      kick.z = clearZ && Math.abs(kick.z) > 0.02 ? kick.z * decay : 0;
      kick.y = Math.abs(kick.y) > 0.02 ? kick.y * decay : 0;
    }
  }

  applyBlast(hit) {
    if (!hit) return;
    const kick = this.knockback;
    kick.x = clamp(kick.x + hit.x, -48, 48);
    kick.y = clamp(kick.y + hit.y, -48, 48);
    kick.z = clamp(kick.z + hit.z, -48, 48);
    this.integrity = Math.max(0, this.integrity - hit.damage);
    if (hit.damage > 0) this.recoveryDelay = 4;
    this.grounded = false;
    this.lastHud = 0;
  }

  getEye() {
    const { x, y, z } = this.player;
    return [x, y + EYE + (this.thirdPerson ? 0 : (this.eyeOffset ?? 0)), z];
  }

  getView(eyes) {
    return (
      this.cars?.view(this.player, this.thirdPerson) ??
      this.aircraft?.view(this.thirdPerson) ??
      this.boats?.view?.(this.player, this.thirdPerson) ??
      cameraView(this.store, eyes, viewBasis(this.player.yaw, this.player.pitch), this.thirdPerson)
    );
  }

  getTarget(includeLiquids = false) {
    const eyes = this.getEye();
    return pickBlock(this.store, eyes, this.getView(eyes), includeLiquids);
  }

  writeCell(x, y, z, id) {
    if (this.signs && MATERIALS[this.store.at(x, y, z)]?.sign && !MATERIALS[id]?.sign)
      this.signs.set(this.store.key(x, y, z), '');
    const relight = this.store.remember(x, y, z, id);
    this.charges.track(x, y, z, id);
    this.fires?.changed(x, y, z, id);
    this.renderer.invalidate(x, z, relight);
    this.pendingEdits.set(this.store.key(x, y, z), id);
    this.lastHud = 0;
  }

  editCell(x, y, z, id) {
    this.writeCell(x, y, z, id);
    this.fluids.changed(x, y, z);
  }

  async flushEdits(wait = false) {
    while (this.writeRequest) {
      if (!wait && !this.disposed) return this.writeRequest;
      if (!(await this.writeRequest)) return false;
    }
    if (!this.pendingEdits.size) return true;
    if (performance.now() < this.writeRetry && !wait) return false;
    const batch = this.pendingEdits;
    this.pendingEdits = new Map();
    this.writeRequest = Promise.resolve()
      .then(() => this.options.onEdits?.([...batch]))
      .then(
        () => true,
        () => {
          for (const [key, id] of batch)
            if (!this.pendingEdits.has(key)) this.pendingEdits.set(key, id);
          this.writeRetry = performance.now() + 5000;
          this.options.onSaveError?.();
          return false;
        },
      )
      .finally(() => {
        this.writeRequest = null;
      });
    return this.writeRequest;
  }

  removeAt({ x, y, z, id }) {
    // Remove the companion only if it still belongs to this fixture.
    const parts = objectCells(x, y, z, id).filter(
      (cell) => inBounds(cell, this.store) && this.store.at(cell.x, cell.y, cell.z) === cell.id,
    );
    for (const cell of parts) {
      if (supportsAttachment(cell.id))
        for (const attached of attachedCells(this.store, cell.x, cell.y, cell.z))
          this.removeAt(attached);
      this.editCell(cell.x, cell.y, cell.z, BLOCK.AIR);
    }
  }

  canPlace(cell) {
    if (!inBounds(cell, this.store)) return false;
    const previous = this.store.at(cell.x, cell.y, cell.z);
    if (previous !== BLOCK.AIR && !fluidInfo(previous)) return false;
    const material = MATERIALS[cell.id];
    if (material.support) {
      const [dx, dy, dz] = material.support;
      if (!supportsAttachment(this.store.at(cell.x + dx, cell.y + dy, cell.z + dz))) return false;
      if ((material.light || material.signal) && fluidInfo(previous)) return false;
    }
    const p = this.player,
      { x, y, z } = cell;
    if (material.architecture) return !this.fixtureOverlapsPlayer(cell);
    return !(
      material.solid &&
      overlapsPanel(material, p.x - x, p.z - z, HALF_WIDTH, p.y - y, p.y + HEIGHT - y) &&
      x + 1 > p.x - HALF_WIDTH &&
      x < p.x + HALF_WIDTH &&
      z + 1 > p.z - HALF_WIDTH &&
      z < p.z + HALF_WIDTH &&
      y + 1 > p.y + 0.00001 &&
      y < p.y + HEIGHT
    );
  }

  act(button, repeating = false) {
    if (this.loading) return false;
    if (this.aircraft?.pilot) return this.aircraft.fire(button);
    if (this.cars?.rider || this.boats?.atHelm || this.minecarts?.rider) return false;
    const eyes = this.getEye(),
      view = this.getView(eyes);
    const tool = this.hotbar[this.slot];
    const target = pickBlock(
      this.store,
      eyes,
      view,
      !!fluidInfo(tool.id) || !!tool.boat || tool.aircraft === 'floatplane',
    );
    if (button === 2 && isHinged(MATERIALS[target?.id])) {
      if (!repeating) this.toggleHinge(target);
      return false;
    }
    if (target && MATERIALS[target.id].sign && button === 2 && !repeating) {
      return this.openSign(target);
    }
    if (tool.action === 'arrow' && button === 2) return false;
    if (tool.action && !['fire', 'arrow'].includes(tool.action)) {
      if (repeating) return false;
      if (button === 2) this.tools.launch(tool.action, eyes, view, this.throwPower);
      if (button === 0 && tool.action === 'dynamite') this.tools.place(target);
      return false;
    }
    if (button === 2 && tool.car) {
      if (!repeating) {
        if (this.cars.spawn(tool.car, target, this.player)) this.save();
        else this.options.onNotice?.('Choose clear, supported ground with room for the vehicle.');
      }
      return false;
    }
    if (button === 2 && tool.cart) {
      if (!repeating && this.minecarts.spawn(tool.cart, target, this.player)) this.save();
      else if (!repeating) this.options.onNotice?.('Place the cart on an empty rail.');
      return false;
    }
    if (button === 2 && (tool.boat || tool.aircraft)) {
      if (repeating) return false;
      const aircraftCell =
        tool.aircraft === 'floatplane' && fluidInfo(target?.id)?.kind === 'water'
          ? { x: target.x, y: target.y + 1, z: target.z }
          : target?.previous;
      const spawned = tool.boat
        ? target && this.boats.spawn(tool.boat, target, this.player)
        : aircraftCell && this.aircraft.spawn(tool.aircraft, aircraftCell, this.player);
      if (spawned) this.save();
      else
        this.options.onNotice?.(
          tool.boat
            ? 'Choose open water or clear ground with room for the hull.'
            : tool.aircraft === 'floatplane'
              ? 'Choose open water with room for both floats and wings.'
              : 'Aim at level, clear ground with room for both wings.',
        );
      return false;
    }
    if (button === 2 && tool.action === 'fire') {
      if (target && this.fires.ignite(target.x, target.y, target.z, target.previous)) this.save();
      return false;
    }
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
        else this.options.onNotice?.('Choose clear, dry ground with room for the animal.');
        return false;
      }
      target.point = view.eye.map((v, i) => v + view.basis.forward[i] * target.distance);
      const cells = placementCells(cell.x, cell.y, cell.z, tool.id, this.player.yaw, target);
      if (!cells.length || !cells.every((part) => this.canPlace(part))) return false;
      for (const part of cells) this.editCell(part.x, part.y, part.z, part.id);
    }
    this.flushEdits();
    return !fluidInfo(tool.id) && !tool.fixture && tool.id !== BLOCK.TNT;
  }

  toolHint(tool) {
    if (tool.architecture === 'stairs') return 'Right-click to place · steps rise away from you';
    if (isHinged(tool)) return 'Aim near a tile edge · right-click to place';
    if (tool.species) return 'Right-click clear ground to spawn';
    if (tool.boat) return 'Right-click water or clear ground to launch';
    if (tool.car) return 'Right-click clear ground to park';
    if (tool.cart) return 'Right-click a rail to place';
    if (tool.action === 'arrow')
      return this.bowDraw == null
        ? 'Hold right mouse to draw · release to shoot'
        : `Draw ${Math.min(100, Math.round((performance.now() - this.bowDraw) / 9))}% · release to shoot`;
    if (tool.aircraft === 'floatplane') return 'Right-click open water to launch';
    if (tool.aircraft) return 'Right-click level ground to spawn';
    if (tool.action === 'fire') return 'Right-click to light · B to extinguish fires in view';
    if (tool.action === 'rocket') return 'Right-click to launch';
    if (tool.action) {
      const place = tool.action === 'dynamite' ? ' · Left-click to place' : '';
      return `Right-click to throw · Power ${this.throwPower + 1}/${THROW_SPEEDS.length} [ / ]${place}`;
    }
    return '';
  }

  activityHint() {
    if (this.pageRetry && this.riding())
      return 'Waiting for saved terrain · ' + (this.boats.aboard ? 'X to disembark' : 'G to exit');
    if (this.cars?.rider) return this.cars.hint(this.player);
    if (this.minecarts?.rider) return this.minecarts.hint(this.player);
    if (this.aircraft.pilot) {
      const spec = AIRCRAFT_TYPES[this.aircraft.pilot.type];
      const action = spec.payload ? 'LMB tracers · RMB ' + spec.payload + ' · ' : '';
      const slow = spec.floats ? 'Space idle on water' : 'Space brakes';
      return (
        action + 'W/S power · A/D bank · mouse or ↑/↓ pitch · ←/→ rudder · ' + slow + ' · G exit'
      );
    }
    if (this.wildlife.ridden)
      return this.wildlife.ridden.species + ' · WASD ride · Shift canter · Space jump · G dismount';
    if (this.boats.aboard) return this.boats.hint(this.player);
    return (
      this.cars?.hint(this.player) ||
      this.minecarts?.hint(this.player) ||
      this.aircraft.hint(this.player) ||
      this.boats.hint(this.player)
    );
  }

  targetLabel(target, animal) {
    if (['horse', 'donkey'].includes(animal?.species))
      return this.wildlife.canMount(animal, this.player)
        ? animal.species + ' · G to ride · P to pester · click to dismiss'
        : animal.species + ' · approach on clear ground to ride';
    if (animal) return animal.species + ' · P to pester · click to dismiss';
    const material = MATERIALS[target?.id];
    if (isHinged(material))
      return material.name + ' · right-click to ' + (material.open ? 'close' : 'open');
    if (material?.sign) return 'Sign · G or right-click to write';
    if (target?.id === BLOCK.TNT) return 'TNT · R to prime';
    return target ? MATERIALS[target.id].name : null;
  }

  frame(now) {
    if (!this.active) return;
    this.updateRegion();
    if (this.loading) {
      this.lastTime = now;
      this.frameId = requestAnimationFrame((t) => this.frame(t));
      return;
    }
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
    this.fires.update(simulationTime, this);
    this.flushEdits();
    const tool = this.hotbar[this.slot];
    const target =
      this.aircraft.pilot || this.boats.atHelm || this.minecarts?.rider || this.cars?.rider
        ? null
        : pickBlock(
            this.store,
            eyes,
            view,
            !!fluidInfo(tool.id) || !!tool.boat || tool.aircraft === 'floatplane',
          );
    const submerged = sampleFluid(this.store, ...view.eye)?.kind === 'water';
    this.wildlife.update(simulationTime, this.player);
    const lighting = this.clock.lighting();
    const sunlight =
      lighting.sunlight[1] < 0 ? lighting.sunlight.map((v) => -v) : lighting.sunlight;
    this.actorMesh.build(
      this.wildlife.animals,
      view.showAvatar ? this.player : null,
      simulationTime,
      view.eye,
      {
        flying: this.flying,
        grounded: this.grounded,
        velocity: this.velocity,
        running: this.running,
        riding: !!this.wildlife.ridden,
        mountYaw: this.wildlife.ridden?.yaw,
        seatedPose:
          this.cars?.riderPose(this.player) ??
          this.minecarts?.riderPose(this.player) ??
          this.boats.riderPose(this.player),
        sunlight,
      },
    );
    this.cars?.appendMesh(this.actorMesh, view.eye, sunlight, !view.showAvatar);
    this.boats.appendMesh(this.actorMesh, view.eye, sunlight);
    this.minecarts?.appendMesh(this.actorMesh, view.eye, sunlight);
    this.aircraft.appendMesh(this.actorMesh, view.eye, sunlight);
    this.fires.appendMesh(this.actorMesh, view.eye);
    this.tools.appendMesh(this.actorMesh, view.eye, sunlight);
    const actors = this.actorMesh.buffer.subarray(0, this.actorMesh.used);
    const underCrosshair = this.riding() ? null : this.wildlife.pick(eyes, view, target?.distance);
    this.renderer.draw(
      view.eye,
      view.basis,
      underCrosshair ? null : target,
      now / 1000,
      submerged,
      actors,
      lighting,
      // Aim from the unanimated head in both views. Camera easing, shoulder
      // collision, and the character's arm/leg poses never steer the beam.
      this.flashlight
        ? {
            eye: [this.player.x, this.player.y + EYE, this.player.z],
            forward: viewBasis(this.player.yaw, this.player.pitch).forward,
          }
        : null,
      this.reducedMotion ? null : this.wind,
    );
    if (now - this.lastHud > 120) {
      const { x, y, z, yaw } = this.player;
      const degrees = ((((yaw * 180) / Math.PI) % 360) + 360) % 360;
      const heading = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(degrees / 45) % 8];
      const pilot = this.aircraft.pilot;
      this.options.onHud?.({
        ...this.worldPosition(),
        y: Math.floor(y + CONTACT_EPSILON),
        heading,
        degrees,
        time: formatTime(this.clock.minute),
        wind: this.wind.enabled
          ? 'Wind toward ' + this.wind.toward + ' ' + this.wind.speed.toFixed(1) + ' m/s'
          : 'Wind off',
        collapsed: this.hudCollapsed,
        instruments: pilot && {
          name: AIRCRAFT_TYPES[pilot.type].name,
          speed: Math.round(pilot.speed * 1.944),
          altitude: Math.round(pilot.y + (this.options.survey?.datum ?? 0)),
          climb: Math.round(60 * pilot.speed * Math.sin(pilot.path)),
          throttle: Math.round(100 * pilot.throttle),
          state: pilot.grounded
            ? AIRCRAFT_TYPES[pilot.type].floats
              ? 'On water'
              : 'On ground'
            : pilot.stall
              ? 'Stall'
              : 'Airborne',
        },
        activity: this.activityHint(),
        toolHint: this.riding() ? '' : this.toolHint(tool),
        target: this.targetLabel(target, underCrosshair),
        slot: this.slot,
        fps: this.fps,
        integrity: Math.floor(this.integrity),
        biome: this.terrain.getColumn(x, z).biome,
        flying: this.flying,
        thirdPerson: this.thirdPerson,
        flashlight: this.flashlight,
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
