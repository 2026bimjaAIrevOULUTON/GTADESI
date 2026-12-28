import { clamp } from './math.js';

/** Static axis-aligned boxes in a uniform grid. Everything solid in the city is one of these. */
export class ColliderGrid {
  constructor(cell = 16) { this.cell = cell; this.cells = new Map(); this.boxes = []; }
  key(ix, iz) { return ix * 4096 + iz; }
  /** Box centred on (x,z), from y0 up to y1. */
  add(x, z, sx, sz, y1, y0 = 0) {
    const box = { x0: x - sx / 2, x1: x + sx / 2, z0: z - sz / 2, z1: z + sz / 2, y0, y1, mark: 0 };
    this.boxes.push(box);
    const c = this.cell;
    for (let i = Math.floor(box.x0 / c); i <= Math.floor(box.x1 / c); i++) {
      for (let j = Math.floor(box.z0 / c); j <= Math.floor(box.z1 / c); j++) {
        const k = this.key(i, j);
        if (!this.cells.has(k)) this.cells.set(k, []);
        this.cells.get(k).push(box);
      }
    }
    return box;
  }
  query(x, z, r, out = []) {
    out.length = 0;
    const c = this.cell; this.stamp = (this.stamp || 0) + 1;
    for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++) {
      for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) {
        const list = this.cells.get(this.key(i, j));
        if (!list) continue;
        for (const b of list) {
          if (b.mark === this.stamp) continue;
          b.mark = this.stamp;
          if (b.x1 > x - r && b.x0 < x + r && b.z1 > z - r && b.z0 < z + r) out.push(b);
        }
      }
    }
    return out;
  }
}

/**
 * Push a circle out of a box. Returns null when they do not touch, else
 * { nx, nz, depth }: the direction and distance that separates them.
 */
export function circleVsBox(x, z, r, b) {
  const px = clamp(x, b.x0, b.x1), pz = clamp(z, b.z0, b.z1);
  const dx = x - px, dz = z - pz, d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return null;
  if (d2 > 1e-9) { const d = Math.sqrt(d2); return { nx: dx / d, nz: dz / d, depth: r - d }; }
  // Centre is inside the box: leave through the nearest side.
  const sides = [[x - b.x0, -1, 0], [b.x1 - x, 1, 0], [z - b.z0, 0, -1], [b.z1 - z, 0, 1]];
  sides.sort((p, q) => p[0] - q[0]);
  return { nx: sides[0][1], nz: sides[0][2], depth: sides[0][0] + r };
}

/** Distance along a ray to one box, or `max`. A ray that starts inside the box ignores it. */
export function rayVsBox(b, ox, oy, oz, dx, dy, dz, max, pad = 0) {
  let t0 = 0, t1 = max;
  const slab = (o, d, lo, hi) => {
    if (Math.abs(d) < 1e-7) return o > lo && o < hi;
    let a = (lo - o) / d, c = (hi - o) / d;
    if (a > c) [a, c] = [c, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, c);
    return t0 <= t1;
  };
  return slab(ox, dx, b.x0 - pad, b.x1 + pad) && slab(oy, dy, b.y0 - pad, b.y1 + pad) && slab(oz, dz, b.z0 - pad, b.z1 + pad) && t0 > 0 ? t0 : max;
}

/** Distance along a ray to the first box, or `max`. Used to keep the camera out of walls. */
export function rayVsGrid(grid, ox, oy, oz, dx, dy, dz, max, pad = 0.25) {
  const mx = ox + dx * max / 2, mz = oz + dz * max / 2;
  let best = max;
  for (const b of grid.query(mx, mz, max / 2 + 1, grid.rayTmp || (grid.rayTmp = []))) {
    best = Math.min(best, rayVsBox(b, ox, oy, oz, dx, dy, dz, best, pad));
  }
  return best;
}
