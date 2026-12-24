// A light jointed figure, animated in code. Used for the player and for everyone on the street.
import * as THREE from 'three';
import { damp, lerp, clamp } from '../core/math.js';

const geo = {}, mats = new Map();
const G = (k, f) => geo[k] || (geo[k] = f());
const mat = (c, rough = 0.85) => { const k = c + ':' + rough; if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: rough })); return mats.get(k); };
const limb = (r, len) => G(`l${r}_${len}`, () => new THREE.CapsuleGeometry(r, len - r * 2, 3, 8).translate(0, -len / 2, 0));

export const SKINS = [0x8d5a3b, 0xa56b46, 0x7a4a30, 0xb9805a, 0x6b3f2a, 0xc48f68];
export const CLOTHES = [0x9c2f22, 0x1f4f8a, 0xe9e2d0, 0x2f6b4a, 0xd9a514, 0x5b3a7a, 0x222831, 0xc75b7a, 0x2a8a8a, 0xb5651d, 0xf2efe9, 0x3b3f46];

export class Person {
  constructor(look = {}, shadows = true) {
    const L = (this.look = { skin: SKINS[0], hair: 0x14100e, top: CLOTHES[0], sleeve: null, legs: 0x1d2430, shoes: 0x2a2a2a, kurta: false, longHair: false, height: 1, ...look });
    const root = (this.root = new THREE.Group()); root.scale.setScalar(L.height);
    const part = (g, m, parent, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = shadows; parent.add(o); return o; };
    const pivot = (parent, x, y, z) => { const o = new THREE.Group(); o.position.set(x, y, z); parent.add(o); return o; };
    const skin = mat(L.skin, 0.7), top = mat(L.top), legs = mat(L.legs), sleeve = mat(L.sleeve ?? L.top);
    this.hips = pivot(root, 0, 0.93, 0);
    this.torso = pivot(this.hips, 0, 0, 0);
    part(G('torso', () => new THREE.CapsuleGeometry(0.155, 0.3, 3, 10).scale(1.12, 1, 0.78)), top, this.torso, 0, 0.32, 0);
    if (L.kurta) part(G('kurta', () => new THREE.CylinderGeometry(0.17, 0.215, 0.5, 10).scale(1.08, 1, 0.8)), top, this.torso, 0, -0.14, 0);
    else part(G('pelvis', () => new THREE.CapsuleGeometry(0.15, 0.06, 3, 8).scale(1.1, 1, 0.8)), legs, this.torso, 0, 0.02, 0);
    this.neck = pivot(this.torso, 0, 0.62, 0);
    part(G('neck', () => new THREE.CylinderGeometry(0.05, 0.055, 0.1, 8)), skin, this.neck, 0, 0, 0);
    this.head = part(G('head', () => new THREE.SphereGeometry(0.115, 14, 10).scale(0.92, 1.08, 1)), skin, this.neck, 0, 0.15, 0.01);
    part(G('hair', () => new THREE.SphereGeometry(0.122, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(0.95, 1.08, 1.04)), mat(L.hair, 0.6), this.neck, 0, 0.165, -0.008);
    if (L.longHair) part(G('plait', () => new THREE.CapsuleGeometry(0.075, 0.24, 3, 8).scale(1.2, 1, 0.6)), mat(L.hair, 0.6), this.neck, 0, 0.0, -0.085);
    part(G('nose', () => new THREE.ConeGeometry(0.016, 0.04, 5).rotateX(Math.PI / 2)), skin, this.neck, 0, 0.14, 0.122);
    const arm = (s) => {
      const sh = pivot(this.torso, s * 0.215, 0.535, 0), up = part(limb(0.052, 0.3), sleeve, sh), el = pivot(sh, 0, -0.28, 0);
      part(limb(0.043, 0.27), L.kurta ? sleeve : skin, el); part(G('hand', () => new THREE.SphereGeometry(0.047, 8, 6)), skin, el, 0, -0.28, 0);
      return { sh, el, up };
    };
    const leg = (s) => {
      const hip = pivot(this.hips, s * 0.095, 0, 0); part(limb(0.078, 0.46), legs, hip);
      const knee = pivot(hip, 0, -0.44, 0); part(limb(0.062, 0.45), legs, knee);
      part(G('foot', () => new THREE.BoxGeometry(0.095, 0.075, 0.25).translate(0, 0, 0.055)), mat(L.shoes), knee, 0, -0.455, 0);
      return { hip, knee };
    };
    this.armL = arm(1); this.armR = arm(-1); this.legL = leg(1); this.legR = leg(-1);
    this.phase = Math.random() * 6; this.blend = 0; this.air = 0; this.sit = 0; this.fall = 0; this.stepped = false;
  }

  /**
   * speed in m/s along the ground. state: 'ground' | 'air' | 'sit' | 'down'.
   * Returns true on the frames a foot lands, for footstep sounds.
   */
  animate(dt, speed, state = 'ground') {
    const run = clamp((speed - 2.2) / 3.2, 0, 1), moving = clamp(speed / 1.2, 0, 1);
    this.blend += (moving - this.blend) * damp(10, dt);
    this.air += ((state === 'air' ? 1 : 0) - this.air) * damp(12, dt);
    this.sit += ((state === 'sit' ? 1 : 0) - this.sit) * damp(9, dt);
    this.fall += ((state === 'down' ? 1 : 0) - this.fall) * damp(state === 'down' ? 9 : 3.5, dt);
    const stride = lerp(0.72, 1.25, run), before = Math.sin(this.phase);
    this.phase += (speed / stride) * Math.PI * dt * this.blend + dt * 0.9 * (1 - this.blend) * 0;
    const s = Math.sin(this.phase), c = Math.cos(this.phase), b = this.blend, t = performance.now() / 1000;
    const swing = lerp(0.5, 0.95, run) * b, breathe = Math.sin(t * 1.6 + this.look.height * 9) * 0.012;
    const pose = (legO, armO, sign) => {
      const ph = sign * s, lift = Math.max(0, sign * c);
      let hip = -ph * swing, knee = lift * lerp(0.9, 1.7, run) * b + 0.06;
      let sh = ph * swing * lerp(0.75, 1.05, run), el = -(0.14 + run * 1.2 * b + Math.max(0, ph) * 0.35 * b);
      hip = lerp(hip, -0.5 * sign * 0.4 - 0.35, this.air); knee = lerp(knee, 0.75, this.air); sh = lerp(sh, -0.5 + sign * 0.4, this.air); el = lerp(el, -0.5, this.air);
      hip = lerp(hip, -1.42, this.sit); knee = lerp(knee, 1.35, this.sit); sh = lerp(sh, -0.92, this.sit); el = lerp(el, -0.5, this.sit);
      legO.hip.rotation.x = hip; legO.knee.rotation.x = knee;
      armO.sh.rotation.x = sh; armO.sh.rotation.z = (armO === this.armL ? 1 : -1) * lerp(0.07, 0.16, this.sit); armO.el.rotation.x = el;
    };
    pose(this.legL, this.armR, 1); pose(this.legR, this.armL, -1);
    const bob = Math.abs(c) * lerp(0.025, 0.06, run) * b;
    this.hips.position.y = lerp(0.93 - 0.03 * b + bob, 0.56, this.sit) * (1 - this.fall * 0.86);
    this.hips.rotation.set(lerp(lerp(0.03 + run * 0.2 * b, -0.12, this.sit), -1.45, this.fall), s * 0.07 * b, 0);
    this.torso.rotation.y = -s * 0.13 * b; this.torso.rotation.x = breathe * 2;
    this.neck.rotation.y = s * 0.06 * b; this.neck.rotation.x = -run * 0.12 * b;
    const landed = b > 0.4 && state === 'ground' && Math.sign(before) !== Math.sign(s);
    return landed;
  }
}
