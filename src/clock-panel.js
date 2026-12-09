import { PHASES, formatTime, phaseAt } from './world-clock.js';

// The panel edits the paused world's clock. Moving the dial holds that moment
// until automatic progression is enabled again.
export function mountClockPanel(container, clock, save) {
  container.innerHTML = `<fieldset class="clock-panel">
    <legend>World clock</legend>
    <label class="setting-row">Advance time automatically<input type="checkbox" id="clock-auto"></label>
    <div class="clock-time"><label for="world-time">Time of day</label><output for="world-time"></output></div>
    <input id="world-time" type="range" min="0" max="1439" step="1">
    <div class="clock-durations">
      ${PHASES.map(({ key, name }) => `<label>${name}<span><input type="number" min="1" max="3600" step="1" aria-label="${name} duration in seconds" data-phase="${key}"><small>s</small></span></label>`).join('')}
    </div>
  </fieldset>`;
  const toggle = container.querySelector('#clock-auto');
  const slider = container.querySelector('#world-time');
  const output = container.querySelector('output');
  function sync() {
    toggle.checked = clock.automatic;
    slider.value = Math.floor(clock.minute);
    const label = formatTime(clock.minute) + ' · ' + phaseAt(clock.minute).name;
    output.textContent = label;
    slider.setAttribute('aria-valuetext', label);
  }
  sync();
  toggle.onchange = () => {
    clock.automatic = toggle.checked;
    save();
  };
  slider.oninput = () => {
    clock.minute = slider.valueAsNumber;
    clock.automatic = false;
    sync();
  };
  slider.onchange = save;
  for (const input of container.querySelectorAll('[data-phase]')) {
    const key = input.dataset.phase;
    input.value = clock.durations[key];
    input.onchange = () => {
      clock.setDuration(key, Math.round(input.valueAsNumber));
      input.value = clock.durations[key];
      save();
    };
  }
}
