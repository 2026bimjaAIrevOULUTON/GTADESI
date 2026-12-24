// Lane graph over the streamed map: where traffic drives and people walk. Plain data, no engine code.
// A "seg" is one mapped road line. Lines that share a point (to the nearest half metre) are joined there.

const nodeKey = (x, z) => (Math.round(x * 2) + 400000) * 1000000 + Math.round(z * 2) + 400000;
export const FOOTPATH = 11;

export class RoadNet {
  constructor(map) {
    this.map = map; this.segs = []; this.nodes = new Map();
    map.onTile((t) => this.add(t)); map.onUnload((t) => this.remove(t));
  }
  add(t) {
    for (const r of t.roads) {
      if (r.cls >= 20 || r.pts.length < 4) continue;
      const seg = { r, pts: r.pts, n: r.pts.length / 2, cls: r.cls, width: r.width, tile: t.key, drive: r.cls <= 8, keys: [] };
      for (let i = 0; i < seg.n; i++) { const k = nodeKey(seg.pts[2 * i], seg.pts[2 * i + 1]); seg.keys.push(k); let a = this.nodes.get(k); if (!a) this.nodes.set(k, a = []); a.push({ seg, i }); }
      this.segs.push(seg);
    }
  }
  remove(t) {
    this.segs = this.segs.filter((s) => {
      if (s.tile !== t.key) return true;
      s.dead = true;
      for (const k of s.keys) { const a = this.nodes.get(k); if (!a) continue; const f = a.filter((e) => e.seg !== s); if (f.length) this.nodes.set(k, f); else this.nodes.delete(k); }
      return false;
    });
  }

  /** Unit direction of travel at point i of a seg, going dir (+1 or -1) along it. */
  tangent(seg, i, dir) {
    const a = Math.max(0, Math.min(seg.n - 1, i - 1)), b = Math.max(0, Math.min(seg.n - 1, i + 1));
    let dx = (seg.pts[2 * b] - seg.pts[2 * a]) * dir, dz = (seg.pts[2 * b + 1] - seg.pts[2 * a + 1]) * dir; const l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  }
  /** Direction of the stretch that leaves point i going dir. */
  heading(seg, i, dir) {
    const j = i + dir; if (j < 0 || j >= seg.n) return this.tangent(seg, i, dir);
    const dx = seg.pts[2 * j] - seg.pts[2 * i], dz = seg.pts[2 * j + 1] - seg.pts[2 * i + 1], l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  }
  /** Point beside the centre line at point i: `side` metres to the left of travel (India keeps left). */
  lanePoint(seg, i, dir, side) {
    const [dx, dz] = this.tangent(seg, i, dir);
    return [seg.pts[2 * i] + dz * side, seg.pts[2 * i + 1] - dx * side];
  }
  laneOffset(seg) { return seg.width < 5 ? seg.width * 0.18 : seg.width / 4; }

  /** How many ways lead away from a point: 1 dead end, 2 a bend or join, 3 or more a junction. */
  ways(seg, i, driveOnly = true) {
    let n = 0;
    for (const e of this.nodes.get(seg.keys[i]) || []) { if (driveOnly && !e.seg.drive) continue; if (e.i > 0) n++; if (e.i < e.seg.n - 1) n++; }
    return n;
  }
  /** Ways onward from point i when arriving along dir. Turning back is offered only when nothing else is. */
  exits(seg, i, dir, driveOnly = true) {
    const out = [], [hx, hz] = this.heading(seg, i - dir, dir);
    for (const e of this.nodes.get(seg.keys[i]) || []) {
      if (driveOnly && !e.seg.drive) continue;
      for (const d of [1, -1]) {
        const j = e.i + d; if (j < 0 || j >= e.seg.n) continue;
        if (e.seg === seg && e.i === i && d === -dir) continue;
        const [ox, oz] = this.heading(e.seg, e.i, d), dot = hx * ox + hz * oz;
        if (dot < -0.94) continue;                               // doubling straight back onto another line
        out.push({ seg: e.seg, i: e.i, dir: d, straight: dot });
      }
    }
    if (!out.length && i - dir >= 0 && i - dir < seg.n) out.push({ seg, i, dir: -dir, straight: -1, uturn: true });
    return out;
  }
  /** Pick a way onward, mostly straight ahead and mostly along roads at least as big. */
  choose(seg, i, dir, rand, driveOnly = true) {
    const opts = this.exits(seg, i, dir, driveOnly); if (!opts.length) return null;
    const w = opts.map((o) => (o.uturn ? 0.01 : (o.straight > 0.7 ? 3 : 1) * (o.seg.cls <= seg.cls ? 1.6 : o.seg.cls > 6 ? 0.25 : 1)));
    let pick = rand() * w.reduce((a, b) => a + b, 0);
    for (let k = 0; k < opts.length; k++) { pick -= w[k]; if (pick <= 0) return opts[k]; }
    return opts[opts.length - 1];
  }

  /** A random place on a road between rMin and rMax metres from x,z. filter(seg) narrows the choice. */
  random(x, z, rMin, rMax, rand, filter = (s) => s.drive) {
    const n = this.segs.length; if (!n) return null;
    for (let tries = 0; tries < 80; tries++) {
      const seg = this.segs[Math.floor(rand() * n)]; if (!filter(seg)) continue;
      const i = Math.floor(rand() * (seg.n - 1)), t = rand();
      const px = seg.pts[2 * i] + (seg.pts[2 * i + 2] - seg.pts[2 * i]) * t, pz = seg.pts[2 * i + 1] + (seg.pts[2 * i + 3] - seg.pts[2 * i + 1]) * t;
      const d = Math.hypot(px - x, pz - z); if (d < rMin || d > rMax) continue;
      const dir = rand() < 0.5 ? 1 : -1, [dx, dz] = this.heading(seg, dir > 0 ? i : i + 1, dir);
      return { seg, i: dir > 0 ? i + 1 : i, dir, x: px, z: pz, dx, dz };
    }
    return null;
  }
}
