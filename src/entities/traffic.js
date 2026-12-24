// Traffic and pedestrians. Traffic drives the same Vehicle physics as the player, steered along lane paths.
import * as THREE from 'three';
import { Vehicle, TYPES } from './vehicle.js';
import { SKINS, CLOTHES } from './person.js';
import { makePerson } from './rig.js';
import { rng, clamp, wrapAngle, damp, lerpAngle } from '../core/math.js';
const R = rng(4242), rand = () => R.next();
const MIX = ['hatch', 'hatch', 'hatch', 'sedan', 'sedan', 'suv', 'suv', 'auto', 'auto', 'auto', 'bus'];
const hash = (x, z) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };

export class Traffic {
  /** packs: loaded character models to use for walkers, in turn. Empty means the built-in figures. */
  constructor(scene, world, theme, tex, counts, packs = []) {
    this.packs = packs;
    this.scene = scene; this.world = world; this.net = world.roads; this.theme = theme; this.tex = tex; this.counts = counts;
    this.vehicles = []; this.peds = [];
    this.density = 1; // 0 to 1: how many of the drivers are out. Set by src/live from the hour of day.
    this.park(world.spawn, counts);
    for (let k = 0; k < counts.cars; k++) this.addDriver(null, world.spawn);
    for (let k = 0; k < counts.peds; k++) this.addPed(world.spawn);
  }
  spawn(type, x, z, h) {
    const paint = type === 'auto' ? 0x1f7a3a : type === 'bus' ? 0x148f8a : R.pick(this.theme.carPaints);
    const v = new Vehicle(type, paint, this.tex).place(x, z, h); v.y = this.world.groundAt(x, z); v.sync(0);
    v.uid = this.uid = (this.uid || 0) + 1; this.scene.add(v.group); this.vehicles.push(v); return v;
  }
  freeAt(x, z, r) { return !this.vehicles.some((v) => (v.x - x) ** 2 + (v.z - z) ** 2 < r * r); }

  /** Parked cars on the verges of the small roads round the start: full vehicles that sleep until touched. */
  park(c, counts) {
    const kinds = ['hatch', 'hatch', 'sedan', 'suv', 'hatch', 'sedan'], map = this.world.map, max = Math.round(46 / counts.parkedSkip);
    const spots = [];
    for (const s of this.net.segs) {
      if (s.cls < 6 || s.cls > 8 || s.width < 4) continue;
      for (let i = 0; i + 1 < s.n; i++) {
        const ax = s.pts[2 * i], az = s.pts[2 * i + 1], ex = s.pts[2 * i + 2] - ax, ez = s.pts[2 * i + 3] - az, l = Math.hypot(ex, ez), dx = ex / l, dz = ez / l;
        for (let t = 9; t < l - 9; t += 7.5) {
          const px = ax + dx * t, pz = az + dz * t, side = hash(px, pz) > 0.5 ? 1 : -1; if (hash(pz, px) > 0.34 || Math.hypot(px - c.x, pz - c.z) > 380) continue;
          const o = s.width / 2 + 1.25, x = px + dz * o * side, z = pz - dx * o * side;
          if (map.collide(x, z, 2.4, 0).length) continue;
          const other = map.nearestRoad(x, z, 12); if (other && other.distance < other.width / 2 + 1) continue;
          spots.push({ x, z, h: Math.atan2(dx * side, dz * side), d: Math.hypot(x - c.x, z - c.z) });
        }
      }
    }
    spots.sort((a, b) => a.d - b.d);
    for (const p of spots) { if (this.vehicles.length >= max) break; if (!this.freeAt(p.x, p.z, 6.5)) continue; const v = this.spawn(R.pick(kinds), p.x, p.z, p.h + R.range(-0.03, 0.03)); v.parked = true; }
  }

  addDriver(v, near, rMin = 0, rMax = 330) {
    let s = null;
    for (let tries = 0; tries < 12 && !s; tries++) {
      const q = this.net.random(near.x, near.z, rMin, rMax, rand, (g) => g.cls <= 6 && g.width >= 5.5);
      if (q && this.freeAt(q.x, q.z, 13)) s = q;
    }
    if (!s) return v;
    const o = this.net.laneOffset(s.seg), x = s.x + s.dz * o, z = s.z - s.dx * o, h = Math.atan2(s.dx, s.dz);
    if (!v) v = this.spawn(R.pick(MIX), x, z, h); else { v.place(x, z, h); v.y = this.world.groundAt(x, z); }
    v.asleep = false; v.parked = false;
    v.ai = { seg: s.seg, i: s.i, dir: s.dir, path: [], stuck: 0, cruise: Math.min(TYPES[v.type].top * 0.5, R.range(8.5, 12.5) * (s.seg.cls <= 4 ? 1.15 : 0.8)), wait: 0, hornT: 0, jn: null, jd: 99 };
    return v;
  }

