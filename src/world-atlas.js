import { TAHOE_BOUNDS, TAHOE_LANDMARKS } from './tahoe-terrain.js';

const overview = './assets/tahoe/overview.webp';

// Pin positions and the scale bar use the same north-up metric extent as the DEM.
export function mountSurveyPlate(host, onSelect) {
  host.innerHTML = `<div class="survey-plate"><div class="survey-sheet">
    <div class="survey-map"><img src="${overview}" alt="Shaded relief of Lake Tahoe, the lakebed and surrounding ridges">
    <span class="map-north" aria-label="North is up">↑ N</span><span class="map-scale">10 km</span></div></div>
    <div class="survey-key"><div class="survey-location">California / Nevada</div><h3>Basin relief</h3>
    <div class="survey-stops"></div><div class="map-extent">Survey extent<br><strong></strong></div></div></div>`;
  const { minX, maxX, minZ, maxZ } = TAHOE_BOUNDS;
  host.style.setProperty('--map-ratio', (maxX - minX) / (maxZ - minZ));
  const map = host.querySelector('.survey-map'),
    stops = host.querySelector('.survey-stops');
  const control = onSelect ? 'button' : 'span';
  if (onSelect) {
    const pick = document.createElement('button');
    pick.className = 'map-pick';
    pick.type = 'button';
    pick.setAttribute('aria-label', 'Choose a point on the relief map');
    pick.onclick = (event) => {
      const rect = pick.getBoundingClientRect();
      const u = event.detail ? (event.clientX - rect.left) / rect.width : 0.5;
      const v = event.detail ? (event.clientY - rect.top) / rect.height : 0.5;
      for (const el of host.querySelectorAll('[aria-pressed="true"]'))
        el.setAttribute('aria-pressed', 'false');
      pick.style.setProperty('--pick-x', 100 * u + '%');
      pick.style.setProperty('--pick-z', 100 * v + '%');
      pick.classList.add('has-point');
      onSelect({
        x: Math.round(minX + u * (maxX - minX)),
        z: Math.round(minZ + v * (maxZ - minZ)),
      });
    };
    map.append(pick);
  }
  for (const [i, site] of TAHOE_LANDMARKS.entries()) {
    const pin = document.createElement(control),
      entry = document.createElement(control);
    pin.className = 'map-pin';
    pin.style.left = (100 * (site.x - minX)) / (maxX - minX) + '%';
    pin.style.top = (100 * (site.z - minZ)) / (maxZ - minZ) + '%';
    pin.textContent = String(i + 1);
    entry.className = 'map-entry';
    const marker = document.createElement('b');
    marker.textContent = String(i + 1).padStart(2, '0');
    entry.append(marker, site.name);
    if (onSelect) {
      pin.type = entry.type = 'button';
      pin.setAttribute('aria-label', site.name + ' on map');
      pin.onclick = entry.onclick = () => {
        map.querySelector('.map-pick').classList.remove('has-point');
        for (const el of host.querySelectorAll('[aria-pressed]'))
          el.setAttribute('aria-pressed', 'false');
        pin.setAttribute('aria-pressed', 'true');
        entry.setAttribute('aria-pressed', 'true');
        onSelect(site);
      };
      pin.setAttribute('aria-pressed', 'false');
      entry.setAttribute('aria-pressed', 'false');
    } else {
      pin.setAttribute('aria-hidden', 'true');
    }
    map.append(pin);
    stops.append(entry);
  }
  host.querySelector('.map-scale').style.width = (100 * 10000) / (maxX - minX) + '%';
  host.querySelector('.map-extent strong').textContent =
    ((maxX - minX) / 1000).toFixed(1) + ' × ' + ((maxZ - minZ) / 1000).toFixed(1) + ' km';
}

export function mountTravelPanel(host, game, preset, resume) {
  const survey = preset === 'tahoe';
  host.innerHTML = `<h2>World atlas</h2><p class="modal-intro">${survey ? 'Pick a point on the map, select a landmark, or enter block coordinates.' : 'Enter block coordinates to travel to the surface.'}</p>
    ${survey ? '<div class="travel-plate"></div>' : ''}
    <form class="travel-form"><div class="travel-fields">
    <div class="field"><label for="travel-x">X · East</label><input id="travel-x" required autocomplete="off" spellcheck="false" maxlength="24"></div>
    <div class="field"><label for="travel-z">Z · South</label><input id="travel-z" required autocomplete="off" spellcheck="false" maxlength="24"></div></div>
    <div class="form-error" role="status"></div><div class="form-actions"><button type="submit" class="btn primary">Travel here</button></div></form>`;
  const pos = game.worldPosition();
  const x = host.querySelector('#travel-x'),
    z = host.querySelector('#travel-z');
  x.value = pos.x;
  z.value = pos.z;
  let yaw;
  const clearSite = () => {
    yaw = undefined;
    host.querySelector('.map-pick')?.classList.remove('has-point');
    for (const el of host.querySelectorAll('[aria-pressed="true"]'))
      el.setAttribute('aria-pressed', 'false');
  };
  x.oninput = z.oninput = clearSite;
  if (survey)
    mountSurveyPlate(host.querySelector('.travel-plate'), (site) => {
      x.value = site.x;
      z.value = site.z;
      yaw = site.lookX === undefined ? undefined : Math.atan2(site.lookX, -site.lookZ);
    });
  const form = host.querySelector('form'),
    error = form.querySelector('.form-error');
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (host.getAttribute('aria-busy') === 'true') return;
    error.textContent = '';
    host.setAttribute('aria-busy', 'true');
    const buttons = host.querySelectorAll('button, input');
    buttons.forEach((button) => (button.disabled = true));
    try {
      await game.travelTo(x.value.trim(), z.value.trim(), yaw);
      resume();
    } catch (e) {
      error.textContent = e.message || 'Could not load this destination.';
    } finally {
      host.removeAttribute('aria-busy');
      buttons.forEach((button) => (button.disabled = false));
    }
  };
}
