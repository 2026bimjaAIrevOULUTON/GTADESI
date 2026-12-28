// Cars, autos and buses: light procedural models and one arcade driving model shared by the player and traffic.
import * as THREE from 'three';
import { clamp, damp, lerp, wrapAngle } from '../core/math.js';

// seat: [x, y, z] of the driver's hips. The car's right-hand side is -x, and cars here are right-hand drive.
export const TYPES = {
  hatch: { name: 'Hatchback', len: 3.75, wid: 1.66, h: 1.5, wb: 2.4, wr: 0.29, top: 40, acc: 7.5, mass: 950, seat: [-0.36, 0.62, -0.1],
    hull: [[-1.86, 0.3], [1.82, 0.3], [1.88, 0.52], [1.8, 0.78], [0.9, 0.9], [-1.78, 0.95], [-1.88, 0.6]], cabin: [[-1.72, 0.92], [0.78, 0.88], [0.18, 1.46], [-1.5, 1.48]] },
  sedan: { name: 'Sedan', len: 4.4, wid: 1.72, h: 1.45, wb: 2.6, wr: 0.3, top: 47, acc: 8.5, mass: 1150, seat: [-0.37, 0.6, -0.15],
    hull: [[-2.18, 0.3], [2.14, 0.3], [2.2, 0.5], [2.1, 0.76], [1.05, 0.88], [-1.3, 0.92], [-2.15, 0.86], [-2.2, 0.55]], cabin: [[-1.38, 0.9], [0.95, 0.86], [0.3, 1.42], [-0.85, 1.43]] },
  suv: { name: 'SUV', len: 4.45, wid: 1.84, h: 1.78, wb: 2.65, wr: 0.36, top: 44, acc: 8, mass: 1600, seat: [-0.4, 0.82, -0.1],
    hull: [[-2.2, 0.42], [2.16, 0.42], [2.22, 0.7], [2.14, 1.02], [1.15, 1.12], [-2.12, 1.14], [-2.22, 0.75]], cabin: [[-2.06, 1.12], [1.02, 1.1], [0.42, 1.74], [-1.9, 1.76]] },
  auto: { name: 'Auto', len: 2.7, wid: 1.34, h: 1.72, wb: 1.95, wr: 0.22, top: 20, acc: 4.5, mass: 420, seat: [0, 0.7, 0.2], three: true,
    hull: [[-1.3, 0.3], [0.85, 0.3], [1.32, 0.42], [1.25, 0.82], [0.9, 0.9], [-1.3, 0.9]], cabin: null },
  bus: { name: 'City bus', len: 10.4, wid: 2.5, h: 3.05, wb: 5.6, wr: 0.48, top: 26, acc: 3.6, mass: 9000, seat: [-0.7, 1.35, 3.9],
    hull: [[-5.2, 0.42], [5.14, 0.42], [5.2, 0.9], [5.2, 2.96], [5.0, 3.04], [-5.1, 3.04], [-5.2, 2.9]], cabin: null },
};

const cache = new Map();
const once = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
const M = {
  trim: () => once('trim', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.2 })),
  glass: () => once('glass', () => new THREE.MeshStandardMaterial({ color: 0x4c5864, roughness: 0.06, metalness: 1, envMapIntensity: 1.1 })),
  wheel: () => once('wheel', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.2 })),
  paint: (c) => once('p' + c, () => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.42, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 1.2 })),
  headOn: () => once('ho', () => new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5.4, 4), toneMapped: false })),
  headOff: () => once('hf', () => new THREE.MeshStandardMaterial({ color: 0xe8ecef, roughness: 0.15, metalness: 0.6 })),
  tail: () => once('t0', () => new THREE.MeshStandardMaterial({ color: 0x5a0a0a, roughness: 0.3 })),
  tailOn: () => once('t1', () => new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.06, 0.04), toneMapped: false })),
  brake: () => once('t2', () => new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 0.3, 0.2), toneMapped: false })),
  beam: (tex) => once('beam', () => new THREE.MeshBasicMaterial({ map: tex, color: 0xfff0d0, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })),
};