  /** Extend the path to the next mapped point, choosing a way onward at joins and junctions. */
  plan(ai) {
    const net = this.net, { seg, i, dir } = ai;
    if (seg.dead) return false;
    const o = net.laneOffset(seg), px = seg.pts[2 * i], pz = seg.pts[2 * i + 1], ways = net.ways(seg, i), last = i + dir < 0 || i + dir >= seg.n;
    if (ways <= 2 && !last) {                                   // a bend in the same road
      const [x, z] = net.lanePoint(seg, i, dir, o); ai.path.push({ x, z }); ai.i = i + dir; return true;
    }
    const next = net.choose(seg, i, dir, rand); if (!next) return false;
    const [ix, iz] = net.heading(seg, i - dir, dir), [ox, oz] = net.heading(next.seg, next.i, next.dir), o2 = net.laneOffset(next.seg);
    const junction = ways > 2, turn = ix * ox + iz * oz < 0.85, back = junction ? Math.max(5, next.seg.width * 0.7) : 0.5;
    if (junction || turn) {
      ai.path.push({ x: px - ix * back + iz * o, z: pz - iz * back - ix * o, node: junction ? seg.keys[i] : null, nx: px, nz: pz, slow: true });
      ai.path.push({ x: px + ox * back + oz * o2, z: pz + oz * back - ox * o2, slow: true, leave: junction });
    } else ai.path.push({ x: px + (iz + oz) * 0.5 * o, z: pz - (ix + ox) * 0.5 * o });
    ai.seg = next.seg; ai.i = next.i + next.dir; ai.dir = next.dir; ai.cruise = Math.min(ai.cruise, 13) * 1; ai.top = next.seg.cls <= 4 ? 1 : 0.75;
    return true;
  }

  drive(v, dt, time, player) {
    const ai = v.ai;
    if (ai.path.length < 3 && !this.plan(ai)) { this.addDriver(v, player, 110, 330); return; }
    let tgt = ai.path[0];
    const sn = Math.sin(v.h), cs = Math.cos(v.h);
    let dx = tgt.x - v.x, dz = tgt.z - v.z, dist = Math.hypot(dx, dz);
    const ahead = dx * sn + dz * cs;
    if (dist < 3.2 || (ahead < 0 && dist < 9)) {
      if (tgt.node) { ai.inJ = tgt.node; ai.jx = tgt.nx; ai.jz = tgt.nz; }
      if (ai.path.length > 1) { ai.path.shift(); tgt = ai.path[0]; dx = tgt.x - v.x; dz = tgt.z - v.z; dist = Math.hypot(dx, dz); }
    }
    if (ai.inJ && (v.x - ai.jx) ** 2 + (v.z - ai.jz) ** 2 > 12 * 12) ai.inJ = null;
    const vf = v.forward;
    let want = (tgt.slow ? Math.min(ai.cruise, 5.5) : ai.cruise) * (ai.top || 1);
    // Junctions have no lights here: whoever is nearest goes, the rest hold back.
    const jp = ai.path.find((p) => p.node);
    ai.jn = jp ? jp.node : null; ai.jd = jp ? Math.hypot(jp.x - v.x, jp.z - v.z) : 99;
    if (jp && ai.jd < 22) {
      want = Math.min(want, 4 + ai.jd * 0.35);
      for (const o of this.vehicles) {
        if (o === v || !o.ai || Math.abs(o.x - v.x) + Math.abs(o.z - v.z) > 60) continue;
        if (o.ai.inJ === jp.node || (o.ai.jn === jp.node && (o.ai.jd < ai.jd - 0.01 || (o.ai.jd === ai.jd && o.uid < v.uid)) && o.ai.jd < 16)) { want = Math.min(want, Math.sqrt(Math.max(0, 2 * 4 * (ai.jd - 1)))); break; }
      }
    }
    // Keep a gap to whatever is in the lane ahead: cars, the player, people.
    let gap = 60, honk = false;
    const see = (ox, oz, rad, isPlayer) => {
      const rx = ox - v.x, rz = oz - v.z, f = rx * sn + rz * cs, s = Math.abs(rx * cs - rz * sn);
      if (f > 0 && f < 40 && s < v.T.wid / 2 + rad + 0.25 + f * 0.03) { const g = f - v.T.len / 2 - rad; if (g < gap) { gap = g; honk = isPlayer; } }
    };
    for (const o of this.vehicles) if (o !== v && !o.parked && Math.abs(o.x - v.x) + Math.abs(o.z - v.z) < 45) { const half = o.T.len / 2 - 0.5; see(o.x, o.z, 1.0); see(o.x + Math.sin(o.h) * half, o.z + Math.cos(o.h) * half, 0.9); see(o.x - Math.sin(o.h) * half, o.z - Math.cos(o.h) * half, 0.9); }
    if (!player.vehicle) see(player.x, player.z, 0.5, true);
    for (const p of this.peds) if (p.onRoad && Math.abs(p.x - v.x) + Math.abs(p.z - v.z) < 30) see(p.x, p.z, 0.5);
    want = Math.min(want, Math.sqrt(Math.max(0, 2 * 5 * (gap - 2.2))));
    // Steering: aim at the target.
    const aim = Math.atan2(dx, dz), err = wrapAngle(aim - v.h);
    v.steer = clamp(-err * 2.2, -1, 1);
    want *= clamp(1.15 - Math.abs(err) * 0.8, 0.35, 1);
    const dv = want - vf;
    v.throttle = dv > 0.2 ? clamp(dv * 0.6, 0, 0.85) : 0; v.brake = dv < -0.4 || want < 0.3 ? clamp(-dv * 0.5 + (want < 0.3 ? 0.4 : 0), 0, 1) : 0;
    if (want < 0.3 && Math.abs(vf) < 0.4) { v.brake = 0.3; v.throttle = 0; }
    v.handbrake = false;

    // Blocked for a long time: honk if the player can hear it, or quietly move elsewhere if not.
    const blocked = Math.abs(vf) < 0.5;
    ai.stuck = blocked ? ai.stuck + dt : Math.max(0, ai.stuck - dt * 2);
    ai.honk = false;
    if (ai.stuck > 3.5 && honk) { ai.hornT -= dt; if (ai.hornT < 0) { ai.hornT = R.range(1.5, 4); ai.honk = true; } }
    const d2 = (v.x - player.x) ** 2 + (v.z - player.z) ** 2;
    if ((ai.stuck > 8 && d2 > 95 * 95) || ai.stuck > 30 || d2 > 380 * 380) this.addDriver(v, player, 110, 330);
  }

