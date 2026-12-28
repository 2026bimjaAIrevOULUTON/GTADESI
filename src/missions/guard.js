// A guard who walks a route and looks around. Works in the club's own frame; drawing happens elsewhere.
import { damp, lerpAngle, wrapAngle, clamp } from '../core/math.js';

export const SIGHT = { range: 6.5, half: 0.6, near: 1.1 };

export class Guard {
  /** route: [[x, z, seconds to wait], …] */
  constructor(route, { speed = 1.25, kind = 'guard' } = {}) {
    this.route = route; this.base = speed; this.kind = kind; this.reset();
  }
  reset() { const [x, z] = this.route[0]; Object.assign(this, { x, z, h: 0, i: 1 % this.route.length, wait: 0, speed: 0, lure: null, seeing: 0, t: 0 }); }
  /** Sends the guard along a path and holds them at its end for a while; then they pick their route up again. */
  distract(path, hold) { this.lure = { path: path.slice(), hold, back: path.slice(0, -1).reverse() }; this.wait = 0; }

  walk(tx, tz, pace, dt) {
    const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz);
    if (d < 0.12) return true;
    const step = Math.min(d, pace * dt); this.x += (dx / d) * step; this.z += (dz / d) * step; this.speed = pace;
    this.h = lerpAngle(this.h, Math.atan2(dx, dz), damp(7, dt)); return false;
  }
  update(dt) {
    this.speed = 0; this.t += dt;
    const L = this.lure;
    if (L) {
      if (L.path.length) { if (this.walk(L.path[0][0], L.path[0][1], 2.6, dt)) L.path.shift(); }
      else if (L.hold > 0) L.hold -= dt;
      else if (L.back.length) { if (this.walk(L.back[0][0], L.back[0][1], this.base, dt)) L.back.shift(); }
      else this.lure = null;
      return;
    }
    if (this.wait > 0) { this.wait -= dt; this.h += Math.sin(this.t * 1.3) * 0.55 * dt; return; }
    const [x, z, stay = 0] = this.route[this.i];
    if (this.walk(x, z, this.base, dt)) { this.wait = stay; this.i = (this.i + 1) % this.route.length; }
  }
  /**
   * How strongly this guard notices a point: 0 not at all, up to 1 right in front.
   * place.sees() decides whether something stands in the way; dark shrinks how far they see.
   */
  notice(place, x, z, dark) {
    const range = SIGHT.range * (dark ? 0.4 : 1), dx = x - this.x, dz = z - this.z, d = Math.hypot(dx, dz);
    if (d > range) return (this.seeing = 0);
    const off = Math.abs(wrapAngle(Math.atan2(dx, dz) - this.h));
    if ((off > SIGHT.half && d > SIGHT.near) || !place.sees(this.x, this.z, x, z)) return (this.seeing = 0);
    return (this.seeing = clamp(1.15 - d / range, 0.15, 1));
  }
}
