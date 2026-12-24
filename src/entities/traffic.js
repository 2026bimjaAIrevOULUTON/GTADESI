// Traffic and pedestrians. Traffic drives the same Vehicle physics as the player, steered along lane paths.
import * as THREE from 'three';
import { Vehicle, TYPES } from './vehicle.js';
import { Person, SKINS, CLOTHES } from './person.js';
import { rng, clamp, wrapAngle, damp, lerpAngle } from '../core/math.js';
import { N, PITCH, LANE, STOP, BLOCK, KERB, roadAt, blockCentre, DIRS, hasRoad, signalState } from '../world/layout.js';

const R = rng(4242);
const MIX = ['hatch', 'hatch', 'hatch', 'sedan', 'sedan', 'suv', 'suv', 'auto', 'auto', 'auto', 'bus'];

/** Lane point for a car heading d between junctions, t metres past junction (i,j). */
function lanePoint(i, j, d, t) {
  const [dx, dz] = DIRS[d];
  return [roadAt(i) + dx * t + dz * LANE, roadAt(j) + dz * t - dx * LANE];
}

export class Traffic {
  constructor(scene, world, theme, tex, counts) {
    this.scene = scene; this.world = world; this.theme = theme; this.tex = tex;
    this.vehicles = []; this.peds = [];
    const L = world.layout;
    // Parked cars are full vehicles that sleep until something touches them.
    const kinds = ['hatch', 'hatch', 'sedan', 'suv', 'hatch', 'sedan'];
    L.parked.forEach((p, i) => { if (i % counts.parkedSkip) return; const v = this.spawn(R.pick(kinds), p.x, p.z, p.h + (p.kerb ? R.range(-0.03, 0.03) : 0)); v.parked = true; });
    for (let k = 0; k < counts.cars; k++) this.addDriver();
    for (let k = 0; k < counts.peds; k++) this.addPed();
  }
  spawn(type, x, z, h) {
    const paint = type === 'auto' ? 0x1f7a3a : type === 'bus' ? 0x148f8a : R.pick(this.theme.carPaints);
    const v = new Vehicle(type, paint, this.tex).place(x, z, h); v.y = this.world.groundAt(x, z); v.sync(0);
    this.scene.add(v.group); this.vehicles.push(v); return v;
  }
  freeAt(x, z, r) { return !this.vehicles.some((v) => (v.x - x) ** 2 + (v.z - z) ** 2 < r * r); }
  randomLane() {
    for (let tries = 0; tries < 60; tries++) {
      const i = R.int(0, N), j = R.int(0, N), d = R.int(0, 3), [dx, dz] = DIRS[d];
      if (!hasRoad(i + dx, j + dz)) continue;
      const t = R.range(STOP + 6, PITCH - STOP - 8), [x, z] = lanePoint(i, j, d, t);
      if (this.freeAt(x, z, 11) && (!this.avoid || (x - this.avoid.x) ** 2 + (z - this.avoid.z) ** 2 > 60 * 60)) return { i, j, d, t, x, z };
    }
    return null;
  }
  addDriver(v) {
    const s = this.randomLane(); if (!s) return;
    const [dx, dz] = DIRS[s.d];
    if (!v) v = this.spawn(R.pick(MIX), s.x, s.z, Math.atan2(dx, dz)); else v.place(s.x, s.z, Math.atan2(dx, dz));
    v.asleep = false; v.parked = false;
    v.ai = { ni: s.i + dx, nj: s.j + dz, d: s.d, path: [], stuck: 0, cruise: Math.min(TYPES[v.type].top * 0.5, R.range(9.5, 13.5)), committed: false, wait: 0, hornT: 0 };
    return v;
  }

  /** Decide the next few path points once the car is on the approach to junction (ni,nj). */
  plan(ai) {
    const { ni, nj, d } = ai, [dx, dz] = DIRS[d];
    const stop = lanePoint(ni, nj, d, -STOP);
    const options = [d, (d + 3) % 4, (d + 1) % 4].filter((o) => hasRoad(ni + DIRS[o][0], nj + DIRS[o][1]));
    const w = options.map((o) => (o === d ? 3 : 1)), pick = R.next() * w.reduce((a, b) => a + b, 0);
    let acc = 0, nd = options[0]; for (let k = 0; k < options.length; k++) { acc += w[k]; if (pick <= acc) { nd = options[k]; break; } }
    if (!options.length) nd = (d + 2) % 4;
    const out = lanePoint(ni, nj, nd, STOP), [ox, oz] = DIRS[nd];
    ai.path.push({ x: stop[0], z: stop[1], stop: true, ni, nj, d });
    if (nd !== d) { // curve through the junction
      const cx = stop[0] + dx * STOP * (nd === (d + 3) % 4 ? 0.55 : 1.15), cz = stop[1] + dz * STOP * (nd === (d + 3) % 4 ? 0.55 : 1.15);
      for (const t of [0.35, 0.65]) { const a = (1 - t) ** 2, b = 2 * t * (1 - t), c = t * t; ai.path.push({ x: a * stop[0] + b * cx + c * out[0], z: a * stop[1] + b * cz + c * out[1], slow: true }); }
    }
    ai.path.push({ x: out[0], z: out[1], slow: nd !== d });
    ai.ni = ni + ox; ai.nj = nj + oz; ai.d = nd;
  }