  addPed(near) {
    const female = R.chance(0.45);
    const p = makePerson(this.packs.length ? this.packs[this.peds.length % this.packs.length] : null, { skin: R.pick(SKINS), top: R.pick(CLOTHES), legs: R.pick([0x1d2430, 0x3b3f46, 0x2a2118, 0x4a5568, 0xe9e2d0]), kurta: R.chance(female ? 0.7 : 0.25), longHair: female, hair: R.pick([0x14100e, 0x1e1712, 0x2a2a2a, 0x6b6b6b]), height: R.range(0.9, 1.04), shoes: R.pick([0x2a2a2a, 0x5a3a22, 0xd8d2c6]) }, false);
    const ped = { p, off: R.range(0.5, 1.3), speed: R.range(1.1, 1.7), x: 0, z: 0, h: 0, down: 0, panic: 0, vx: 0, vz: 0, onRoad: false, tick: R.range(0, 0.4) };
    this.placePed(ped, near, 5, 170); this.scene.add(p.root); this.peds.push(ped);
  }
  /** Put a walker on the edge of a small road or on a footpath somewhere near. */
  placePed(ped, near, rMin, rMax) {
    const s = this.net.random(near.x, near.z, rMin, rMax, rand, (g) => g.cls >= 4 && g.cls <= 11) || this.net.random(near.x, near.z, 0, 600, rand, () => true);
    if (!s) return;
    ped.seg = s.seg; ped.i = s.i; ped.dir = s.dir;
    const o = this.side(ped); ped.x = s.x + s.dz * o; ped.z = s.z - s.dx * o; ped.h = Math.atan2(s.dx, s.dz); this.aim(ped);
  }
  side(ped) { return ped.seg.cls === 11 ? ped.off - 0.9 : ped.seg.width / 2 + ped.off; }
  aim(ped) { const [x, z] = this.net.lanePoint(ped.seg, ped.i, ped.dir, this.side(ped)); ped.tx = x; ped.tz = z; }
  updatePed(ped, dt, player) {
    const pd2 = (ped.x - player.x) ** 2 + (ped.z - player.z) ** 2;
    if (pd2 > 210 * 210 || !ped.seg || ped.seg.dead) { this.placePed(ped, player, 70, 170); ped.down = 0; }
    ped.p.root.visible = pd2 < 70 * 70; ped.p.far = pd2 > 18 * 18;
    const shade = pd2 < 28 * 28; if (shade !== ped.shade) { ped.shade = shade; ped.p.root.traverse((o) => { if (o.isMesh) o.castShadow = shade; }); }   // only near walkers cast shadows                   // far figures move their limbs less often
    ped.tick -= dt; if (ped.tick < 0) { ped.tick = 0.4; ped.onRoad = this.world.onRoad(ped.x, ped.z); }
    if (ped.down > 0) {
      ped.down -= dt; ped.x += ped.vx * dt; ped.z += ped.vz * dt; ped.vx *= 1 - damp(5, dt); ped.vz *= 1 - damp(5, dt);
      ped.p.animate(dt, 0, ped.down > 1.2 ? 'down' : 'ground');
    } else {
      const dx = ped.tx - ped.x, dz = ped.tz - ped.z, d = Math.hypot(dx, dz), sp = ped.speed * (ped.panic > 0 ? 3 : 1);
      if (d < 0.6) {                                             // reached a mapped point: carry on, or pick a way at a join
        const net = this.net, last = ped.i + ped.dir < 0 || ped.i + ped.dir >= ped.seg.n;
        if (!last && net.ways(ped.seg, ped.i, false) <= 2) ped.i += ped.dir;
        else { const n = net.choose(ped.seg, ped.i, ped.dir, rand, false); if (n) { ped.seg = n.seg; ped.dir = n.dir; ped.i = n.i + n.dir; } else ped.dir = -ped.dir; }
        this.aim(ped);
      } else { ped.x += (dx / d) * sp * dt; ped.z += (dz / d) * sp * dt; ped.h = lerpAngle(ped.h, Math.atan2(dx, dz), damp(8, dt)); }
      ped.panic -= dt;
      ped.p.animate(dt, sp, 'ground');
      // Step round the player rather than through them.
      const px = ped.x - player.x, pz = ped.z - player.z, pd = Math.hypot(px, pz);
      if (!player.vehicle && pd < 0.7 && pd > 0.01) { ped.x += (px / pd) * (0.7 - pd); ped.z += (pz / pd) * (0.7 - pd); }
    }
    for (const v of this.vehicles) {
      if (v.asleep || Math.abs(v.x - ped.x) + Math.abs(v.z - ped.z) > 12) continue;
      const sp = v.speed, rx = ped.x - v.x, rz = ped.z - v.z, f = rx * Math.sin(v.h) + rz * Math.cos(v.h), s = rx * Math.cos(v.h) - rz * Math.sin(v.h);
      if (Math.abs(f) < v.T.len / 2 + 0.3 && Math.abs(s) < v.T.wid / 2 + 0.3) {
        if (sp > 2.5 && ped.down <= 0) { ped.down = 4.5; ped.vx = v.vx * 0.8 + Math.cos(v.h) * Math.sign(s) * 2; ped.vz = v.vz * 0.8 - Math.sin(v.h) * Math.sign(s) * 2; v.vx *= 0.9; v.vz *= 0.9; this.onPedHit?.(v, sp); }
        else { const side = Math.sign(s) || 1; ped.x += Math.cos(v.h) * side * 0.06; ped.z -= Math.sin(v.h) * side * 0.06; }
      } else if (sp > 6 && f > 0 && f < 11 && Math.abs(s) < 2.6 && !ped.onRoad && v.driver) ped.panic = 1.6;
    }
    ped.p.root.position.set(ped.x, this.world.groundAt(ped.x, ped.z), ped.z); ped.p.root.rotation.y = ped.h;
  }

