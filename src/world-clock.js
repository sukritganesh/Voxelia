// Phase lengths are real seconds. Celestial time is kept in world minutes, so
// changing a duration leaves the sun and the time shown on the dial in place.
export const PHASES = [
  { key: 'dawn', name: 'Dawn', start: 300, minutes: 120, seconds: 45 },
  { key: 'day', name: 'Day', start: 420, minutes: 600, seconds: 360 },
  { key: 'dusk', name: 'Dusk', start: 1020, minutes: 120, seconds: 45 },
  { key: 'night', name: 'Night', start: 1140, minutes: 600, seconds: 120 },
];

const DAY = 1440;
const wrap = (minute) => ((minute % DAY) + DAY) % DAY;
const duration = (value, fallback) =>
  Number.isFinite(value) ? Math.max(1, Math.min(3600, value)) : fallback;

export function phaseAt(minute) {
  return PHASES.find((phase) => wrap(minute - phase.start) < phase.minutes);
}

export function formatTime(minute) {
  const rounded = Math.floor(wrap(minute));
  return [Math.floor(rounded / 60), rounded % 60].map((n) => String(n).padStart(2, '0')).join(':');
}

export function lightAt(minute) {
  // East is +X. The tilted orbit keeps the noonday sun off the zenith.
  const angle = (wrap(minute) / DAY - 0.25) * Math.PI * 2;
  const elevation = Math.sin(angle);
  const sunlight = [Math.cos(angle), elevation * 0.65, -elevation * Math.sqrt(1 - 0.65 ** 2)];
  const daylight = smoothstep(-0.12, 0.27, sunlight[1]);
  const twilight =
    (1 - smoothstep(0.01, 0.32, Math.abs(sunlight[1]))) * smoothstep(-0.18, -0.04, sunlight[1]);
  return { sunlight, daylight, twilight };
}

function smoothstep(low, high, value) {
  const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
}

export class WorldClock {
  constructor(saved = {}) {
    this.minute = Number.isFinite(saved?.minute) ? wrap(saved.minute) : 840;
    this.automatic = saved?.automatic !== false;
    this.durations = Object.fromEntries(
      PHASES.map(({ key, seconds }) => [key, duration(saved?.durations?.[key], seconds)]),
    );
  }

  advance(seconds) {
    if (!this.automatic || !Number.isFinite(seconds) || seconds <= 0) return;
    const cycle = PHASES.reduce((sum, { key }) => sum + this.durations[key], 0);
    let remaining = seconds % cycle;
    while (remaining > 0) {
      const phase = phaseAt(this.minute);
      const rate = phase.minutes / this.durations[phase.key];
      const toEnd = (phase.minutes - wrap(this.minute - phase.start)) / rate;
      if (remaining < toEnd) {
        this.minute = wrap(this.minute + remaining * rate);
        return;
      }
      this.minute = wrap(phase.start + phase.minutes);
      remaining -= toEnd;
    }
  }

  lighting() {
    return lightAt(this.minute);
  }

  setDuration(key, seconds) {
    if (Object.hasOwn(this.durations, key)) {
      this.durations[key] = duration(seconds, this.durations[key]);
    }
  }

  snapshot() {
    return { minute: this.minute, automatic: this.automatic, durations: { ...this.durations } };
  }
}
