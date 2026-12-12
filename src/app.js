import { signText } from './signs.js';
import { mountClockPanel } from './clock-panel.js';
import { icon } from './icons.js';
import { renderDiorama } from './diorama.js';
import { drawThumbnail } from './thumbnail.js';
import { openWorldStorage } from './storage.js';
import { Game, flightSpeed, FLIGHT_SPEED } from './game.js';
import { MATERIALS, MIN_SEA_LEVEL, MAX_SEA_LEVEL, SEA_LEVEL } from './terrain.js';
import { materialIcon } from './material-icon.js';
import { mountMaterialPicker } from './material-picker.js';
import { loadTahoeSurvey, TAHOE_SEA_LEVEL, TAHOE_DATUM, TAHOE_BOUNDS } from './tahoe-terrain.js';
import { portoLuma } from './luma-world.js';
import { REGIONAL_ATLASES } from './regional-atlas.js';
import { LUMA_SEA_LEVEL } from './luma-coast.js';
import { mountSurveyPlate, mountSurveyPreview, mountTravelPanel } from './world-atlas.js';

const $ = (selector) => document.querySelector(selector);
const presets = {
  tahoe: {
    name: 'Lake Tahoe',
    biome: 'Sierra Nevada · surveyed terrain',
    description: 'Explore the lakebed, forested shores and granite ridges of the Tahoe basin.',
  },
  luma: {
    name: 'Porto Luma',
    biome: 'Tropical coast · canal city',
    description:
      'Follow the Grand Canal past painted palazzi, cross the market on foot, or take a boat out to the cays.',
  },
  highlands: {
    name: 'Highlands',
    biome: 'Temperate forest',
    description: 'Pine-covered highlands cut by winding rivers.',
  },
  mesa: {
    name: 'Mesa',
    biome: 'Arid badlands',
    description: 'Dry riverbanks beneath bands of red and ochre clay.',
  },
  alpine: {
    name: 'Alpine',
    biome: 'Alpine tundra',
    description: 'Snow-capped ridges above a valley of dark conifers.',
  },
};
const starters = [
  {
    id: 'lake-tahoe',
    serial: 4,
    name: 'Lake Tahoe Basin',
    preset: 'tahoe',
    seed: 'Tahoe',
    format: 2,
  },
  {
    id: 'porto-luma',
    serial: 5,
    name: 'Porto Luma',
    preset: 'luma',
    seed: 'Porto Luma',
    format: 2,
  },
  { id: 'alder-reach', serial: 1, name: 'Alder Reach', preset: 'highlands', seed: '708241' },
  { id: 'ember-mesa', serial: 2, name: 'Ember Mesa', preset: 'mesa', seed: '320886' },
  { id: 'frostline', serial: 3, name: 'Frostline', preset: 'alpine', seed: '916054' },
];
const dialog = $('#dialog'),
  content = $('#dialog-content');
