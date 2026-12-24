// The story's speaking cast: a Person with a face that blinks, talks and reacts, plus costumes and gestures.
// These are clothed stand-ins. When characters/<id>.js exists (see characters/README.md), createCast uses that model instead.
import * as THREE from 'three';
import { Person } from './person.js';
import { RiggedPerson } from './rig.js';
import { damp, lerp, clamp, wrapAngle } from '../core/math.js';

const std = (color, roughness = 0.7, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...o });
const GOLD = std(0xd9a93a, 0.28, { metalness: 0.85 });

/** mood -> [brow raise, brow slant, smile, lids closed, mouth open]; the left brow gets the arch. */
const MOODS = {
  neutral: [0, 0, 0.15, 0.12, 0], amused: [0.9, 0.1, 0.8, 0.28, 0], unimpressed: [0.35, -0.7, -0.6, 0.42, 0],
  surprised: [1, 0.5, 0.1, -0.1, 0.45], warm: [0.35, 0.35, 1, 0.22, 0], serious: [0, -0.3, 0, 0.16, 0], sneeze: [0.2, 0.8, -0.3, 1, 0.8],
};
/** pose -> joint targets: right and left arm as [shoulder x, shoulder z, elbow x, elbow z], then torso lean and sway. */
const POSES = {
  rest: { r: [0, -0.1, -0.15, 0], l: [0, 0.1, -0.15, 0] },
  hip: { r: [0.35, -0.85, -0.25, 1.75], l: [-0.1, 0.14, -0.35, 0], sway: 0.09 },
  fold: { r: [-0.75, -0.12, -1.35, 1.0], l: [-0.65, 0.12, -1.5, -1.0], lean: -0.05 },
  point: { r: [-1.35, -0.55, -0.15, 0], l: [0.3, 0.8, -0.25, -1.7], sway: -0.05 },
  take: { r: [-0.7, 0.05, -0.95, 0.25], l: [-0.7, -0.05, -0.95, -0.25], lean: 0.06 },
  read: { r: [-0.55, 0.05, -1.25, 0.3], l: [-0.55, -0.05, -1.25, -0.3], lean: 0.05 },
  laugh: { r: [-0.9, -0.05, -1.95, 0.45], l: [0.3, 0.8, -0.25, -1.7], lean: -0.12, sway: 0.05 },
  sneeze: { r: [-1.0, 0.05, -2.0, 0.5], l: [-0.2, 0.2, -0.6, 0], lean: 0.5 },
  wave: { r: [-0.2, -2.3, -0.5, 0], l: [0, 0.12, -0.2, 0] },
};

export class CastMember extends Person {
  constructor(look) {
    super(look);
    this.mood = 'neutral'; this.pose = 'rest'; this.talking = false; this.look = { ...this.look, ...look };
    this.time = Math.random() * 9; this.blinkAt = 2; this.f = [0, 0, 0, 0, 0]; this.p = null; this.gaze = null; this.dance = 0;
    this.buildHead(look); if (look.sari) this.buildSari(look);
  }

