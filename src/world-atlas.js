import { TAHOE_BOUNDS, TAHOE_LANDMARKS } from './tahoe-terrain.js';
import { atlasPoint, mountAtlasMap } from './atlas-map.js';

const landmarks = TAHOE_LANDMARKS.map((site, i) => ({ ...site, symbol: String(i + 1) }));

// The launcher thumbnail uses the same north-up footprint as the interactive atlas.
export function mountSurveyPlate(host) {
  host.innerHTML = `<div class="survey-plate"><div class="survey-sheet">
    <div class="survey-map"><img src="./assets/tahoe/overview.webp" alt="Shaded relief of Lake Tahoe, the lakebed and surrounding ridges">
    <span class="map-north" aria-label="North is up">↑ N</span><span class="map-scale">10 km</span></div></div>
    <div class="survey-key"><div class="survey-location">California / Nevada</div><h3>Basin relief</h3>
    <div class="survey-stops"></div><div class="map-extent">Survey extent<br><strong></strong></div></div></div>`;
  const { minX, maxX, minZ, maxZ } = TAHOE_BOUNDS;
  host.style.setProperty('--map-ratio', (maxX - minX) / (maxZ - minZ));
  const map = host.querySelector('.survey-map');
  for (const site of landmarks) {
    const pin = document.createElement('span'),
      entry = document.createElement('span');
    pin.className = 'map-pin';
    pin.style.left = (100 * (site.x - minX)) / (maxX - minX) + '%';
    pin.style.top = (100 * (site.z - minZ)) / (maxZ - minZ) + '%';
    pin.textContent = site.symbol;
    pin.setAttribute('aria-hidden', 'true');
    entry.className = 'map-entry';
    const marker = document.createElement('b');
    marker.textContent = site.symbol.padStart(2, '0');
    entry.append(marker, site.name);
    map.append(pin);
    host.querySelector('.survey-stops').append(entry);
  }
  host.querySelector('.map-scale').style.width = (100 * 10000) / (maxX - minX) + '%';
  host.querySelector('.map-extent strong').textContent =
    ((maxX - minX) / 1000).toFixed(1) + ' × ' + ((maxZ - minZ) / 1000).toFixed(1) + ' km';
}

export function mountSurveyPreview(host) {
  host.innerHTML =
    '<h2>Lake Tahoe relief map</h2><div class="atlas-preview-map"></div><p class="preview-caption" aria-live="polite"></p>';
  const caption = host.querySelector('.preview-caption');
  caption.textContent = 'Lake Tahoe Basin · California / Nevada';
  const map = mountAtlasMap(host.querySelector('.atlas-preview-map'), {
    relief: true,
    onSelect(site) {
      caption.textContent = [site.name, `X ${site.x} · Z ${site.z}`].filter(Boolean).join(' · ');
      map.select(site);
    },
  });
  map.setSites(landmarks);
  return map.dispose;
}

