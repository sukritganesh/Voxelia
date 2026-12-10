import { icon } from './icons.js';
import { AIRPORT_MAP, TOWN_MAP, TAHOE_BOUNDS } from './tahoe-terrain.js';
import { exactInteger, WORLD_EXTENT } from './world-coordinates.js';

const min = -WORLD_EXTENT / 2n;
const max = WORLD_EXTENT / 2n - 1n;
const clamp = (n) => (n < min ? min : n > max ? max : n);

export function atlasPoint(x, z) {
  const parse = (value) => {
    let n;
    try {
      n = exactInteger(typeof value === 'string' ? value.trim() : value);
    } catch {
      throw new RangeError('Enter whole block coordinates for X and Z.');
    }
    if (n < min || n > max) throw new RangeError(`Coordinates must be between ${min} and ${max}.`);
    return n.toString();
  };
  return { x: parse(x), z: parse(z) };
}

// Only viewport distances use floating point. The same pointer movement selects
// adjacent blocks at the outer world boundary and at the origin.
export function offsetPoint(origin, dx, dz, metresPerPixel) {
  return {
    x: clamp(BigInt(origin.x) + BigInt(Math.round(dx * metresPerPixel))),
    z: clamp(BigInt(origin.z) + BigInt(Math.round(dz * metresPerPixel))),
  };
}

function scaleStep(target) {
  const unit = 10 ** Math.floor(Math.log10(target));
  return unit * (target / unit >= 5 ? 5 : target / unit >= 2 ? 2 : 1);
}