function paintColor(geo, c) { const col = new THREE.Color(c), n = geo.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.toArray(a, i * 3); geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo; }
function merge(list) {
  let n = 0; const parts = list.map((g) => { const k = g.index ? g.toNonIndexed() : g; n += k.attributes.position.count; return k; });
  const out = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3]]) {
    if (!parts.every((p) => p.attributes[name])) continue;
    const a = new Float32Array(n * size); let o = 0; for (const p of parts) { a.set(p.attributes[name].array, o); o += p.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(a, size));
  }
  return out;
}
/** Side profile (z along the car, y up) pushed across the width with rounded edges. */
function extrude(profile, width, bevel = 0.07) {
  const s = new THREE.Shape(); profile.forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y))); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, steps: 1, curveSegments: 1 });
  g.translate(0, 0, -(width - bevel * 2) / 2); g.rotateY(-Math.PI / 2); // shape x -> car z, extrusion -> car x
  return g;
}
// Car bodies are lofted: a row of cross-sections from nose to tail, skinned into one smooth shell.
// Each station: [z, width scale, floor y, waist y, top y, what the stretch behind it is: 'p' panel, 'win' side windows, 'screen' sloping glass].
const SHAPES = {
  hatch: [[1.875, 0.9, 0.36, 0.74, 0.78, 'p'], [1.79, 0.985, 0.29, 0.8, 0.84, 'p'], [1.2, 1, 0.27, 0.87, 0.91, 'p'], [0.82, 1, 0.27, 0.93, 0.97, 'screen'], [0.12, 1, 0.27, 0.95, 1.47, 'win'], [-0.48, 1, 0.27, 0.96, 1.5, 'p'], [-0.58, 1, 0.27, 0.96, 1.5, 'win'], [-1.3, 1, 0.27, 0.98, 1.47, 'screen'], [-1.76, 0.97, 0.3, 1.0, 1.06, 'p'], [-1.875, 0.88, 0.4, 0.86, 0.9, 'p']],
  sedan: [[2.2, 0.9, 0.36, 0.7, 0.74, 'p'], [2.11, 0.985, 0.29, 0.77, 0.81, 'p'], [1.4, 1, 0.27, 0.84, 0.88, 'p'], [0.98, 1, 0.27, 0.9, 0.94, 'screen'], [0.26, 1, 0.27, 0.92, 1.42, 'win'], [-0.3, 1, 0.27, 0.93, 1.45, 'p'], [-0.4, 1, 0.27, 0.93, 1.45, 'win'], [-0.98, 1, 0.27, 0.94, 1.42, 'screen'], [-1.56, 1, 0.27, 0.95, 0.99, 'p'], [-2.08, 0.97, 0.3, 0.93, 0.97, 'p'], [-2.2, 0.88, 0.4, 0.8, 0.84, 'p']],
  suv: [[2.225, 0.92, 0.46, 0.96, 1.0, 'p'], [2.13, 0.99, 0.39, 1.03, 1.07, 'p'], [1.5, 1, 0.38, 1.08, 1.12, 'p'], [1.08, 1, 0.38, 1.13, 1.17, 'screen'], [0.5, 1, 0.38, 1.15, 1.74, 'win'], [-0.3, 1, 0.38, 1.16, 1.78, 'p'], [-0.4, 1, 0.38, 1.16, 1.78, 'win'], [-1.15, 1, 0.38, 1.16, 1.78, 'p'], [-1.25, 1, 0.38, 1.16, 1.78, 'win'], [-1.9, 1, 0.38, 1.17, 1.76, 'screen'], [-2.13, 0.98, 0.4, 1.18, 1.26, 'p'], [-2.225, 0.9, 0.5, 1.02, 1.06, 'p']],
};
function loft(type, hw) {
  const st = SHAPES[type], R = 14, pos = [], paint = [], glass = [];
  for (const [z, ws, y0, yb, yr] of st) {
    const w = hw * ws, cabin = yr - yb > 0.2, wt = w * (cabin ? 0.78 : 0.86);
    const half = [[0, y0], [w * 0.88, y0], [w, y0 + 0.13], [w * 1.0, yb - 0.2], [w * 0.955, yb], [wt, yr - (cabin ? 0.07 : 0.015)], [wt * 0.8, yr], [0, yr + (cabin ? 0.02 : 0.012)]];
    for (const [x, y] of half) pos.push(x, y, z);                                   // 0..7: right side, floor centre up to roof centre
    for (let k = 6; k >= 1; k--) pos.push(-half[k][0], half[k][1], z);             // 8..13: back down the left side
  }
  for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < R; j++) {
    const a = i * R + j, b = i * R + (j + 1) % R, c = (i + 1) * R + (j + 1) % R, d = (i + 1) * R + j, kind = st[i][5];
    const side = j === 4 || j === 9, top = j === 5 || j === 6 || j === 7 || j === 8;
    ((kind === 'win' && side) || (kind === 'screen' && top) ? glass : paint).push(a, d, c, a, c, b);
  }
  for (const [i, flip] of [[0, false], [st.length - 1, true]]) for (let j = 1; j < R - 1; j++) { const o = i * R; flip ? paint.push(o, o + j + 1, o + j) : paint.push(o, o + j, o + j + 1); }
  const make = (index) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals(); return g.toNonIndexed(); };
  return { body: make(paint), glass: make(glass), stations: st };
}
const box = (sx, sy, sz, x, y, z, c) => paintColor(new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z), c);