  drive(v, dt, time, player) {
    const ai = v.ai;
    if (ai.path.length < 2) this.plan(ai);
    let tgt = ai.path[0];
    const sn = Math.sin(v.h), cs = Math.cos(v.h);
    let dx = tgt.x - v.x, dz = tgt.z - v.z, dist = Math.hypot(dx, dz);
    const ahead = dx * sn + dz * cs;
    if (dist < (tgt.stop ? 2.2 : 3.4) || (ahead < 0 && dist < 9)) {
      if (tgt.stop && !ai.committed && signalState(tgt.ni, tgt.nj, tgt.d, time) !== 'g') { /* wait at the line */ }
      else { ai.path.shift(); ai.committed = false; tgt = ai.path[0] || tgt; dx = tgt.x - v.x; dz = tgt.z - v.z; dist = Math.hypot(dx, dz); }
    }
    const vf = v.forward;
    let want = tgt.slow ? Math.min(ai.cruise, 6) : ai.cruise;
    // Red or amber: plan to be stopped at the line.
    const stopPt = ai.path.find((p) => p.stop);
    if (stopPt) {
      const sd = Math.hypot(stopPt.x - v.x, stopPt.z - v.z), sig = signalState(stopPt.ni, stopPt.nj, stopPt.d, time);
      if (sig === 'g' || (sig === 'y' && sd < 5 && vf > 4)) { if (sd < 6) ai.committed = true; }
      else if (!ai.committed) want = Math.min(want, Math.sqrt(Math.max(0, 2 * 4.5 * (sd - 1.2))));
      if (sd < 14) want = Math.min(want, 8);
    }
    // Keep a gap to whatever is in the lane ahead: cars, the player, people.
    let gap = 60, honk = false;
    const see = (ox, oz, rad, isPlayer) => {
      const rx = ox - v.x, rz = oz - v.z, f = rx * sn + rz * cs, s = Math.abs(rx * cs - rz * sn);
      if (f > 0 && f < 40 && s < v.T.wid / 2 + rad + 0.25 + f * 0.03) { const g = f - v.T.len / 2 - rad; if (g < gap) { gap = g; honk = isPlayer; } }
    };
    for (const o of this.vehicles) if (o !== v && Math.abs(o.x - v.x) + Math.abs(o.z - v.z) < 45) { const half = o.T.len / 2 - 0.5; see(o.x, o.z, 1.0); see(o.x + Math.sin(o.h) * half, o.z + Math.cos(o.h) * half, 0.9); see(o.x - Math.sin(o.h) * half, o.z - Math.cos(o.h) * half, 0.9); }
    if (!player.vehicle) see(player.x, player.z, 0.5, true);
    for (const p of this.peds) if (Math.abs(p.x - v.x) + Math.abs(p.z - v.z) < 30 && this.world.groundAt(p.x, p.z) < 0.05) see(p.x, p.z, 0.5);
    want = Math.min(want, Math.sqrt(Math.max(0, 2 * 5 * (gap - 2.2))));
    // Steering: aim at the target, further out when moving faster.
    const aim = Math.atan2(dx, dz), err = wrapAngle(aim - v.h);
    v.steer = clamp(-err * 2.2, -1, 1);
    want *= clamp(1.15 - Math.abs(err) * 0.8, 0.35, 1);
    const dv = want - vf;
    v.throttle = dv > 0.2 ? clamp(dv * 0.6, 0, 0.85) : 0; v.brake = dv < -0.4 || want < 0.3 ? clamp(-dv * 0.5 + (want < 0.3 ? 0.4 : 0), 0, 1) : 0;
    if (want < 0.3 && Math.abs(vf) < 0.4) { v.brake = 0.3; v.throttle = 0; }
    v.handbrake = false;

    // Blocked for a long time: honk if the player can hear it, or quietly move elsewhere if not.
    const blocked = Math.abs(vf) < 0.5 && !(stopPt && !ai.committed && gap > 3);
    ai.stuck = blocked ? ai.stuck + dt : Math.max(0, ai.stuck - dt * 2);
    ai.honk = false;
    if (ai.stuck > 3.5 && honk) { ai.hornT -= dt; if (ai.hornT < 0) { ai.hornT = R.range(1.5, 4); ai.honk = true; } }
    const far = (v.x - player.x) ** 2 + (v.z - player.z) ** 2 > 95 * 95;
    if ((ai.stuck > 9 && far) || ai.stuck > 40 || Math.abs(v.x) > 230 || Math.abs(v.z) > 230) { this.avoid = player; this.addDriver(v); }
  }