export function mountTravelPanel(host, game, world, store, resume) {
  const survey = world.preset === 'tahoe';
  const builtins = survey ? landmarks : [];
  const pos = game.worldPosition();
  host.innerHTML = `<section class="atlas-panel">
    <header class="atlas-title"><h2>World atlas</h2><span></span></header>
    <div class="atlas-layout"><div class="atlas-map-host"></div><aside class="atlas-sidebar">
      <form class="travel-form"><div class="atlas-section-head"><h3>Destination</h3>
      <button type="button" class="atlas-link" data-action="here">My position</button></div>
      <div class="travel-fields">
      <div class="field"><label for="travel-x">X · East</label><input id="travel-x" required autocomplete="off" spellcheck="false" maxlength="24"></div>
      <div class="field"><label for="travel-z">Z · South</label><input id="travel-z" required autocomplete="off" spellcheck="false" maxlength="24"></div></div>
      <div class="form-error" role="status"></div><button type="submit" class="btn primary">Travel here</button></form>
      <section class="atlas-places"><h3>My points of interest</h3>
        <div class="atlas-saved-list"></div>
        <form class="atlas-point-form"><div class="field"><label for="point-name">Point name</label>
          <input id="point-name" maxlength="48" required autocomplete="off" placeholder="Name this destination"></div>
          <div class="atlas-point-actions"><button type="submit" class="btn" disabled>Save point</button>
          <button type="button" data-action="remove" class="atlas-link" hidden>Remove point</button></div>
        </form><div class="atlas-status" role="status"></div></section>
      ${survey ? '<section class="atlas-places"><h3>Survey landmarks</h3><div class="atlas-survey-list"></div></section>' : ''}
    </aside></div></section>`;
  const panel = host.querySelector('.atlas-panel');
  panel.querySelector('.atlas-title span').textContent = world.name;
  const x = panel.querySelector('#travel-x'),
    z = panel.querySelector('#travel-z');
  const name = panel.querySelector('#point-name'),
    travel = panel.querySelector('.travel-form');
  const editor = panel.querySelector('.atlas-point-form'),
    submit = editor.querySelector('[type="submit"]');
  const remove = editor.querySelector('[data-action="remove"]'),
    status = panel.querySelector('.atlas-status');
  const error = travel.querySelector('.form-error');
  let saved = [],
    selected = null,
    pointsLoaded = false,
    disposed = false;
  const map = mountAtlasMap(panel.querySelector('.atlas-map-host'), {
    relief: survey,
    position: pos,
    onSelect: (site) => select(site),
  });
  function select(site, recenter = false) {
    selected = site;
    x.value = site.x;
    z.value = site.z;
    const personal = saved.some((p) => p.id === site.id);
    name.value = personal ? site.name : '';
    submit.textContent = personal ? 'Update point' : 'Save point';
    remove.hidden = !personal;
    status.textContent = error.textContent = '';
    for (const b of panel.querySelectorAll('.map-entry'))
      b.setAttribute('aria-pressed', String(b.dataset.id === site.id));
    map.select(site, recenter);
  }

  function list(holder, sites) {
    holder.replaceChildren();
    for (const site of sites) {
      const b = document.createElement('button'),
        mark = document.createElement('b');
      b.type = 'button';
      b.className = 'map-entry';
      b.dataset.id = site.id;
      mark.textContent = site.symbol?.padStart(2, '0') ?? '◆';
      b.append(mark, site.name);
      b.setAttribute('aria-pressed', String(site.id === selected?.id));
      b.onclick = () => select(site, true);
      holder.append(b);
    }
  }
  function refresh() {
    saved.sort((a, b) => a.name.localeCompare(b.name));
    list(panel.querySelector('.atlas-saved-list'), saved);
    map.setSites([...builtins, ...saved]);
  }
  if (survey) list(panel.querySelector('.atlas-survey-list'), builtins);
  select(pos);
  refresh();
  panel.querySelector('[data-action="here"]').onclick = () => select(pos, true);
  x.oninput = z.oninput = () => {
    error.textContent = '';
    status.textContent = '';
    // A named pin keeps its identity while the player edits its location.
    if (selected && !saved.some((p) => p.id === selected.id)) {
      selected = null;
      for (const b of panel.querySelectorAll('.map-entry')) b.setAttribute('aria-pressed', 'false');
    }
    try {
      map.select(atlasPoint(x.value, z.value));
    } catch {
      map.select(null);
    }
  };

  store
    .listAtlasPoints(world.id)
    .then((points) => {
      if (disposed) return;
      saved = points;
      pointsLoaded = true;
      submit.disabled = false;
      refresh();
    })
    .catch(() => {
      if (!disposed)
        status.textContent = 'Could not read saved points. Reopen the atlas to try again.';
    });

  async function updatePoint(deleting) {
    if (!pointsLoaded || panel.inert) return;
    const prior = saved.find((p) => p.id === selected?.id);
    if (deleting && !prior) return;
    panel.inert = true;
    host.setAttribute('aria-busy', 'true');
    try {
      if (deleting) {
        await store.removeAtlasPoint(world.id, prior.id);
        saved = saved.filter((p) => p.id !== prior.id);
        refresh();
        select({ x: prior.x, z: prior.z });
        status.textContent = `Removed ${prior.name}.`;
      } else {
        const label = name.value.trim();
        if (!label) throw new Error('Enter a name for this point.');
        const point = {
          ...atlasPoint(x.value, z.value),
          id: prior?.id ?? crypto.randomUUID(),
          name: label,
        };
        await store.putAtlasPoint(world.id, point);
        saved = [...saved.filter((p) => p.id !== point.id), point];
        refresh();
        select(point, true);
        status.textContent = `Saved ${point.name}.`;
      }
    } catch (e) {
      status.textContent = e.message || 'Could not save this change.';
    } finally {
      panel.inert = false;
      host.removeAttribute('aria-busy');
      if (!disposed) (deleting ? name : submit).focus({ preventScroll: true });
    }
  }
  editor.onsubmit = (event) => {
    event.preventDefault();
    updatePoint(false);
  };
  remove.onclick = () => updatePoint(true);

  travel.onsubmit = async (event) => {
    event.preventDefault();
    if (panel.inert) return;
    error.textContent = '';
    host.setAttribute('aria-busy', 'true');
    panel.inert = true;
    try {
      const yaw =
        selected?.lookX === undefined ? undefined : Math.atan2(selected.lookX, -selected.lookZ);
      await game.travelTo(x.value.trim(), z.value.trim(), yaw, selected?.pitch);
      resume();
    } catch (e) {
      error.textContent = e.message || 'Could not load this destination.';
    } finally {
      host.removeAttribute('aria-busy');
      panel.inert = false;
      if (!disposed) x.focus({ preventScroll: true });
    }
  };
  return () => {
    disposed = true;
    map.dispose();
  };
}