function geometry(type) {
  return once('g' + type, () => {
    const T = TYPES[type], hw = T.wid / 2, hl = T.len / 2, DARK = 0x16181b, CHROME = 0xb9c0c6;
    let body, glass = [], trim = [];
    const wheels = T.three ? [[0, hl - 0.42, 1], [-hw + 0.14, -hl + 0.5, 0], [hw - 0.14, -hl + 0.5, 0]]
      : [[-hw + 0.17, T.wb / 2, 1], [hw - 0.17, T.wb / 2, 1], [-hw + 0.17, -T.wb / 2, 0], [hw - 0.17, -T.wb / 2, 0]];
    if (type === 'auto') {
      body = extrude(T.hull, T.wid, 0.1);
      const top = extrude([[-1.3, 1.5], [0.62, 1.5], [0.98, 1.38], [1.0, 1.3], [-1.3, 1.34]], T.wid, 0.05);
      trim.push(paintColor(top, 0xd8b21c), box(0.05, 0.62, 0.05, -hw + 0.06, 1.1, 0.72, DARK), box(0.05, 0.62, 0.05, hw - 0.06, 1.1, 0.72, DARK), box(T.wid - 0.08, 0.5, 0.06, 0, 1.12, -1.26, DARK), box(T.wid - 0.2, 0.34, 0.5, 0, 0.72, -0.55, 0x30261f), box(0.5, 0.3, 0.4, 0, 0.72, 0.2, 0x30261f), box(0.5, 0.05, 0.05, 0, 1.05, 0.72, DARK));
      glass.push(new THREE.PlaneGeometry(T.wid - 0.2, 0.46).rotateX(-0.42).translate(0, 1.13, 0.9));
    } else if (type === 'bus') {
      body = extrude(T.hull, T.wid, 0.1);
      glass.push(new THREE.BoxGeometry(T.wid + 0.02, 0.95, T.len - 1.5).translate(0, 2.1, -0.3), new THREE.BoxGeometry(T.wid - 0.3, 1.25, 0.06).translate(0, 1.95, hl - 0.01));
      trim.push(box(T.wid + 0.03, 0.3, T.len + 0.02, 0, 1.25, 0, 0xe9e7e1), box(T.wid - 0.4, 0.3, 0.05, 0, 2.82, hl + 0.01, 0x111111), box(T.wid + 0.04, 0.22, T.len - 0.2, 0, 0.5, 0, DARK));
    } else {
      const L = loft(type, hw), st = L.stations, waist = st[Math.floor(st.length / 2)][3], floor = st[2][2], roofY = st[Math.floor(st.length / 2)][4];
      body = L.body; glass.push(L.glass);
      trim.push(box(0.01, 0.01, 0.01, 0, floor, 0, 0xffffff));                    // placeholder so the roof slot below stays in step
      // Bumpers, grille, number plates, sills.
      trim.push(box(T.wid * 0.9, 0.17, 0.12, 0, floor + 0.15, hl - 0.045, DARK), box(T.wid * 0.9, 0.17, 0.12, 0, floor + 0.15, -hl + 0.045, DARK), box(T.wid * 0.42, 0.12, 0.05, 0, st[0][3] - 0.12, hl - 0.012, 0x0c0d0f), box(T.wid * 0.44, 0.018, 0.055, 0, st[0][3] - 0.05, hl - 0.012, CHROME));
      trim.push(box(0.46, 0.11, 0.03, 0, floor + 0.2, hl + 0.02, 0xe8e2c0), box(0.46, 0.11, 0.03, 0, st[st.length - 2][3] - 0.3, -hl + 0.035, 0xe8e2c0));
      for (const sd of [-1, 1]) {
        trim.push(box(0.05, 0.09, T.wb - T.wr * 2 - 0.3, sd * (hw - 0.03), floor + 0.05, 0, DARK));                         // sill
        trim.push(box(0.2, 0.12, 0.09, sd * (hw + 0.07), waist + 0.07, st[4][0] + 0.32, 0x101113), box(0.06, 0.04, 0.06, sd * (hw - 0.03), waist + 0.04, st[4][0] + 0.32, DARK)); // mirror
        for (const dz of [st[4][0] + 0.42, st[5][0] - 0.05, st[5][0] - 0.95]) trim.push(box(0.012, waist - floor - 0.16, 0.014, sd * (hw + 0.002), (waist + floor) / 2 + 0.03, dz, 0x08090a)); // door seams
        for (const dz of [st[5][0] + 0.12, st[5][0] - 0.8]) trim.push(box(0.03, 0.03, 0.14, sd * (hw - 0.005), waist - 0.12, dz, CHROME));  // handles
      }
      if (type === 'suv') trim.push(box(0.05, 0.05, 1.9, -hw * 0.6, roofY + 0.05, -0.7, CHROME), box(0.05, 0.05, 1.9, hw * 0.6, roofY + 0.05, -0.7, CHROME), box(T.wid * 0.9, 0.1, 0.06, 0, floor + 0.02, hl - 0.02, CHROME));
    }
    for (const [x, z] of wheels) if (!T.three || x) { const side = Math.sign(x); const arch = new THREE.CircleGeometry(T.wr + 0.09, 14, 0, Math.PI).rotateY(side * Math.PI / 2).translate(side * (hw + 0.006), T.wr + 0.02, z); trim.push(paintColor(arch, 0x0d0e10)); }
    const roof = type === 'auto' || type === 'bus' ? null : trim.shift();
    const lofted = !!SHAPES[type], hy = type === 'bus' ? 0.72 : lofted ? SHAPES[type][0][3] - 0.1 : 0.7, lw = type === 'auto' ? 0.16 : 0.36;
    const lampX = type === 'auto' ? [0] : [-hw + 0.3, hw - 0.3];
    const head = merge(lampX.map((x) => new THREE.BoxGeometry(lofted ? 0.3 : lw, lofted ? 0.11 : 0.13, lofted ? 0.1 : 0.06).translate(x * (lofted ? 1.04 : 1), hy, hl + (type === 'auto' ? 0.02 : lofted ? -0.04 : 0))));
    const tail = merge([-hw + 0.26, hw - 0.26].map((x) => new THREE.BoxGeometry(lofted ? 0.34 : 0.3, 0.14, lofted ? 0.14 : 0.06).translate(x, lofted ? SHAPES[type][SHAPES[type].length - 2][3] - 0.1 : hy + 0.12, -hl + (lofted ? 0.085 : -0.005))));
    const bodyParts = [paintColor(body, 0xffffff)]; if (roof) bodyParts.push(roof);
    const wheel = merge([paintColor(new THREE.CylinderGeometry(T.wr, T.wr, 0.2, 16).rotateZ(Math.PI / 2), 0x121315), paintColor(new THREE.CylinderGeometry(T.wr * 0.58, T.wr * 0.58, 0.215, 10).rotateZ(Math.PI / 2), 0x8d9499), paintColor(new THREE.BoxGeometry(0.22, T.wr * 1.1, 0.05), 0x2a2d30)]);
    return { body: merge(bodyParts), trim: merge(trim), glass: merge(glass.map((g) => { g.deleteAttribute('uv'); return g; })), head, tail, wheel, wheels, hy, lampX };
  });
}