export function mountAtlasMap(host, { relief, position, onSelect }) {
  host.innerHTML = `<div class="atlas-mapfield">
    ${relief ? '<img class="atlas-relief" src="./assets/tahoe/overview.webp" alt="Shaded relief of Lake Tahoe and its lakebed" draggable="false"><img class="atlas-relief atlas-town" src="./assets/tahoe/town-surface.webp" alt="" draggable="false"><img class="atlas-relief atlas-airport" src="./assets/tahoe/airport-surface.webp" alt="" draggable="false">' : ''}
    <button type="button" class="atlas-pick" aria-describedby="atlas-map-help"></button>
    <div class="atlas-markers"></div><span class="atlas-target" hidden></span>
    <span class="atlas-north" aria-label="North is up">↑ N</span>
    <div class="atlas-map-tools">
      <button type="button" data-action="in" aria-label="Zoom in" title="Zoom in">+</button>
      <button type="button" data-action="out" aria-label="Zoom out" title="Zoom out">−</button>
      <button type="button" data-action="fit" aria-label="Reset map view" title="Reset map view">${icon('expand', 17)}</button>
    </div>
    <span class="atlas-scale"></span></div>
    <div class="atlas-map-foot"><span>${relief ? 'Basin relief' : 'Coordinate grid'}</span><span id="atlas-map-help">Drag to pan · Scroll to zoom · Arrows to pan</span></div>`;
  const field = host.querySelector('.atlas-mapfield'),
    pick = field.querySelector('.atlas-pick');
  const reliefImages = field.querySelectorAll('.atlas-relief'),
    markers = field.querySelector('.atlas-markers');
  const target = field.querySelector('.atlas-target'),
    bar = field.querySelector('.atlas-scale');
  const button = (action) => field.querySelector(`[data-action="${action}"]`);
  pick.setAttribute(
    'aria-label',
    relief ? 'Choose a point on the relief map' : 'Choose a point on the coordinate grid',
  );
  const bounds = TAHOE_BOUNDS;
  const surveyCenter = {
    x: BigInt((bounds.minX + bounds.maxX) / 2),
    z: BigInt((bounds.minZ + bounds.maxZ) / 2),
  };
  const player = position ? { x: BigInt(position.x), z: BigInt(position.z) } : null;
  let center = player ?? surveyCenter,
    scale = 4,
    pins = [],
    selected = null;
  let pointer = null,
    ignoreClick = false,
    fitted = true;

  function fit() {
    if (!field.clientWidth || !field.clientHeight) return;
    if (relief) {
      center = surveyCenter;
      scale = Math.max(
        (bounds.maxX - bounds.minX) / Math.max(1, field.clientWidth - 44),
        (bounds.maxZ - bounds.minZ) / Math.max(1, field.clientHeight - 44),
      );
    } else {
      center = player;
      scale = 4;
    }
    fitted = true;
    draw();
  }

  function draw() {
    const w = field.clientWidth,
      h = field.clientHeight;
    const step = scaleStep(scale * 100),
      pixels = step / scale;
    const grid = BigInt(step);
    field.style.backgroundSize = `${pixels}px ${pixels}px`;
    field.style.backgroundPosition = `${w / 2 - Number(center.x % grid) / scale}px ${h / 2 - Number(center.z % grid) / scale}px`;
    bar.textContent = step >= 1000 ? `${step / 1000} km` : `${step} m`;
    bar.style.width = `${pixels}px`;
    button('in').disabled = scale <= 1;
    button('out').disabled = scale >= 2048;
    // Far-away pins (or the entire survey) never become huge CSS coordinates.
    const project = (x, z) => ({
      x: w / 2 + Number(BigInt(x) - center.x) / scale,
      z: h / 2 + Number(BigInt(z) - center.z) / scale,
    });
    for (const [i, image] of reliefImages.entries()) {
      const area = i
        ? [TOWN_MAP, AIRPORT_MAP][i - 1]
        : { ...bounds, width: bounds.maxX - bounds.minX, height: bounds.maxZ - bounds.minZ };
      const p = project(area.minX, area.minZ);
      const width = area.width / scale,
        height = area.height / scale;
      image.hidden = p.x + width < 0 || p.z + height < 0 || p.x > w || p.z > h;
      if (!image.hidden) {
        image.style.width = `${width}px`;
        image.style.height = `${height}px`;
        image.style.transform = `translate(${p.x}px, ${p.z}px)`;
      }
    }
    function place(node, point) {
      const p = project(point.x, point.z);
      node.hidden = p.x < -12 || p.x > w + 12 || p.z < -12 || p.z > h + 12;
      if (!node.hidden) {
        node.style.left = p.x + 'px';
        node.style.top = p.z + 'px';
      }
    }
    for (const { node, site } of pins) {
      place(node, site);
      node.setAttribute('aria-pressed', String(Boolean(site.id && selected?.id === site.id)));
    }
    if (selected && !selected.id) place(target, selected);
    else target.hidden = true;
  }

  function zoom(factor, dx = 0, dz = 0) {
    const next = Math.max(1, Math.min(2048, scale * factor));
    center = offsetPoint(center, dx, dz, scale - next);
    scale = next;
    fitted = false;
    draw();
  }
  button('in').onclick = () => zoom(0.5);
  button('out').onclick = () => zoom(2);
  button('fit').onclick = fit;
  function relative(event) {
    const rect = field.getBoundingClientRect();
    return {
      x: event.clientX - rect.left - rect.width / 2,
      z: event.clientY - rect.top - rect.height / 2,
    };
  }
  field.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const p = relative(e);
      const delta =
        e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? field.clientHeight : 1);
      zoom(Math.exp(Math.max(-1, Math.min(1, delta / 500))), p.x, p.z);
    },
    { passive: false },
  );
  pick.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    pointer = { id: e.pointerId, x: e.clientX, z: e.clientY, center };
    ignoreClick = false;
    pick.setPointerCapture(e.pointerId);
  };
  pick.onpointermove = (e) => {
    if (e.pointerId !== pointer?.id) return;
    const dx = pointer.x - e.clientX,
      dz = pointer.z - e.clientY;
    if (!ignoreClick && Math.hypot(dx, dz) < 4) return;
    ignoreClick = true;
    fitted = false;
    pick.classList.add('panning');
    center = offsetPoint(pointer.center, dx, dz, scale);
    draw();
  };
  pick.onlostpointercapture = () => {
    pointer = null;
    pick.classList.remove('panning');
  };
  pick.onclick = (e) => {
    if (ignoreClick && e.detail) return;
    const p = e.detail ? relative(e) : { x: 0, z: 0 };
    onSelect(offsetPoint(center, p.x, p.z, scale));
  };
  pick.onkeydown = (e) => {
    const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const move = moves[e.key];
    if (move) {
      e.preventDefault();
      const step = e.shiftKey ? 8 : 64;
      center = offsetPoint(center, move[0] * step, move[1] * step, scale);
      fitted = false;
      draw();
    } else if (['+', '=', '-'].includes(e.key)) {
      e.preventDefault();
      zoom(e.key === '-' ? 2 : 0.5);
    } else if (e.key === 'Home') {
      e.preventDefault();
      fit();
    }
  };
  function setSites(sites) {
    markers.replaceChildren();
    pins = [];
    const add = (site, label, style) => {
      const node = document.createElement('button');
      node.type = 'button';
      node.className = 'atlas-pin ' + style;
      node.textContent = label;
      node.title = site.name;
      node.setAttribute('aria-label', site.name + ' on map');
      node.onclick = () => onSelect(site);
      markers.append(node);
      pins.push({ node, site });
    };
    if (player) add({ ...player, name: 'My position' }, '●', 'atlas-player');
    for (const site of sites)
      add(site, site.symbol ?? '◆', site.symbol ? 'atlas-survey-pin' : 'atlas-saved-pin');
    draw();
  }
  function select(point, recenter) {
    selected = point;
    if (point && recenter) {
      center = { x: BigInt(point.x), z: BigInt(point.z) };
      fitted = false;
    }
    draw();
  }
  fit();
  if (
    player &&
    relief &&
    (player.x < bounds.minX ||
      player.x > bounds.maxX ||
      player.z < bounds.minZ ||
      player.z > bounds.maxZ)
  ) {
    center = player;
    scale = 4;
    fitted = false;
  }
  const observer = new ResizeObserver(() => (fitted ? fit() : draw()));
  observer.observe(field);
  return { setSites, select, dispose: () => observer.disconnect() };
}
