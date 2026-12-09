import { mountClockPanel } from './clock-panel.js';
import { icon } from './icons.js';
import { renderDiorama } from './diorama.js';
import { drawThumbnail } from './thumbnail.js';
import { openWorldStorage } from './storage.js';
import { Game } from './game.js';
import { MATERIALS } from './terrain.js';
import { materialIcon } from './material-icon.js';
import { mountMaterialPicker } from './material-picker.js';

const $ = (selector) => document.querySelector(selector);
const presets = {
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
  { coordinates: true, fps: true, sensitivity: 1, quality: 'balanced' },
  readPreference('settings', {}),
);
let worlds = [...starters],
  selected = starters[0],
  store,
  game,
  activeWorld;
let paletteFromPause = false;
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
  renderDiorama(canvas, { seed: selected.seed, biome: selected.preset });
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
    row.querySelector('small').textContent = presets[world.preset].biome;
    row.onclick = () => {
      select(world);
      list.children[worlds.indexOf(world)]?.focus({ preventScroll: true });
    };
    list.append(row);
    drawThumbnail(row.querySelector('canvas'), world.preset, world.seed);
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
  updateWorlds();
  renderPreview();
}
function openModal(kind, html, label) {
  modalKind = kind;
  dialog.classList.toggle('preview-dialog', kind === 'preview');
  content.innerHTML = html;
  dialog.setAttribute('aria-label', label);
  if (!dialog.open) dialog.showModal();
}
// Return to the screen that opened the palette, including when opened during play.
function dismiss() {
  if (game && modalKind === 'materials') {
    if (paletteFromPause) showPause();
    else resumeGame();
    return;
  }
  if (modalKind === 'pause') {
    resumeGame();
    return;
  }
  if (game && ['guide', 'settings'].includes(modalKind)) {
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
    <p class="form-error" role="status" id="form-error"></p><div class="form-actions"><button type="button" class="btn" id="cancel-create">Cancel</button><button class="btn primary" id="submit-world" type="submit">${icon('plus', 16)} Generate world</button></div></form>`,
    'Create world',
  );
  let preset = 'highlands';
  const holder = $('.preset-grid');
  for (const [key, data] of Object.entries(presets)) {
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'preset-option';
    option.setAttribute('aria-pressed', String(key === preset));
    option.innerHTML = `<canvas aria-hidden="true"></canvas><span>${data.name}</span>`;
    option.onclick = () => {
      preset = key;
      for (const other of holder.children)
        other.setAttribute('aria-pressed', String(other === option));
    };
    holder.append(option);
    drawThumbnail(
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
  ['Fly up / down', ['Space', '/', 'Shift']],
  ['Break block', ['LMB']],
  ['Place material / spawn animal', ['RMB']],
  ['Dismiss animal', ['LMB']],
  ['Prime targeted TNT', ['R']],
  ['Select hotbar slot', ['1', '–', '9', '/', 'Wheel']],
  ['Material palette', ['E']],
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
    `<h2>Settings</h2><div class="field"><label for="graphics-quality">Graphics quality</label><select id="graphics-quality" aria-describedby="graphics-help"><option value="performance">Performance</option><option value="balanced">Balanced</option><option value="high">High · Ray-traced sunlight</option></select><p class="graphics-help" id="graphics-help"></p></div><label class="setting-row">Show coordinates<input type="checkbox" id="pref-coords"></label><label class="setting-row">Show frame rate<input type="checkbox" id="pref-fps"></label><div class="field"><label for="sensitivity">Mouse sensitivity <span class="settings-value" id="sens-value"></span></label><input id="sensitivity" type="range" min="0.5" max="2" step="0.1"></div>${game ? '<div id="world-clock-settings"></div>' : ''}<div class="form-actions"><button class="btn primary" id="done-settings">Done</button></div>`,
    'Settings',
  );
  if (game) mountClockPanel($('#world-clock-settings'), game.clock, () => game.save());
  const coords = $('#pref-coords'),
    fps = $('#pref-fps'),
    sensitivity = $('#sensitivity');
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
  coords.checked = settings.coordinates;
  fps.checked = settings.fps;
  sensitivity.value = settings.sensitivity;
  const apply = () => {
    Object.assign(settings, {
      coordinates: coords.checked,
      fps: fps.checked,
      sensitivity: Number(sensitivity.value),
    });
    $('#sens-value').textContent = settings.sensitivity.toFixed(1) + '×';
    writePreference('settings', settings);
    if (game) game.options.sensitivity = settings.sensitivity;
  };
  coords.onchange = fps.onchange = sensitivity.oninput = apply;
  apply();
  $('#done-settings').onclick = dismiss;
}
function showPreview() {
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
  const info = [hud.heading];
  if (settings.coordinates) info.push(`X ${hud.x}  Y ${hud.y}  Z ${hud.z}`);
  $('#hud-fps').hidden = !settings.fps;
  $('#hud-fps').textContent = `${hud.fps ?? '—'} FPS`;
  $('#view-label').textContent = hud.thirdPerson ? 'First person' : 'Third person';
  $('#hud-position').textContent = info.join(' · ');
  $('#hud-mode').textContent = [hud.flying ? 'FLIGHT' : '', hud.target]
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
      dismiss();
    },
    onClose: dismiss,
  });
}
function showPause() {
  openModal(
    'pause',
    `<h2>World paused</h2><p class="modal-intro" id="paused-title"></p><div class="pause-buttons"><button class="btn primary" id="resume">${icon('play', 16)} Resume world</button><button class="btn" id="pause-materials">Material palette</button><button class="btn" id="pause-guide">Field guide</button><button class="btn" id="pause-settings">Settings</button><button class="btn" id="leave">Return to launcher</button></div>`,
    'World paused',
  );
  $('#paused-title').textContent = activeWorld.name;
  $('#resume').onclick = resumeGame;
  $('#leave').onclick = leaveGame;
  $('#pause-settings').onclick = showSettings;
  $('#pause-materials').onclick = () => showMaterials(true);
  $('#pause-guide').onclick = () => showGuide();
}
function resumeGame() {
  dialog.close();
  modalKind = '';
  game?.resume();
}
function leaveGame() {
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
    const session = await store.loadSession(world.id);
    activeWorld = world;
    $('#hud-world').textContent = world.name;
    $('#hud-position').textContent = '';
    $('#hud-mode').textContent = '';
    $('#launcher').hidden = true;
    $('#play-screen').hidden = false;
    $('#hud-fps').hidden = !settings.fps;
    $('#hud-fps').textContent = '— FPS';
    // A previous session's canvas can lose its GPU context while the launcher is open.
    const previousCanvas = $('#game-canvas');
    const canvas = previousCanvas.cloneNode(false);
    previousCanvas.replaceWith(canvas);
    game = new Game(canvas, {
      seed: world.seed,
      preset: world.preset,
      ...session,
      sensitivity: settings.sensitivity,
      quality: settings.quality,
      onHud: updateHud,
      onSlot: selectSlot,
      onPause: (reason) => (reason === 'materials' ? showMaterials() : showPause()),
      onEdits: (changes) => {
        store.saveEdits(world.id, changes).catch(saveFailed);
      },
      onPlayerSave: (player) => {
        store.savePlayer(world.id, player).catch(saveFailed);
      },
    });
    renderHotbar();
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
  select(worlds.find((w) => w.id === readPreference('selected', starters[0].id)) || starters[0]);
  $('#create-world').onclick = setupCreation;
  $('#launch').onclick = launch;
};
$('#guide-nav').onclick = $('#all-controls').onclick = () => showGuide();
$('#settings').onclick = showSettings;
$('#expand').onclick = showPreview;
$('#world-nav').onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });
$('#pause').onclick = () => game?.pause();
$('#hud-palette').onclick = () => game?.pause('materials');
$('#hud-view').onclick = () => game?.toggleView();
$('#close-dialog').onclick = dismiss;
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