export class Vehicle {
  constructor(type, paint, tex) {
    const T = (this.T = TYPES[type]), G = geometry(type);
    this.type = type; this.x = 0; this.z = 0; this.y = 0; this.h = 0; this.vx = 0; this.vz = 0; this.yaw = 0;
    this.throttle = 0; this.brake = 0; this.steer = 0; this.handbrake = false; this.steerVis = 0;
    this.asleep = true; this.driver = null; this.ai = null; this.slip = 0; this.impact = 0; this.roll = 0; this.pitch = 0; this.spin = 0; this.lights = false; this.braking = false;
    this.radius = T.wid / 2 + 0.12; this.probes = T.len > 6 ? [-3.8, -1.3, 1.3, 3.8] : [-(T.len / 2 - T.wid / 2), 0, T.len / 2 - T.wid / 2];
    const g = (this.group = new THREE.Group());
    const shell = (this.shell = new THREE.Group()); g.add(shell);
    const add = (geo, mat, cast = false) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = false; shell.add(m); return m; };
    add(G.body, M.paint(paint), true); add(G.trim, M.trim()); this.glass = add(G.glass, M.glass());
    this.head = add(G.head, M.headOff()); this.tail = add(G.tail, M.tail());
    this.wheels = G.wheels.map(([x, z, front]) => { const w = new THREE.Mesh(G.wheel, M.wheel()); w.position.set(x, T.wr, z); w.castShadow = true; w.userData.front = front; g.add(w); return w; });
    const blob = new THREE.Mesh(once('blobGeo', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), once('blobMat', () => new THREE.MeshBasicMaterial({ map: tex.glow, color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false })));
    blob.scale.set(T.wid * 1.7, 1, T.len * 1.35); blob.position.y = 0.035; blob.renderOrder = 1; g.add(blob);
    this.beam = new THREE.Mesh(once('beamGeo', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5)), M.beam(tex.beam));
    this.beam.scale.set(T.wid * 2.6, 1, 13); this.beam.position.set(0, 0.06, T.len / 2 - 0.2); this.beam.visible = false; this.beam.renderOrder = 3; g.add(this.beam);
  }
  place(x, z, h) { this.x = x; this.z = z; this.h = h; this.vx = this.vz = 0; this.sync(0); return this; }
  get speed() { return Math.hypot(this.vx, this.vz); }
  get forward() { return this.vx * Math.sin(this.h) + this.vz * Math.cos(this.h); }

  /** One physics step. world supplies ground height and solid obstacles. */
  step(dt, world) {
    if (this.asleep) return;
    const T = this.T, sn = Math.sin(this.h), cs = Math.cos(this.h);
    let vf = this.vx * sn + this.vz * cs, vl = this.vx * cs - this.vz * sn;
    // Engine, brakes and reverse.
    if (this.throttle > 0) vf += this.throttle * T.acc * (vf < 0 ? 1.6 : Math.max(0, 1 - (vf / T.top) ** 2)) * dt;
    if (this.brake > 0) {
      if (vf > 0.6) vf = Math.max(0, vf - this.brake * 19 * dt);
      else vf -= this.brake * T.acc * 0.7 * Math.max(0, 1 + vf / (T.top * 0.3)) * dt;
    }
    this.braking = this.brake > 0.1 && vf > 0.6 || this.handbrake;
    vf -= vf * (0.04 + 0.012 * Math.abs(vf) * 0.08) * dt * 3;
    if (this.throttle === 0 && this.brake === 0) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 0.7 * dt);
    if (this.handbrake) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 9 * dt);
    // Steering eases off with speed, so the car stays steady on a straight.
    const speed = Math.abs(vf), lock = lerp(0.62, 0.11, clamp(speed / 34, 0, 1));
    this.steerVis += (this.steer - this.steerVis) * damp(this.driver ? 9 : 14, dt);
    let yawRate = -(vf / T.wb) * Math.tan(this.steerVis * lock);
    if (this.handbrake && speed > 4) yawRate *= 1.55;
    this.yaw += (0 - this.yaw) * damp(4, dt);
    this.h = wrapAngle(this.h + (yawRate + this.yaw) * dt);
    // Tyres bite sideways; the handbrake or a hard corner lets the tail go.
    const grip = this.handbrake ? 1.4 : clamp(10 - Math.abs(vl) * 0.55, 3.2, 10);
    this.slip = clamp((Math.abs(vl) - 1.3) / 5, 0, 1) * (speed > 3 ? 1 : 0) + (this.handbrake && speed > 5 ? 0.5 : 0);
    vl -= vl * clamp(grip * dt, 0, 1);
    const s2 = Math.sin(this.h), c2 = Math.cos(this.h);
    // Velocity keeps its world direction for the sideways part: that is what makes a slide.
    const carry = clamp(1 - grip * 0.11, 0, 0.6);
    const nvx = vf * s2 + vl * c2, nvz = vf * c2 - vl * s2, ovx = vf * sn + vl * cs, ovz = vf * cs - vl * sn;
    this.vx = lerp(nvx, ovx, carry); this.vz = lerp(nvz, ovz, carry);
    this.x += this.vx * dt; this.z += this.vz * dt;

    // Solid world.
    for (const off of this.probes) {
      const px = this.x + s2 * off, pz = this.z + c2 * off;
      for (const c of world.collide(px, pz, this.radius, 1.4)) this.bounce(c.nx, c.nz, c.depth, off, 0.25, 1);
    }
    this.accel = (vf - (this.lastVf || 0)) / dt; this.lastVf = vf;
    if (!this.driver && !this.ai && this.speed < 0.05 && Math.abs(this.yaw) < 0.02) { this.asleep = true; this.vx = this.vz = 0; }
    this.sync(dt, world);
  }
  /** Resolve one contact: move out, kill the velocity into it, add some spin. share is how much of the push this car takes. */
  bounce(nx, nz, depth, off, rest, share) {
    this.x += nx * depth * share; this.z += nz * depth * share;
    const vn = this.vx * nx + this.vz * nz;
    if (vn < 0) {
      this.vx -= nx * vn * (1 + rest); this.vz -= nz * vn * (1 + rest);
      this.vx *= 0.985; this.vz *= 0.985;
      const lat = nx * Math.cos(this.h) - nz * Math.sin(this.h);
      this.yaw += clamp(lat * off * -vn * 0.09, -2.5, 2.5) * (off >= 0 ? 1 : 1);
      this.impact = Math.max(this.impact, -vn);
    }
  }
  sync(dt, world) {
    const T = this.T, g = this.group;
    if (world) { const gy = Math.max(world.groundAt(this.x + Math.sin(this.h) * T.wb / 2, this.z + Math.cos(this.h) * T.wb / 2), world.groundAt(this.x - Math.sin(this.h) * T.wb / 2, this.z - Math.cos(this.h) * T.wb / 2)); this.y += (gy - this.y) * damp(14, dt); }
    g.position.set(this.x, this.y, this.z); g.rotation.y = this.h;
    if (dt > 0) {
      const vf = this.forward, lat = this.vx * Math.cos(this.h) - this.vz * Math.sin(this.h);
      this.roll += (clamp(-this.steerVis * vf * 0.006 + lat * 0.012, -0.09, 0.09) - this.roll) * damp(7, dt);
      this.pitch += (clamp(-(this.accel || 0) * 0.0045, -0.05, 0.05) - this.pitch) * damp(6, dt);
      this.shell.rotation.set(this.pitch, 0, this.roll);
      this.spin += (vf / T.wr) * dt;
      for (const w of this.wheels) { w.rotation.set(this.handbrake && !w.userData.front ? w.rotation.x : this.spin, w.userData.front ? -this.steerVis * 0.5 : 0, 0, 'YXZ'); }
    }
    const lit = this.lights && (this.driver || this.ai);
    this.head.material = lit ? M.headOn() : M.headOff(); this.beam.visible = !!lit;
    this.tail.material = this.braking && (this.driver || this.ai) ? M.brake() : lit ? M.tailOn() : M.tail();
  }
}