  /** Takes drivers off the road, or brings them back, where the player cannot see it happen. */
  match(player) {
    const drivers = this.vehicles.filter((v) => v.ai || v.away), out = drivers.filter((v) => !v.away), want = Math.round(clamp(this.density, 0, 1) * this.counts.cars);
    if (out.length > want) { const v = out.find((c) => (c.x - player.x) ** 2 + (c.z - player.z) ** 2 > 200 * 200); if (v) { v.away = true; v.ai = null; v.asleep = true; v.vx = v.vz = 0; v.place(1e6 + v.uid * 50, 1e6, 0); v.group.visible = false; } }
    else if (out.length < want) { const v = drivers.find((c) => c.away); if (v) { this.addDriver(v, player, 200, 330); if (v.ai) v.away = false; } }
  }

  update(dt, time, player, night) {
    this.matchT = (this.matchT || 0) - dt; if (this.matchT <= 0) { this.matchT = 0.5; this.match(player); }
    for (const v of this.vehicles) {
      if (v.away) continue;
      const d2 = (v.x - player.x) ** 2 + (v.z - player.z) ** 2;
      v.group.visible = d2 < 190 * 190;
      v.lights = night > 0.35;
      if (v.ai) this.drive(v, dt, time, player);
    }
    for (const ped of this.peds) this.updatePed(ped, dt, player);
  }
}
