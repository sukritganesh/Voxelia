import { BLOCK, MATERIALS, isEquippable } from './terrain.js';
import { materialIcon } from './material-icon.js';

export { isEquippable };
export const EQUIPPABLE_MATERIALS = Object.freeze(MATERIALS.filter((m) => isEquippable(m.id)));
const groups = {
  Terrain: [
    BLOCK.GRASS,
    BLOCK.DIRT,
    BLOCK.SAND,
    BLOCK.GRAVEL,
    BLOCK.SNOW,
    BLOCK.OCHRE,
    BLOCK.TERRACOTTA,
  ],
  Stone: [
    BLOCK.STONE,
    BLOCK.BASALT,
    BLOCK.GRANITE,
    BLOCK.LIMESTONE,
    BLOCK.SLATE,
    BLOCK.MARBLE,
    BLOCK.SANDSTONE,
    BLOCK.MOSS,
    BLOCK.OBSIDIAN,
  ],
  Timber: [BLOCK.WOOD, BLOCK.PLANKS, BLOCK.BIRCH_WOOD, BLOCK.WALNUT_PLANKS],
  Workshop: [
    BLOCK.BRICK,
    BLOCK.COBBLE,
    BLOCK.STONE_BRICK,
    BLOCK.COPPER,
    BLOCK.STEEL,
    BLOCK.CERAMIC_TILE,
  ],
  Furniture: [BLOCK.ANVIL, BLOCK.PRIVY, BLOCK.FURNACE, BLOCK.CHAIR, BLOCK.TABLE],
  Tools: [BLOCK.WATER, BLOCK.LAVA, BLOCK.TNT, BLOCK.SPAWN_CAT, BLOCK.SPAWN_DOG, BLOCK.SPAWN_SHEEP],
  Plants: [BLOCK.LEAVES, BLOCK.FERN, BLOCK.FLOWER, BLOCK.SCRUB],
};

// The picker reads a snapshot of the nine slots. Only an explicit material
// choice changes their contents; the game owns saving the assignment.
export function mountMaterialPicker(container, { slots, slot, onSlot, onEquip, onClose }) {
  const panel = document.createElement('section');
  panel.className = 'material-picker';
  panel.innerHTML = `
    <div class="palette-header">
      <h2>Material palette</h2>
      <label class="palette-search"><svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="8" cy="8" r="5.3"/><path d="m12 12 5 5"/></svg><input type="search" aria-label="Search materials" placeholder="Search materials" maxlength="48" autocomplete="off"></label>
    </div>
    <div class="palette-filters" role="group" aria-label="Material categories"></div>
    <div class="palette-grid" role="group" aria-label="Available materials"></div>
    <div class="palette-footer"><p class="field-title">Hotbar</p>
      <div class="palette-slots" role="group" aria-label="Choose hotbar slot"></div>
      <p class="palette-instruction" aria-live="polite"></p>
    </div>`;
  container.replaceChildren(panel);
  const filters = panel.querySelector('.palette-filters');
  const search = panel.querySelector('input');
  const grid = panel.querySelector('.palette-grid');
  const bar = panel.querySelector('.palette-slots');
  const instruction = panel.querySelector('.palette-instruction');
  let group = 'All';

  for (const label of ['All', ...Object.keys(groups)]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.setAttribute('aria-pressed', String(label === group));
    button.onclick = () => {
      group = label;
      for (const el of filters.children) el.setAttribute('aria-pressed', String(el === button));
      displayMaterials();
    };
    filters.append(button);
  }

  function displayMaterials() {
    const query = search.value.trim().toLowerCase();
    const options = EQUIPPABLE_MATERIALS.filter(
      (m) =>
        (group === 'All' || groups[group].includes(m.id)) && m.name.toLowerCase().includes(query),
    );
    grid.innerHTML =
      options
        .map(
          (m) =>
            `<button type="button" class="palette-card" data-material="${m.id}" aria-label="Equip ${m.name}" aria-pressed="${m.id === slots[slot]}">${materialIcon(m)}<span>${m.name}</span></button>`,
        )
        .join('') || '<p class="palette-empty">No matching materials.</p>';
    grid.scrollTop = 0;
  }
  grid.onclick = (event) => {
    const button = event.target.closest('button[data-material]');
    if (button) onEquip(Number(button.dataset.material), slot);
  };

  function selectSlot(index) {
    slot = index;
    onSlot(slot);
    for (const [i, button] of [...bar.children].entries())
      button.setAttribute('aria-pressed', String(i === slot));
    for (const button of grid.querySelectorAll('button'))
      button.setAttribute('aria-pressed', String(Number(button.dataset.material) === slots[slot]));
    updateInstruction();
  }
  function updateInstruction() {
    instruction.textContent = `Choose a material to equip in slot ${slot + 1}.`;
  }
  slots.forEach((id, index) => {
    const material = MATERIALS[id];
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'palette-slot';
    button.setAttribute('aria-label', `Slot ${index + 1}, ${material.name}`);
    button.setAttribute('aria-pressed', String(index === slot));
    button.title = `${index + 1} · ${material.name}`;
    button.innerHTML = `<small>${index + 1}</small>${materialIcon(material)}`;
    button.onclick = () => selectSlot(index);
    bar.append(button);
  });

  search.oninput = displayMaterials;
  panel.onkeydown = (event) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.target === search) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        grid.querySelector('button')?.focus();
      }
      return;
    }
    if (/^[1-9]$/.test(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      selectSlot(Number(event.key) - 1);
    } else if (event.code === 'KeyE' && onClose && !event.repeat) {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    } else if (event.target.matches('.palette-card') && event.key.startsWith('Arrow')) {
      const buttons = [...grid.querySelectorAll('button')];
      const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
      const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns };
      const next = buttons.indexOf(event.target) + steps[event.key];
      event.preventDefault();
      buttons[Math.max(0, Math.min(buttons.length - 1, next))]?.focus();
    }
  };
  displayMaterials();
  updateInstruction();
  grid.querySelector('[aria-pressed="true"]')?.focus();
}