/** Cars shove each other apart; the heavier one moves less. */
export function collideVehicles(list) {
  for (let i = 0; i < list.length; i++) {
    const a = list[i]; if (!a.group.visible) continue;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j]; if (a.asleep && b.asleep) continue;
      const dx = b.x - a.x, dz = b.z - a.z, reach = (a.T.len + b.T.len) / 2 + 0.4;
      if (dx * dx + dz * dz > reach * reach) continue;
      for (const oa of a.probes) for (const ob of b.probes) {
        const ax = a.x + Math.sin(a.h) * oa, az = a.z + Math.cos(a.h) * oa, bx = b.x + Math.sin(b.h) * ob, bz = b.z + Math.cos(b.h) * ob;
        const ex = bx - ax, ez = bz - az, d = Math.hypot(ex, ez), min = a.radius + b.radius;
        if (d >= min || d < 1e-4) continue;
        const nx = ex / d, nz = ez / d, rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz, ma = a.T.mass, mb = b.T.mass, sa = mb / (ma + mb), sb = ma / (ma + mb);
        a.asleep = b.asleep = false;
        a.x -= nx * (min - d) * sa; a.z -= nz * (min - d) * sa; b.x += nx * (min - d) * sb; b.z += nz * (min - d) * sb;
        if (rel < 0) {
          const j2 = -(1.3) * rel;
          a.vx -= nx * j2 * sa; a.vz -= nz * j2 * sa; b.vx += nx * j2 * sb; b.vz += nz * j2 * sb;
          const la = -nx * Math.cos(a.h) + nz * Math.sin(a.h), lb = nx * Math.cos(b.h) - nz * Math.sin(b.h);
          a.yaw += clamp(la * oa * -rel * 0.07 * sa, -2, 2); b.yaw += clamp(lb * ob * -rel * 0.07 * sb, -2, 2);
          a.impact = Math.max(a.impact, -rel * sa); b.impact = Math.max(b.impact, -rel * sb);
        }
      }
    }
  }
}