  buildHead(L) {
    const female = !!(L.sari || L.glam);
    const neck = this.neck; for (const o of [...neck.children].slice(1)) neck.remove(o);      // keep the neck, replace the plain head
    const head = (this.headRoot = new THREE.Group()); head.position.set(0, 0.15, 0.01); neck.add(head);
    const skin = std(L.skin, 0.55), hair = std(L.hair ?? 0x14100e, 0.42), dark = std(0x1a100c, 0.5), white = std(0xf4efe8, 0.25), lip = std(L.lips ?? new THREE.Color(L.skin).multiplyScalar(0.72).getHex(), L.lips ? 0.3 : 0.6);
    const add = (g, m, x, y, z, parent = head) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); parent.add(o); return o; };
    // Skull: a sphere drawn in at the jaw and temples.
    const g = new THREE.SphereGeometry(0.115, 32, 24), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const d = clamp(-y / 0.115, 0, 1), f = female ? 0.42 : 0.28;
      x *= 0.88 * (1 - d * d * f); y *= 1.16; if (z > 0) z = z * (1 - d * 0.12) + d * 0.006; p.setXYZ(i, x, y, z * 0.98);
    }
    g.computeVertexNormals(); add(g, skin, 0, 0, 0).castShadow = true;
    add(new THREE.SphereGeometry(0.0135, 12, 10).scale(1, 0.85, 1), skin, 0, -0.026, 0.117);                                     // nose
    add(new THREE.CapsuleGeometry(0.0085, 0.034, 3, 8).rotateX(-0.28), skin, 0, 0.002, 0.109);
    this.eyes = []; this.lids = []; this.brows = [];
    for (const s of [1, -1]) {
      add(new THREE.SphereGeometry(0.021, 10, 8).scale(0.4, 1, 0.7), skin, s * 0.1, -0.008, -0.005);                            // ear
      const eye = new THREE.Group(); eye.position.set(s * 0.039, 0.016, 0.083); eye.scale.setScalar(female ? 1.5 : 1.25); head.add(eye);
      add(new THREE.SphereGeometry(0.0165, 16, 12).scale(1.25, 0.78, 0.8), white, 0, 0, 0, eye);
      const iris = new THREE.Group(); iris.scale.set(1.35, 1.35, 1); eye.add(iris); add(new THREE.SphereGeometry(0.0082, 12, 10).scale(1, 1, 0.4), std(L.eyes ?? 0x3a2012, 0.2), 0, 0, 0.0125, iris); add(new THREE.SphereGeometry(0.0042, 10, 8).scale(1, 1, 0.4), std(0x050404, 0.1), 0, 0, 0.0148, iris);
      const lid = add(new THREE.SphereGeometry(0.0178, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.25, 0.9, 0.86), female ? std(new THREE.Color(L.skin).multiplyScalar(0.72).getHex(), 0.5) : skin, 0, 0, 0, eye);
      if (female) { const k = add(new THREE.TorusGeometry(0.0195, 0.0019, 6, 20, Math.PI).scale(1.12, 0.62, 1), dark, 0, 0.001, 0.0105, eye); k.rotation.x = -0.25; const wing = add(new THREE.CapsuleGeometry(0.0016, 0.009, 2, 6), dark, s * 0.025, 0.004, 0.007, eye); wing.rotation.z = -s * 1.05; }
      const brow = add(new THREE.CapsuleGeometry(female ? 0.0028 : 0.0045, 0.029, 3, 8).rotateZ(Math.PI / 2), hair, s * 0.038, 0.05, 0.1);
      this.eyes.push(iris); this.lids.push(lid); this.brows.push({ o: brow, s });
    }
    this.mouth = new THREE.Group(); this.mouth.position.set(0, -0.062, 0.1); head.add(this.mouth);
    const w = female ? 1 : 0.95; this.inner = add(new THREE.SphereGeometry(0.0165, 12, 8).scale(w, 0.5, 0.35), std(0x3a0f10, 0.8), 0, 0, 0.0005, this.mouth);
    this.lips = [];
    for (const s of [1, -1]) {                                                                                               // each side of each lip, so corners can lift
      const u = add(new THREE.CapsuleGeometry(female ? 0.0042 : 0.0034, 0.017, 3, 8).rotateZ(Math.PI / 2), lip, s * 0.0085, 0.003, 0.004, this.mouth), l = add(new THREE.CapsuleGeometry(female ? 0.0056 : 0.004, 0.014, 3, 8).rotateZ(Math.PI / 2), lip, s * 0.0065, -0.005, 0.004, this.mouth);
      this.lips.push({ u, l, s });
    }
    // Hair: a cap tilted back off the forehead, then a style.
    const cap = add(new THREE.SphereGeometry(0.1235, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.53).scale(0.93, 1.13, 1.02), hair, 0, 0.007, -0.008); cap.rotation.x = -0.74; cap.castShadow = true;
    if (L.style === 'waves') {
      // Open wavy hair: soft locks from a side parting, over the shoulders and down the back.
      for (let i = 0; i < 17; i++) {
        const a = Math.PI * (0.02 + (i / 16) * 0.96), sx = Math.cos(a), sz = -Math.sin(a), side = Math.abs(sx) > 0.8, len = side ? 0.27 : 0.36, pts = [];
        for (let k = 0; k <= 7; k++) { const t = k / 7, wv = Math.sin(t * 9 + i * 1.7) * 0.011 * t, r = 0.1 + Math.sin(t * 2.6) * 0.035; pts.push(new THREE.Vector3(sx * r + wv + sx * 0.004, 0.075 - t * len, sz * (r * 0.95) - 0.008 + wv * 0.6 + (side ? t * 0.012 : 0))); }
        add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.024, 7), hair, 0, 0, 0).castShadow = true;
      }
      for (const s of [1, -1]) { const pts = [[0.022, 0.118, 0.062], [s * 0.062, 0.1, 0.088], [s * 0.095, 0.05, 0.068], [s * 0.108, -0.02, 0.035], [s * 0.112, -0.09, 0.02]].map((q) => new THREE.Vector3(...q)); add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, 0.0165, 7), hair, 0, 0, 0); }
    } else if (L.style === 'bun') add(new THREE.SphereGeometry(0.055, 14, 10), hair, 0, 0.0, -0.13);
    if (L.beard) { const b = add(new THREE.SphereGeometry(0.117, 24, 12, 0, Math.PI, Math.PI * 0.62, Math.PI * 0.38).scale(0.84, 1.14, 1), hair, 0, -0.002, 0.001); b.renderOrder = 1; }
    if (L.moustache) for (const s of [1, -1]) { const m = add(new THREE.CapsuleGeometry(0.0055, 0.02, 3, 8).rotateZ(Math.PI / 2 - s * 0.25), std(L.moustache, 0.6), s * 0.014, -0.047, 0.108); m.scale.z = 0.7; }
    if (L.cap) { add(new THREE.SphereGeometry(0.128, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.95, 0.95, 1.02), std(L.cap, 0.8), 0, 0.045, -0.004); add(new THREE.CylinderGeometry(0.09, 0.09, 0.008, 20, 1, false, -1.2, 2.4).scale(1, 1, 0.9), std(L.cap, 0.8), 0, 0.052, 0.085); }
    if (L.headphones) { const h = add(new THREE.TorusGeometry(0.128, 0.008, 8, 24, Math.PI), std(0x22262a, 0.4), 0, 0.02, 0); for (const s of [1, -1]) add(new THREE.CylinderGeometry(0.032, 0.032, 0.028, 16).rotateZ(Math.PI / 2), std(L.headphones, 0.4), s * 0.117, 0.0, 0); h.scale.y = 1.05; }
    if (L.glasses) for (const s of [1, -1]) add(new THREE.TorusGeometry(0.024, 0.0018, 6, 20), std(0x2a2a2a, 0.4), s * 0.037, 0.016, 0.113);
    if (female) {
      add(new THREE.SphereGeometry(0.0052, 10, 8).scale(1, 1, 0.4), std(0x7a0f2a, 0.5), 0, 0.062, 0.107);                       // bindi
      for (const s of [1, -1]) { add(new THREE.SphereGeometry(0.007, 10, 8), GOLD, s * 0.104, -0.03, 0.006); add(new THREE.ConeGeometry(0.0145, 0.022, 14, 1), GOLD, s * 0.105, -0.052, 0.006); add(new THREE.SphereGeometry(0.0042, 8, 6), GOLD, s * 0.105, -0.067, 0.006); }
    }
  }

  buildSari(L) {
    const keep = new Set([this.neck, this.armL.sh, this.armR.sh]); for (const o of [...this.torso.children]) if (!keep.has(o)) this.torso.remove(o);
    const silk = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, sheen: 0.35, sheenRoughness: 0.35, sheenColor: new THREE.Color(L.sari).lerp(new THREE.Color(0xffd0a0), 0.15), side: THREE.DoubleSide });
    const blouse = std(L.blouse, 0.5), base = new THREE.Color(L.sari), gold = new THREE.Color(0xc9952e), c = new THREE.Color();
    const body = (rows, colorAt, N = 48, ripple = 0) => {                                                                    // rings of [y, rx, rz, z offset]
      const pos = [], col = [], idx = [];
      rows.forEach(([y, rx, rz, oz = 0], j) => { for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI * 2, front = Math.max(0, Math.cos(a)) ** 6, r = 1 + ripple * (j / rows.length) * (Math.sin(a * 14) * 0.45 + front * Math.sin(a * 42) * 0.9); pos.push(Math.sin(a) * rx * r, y, Math.cos(a) * rz * r + oz); colorAt(j, rows.length, c); col.push(c.r, c.g, c.b); } });
      for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < N; i++) { const o = j * (N + 1) + i; idx.push(o, o + N + 1, o + 1, o + 1, o + N + 1, o + N + 2); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
    };
    const put = (g, m, parent) => { const o = new THREE.Mesh(g, m); o.castShadow = true; parent.add(o); return o; };
    // Blouse, high at the neck, then the sari wrapped from the waist to the floor.
    put(body([[0.12, 0.128, 0.098], [0.2, 0.134, 0.104, 0.004], [0.28, 0.15, 0.122, 0.014], [0.35, 0.158, 0.13, 0.018], [0.42, 0.162, 0.115, 0.01], [0.49, 0.162, 0.09], [0.545, 0.148, 0.068], [0.575, 0.1, 0.056], [0.6, 0.056, 0.05]], (j, n, q) => q.set(0xffffff)), Object.assign(blouse, { vertexColors: true, side: THREE.DoubleSide }), this.torso);
    put(body([[0.2, 0.139, 0.109, 0.004], [0.13, 0.136, 0.106], [0.06, 0.16, 0.122], [-0.02, 0.186, 0.145, -0.006], [-0.1, 0.194, 0.152, -0.008]], (j, n, q) => q.copy(base)), silk, this.torso);
    this.skirt = put(body([[-0.06, 0.193, 0.152, -0.007], [-0.2, 0.184, 0.148], [-0.36, 0.166, 0.142], [-0.52, 0.16, 0.146], [-0.68, 0.172, 0.164], [-0.8, 0.19, 0.186], [-0.845, 0.196, 0.193], [-0.85, 0.197, 0.194], [-0.905, 0.206, 0.203]], (j, n, q) => q.copy(j >= n - 2 ? gold : base), 96, 0.055), silk, this.hips);
    // Pallu: one pleated band from the right waist, across the chest, over the left shoulder and down the back.
    const path = [[-0.15, 0.1, 0.075], [-0.085, 0.2, 0.125], [0.0, 0.31, 0.16], [0.085, 0.43, 0.145], [0.14, 0.535, 0.085], [0.15, 0.585, 0.0], [0.145, 0.53, -0.09], [0.135, 0.36, -0.125], [0.125, 0.12, -0.15], [0.12, -0.12, -0.185], [0.12, -0.36, -0.2]].map((q) => new THREE.Vector3(...q));
    const curve = new THREE.CatmullRomCurve3(path), S = 60, Wd = 14, pos = [], col = [], idx = [], T = new THREE.Vector3(), O = new THREE.Vector3(), X = new THREE.Vector3(), mid = new THREE.Vector3();
    for (let i = 0; i <= S; i++) {
      const t = i / S, q = curve.getPoint(t); curve.getTangent(t, T); mid.set(0, q.y, 0); O.copy(q).sub(mid); if (t > 0.42 && t < 0.56) O.y += 0.12; O.normalize(); X.crossVectors(T, O).normalize();
      const w = lerp(0.115, 0.062, clamp(t / 0.42, 0, 1)) + clamp((t - 0.55) / 0.45, 0, 1) * 0.035;
      for (let k = 0; k <= Wd; k++) {
        const u = (k / Wd) * 2 - 1, fold = Math.sin(k * 2.1) * 0.0045, drop = -u * u * (t < 0.42 ? 0.022 : 0.006);
        pos.push(q.x + X.x * u * w + O.x * (fold + drop + 0.006), q.y + X.y * u * w + O.y * (fold + drop + 0.006), q.z + X.z * u * w + O.z * (fold + drop + 0.006));
        c.copy(Math.abs(u) > 0.84 || t > 0.94 ? gold : base); col.push(c.r, c.g, c.b);
      }
    }
    for (let i = 0; i < S; i++) for (let k = 0; k < Wd; k++) { const o = i * (Wd + 1) + k; idx.push(o, o + 1, o + Wd + 1, o + 1, o + Wd + 2, o + Wd + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); put(g, silk, this.torso);
    // Jewellery, and slimmer arms with elbow-length sleeves.
    const chain = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.0035, 8, 32), GOLD); chain.position.set(0, 0.572, 0.012); chain.rotation.x = Math.PI / 2 + 0.42; this.torso.add(chain);
    for (const a of [this.armL, this.armR]) {
      a.sh.position.x *= 0.77; a.el.children[1].scale.set(0.62, 0.95, 0.68); a.up.scale.set(0.86, 1, 0.86); a.el.children[0].scale.set(0.78, 1, 0.78);
      for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.TorusGeometry(0.037, 0.0032, 6, 20).rotateX(Math.PI / 2), GOLD); b.position.y = -0.2 - i * 0.011; a.el.add(b); }
    }
    for (const l of [this.legL, this.legR]) { l.hip.children[0].visible = false; l.knee.children[0].visible = false; }
  }

  /** Turns the head and eyes toward a world point, within reason. null looks ahead. */
  lookAt(x, z) { this.gaze = x === null || x === undefined ? null : [x, z]; }

  animate(dt, speed, state = 'ground') {
    const step = super.animate(dt, speed, state), t = (this.time += dt), e = damp(8, dt);
    // Face.
    const m = MOODS[this.mood] || MOODS.neutral; for (let i = 0; i < 5; i++) this.f[i] += (m[i] - this.f[i]) * e;
    if (t > this.blinkAt + 0.13) this.blinkAt = t + 1.6 + Math.random() * 3;
    const [raise, slant, smile, lids, open] = this.f, shut = t > this.blinkAt ? 1 : lids, talk = this.talking ? (0.5 + 0.5 * Math.sin(t * 17)) * (0.55 + 0.45 * Math.sin(t * 6.3)) * 0.6 : 0, gap = clamp(open + talk, 0, 1);
    for (const l of this.lids) l.rotation.x = lerp(-0.5, 0.95, shut);
    for (const b of this.brows) { b.o.position.y = 0.054 + raise * (b.s > 0 ? 0.0085 : 0.003); b.o.rotation.z = b.s * (-0.1 - slant * 0.34 + (b.s > 0 ? raise * 0.1 : 0)); }
    this.inner.scale.set(1 + smile * 0.12, 0.15 + gap * 1.3, 1);
    for (const l of this.lips) { l.u.position.y = 0.0035 + gap * 0.004; l.l.position.y = -0.0045 - gap * 0.0085; l.u.rotation.z = l.s * (0.1 + smile * 0.34); l.l.rotation.z = l.s * (0.12 + smile * 0.42); l.u.position.x = l.s * (0.0085 + smile * 0.0015); }
    // Head turn.
    let yaw = 0; if (this.gaze) yaw = clamp(wrapAngle(Math.atan2(this.gaze[0] - this.root.position.x, this.gaze[1] - this.root.position.z) - this.root.rotation.y), -1.1, 1.1);
    this.yaw = (this.yaw || 0) + (yaw - (this.yaw || 0)) * damp(5, dt);
    this.neck.rotation.y += this.yaw * 0.8; for (const i of this.eyes) i.rotation.y = this.yaw * 0.25;
    this.neck.rotation.z = this.talking ? Math.sin(t * 2.1) * 0.045 : 0; if (this.talking) this.neck.rotation.x += Math.sin(t * 3.7) * 0.03;
    if (state !== 'ground' || speed > 0.3) return step;
    // Body: ease toward the pose, with a little life on top.
    const P = POSES[this.pose] || POSES.rest, now = this.p || (this.p = { r: [...POSES.rest.r], l: [...POSES.rest.l], lean: 0, sway: 0 }), k = damp(6, dt);
    for (const s of ['r', 'l']) for (let i = 0; i < 4; i++) now[s][i] += (P[s][i] - now[s][i]) * k;
    now.lean += ((P.lean || 0) - now.lean) * k; now.sway += ((P.sway || 0) - now.sway) * k;
    const beat = this.dance ? Math.sin(t * 6.6 + this.dance) : 0, lively = this.talking ? 0.09 : 0.02;
    for (const [a, q, s] of [[this.armR, now.r, 1], [this.armL, now.l, -1]]) { a.sh.rotation.set(q[0] + Math.sin(t * 2.7 + s) * lively, 0, q[1]); a.el.rotation.set(q[2] + Math.sin(t * 3.4 + s * 2) * lively * 1.6, 0, q[3]); }
    this.torso.rotation.x += now.lean; this.hips.rotation.z = now.sway; this.torso.rotation.z = -now.sway * 1.3;
    if (this.dance) {
      const up = Math.sin(t * 1.1 + this.dance * 3) > 0; this.hips.position.y -= Math.abs(beat) * 0.05; this.hips.rotation.z = beat * 0.09; this.torso.rotation.z = -beat * 0.12; this.torso.rotation.y = Math.sin(t * 3.3 + this.dance) * 0.3;
      this.armR.sh.rotation.set(up ? -2.5 : -0.7, 0, -0.35 + beat * 0.2); this.armR.el.rotation.x = -0.7 - beat * 0.3; this.armL.sh.rotation.set(up ? -0.8 : -2.4, 0, 0.35 + beat * 0.2); this.armL.el.rotation.x = -0.8 + beat * 0.3;
      this.legL.knee.rotation.x = 0.15 + Math.max(0, beat) * 0.35; this.legL.hip.rotation.x = -this.legL.knee.rotation.x / 2; this.legR.knee.rotation.x = 0.15 + Math.max(0, -beat) * 0.35; this.legR.hip.rotation.x = -this.legR.knee.rotation.x / 2;
    } else { this.hips.rotation.y = 0; }
    return step;
  }
}

