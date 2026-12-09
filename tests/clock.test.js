import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldClock, lightAt, PHASES, phaseAt, formatTime } from '../src/world-clock.js';

test('each phase occupies its own configured duration, including night across midnight', () => {
  const clock = new WorldClock({
    minute: 300,
    durations: { dawn: 9, day: 21, dusk: 7, night: 14 },
  });
  for (const phase of PHASES) {
    assert.equal(phaseAt(clock.minute).key, phase.key);
    assert.equal(clock.minute, phase.start);
    clock.advance(clock.durations[phase.key]);
  }
  assert.equal(clock.minute, 300);
  clock.advance(51 * 30 + 9 + 21 + 7 + 7);
  assert.equal(formatTime(clock.minute), '00:00');
});

test('manual time, custom durations, and phase position survive a save and resume', () => {
  const clock = new WorldClock({ minute: 1074, automatic: false });
  clock.setDuration('dusk', 12);
  clock.advance(1000);
  assert.equal(clock.minute, 1074);
  const next = new WorldClock(clock.snapshot());
  assert.deepEqual(next.snapshot(), clock.snapshot());
  next.automatic = true;
  next.advance(3);
  assert.equal(next.minute, 1104);
  next.setDuration('day', -12);
  assert.equal(next.durations.day, 1);
  assert.deepEqual(new WorldClock(null).snapshot(), new WorldClock({ minute: NaN }).snapshot());
});

test('the sun crosses the eastern and western horizons and lighting varies continuously', () => {
  const dawn = lightAt(360),
    dusk = lightAt(1080);
  assert.ok(dawn.sunlight[0] > 0.99 && dusk.sunlight[0] < -0.99);
  assert.ok(dawn.twilight > 0.9 && dusk.twilight > 0.9);
  assert.equal(lightAt(0).daylight, 0);
  assert.equal(lightAt(720).daylight, 1);
  for (const minute of [0, 360, 720, 1080, 1439]) {
    assert.ok(Math.abs(Math.hypot(...lightAt(minute).sunlight) - 1) < 1e-12);
  }
});