const threeDigits = (number) => String(number).padStart(3, '0');
const randomSeed = () => String(crypto.getRandomValues(new Uint32Array(1))[0]);
const title = (text) => {
  document.title = `${text} · Voxelia`;
};
function readPreference(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem('voxelia.' + key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function writePreference(key, value) {
  try {
    localStorage.setItem('voxelia.' + key, JSON.stringify(value));
  } catch {
    /* Current session retains this preference. */
  }
}
const settings = Object.assign(
  {
    coordinates: true,
    fps: true,
    showWorld: true,
    showHints: true,
    showInstruments: true,
    sensitivity: 1,
    flightSpeed: FLIGHT_SPEED.default,
    quality: 'balanced',
  },
  readPreference('settings', {}),
);
let worlds = [...starters],
  selected = starters[0],
  store,
  game,
  activeWorld;
let paletteFromPause = false;
let atlasFromPause = false;
let disposeAtlas;
let leaving = false;
let modalKind = '',
  noticeTimer,
  resizeFrame,
  storageWarning = false;

function notify(message) {
  const n = $('#notice');
  n.textContent = message;
  n.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    n.hidden = true;
  }, 5200);
}
function saveFailed() {
  $('#storage-status').textContent = 'Local save unavailable';
  if (!storageWarning)
    notify('World changes could not be saved. Check browser storage and available space.');
  storageWarning = true;
}
function renderPreview(canvas = $('#diorama')) {
  if (REGIONAL_ATLASES[selected.preset]) return;
  renderDiorama(canvas, { seed: selected.seed, biome: selected.preset });
}
function thumbnail(canvas, preset, seed) {
  const chart = REGIONAL_ATLASES[preset];
  if (!chart) return drawThumbnail(canvas, preset, seed);
  const image = document.createElement('img');
  image.src = preset === 'luma' ? './assets/luma/grand-canal.webp' : chart.images[0].src;
  image.alt = '';
  image.className = canvas.className + ' region-thumb';
  canvas.replaceWith(image);
}
function updateWorlds() {
  const list = $('#world-list');
  list.replaceChildren();
  $('#world-count').textContent = String(worlds.length).padStart(2, '0');
  for (const world of worlds) {
    const row = document.createElement('button');
    const chosen = world.id === selected.id;
    row.className = `world-row${chosen ? ' selected' : ''}`;
    row.setAttribute('aria-pressed', String(chosen));
    row.innerHTML = `<canvas class="world-thumb" aria-hidden="true"></canvas><span class="world-row-copy"><strong></strong><small></small></span><span class="select-icon">${icon('right')}</span>`;
    row.querySelector('strong').textContent = world.name;
    row.querySelector('small').textContent =
      (world.format === 2 ? '' : 'Classic · ') + presets[world.preset].biome;
    row.onclick = () => {
      select(world);
      list.children[worlds.indexOf(world)]?.focus({ preventScroll: true });
    };
    list.append(row);
    thumbnail(row.querySelector('canvas'), world.preset, world.seed);
  }
}
function select(world) {
  selected = world;
  writePreference('selected', world.id);
  $('#world-id').textContent = 'WORLD / ' + threeDigits(world.serial);
  $('#world-title').textContent = world.name;
  $('#world-description').textContent = presets[world.preset].description;
  $('#seed-meta').textContent = world.seed;
  $('#seed-meta').title = world.seed;
  $('#size-meta').textContent = world.format === 2 ? '10²⁰ × 2048 × 10²⁰' : '4096 × 256 × 4096';
  const region = REGIONAL_ATLASES[world.preset];
  $('#viewport').classList.toggle('survey-view', !!region);
  $('#survey-preview').hidden = !region;
  if (world.preset === 'luma') {
    $('#survey-preview').innerHTML =
      '<img class="luma-panorama" src="./assets/luma/grand-canal.webp" alt="Porto Luma’s Grand Canal and waterfront buildings in the playable world">';
  } else if (region) mountSurveyPlate($('#survey-preview'), region);
  updateWorlds();
  renderPreview();
}
function openModal(kind, html, label) {
  disposeAtlas?.();
  disposeAtlas = null;
  modalKind = kind;
  dialog.classList.toggle('preview-dialog', kind === 'preview');
  dialog.classList.toggle('travel-dialog', kind === 'travel');
  content.innerHTML = html;
  dialog.setAttribute('aria-label', label);
  if (!dialog.open) dialog.showModal();
}
// Return to the screen that opened the palette, including when opened during play.
function dismiss() {
  if (leaving) return;
  if (game && modalKind === 'materials') {
    if (paletteFromPause) showPause();
    else resumeGame();
    return;
  }
  if (modalKind === 'pause' || modalKind === 'sign') {
    resumeGame();
    return;
  }
  if (game && ['guide', 'settings', 'travel'].includes(modalKind)) {
    if (modalKind === 'travel' && content.getAttribute('aria-busy') === 'true') return;
    if (modalKind === 'travel' && !atlasFromPause) return resumeGame();
    showPause();
    return;
  }
  dialog.close();
  modalKind = '';
}
function setupCreation() {
  const defaultSeed = randomSeed();
  openModal(
    'create',
    `<h2>Create world</h2><p class="modal-intro">Choose a landscape and seed for your new world.</p>
    <form id="new-form"><div class="field"><label for="world-name">World name</label><input id="world-name" maxlength="42" placeholder="Name your world" required autocomplete="off"></div>
    <div class="field"><div class="field-title" id="preset-label">Terrain preset</div><div class="preset-grid" role="group" aria-labelledby="preset-label"></div></div>
    <div class="field"><label for="new-seed">World seed</label><div class="seed-input"><input id="new-seed" maxlength="60" value="${defaultSeed}" placeholder="Random seed"><button type="button" class="icon-btn" id="shuffle" aria-label="Randomize seed">${icon('shuffle')}</button></div></div>
    <div class="field"><label for="sea-level">Sea level (blocks above the world floor)</label><input id="sea-level" type="number" min="${MIN_SEA_LEVEL}" max="${MAX_SEA_LEVEL}" value="${SEA_LEVEL}" required step="1" aria-describedby="sea-help"><small id="sea-help" class="graphics-help">Set a higher shoreline for more room underground.</small></div>
    <p class="form-error" role="status" id="form-error"></p><div class="form-actions"><button type="button" class="btn" id="cancel-create">Cancel</button><button class="btn primary" id="submit-world" type="submit">${icon('plus', 16)} Generate world</button></div></form>`,
    'Create world',
  );
  let preset = 'highlands';
  let proceduralLevel = String(SEA_LEVEL);
  const holder = $('.preset-grid');
  for (const [key, data] of Object.entries(presets)) {
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'preset-option';
    option.setAttribute('aria-pressed', String(key === preset));
    option.innerHTML = `<canvas aria-hidden="true"></canvas><span>${data.name}</span>`;
    option.onclick = () => {
      const level = $('#sea-level');
      if (!REGIONAL_ATLASES[preset]) proceduralLevel = level.value;
      preset = key;
      level.disabled = !!REGIONAL_ATLASES[key];
      level.value = { tahoe: TAHOE_SEA_LEVEL, luma: LUMA_SEA_LEVEL }[key] ?? proceduralLevel;
      $('#sea-help').textContent =
        key === 'tahoe'
          ? 'The survey fixes the shoreline and lakebed elevations.'
          : key === 'luma'
            ? 'The canal quays and coastal villages share a fixed sea level.'
            : 'Set a higher shoreline for more room underground.';
      for (const other of holder.children)
        other.setAttribute('aria-pressed', String(other === option));
    };
    holder.append(option);
    thumbnail(
      option.querySelector('canvas'),
      key,
      starters.find((world) => world.preset === key).seed,
    );
  }
  $('#shuffle').onclick = () => {
    $('#new-seed').value = randomSeed();
  };
  $('#cancel-create').onclick = dismiss;
  $('#world-name').focus();
  $('#new-form').onsubmit = async (event) => {
    event.preventDefault();
    const name = $('#world-name').value.trim();
    if (!name) {
      $('#form-error').textContent = 'Enter a name for your world.';
      $('#world-name').focus();
      return;
    }
    const form = event.currentTarget;
    const errorMessage = form.querySelector('#form-error');
    const button = $('#submit-world');
    if (button.disabled) return;
    button.disabled = true;
    const created = Date.now();
    const world = {
      id: crypto.randomUUID(),
      serial: 1 + Math.max(...worlds.map((w) => w.serial)),
      name,
      preset,
      format: 2,
      garden: !REGIONAL_ATLASES[preset],
      seaLevel: Number($('#sea-level').value),
      seed: $('#new-seed').value.trim() || randomSeed(),
      created,
    };
    try {
      await store.addWorld(world);
      worlds.unshift(world);
      if (dialog.open && form.isConnected) {
        select(world);
        dismiss();
      } else {
        updateWorlds();
      }
      notify(`${world.name} is ready to launch.`);
    } catch {
      const message = 'Could not save this world. Check available browser storage.';
      if (dialog.open && form.isConnected) errorMessage.textContent = message;
      else notify(message);
    } finally {
      button.disabled = false;
    }
  };
}
const controls = [
  ['Move', ['W', 'A', 'S', 'D']],
  ['Look', ['Mouse', '/', 'Arrows']],
  ['Jump / swim up', ['Space']],
  ['Sprint', ['Shift']],
  ['Toggle flight', ['F']],
  ['Toggle flashlight', ['L']],
  ['Fly up / down', ['Space', '/', 'Shift']],
  ['Break block', ['LMB']],
  ['Place material / spawn animal', ['RMB']],
  ['Open / close door or trapdoor', ['RMB', '/', 'G']],
  ['Board / use helm / ride / dismount', ['G']],
  ['Walk on deck / disembark', ['WASD', '/', 'X']],
  ['Boat propulsion and steering', ['W', 'S', '/', 'A', 'D']],
  ['Pester animal', ['P']],
  ['Cart forward / reverse', ['W', '/', 'S']],
  ['Bow draw / shoot', ['Hold RMB', '/', 'Release']],
  ['Aircraft tracers / payload', ['LMB', '/', 'RMB']],
  ['Write on sign', ['RMB']],
  ['Collapse / restore HUD', ['H']],
  ['Horse or donkey canter / jump', ['Shift', '/', 'Space']],
  ['Aircraft power / bank', ['W', 'S', '/', 'A', 'D']],
  ['Aircraft pitch / rudder', ['↑', '↓', '/', '←', '→']],
  ['Aircraft pitch and bank / wheel brake', ['Mouse', '/', 'Space']],
  ['Throw or launch / place dynamite', ['RMB', '/', 'LMB']],
  ['Decrease / increase throw power', ['[', ']']],
  ['Extinguish fires in view', ['B']],
  ['Dismiss animal', ['LMB']],
  ['Prime targeted TNT', ['R']],
  ['Select hotbar slot', ['1', '–', '9', '/', 'Wheel']],
  ['Material palette', ['E']],
  ['World atlas (expanded worlds)', ['M']],
  ['Switch camera', ['V']],
  ['Pause / release mouse', ['Esc']],
];
function showGuide(tab = 'controls') {
  const rows = controls
    .map(
      ([label, keys]) =>
        `<div class="guide-row"><span>${label}</span><span class="keys">${keys.map((k) => (['/', '–'].includes(k) ? `<b>${k}</b>` : `<kbd>${k}</kbd>`)).join('')}</span></div>`,
    )
    .join('');
  const catalog = MATERIALS.slice(1)
    .filter((m) => !m.hidden)
    .map((m) => `<div class="material">${materialIcon(m)}<span>${m.name}</span></div>`)
    .join('');
  openModal(
    'guide',
    `<h2>Field guide</h2><div class="guide-tabs" role="group" aria-label="Guide section"><button id="tab-controls" aria-pressed="${tab === 'controls'}">Controls</button><button id="tab-materials" aria-pressed="${tab === 'materials'}">Materials</button></div>${tab === 'controls' ? rows : `<p class="modal-intro">Press E to equip materials in any of your nine hotbar slots. Choose a category or search by name.</p><div class="materials">${catalog}</div>`}`,
    'Field guide',
  );
  $('#tab-controls').onclick = () => showGuide('controls');
  $('#tab-materials').onclick = () => showGuide('materials');
}
function showSettings() {
  openModal(
    'settings',
    `<h2>Settings</h2><div class="field"><label for="graphics-quality">Graphics quality</label><select id="graphics-quality" aria-describedby="graphics-help"><option value="performance">Performance</option><option value="balanced">Balanced</option><option value="high">High · Ray-traced sunlight</option></select><p class="graphics-help" id="graphics-help"></p></div><label class="setting-row">World, time and wind<input type="checkbox" id="pref-world"></label><label class="setting-row">Contextual controls and target<input type="checkbox" id="pref-hints"></label><label class="setting-row">Flight instruments<input type="checkbox" id="pref-instruments"></label><label class="setting-row">Show coordinates<input type="checkbox" id="pref-coords"></label><label class="setting-row">Show frame rate<input type="checkbox" id="pref-fps"></label><div class="field"><label for="sensitivity">Mouse sensitivity <span class="settings-value" id="sens-value"></span></label><input id="sensitivity" type="range" min="0.5" max="2" step="0.1"></div><div class="field"><label for="flight-speed">Flight speed <span class="settings-value" id="flight-value" aria-hidden="true"></span></label><input id="flight-speed" type="range" min="${FLIGHT_SPEED.min}" max="${FLIGHT_SPEED.max}" step="1"></div>${game ? '<label class="setting-row">World wind<input type="checkbox" id="world-wind"></label><div id="world-clock-settings"></div>' : ''}<div class="form-actions"><button class="btn primary" id="done-settings">Done</button></div>`,
    'Settings',
  );
  if (game) {
    const wind = $('#world-wind');
    wind.checked = game.wind.enabled;
    wind.onchange = () => {
      game.wind.enabled = wind.checked;
      game.wind.advance(0);
      game.save();
    };
  }
  if (game) mountClockPanel($('#world-clock-settings'), game.clock, () => game.save());
  const coords = $('#pref-coords'),
    fps = $('#pref-fps'),
    sensitivity = $('#sensitivity'),
    flight = $('#flight-speed');
  const quality = $('#graphics-quality');
  const descriptions = {
    performance: 'Lower resolution and a shorter view distance for slower graphics hardware.',
    balanced: 'Fuller terrain detail with fast, rasterized lighting.',
    high: 'Longer views and GPU-traced sunlight shadows on nearby blocks.',
  };
  quality.value = game?.renderer.quality || settings.quality;
  $('#graphics-help').textContent = descriptions[quality.value];
  quality.onchange = () => {
    const requested = quality.value;
    const actual = game ? game.setQuality(requested) : requested;
    settings.quality = actual;
    quality.value = actual;
    $('#graphics-help').textContent =
      actual === requested
        ? descriptions[actual]
        : 'This device is using Balanced because ray-traced shadows are unavailable.';
    writePreference('settings', settings);
  };
  for (const [id, key] of [
    ['world', 'showWorld'],
    ['hints', 'showHints'],
    ['instruments', 'showInstruments'],
  ]) {
    const input = $('#pref-' + id);
    input.checked = settings[key];
    input.onchange = () => {
      settings[key] = input.checked;
      writePreference('settings', settings);
    };
  }
  coords.checked = settings.coordinates;
  fps.checked = settings.fps;
  sensitivity.value = settings.sensitivity;
  flight.value = flightSpeed(settings.flightSpeed);
  const apply = () => {
    Object.assign(settings, {
      coordinates: coords.checked,
      fps: fps.checked,
      sensitivity: Number(sensitivity.value),
      flightSpeed: flightSpeed(Number(flight.value)),
    });
    $('#sens-value').textContent = settings.sensitivity.toFixed(1) + '×';
    writePreference('settings', settings);
    $('#flight-value').textContent = settings.flightSpeed + ' m/s';
    flight.setAttribute('aria-valuetext', settings.flightSpeed + ' metres per second');
    if (game) {
      game.options.sensitivity = settings.sensitivity;
      game.options.flightSpeed = settings.flightSpeed;
    }
  };
  coords.onchange = fps.onchange = sensitivity.oninput = flight.oninput = apply;
  apply();
  $('#done-settings').onclick = dismiss;
}
function showPreview() {
  const region = REGIONAL_ATLASES[selected.preset];
  if (region) {
    openModal('preview', '<div id="large-survey" class="enlarged-survey"></div>', region.title);
    disposeAtlas = mountSurveyPreview($('#large-survey'), region);
    return;
  }
  openModal(
    'preview',
    '<div class="viewport enlarged-view"><div class="iso-grid"></div><canvas id="large-preview" aria-label="Enlarged terrain diorama"></canvas></div><div class="preview-caption"><strong></strong><span>Biome study</span></div>',
    'Enlarged terrain preview',
  );
  $('.preview-caption strong').textContent = selected.name;
  renderPreview($('#large-preview'));
}
function renderHotbar() {
  const bar = $('#hotbar');
  bar.innerHTML = game.hotbar
    .map(
      (m, i) =>
        `<button class="hot-slot" aria-label="Slot ${i + 1}, ${m.name}"><small>${i + 1}</small>${materialIcon(m)}</button>`,
    )
    .join('');
  [...bar.children].forEach((el, i) => {
    el.onclick = () => game?.selectSlot(i);
  });
  selectSlot(game.slot);
}
function selectSlot(slot) {
  for (const [i, el] of [...$('#hotbar').children].entries()) {
    el.classList.toggle('active', i === slot);
    el.setAttribute('aria-pressed', String(i === slot));
  }
  $('#hud-material').textContent = game.hotbar[slot].name;
}
function updateHud(hud) {
  const info = [hud.heading, hud.time, hud.wind];
  $('.hud-card').hidden = !settings.showWorld;
  $('#hud-mode').hidden = !settings.showHints;
  $('.game-hud').classList.toggle('collapsed', hud.collapsed);
  $('#hud-collapse').setAttribute('aria-expanded', String(!hud.collapsed));
  $('#hud-collapse').textContent = hud.collapsed ? 'Show HUD' : 'Hide HUD';
  if (settings.coordinates) {
    info.push(`X ${hud.x}  Y ${hud.y}  Z ${hud.z}`);
    if (activeWorld.preset === 'tahoe') {
      const x = BigInt(hud.x),
        z = BigInt(hud.z);
      if (
        x >= TAHOE_BOUNDS.minX &&
        x <= TAHOE_BOUNDS.maxX &&
        z >= TAHOE_BOUNDS.minZ &&
        z <= TAHOE_BOUNDS.maxZ
      )
        info.push(`${hud.y + TAHOE_DATUM} m modeled elevation`);
    }
  }
  $('#hud-fps').hidden = !settings.fps;
  $('#hud-fps').textContent = `${hud.fps ?? '—'} FPS`;
  $('#hud-integrity').hidden = hud.integrity >= 100;
  $('#hud-integrity').textContent =
    `Suit ${hud.integrity}%${hud.integrity < 25 ? ' · sprint recharging' : ''}`;
  $('#view-label').textContent = hud.thirdPerson ? 'First person' : 'Third person';
  $('#hud-position').textContent = info.join(' · ');
  const instruments = hud.instruments;
  $('#flight-panel').hidden = !instruments || !settings.showInstruments;
  if (instruments) {
    $('#flight-name').textContent = instruments.name;
    $('#flight-state').textContent = instruments.state;
    $('#flight-state').dataset.stall = String(instruments.state === 'Stall');
    $('#flight-airspeed').textContent = instruments.speed + ' kt';
    $('#flight-alt').textContent = instruments.altitude + ' m';
    $('#flight-climb').textContent =
      (instruments.climb > 0 ? '+' : '') + instruments.climb + ' m/min';
    $('#flight-power').textContent = instruments.throttle + '%';
  }
  $('#hud-mode').textContent = [
    hud.flying ? 'FLIGHT' : '',
    hud.flashlight ? 'FLASHLIGHT' : '',
    hud.activity,
    hud.toolHint,
    hud.target,
  ]
    .filter(Boolean)
    .join('  /  ');
}
function showMaterials(fromPause = false) {
  paletteFromPause = fromPause;
  openModal('materials', '', 'Material palette');
  mountMaterialPicker(content, {
    slots: game.hotbar.map((m) => m.id),
    slot: game.slot,
    onSlot: (slot) => game.selectSlot(slot),
    onEquip: (id, slot) => {
      game.equip(id, slot);
      renderHotbar();
    },
    onClose: dismiss,
  });
}
function showPause() {
  openModal(
    'pause',
    `<h2>World paused</h2><p class="modal-intro" id="paused-title"></p><div class="pause-buttons"><button class="btn primary" id="resume">${icon('play', 16)} Resume world</button>${activeWorld.format === 2 ? '<button class="btn" id="pause-travel">World atlas</button>' : ''}<button class="btn" id="pause-materials">Material palette</button><button class="btn" id="pause-guide">Field guide</button><button class="btn" id="pause-settings">Settings</button><button class="btn" id="pause-extinguish">Extinguish fires in view</button><button class="btn" id="leave">Return to launcher</button></div>`,
    'World paused',
  );
  $('#paused-title').textContent = activeWorld.name;
  $('#resume').onclick = resumeGame;
  $('#leave').onclick = leaveGame;
  $('#pause-extinguish').onclick = () => {
    game.extinguish();
    resumeGame();
  };
  $('#pause-settings').onclick = showSettings;
  $('#pause-materials').onclick = () => showMaterials(true);
  $('#pause-guide').onclick = () => showGuide();
  if ($('#pause-travel')) $('#pause-travel').onclick = () => showAtlas(true);
}
function showAtlas(fromPause = false) {
  atlasFromPause = fromPause;
  openModal('travel', '', 'World atlas');
  disposeAtlas = mountTravelPanel(content, game, activeWorld, store, resumeGame);
}
function resumeGame() {
  disposeAtlas?.();
  disposeAtlas = null;
  dialog.close();
  modalKind = '';
  game?.resume();
}
async function leaveGame() {
  if (leaving) return;
  leaving = true;
  dialog.inert = true;
  try {
    if (await game.save(true)) closeWorld();
    else {
      showPause();
      const exit = document.createElement('button');
      exit.className = 'btn';
      exit.textContent = 'Leave without saving';
      exit.onclick = closeWorld;
      $('.pause-buttons').append(exit);
    }
  } finally {
    leaving = false;
    dialog.inert = false;
  }
}
function closeWorld() {
  game?.dispose();
  game = null;
  activeWorld = null;
  $('#play-screen').hidden = true;
  $('#launcher').hidden = false;
  dialog.close();
  modalKind = '';
  title('World launcher');
  $('#launch').focus();
}
async function launch() {
  const button = $('#launch');
  if (button.disabled || game) return;
  button.disabled = true;
  button.textContent = 'Opening world…';
  $('#launcher').inert = true;
  const world = selected;
  try {
    const [session, survey] = await Promise.all([
      world.format === 2
        ? store.loadPlayer(world.id).then((player) => ({ player }))
        : store.loadSession(world.id),
      world.preset === 'tahoe' ? loadTahoeSurvey() : world.preset === 'luma' ? portoLuma() : null,
    ]);
    activeWorld = world;
    $('#hud-world').textContent = world.name;
    $('#hud-position').textContent = '';
    $('#hud-mode').textContent = '';
    $('#hud-integrity').hidden = true;
    $('#flight-panel').hidden = true;
    $('#launcher').hidden = true;
    $('#play-screen').hidden = false;
    $('#hud-fps').hidden = !settings.fps;
    $('#hud-fps').textContent = '— FPS';
    // A previous session's canvas can lose its GPU context while the launcher is open.
    const previousCanvas = $('#game-canvas');
    const canvas = previousCanvas.cloneNode(false);
    previousCanvas.replaceWith(canvas);
    game = await Game.open(canvas, {
      seed: world.seed,
      preset: world.preset,
      format: world.format,
      garden: world.garden,
      seaLevel: world.seaLevel,
      survey,
      ...session,
      sensitivity: settings.sensitivity,
      flightSpeed: flightSpeed(settings.flightSpeed),
      quality: settings.quality,
      onHud: updateHud,
      onNotice: notify,
      onSlot: selectSlot,
      onPause: (reason) => {
        if (reason === 'sign') {
          const { x, y, z } = game.editingSign;
          const key = game.store.key(x, y, z);
          openModal(
            'sign',
            '<h2>Edit sign</h2><label class="field" for="sign-text">Up to three lines of 20 characters</label><textarea id="sign-text" rows="3"></textarea><div class="form-actions"><button class="btn" id="cancel-sign">Cancel</button><button class="btn primary" id="save-sign">Save sign</button></div>',
            'Edit sign',
          );
          const input = $('#sign-text');
          input.value = game.signs.text.get(key) || '';
          input.focus();
          input.oninput = () =>
            input.setCustomValidity(
              signText(input.value) === input.value
                ? ''
                : 'Use up to three lines, with up to 20 characters on each line.',
            );
          $('#cancel-sign').onclick = resumeGame;
          $('#save-sign').onclick = () => {
            if (!input.reportValidity()) return;
            game.signs.set(key, input.value);
            game.renderer.invalidate(x, z, false);
            game.save();
            resumeGame();
          };
        } else if (reason === 'atlas') showAtlas();
        else if (reason === 'materials') showMaterials();
        else showPause();
      },
      loadEdits: world.format === 2 ? (x, z) => store.loadNearbyEdits(world.id, x, z) : undefined,
      onSaveError: saveFailed,
      onEdits: (changes) => store.saveEdits(world.id, changes),
      onPlayerSave: (player) => store.savePlayer(world.id, player),
    });
    renderHotbar();
    $('#hud-atlas').hidden = world.format !== 2;
    if (settings.quality === 'high' && game.renderer.quality !== 'high') {
      notify('Ray-traced shadows are unavailable on this device. Using Balanced graphics.');
    }
    game.start();
    title(world.name);
  } catch (error) {
    game?.dispose();
    game = null;
    activeWorld = null;
    $('#launcher').hidden = false;
    $('#play-screen').hidden = true;
    openModal(
      'error',
      '<h2>World could not open</h2><p class="modal-intro" id="launch-error"></p><div class="form-actions"><button class="btn" id="back">Back to launcher</button></div>',
      'World could not open',
    );
    $('#launch-error').textContent =
      error.message || 'Check browser storage and WebGL support, then try again.';
    $('#back').onclick = dismiss;
  } finally {
    $('#launcher').inert = false;
    button.disabled = false;
    button.innerHTML = icon('play', 16) + ' Launch world';
  }
}