const LOOKS = {
  // Deep red satin sari with a gold border, plum blouse, open waves, kohl, jhumkas and bangles.
  manjari: { skin: 0xb27a55, hair: 0x17100d, sari: 0x780818, blouse: 0x4a1030, top: 0x4a1030, lips: 0xa3142a, legs: 0x9c0f22, shoes: 0xc9952e, style: 'waves', height: 0.98 },
  ravi: { skin: 0x9a6242, top: 0xf2b81c, legs: 0x2b3a55, shoes: 0xe8e2d4, headphones: 0xd9480f, height: 0.97 },
  shambhu: { skin: 0x7a4a30, hair: 0x8d8d8d, top: 0x4a5b78, legs: 0x2a3244, shoes: 0x15171a, cap: 0x2a3244, moustache: 0xb5b5b5, height: 0.98 },
  masterji: { skin: 0x8d5a3b, hair: 0xc9c9c9, top: 0xe9e2d0, kurta: true, legs: 0xe9e2d0, shoes: 0x5a3a22, glasses: true, moustache: 0xd8d8d8, height: 0.94 },
  chhaya: { skin: 0x7a4a30, hair: 0x1e1712, sari: 0x1f7a5a, blouse: 0xd9a514, top: 0xd9a514, legs: 0x1f7a5a, shoes: 0x5a3a22, style: 'bun', height: 0.93 },
  titu: { skin: 0xa56b46, top: 0x17181d, legs: 0x17181d, shoes: 0x0d0d0f, beard: true, height: 1.08 },
  guard: { skin: 0x8d5a3b, top: 0x17181d, legs: 0x17181d, shoes: 0x0d0d0f, moustache: 0x14100e, height: 1.05 },
  lovely: { skin: 0xb9805a, top: 0x7a2ba0, legs: 0xf2efe9, shoes: 0xf2efe9, hair: 0x14100e, moustache: 0x14100e, height: 0.98 },
  // Bottle-green velvet dress over opaque tights, camel sleeves for the coat she wears over it.
  wife: { skin: 0xb9805a, hair: 0x1a100c, glam: true, kurta: true, top: 0x0f4a34, sleeve: 0xb98a55, lips: 0xa8283c, legs: 0x15161b, shoes: 0x1a1210, style: 'waves', height: 0.95 },
  inspector: { skin: 0x8d5a3b, top: 0xa88a58, legs: 0x9c7f4e, kurta: false, shoes: 0x4a2a18, cap: 0x8a6d40, moustache: 0x14100e, height: 1.03 },
  moth: { skin: 0xa56b46, hair: 0xe6d9a8, top: 0x2a5a4a, legs: 0x1d2430, shoes: 0xe8e2d4, height: 1 },
};
/** A modelled cast member. It answers to the same names as a stand-in; mood and pose wait for clips that show them. */
class RiggedCast extends RiggedPerson {
  constructor(pack, look) { super(pack, look); this.mood = 'neutral'; this.pose = 'rest'; this.talking = false; }
  lookAt() {}
}
/** Eye level in metres, for framing a face. */
export const eyeLevel = (c) => (c.pack ? c.pack.height * 0.93 : 1.56) * c.look.height;
/** Puts something in a person's hand. side: 'L' or 'R'. x,y,z are for the stand-in's forearm; a model holds it at its hand bone. */
export function hold(person, side, thing, x, y, z) {
  if (person[`arm${side}`]) { thing.position.set(x, y, z); person[`arm${side}`].el.add(thing); return; }
  let bone = null; const want = side === 'L' ? /hand[._-]?l(eft)?$|left[._-]?hand$|lefthand$|^l[._-]?hand$/i : /hand[._-]?r(ight)?$|right[._-]?hand$|righthand$|^r[._-]?hand$/i;
  person.root.traverse((o) => { if (!bone && o.isBone && want.test(o.name)) bone = o; });
  thing.position.set(0, 0, 0); if (bone) { person.root.updateMatrixWorld(true); const s = bone.getWorldScale(new THREE.Vector3()).x || 1; thing.scale.setScalar(1 / s); bone.add(thing); } else { thing.position.set(side === 'L' ? 0.25 : -0.25, 0.95, 0.15); person.root.add(thing); }
}
export const CAST_IDS = Object.keys(LOOKS);
/** One of the named cast, or a dancer from a number. packs: loaded models by id. change: a different outfit for the stand-in. */
export function createCast(id, packs = {}, change = null) {
  if (packs[id]) return new RiggedCast(packs[id], {});
  if (typeof id === 'string') return new CastMember({ ...LOOKS[id], ...change });
  const tops = [0x1f4f8a, 0xc75b7a, 0xe9e2d0, 0x2a8a8a, 0xd9480f, 0x5b3a7a, 0xd9a514, 0x9c2f22], skins = [0x8d5a3b, 0xa56b46, 0xb9805a, 0x7a4a30], c = new CastMember({ skin: skins[id % 4], top: tops[id % 8], legs: [0x1d2430, 0x3b3f46, 0x2a2118][id % 3], shoes: 0xd8d2c6, style: id % 2 ? 'waves' : null, height: 0.92 + (id % 5) * 0.025 });
  c.dance = 1 + id * 1.37; return c;
}
