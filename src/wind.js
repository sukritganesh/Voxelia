const bearings = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export class WorldWind {
  constructor(seed, saved) {
    let salt = 0;
    for (const c of String(seed)) salt = (Math.imul(salt, 31) + c.charCodeAt(0)) >>> 0;
    this.phase = Number.isFinite(saved?.phase) ? saved.phase : salt % 10000;
    this.enabled = saved?.enabled !== false;
    this.advance(0);
  }
  advance(dt) {
    if (this.enabled) this.phase += dt;
    const t = this.phase;
    const angle = t / 210 + 1.2 * Math.sin(t / 87);
    this.speed = this.enabled ? 2.6 + 1.25 * Math.sin(t / 32) + 0.65 * Math.sin(t / 13) : 0;
    this.x = this.speed * Math.sin(angle);
    this.z = -this.speed * Math.cos(angle);
    this.toward = bearings[((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8];
  }
  snapshot() {
    return { phase: this.phase, enabled: this.enabled };
  }
}
