// Absolute metre addresses never pass through a floating point number. Physics and
// WebGL work inside a chunk-aligned local frame which can move as the player travels.
export const WORLD_EXTENT = 10n ** 20n;
export const LEGACY_SIZE = 4096;
export const LEGACY_HEIGHT = 256;
const SAFE = BigInt(Number.MAX_SAFE_INTEGER);

export function exactInteger(value) {
  if (typeof value === 'bigint') return value;
  if (Number.isSafeInteger(value)) return BigInt(value);
  if (typeof value === 'string' && /^-?\d{1,24}$/.test(value)) return BigInt(value);
  throw new RangeError('Expected an exact integer coordinate.');
}

export function floorDiv(value, unit) {
  const remainder = value % unit;
  return value / unit - (remainder < 0n ? 1n : 0n);
}

function localLimit(value) {
  return Number(value > SAFE ? SAFE : value < -SAFE ? -SAFE : value);
}

export class CoordinateFrame {
  constructor(vast, origin) {
    this.min = vast ? -WORLD_EXTENT / 2n : 0n;
    this.max = vast ? WORLD_EXTENT / 2n : BigInt(LEGACY_SIZE);
    this.size = this.max - this.min;
    this.setOrigin(origin ?? { x: 0, z: 0 });
  }

  setOrigin(origin) {
    const [x, z] = [exactInteger(origin.x), exactInteger(origin.z)];
    if ([x, z].some((v) => v % 16n !== 0n || v < this.min || v >= this.max))
      throw new RangeError('Origin must be a chunk-aligned world coordinate.');
    this.x = x;
    this.z = z;
    this.minX = localLimit(this.min - x);
    this.maxX = localLimit(this.max - x);
    this.minZ = localLimit(this.min - z);
    this.maxZ = localLimit(this.max - z);
  }

  snapshot() {
    return { x: this.x.toString(), z: this.z.toString() };
  }

  contains(x, z) {
    return x >= this.minX && x < this.maxX && z >= this.minZ && z < this.maxZ;
  }

  absolute(x, z) {
    return { x: this.x + exactInteger(Math.floor(x)), z: this.z + exactInteger(Math.floor(z)) };
  }

  toLocal(x, z) {
    const dx = exactInteger(x) - this.x,
      dz = exactInteger(z) - this.z;
    if (dx < -SAFE || dx > SAFE || dz < -SAFE || dz > SAFE) return null;
    return { x: Number(dx), z: Number(dz) };
  }

  cellKey(x, y, z) {
    const cell = this.absolute(x, z);
    return cell.x + ',' + y + ',' + cell.z;
  }

  chunkKey(cx, cz) {
    return this.x / 16n + exactInteger(cx) + ',' + (this.z / 16n + exactInteger(cz));
  }
}