for (const placeholder of document.querySelectorAll('[data-icon]'))
  placeholder.innerHTML = icon(placeholder.dataset.icon);
const ready = async () => {
  store = await openWorldStorage();
  if (!store.persistent) {
    $('#storage-status').textContent = 'Session only · storage unavailable';
    notify('Browser storage is unavailable. This session’s worlds will be temporary.');
  }
  worlds = [
    ...(await store.listWorlds())
      .filter((w) => Object.hasOwn(presets, w.preset))
      .sort((a, b) => b.created - a.created),
    ...starters,
  ];
  const linked = new URLSearchParams(location.search).get('world');
  select(
    worlds.find((w) => w.id === linked) ??
      worlds.find((w) => w.id === readPreference('selected', starters[0].id)) ??
      starters[0],
  );
  $('#create-world').onclick = setupCreation;
  $('#launch').onclick = launch;
};
$('#guide-nav').onclick = $('#all-controls').onclick = () => showGuide();
$('#settings').onclick = showSettings;
$('#expand').onclick = showPreview;
$('#world-nav').onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });
$('#pause').onclick = () => game?.pause();
$('#hud-palette').onclick = () => game?.pause('materials');
$('#hud-atlas').onclick = () => game?.pause('atlas');
$('#hud-collapse').onclick = () => game?.toggleHud();
$('#hud-view').onclick = () => game?.toggleView();
$('#close-dialog').onclick = dismiss;
dialog.addEventListener('close', () => {
  if (!dialog.open) {
    disposeAtlas?.();
    disposeAtlas = null;
  }
});
dialog.addEventListener('cancel', (e) => {
  e.preventDefault();
  dismiss();
});
dialog.addEventListener('click', (e) => {
  if (e.target !== dialog) return;
  const r = dialog.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
    dismiss();
});
new ResizeObserver(() => {
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(() => {
    if (!$('#launcher').hidden) renderPreview();
    if (modalKind === 'preview' && dialog.open) renderPreview($('#large-preview'));
  });
}).observe($('#viewport'));
ready().catch(() => {
  saveFailed();
  notify('The local world library could not open. Reload to try again.');
});