  addPed() {
    const L = this.world.layout, b = R.pick(L.blocks), female = R.chance(0.45);
    const p = new Person({ skin: R.pick(SKINS), top: R.pick(CLOTHES), legs: R.pick([0x1d2430, 0x3b3f46, 0x2a2118, 0x4a5568, 0xe9e2d0]), kurta: R.chance(female ? 0.7 : 0.25), longHair: female, hair: R.pick([0x14100e, 0x1e1712, 0x2a2a2a, 0x6b6b6b]), height: R.range(0.9, 1.04), shoes: R.pick([0x2a2a2a, 0x5a3a22, 0xd8d2c6]) }, false);
    p.torsoCast = true;
    const ped = { p, b, side: R.int(0, 3), t: R.range(-BLOCK + 2, BLOCK - 2), dir: R.chance(0.5) ? 1 : -1, off: R.range(1, 3.2), speed: R.range(1.1, 1.7), x: 0, z: 0, h: 0, down: 0, panic: 0, vx: 0, vz: 0 };
    this.place(ped); this.scene.add(p.root); this.peds.push(ped);
  }
  place(ped) {
    const e = BLOCK - ped.off, c = [[ped.t, -e], [e, ped.t], [-ped.t, e], [-e, -ped.t]][ped.side];
    ped.tx = ped.b.cx + c[0]; ped.tz = ped.b.cz + c[1];
    if (!ped.x && !ped.z) { ped.x = ped.tx; ped.z = ped.tz; }
  }
  updatePed(ped, dt, player) {
    const far = Math.abs(ped.x - player.x) + Math.abs(ped.z - player.z) > 150;
    ped.p.root.visible = !far; if (far) dt *= 1;
    if (ped.down > 0) {
      ped.down -= dt; ped.x += ped.vx * dt; ped.z += ped.vz * dt; ped.vx *= 1 - damp(5, dt); ped.vz *= 1 - damp(5, dt);
      if (this.world.groundAt(ped.x, ped.z) > 0.05 && ped.down < 0) ped.down = 0;
      ped.p.animate(dt, 0, ped.down > 1.2 ? 'down' : 'ground');
    } else {
      // Walk round the block's pavement, clockwise or the other way.
      ped.t += ped.dir * ped.speed * (ped.panic > 0 ? 3 : 1) * dt;
      if (ped.t > BLOCK - ped.off) { ped.t = -(BLOCK - ped.off); ped.side = (ped.side + 1) % 4; }
      if (ped.t < -(BLOCK - ped.off)) { ped.t = BLOCK - ped.off; ped.side = (ped.side + 3) % 4; }
      this.place(ped);
      const dx = ped.tx - ped.x, dz = ped.tz - ped.z, d = Math.hypot(dx, dz), sp = Math.min(d / dt, ped.speed * (ped.panic > 0 ? 3.2 : 1.2));
      if (d > 0.01) { ped.x += (dx / d) * sp * dt; ped.z += (dz / d) * sp * dt; ped.h = lerpAngle(ped.h, Math.atan2(dx, dz), damp(8, dt)); }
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
      } else if (sp > 6 && f > 0 && f < 11 && Math.abs(s) < 2.6 && this.world.groundAt(ped.x, ped.z) > 0.05 && v.driver) ped.panic = 1.6;
    }
    ped.p.root.position.set(ped.x, this.world.groundAt(ped.x, ped.z), ped.z); ped.p.root.rotation.y = ped.h;
  }

  update(dt, time, player, night) {
    for (const v of this.vehicles) {
      const d2 = (v.x - player.x) ** 2 + (v.z - player.z) ** 2;
      v.group.visible = d2 < 190 * 190;
      v.lights = night > 0.35;
      if (v.ai) this.drive(v, dt, time, player);
    }
    for (const ped of this.peds) this.updatePed(ped, dt, player);
  }
}
