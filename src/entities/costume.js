// Party wear added on top of a cast member: Santa's suit, hats, horns, a crown, a shawl, a coat.
// Everything is attached to the head or torso and can be taken off again. A rigged model wears the suit on its bones.
import * as THREE from 'three';

const std = (color, roughness = 0.8, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...o });
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; return o; };
const group = (...kids) => { const g = new THREE.Group(); g.add(...kids); return g; };
const FUR = std(0xf6f3ec, 0.95), RED = std(0xb51224, 0.7), BLACK = std(0x15151a, 0.5), BRASS = std(0xd9a93a, 0.3, { metalness: 0.85 });

// A model made outside the game is found by its bone names. Everything is measured in the person's own frame and then
// handed to the bone, so it does not matter which way a model's bones point.
const BONES = { hips: /hips?$|pelvis$/i, spine: /spine1?$/i, chest: /chest$|spine2$/i, neck: /neck$/i, head: /(^|[._:-])head$/i, armL: /left(lower|fore)arm$/i, armR: /right(lower|fore)arm$/i, handL: /lefthand$/i, handR: /righthand$/i };
function skeleton(person) {
  const b = {}; person.root.updateMatrixWorld(true);
  person.root.traverse((o) => { if (o.isBone) for (const [k, re] of Object.entries(BONES)) if (!b[k] && re.test(o.name)) b[k] = o; });
  return { b, at: (k) => person.root.worldToLocal(b[k].getWorldPosition(new THREE.Vector3())) };
}
/** Puts a thing at a point of the person's frame and lets a bone carry it from then on. */
function pin(person, bone, thing, pos) { thing.position.copy(pos); person.root.add(thing); person.root.updateMatrixWorld(true); bone.attach(thing); return thing; }
/** Hats and beards go on a stand-in's head, or on the head bone of a model, whose head is a little larger. */
function wear(person, thing) {
  if (person.headRoot) { person.headRoot.add(thing); return thing; }
  const k = skeleton(person); if (!k.b.head) return thing; thing.scale.setScalar(1.22); return pin(person, k.b.head, thing, k.at('head').add(new THREE.Vector3(0, 0.012, -0.012)));
}

export function santaHat() {
  const cone = mesh(new THREE.ConeGeometry(0.118, 0.27, 20), RED, 0, 0.19, -0.025); cone.rotation.x = -0.28;
  return group(cone, mesh(new THREE.TorusGeometry(0.113, 0.025, 10, 28).rotateX(Math.PI / 2 - 0.22), FUR, 0, 0.074, -0.004), mesh(new THREE.SphereGeometry(0.036, 12, 10), FUR, 0, 0.325, -0.065));
}
export function santaBeard() {
  const g = new THREE.Group(), puff = new THREE.IcosahedronGeometry(0.034, 1);
  for (const [x, y, z, s] of [[0, -0.098, 0.1, 1.1], [0.036, -0.09, 0.088, 1], [-0.036, -0.09, 0.088, 1], [0.068, -0.066, 0.058, 0.95], [-0.068, -0.066, 0.058, 0.95], [0.09, -0.026, 0.02, 0.8], [-0.09, -0.026, 0.02, 0.8], [0.022, -0.135, 0.1, 1.05], [-0.024, -0.137, 0.1, 1.05], [0, -0.172, 0.094, 0.9], [0.05, -0.122, 0.082, 0.95], [-0.05, -0.122, 0.082, 0.95], [0, -0.2, 0.088, 0.6]]) { const p = mesh(puff, FUR, x, y, z); p.scale.setScalar(s); g.add(p); }
  for (const s of [1, -1]) { const m = mesh(new THREE.CapsuleGeometry(0.011, 0.034, 3, 8).rotateZ(Math.PI / 2 - s * 0.35), FUR, s * 0.026, -0.046, 0.113); g.add(m); }
  return g;
}
/** The whole suit. Returns { beard, foam, off() }; off() gives the person their own clothes back. */
export function santa(person) {
  const undo = [], on = (parent, ...things) => { for (const t of things) { parent.add(t); undo.push(() => t.removeFromParent()); } };
  const hat = wear(person, santaHat()), beard = wear(person, santaBeard()), foam = wear(person, group(...[[0.07, 0.02, 0.09, 0.6], [-0.05, 0.062, 0.1, 0.5], [0.02, -0.03, 0.13, 0.42], [-0.085, -0.01, 0.07, 0.6]].map(([x, y, z, s]) => { const p = mesh(new THREE.IcosahedronGeometry(0.034, 1), FUR, x, y, z); p.scale.setScalar(s); return p; })));
  foam.visible = false; for (const t of [hat, beard, foam]) undo.push(() => t.removeFromParent());
  if (person.torso) {
    const L = person.look, cloth = new Set([L.top, L.sleeve ?? L.top, L.legs]);
    const swap = (o, m) => { const was = o.material; o.material = m; undo.push(() => { o.material = was; }); };
    person.root.traverse((o) => { if (!o.isMesh || !o.material.color) return; for (let p = o; p; p = p.parent) if (p === person.neck) return; const c = o.material.color.getHex(); if (cloth.has(c)) swap(o, RED); else if (c === L.shoes) swap(o, BLACK); });
    for (const a of [person.armL, person.armR]) { swap(a.el.children[0], RED); on(a.el, mesh(new THREE.TorusGeometry(0.05, 0.02, 8, 18).rotateX(Math.PI / 2), FUR, 0, -0.225, 0)); }
    const belly = mesh(new THREE.SphereGeometry(0.2, 24, 18).scale(1.02, 1.05, 0.95), RED, 0, 0.17, 0.025), skirt = mesh(new THREE.CylinderGeometry(0.185, 0.235, 0.3, 24, 1, true).scale(1.05, 1, 0.88), std(0xb51224, 0.7, { side: THREE.DoubleSide }), 0, -0.1, 0.005);
    on(person.torso, belly, skirt, mesh(new THREE.TorusGeometry(0.236, 0.026, 8, 30).scale(1.05, 0.88, 1).rotateX(Math.PI / 2), FUR, 0, -0.25, 0.005),
      mesh(new THREE.CylinderGeometry(0.203, 0.203, 0.052, 28).scale(1.03, 1, 0.98), BLACK, 0, 0.075, 0.02), mesh(new THREE.BoxGeometry(0.085, 0.07, 0.02), BRASS, 0, 0.075, 0.218), mesh(new THREE.TorusGeometry(0.075, 0.03, 8, 20).rotateX(Math.PI / 2), FUR, 0, 0.57, 0.005));
    for (const y of [0.17, 0.27, 0.37]) on(person.torso, mesh(new THREE.SphereGeometry(0.017, 10, 8), FUR, 0, y, y > 0.3 ? 0.172 : 0.217));
  } else {
    // A model: its own clothes turn red where they are separate pieces, and the coat's bulk rides on its bones.
    const K = skeleton(person), V = (x, y, z) => new THREE.Vector3(x, y, z), put = (bone, thing, pos) => { if (K.b[bone]) { pin(person, K.b[bone], thing, pos); undo.push(() => thing.removeFromParent()); } };
    const dye = (o, to) => { const was = o.material, m = was.clone(); m.map = null; m.color.copy(to.color); m.roughness = to.roughness; o.material = m; undo.push(() => { o.material = was; m.dispose(); }); };
    person.root.traverse((o) => { if (!o.isSkinnedMesh) return; const n = `${o.name} ${o.material.name}`.toLowerCase(); if (/skin|hair|eye|lash|teeth|tongue|mouth|cornea/.test(n)) return; if (/boot|shoe|sole|sandal/.test(n)) dye(o, BLACK); else if (/button/.test(n)) dye(o, FUR); else if (/shirt|cuff|collar|sleeve|legging|pant|trouser|jean|kurta|jacket|top|cloth/.test(n)) dye(o, RED); });
    if (K.b.hips) {
      const H = K.at('hips'), side = std(0xb51224, 0.7, { side: THREE.DoubleSide });
      put('hips', mesh(new THREE.CylinderGeometry(0.2, 0.262, 0.34, 26, 1, true).scale(1, 1, 0.8), side), H.clone().add(V(0, -0.09, 0.025)));
      put('hips', mesh(new THREE.TorusGeometry(0.264, 0.028, 8, 30).rotateX(Math.PI / 2).scale(1, 1, 0.8), FUR), H.clone().add(V(0, -0.26, 0.025)));
      put('hips', group(mesh(new THREE.CylinderGeometry(0.212, 0.212, 0.056, 28).scale(1, 1, 0.8), BLACK), mesh(new THREE.BoxGeometry(0.085, 0.07, 0.02), BRASS, 0, 0, 0.172)), H.clone().add(V(0, 0.085, 0.03)));
    }
    if (K.b.spine) put('spine', group(mesh(new THREE.SphereGeometry(0.2, 24, 18).scale(0.9, 0.98, 0.76), RED), ...[0.02, 0.1].map((y) => mesh(new THREE.SphereGeometry(0.017, 10, 8), FUR, 0, y, y > 0.05 ? 0.142 : 0.152))), K.at('spine').add(V(0, 0.12, 0.085)));
    if (K.b.neck) put(K.b.chest ? 'chest' : 'neck', mesh(new THREE.TorusGeometry(0.082, 0.032, 8, 22).rotateX(Math.PI / 2).scale(1, 1, 0.9), FUR), K.at('neck').add(V(0, -0.035, -0.005)));
    for (const s of ['L', 'R']) if (K.b['arm' + s] && K.b['hand' + s]) { const a = K.at('arm' + s), h = K.at('hand' + s), d = h.clone().sub(a).normalize(), ring = mesh(new THREE.TorusGeometry(0.047, 0.021, 8, 18), FUR); ring.quaternion.setFromUnitVectors(V(0, 0, 1), d); put('arm' + s, ring, h.addScaledVector(d, -0.035)); }
  }
  return { beard, foam, off() { undo.forEach((f) => f()); } };
}

const EXTRAS = {
  hat: (p) => wear(p, santaHat()),
  crown: (p) => { const g = new THREE.Group(), gold = std(0xf0c23c, 0.6, { side: THREE.DoubleSide }); g.add(mesh(new THREE.CylinderGeometry(0.112, 0.106, 0.05, 20, 1, true), gold, 0, 0.1, -0.01)); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; g.add(mesh(new THREE.ConeGeometry(0.03, 0.06, 3), gold, Math.sin(a) * 0.106, 0.15, Math.cos(a) * 0.106 - 0.01)); } return wear(p, g); },
  horns: (p) => { const g = new THREE.Group(), wood = std(0x8a5a30, 0.7), rod = (x, y, z, r, len, tilt) => { const o = mesh(new THREE.CapsuleGeometry(r, len, 3, 8), wood, x, y, z); o.rotation.z = tilt; g.add(o); }; for (const s of [1, -1]) { rod(s * 0.085, 0.21, -0.01, 0.0125, 0.14, -s * 0.35); rod(s * 0.13, 0.23, -0.01, 0.01, 0.06, -s * 1.1); rod(s * 0.09, 0.28, -0.01, 0.01, 0.05, s * 0.45); } g.add(mesh(new THREE.SphereGeometry(0.021, 12, 10), new THREE.MeshBasicMaterial({ color: 0xff3524 }), 0, -0.024, 0.128)); return wear(p, g); },
  tinsel: (p) => { const g = new THREE.Group(), a = new THREE.MeshBasicMaterial({ color: 0xffe08a }), b = new THREE.MeshBasicMaterial({ color: 0xd8f0ff }), q = new THREE.OctahedronGeometry(0.0085); for (let i = 0; i < 26; i++) { const t = (i / 25) * Math.PI; g.add(mesh(q, i % 3 ? a : b, Math.cos(t) * 0.112, 0.04 + Math.sin(t) * 0.098, 0.005 + Math.sin(i * 2.3) * 0.012)); } return wear(p, g); },
  phones: (p) => { const h = mesh(new THREE.TorusGeometry(0.132, 0.009, 8, 24, Math.PI), std(0x22262a, 0.4), 0, 0.02, 0); return wear(p, group(h, ...[1, -1].map((s) => mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.03, 16).rotateZ(Math.PI / 2), std(0xd9480f, 0.4), s * 0.12, 0, 0)))); },
  bow: (p) => { const m = new THREE.MeshBasicMaterial({ color: 0xff3a55 }), g = group(...[1, -1].map((s) => mesh(new THREE.ConeGeometry(0.036, 0.06, 4).rotateZ(s * Math.PI / 2), m, s * 0.034, 0, 0)), mesh(new THREE.SphereGeometry(0.014, 8, 8), m)); g.position.set(0, 0.52, 0.125); g.flash = m; p.torso?.add(g); return g; },
  shawl: (p, c = {}) => { const g = new THREE.Group(), m = std(c.color ?? 0x9c1a2c, 0.9), drape = mesh(new THREE.TorusGeometry(0.17, 0.045, 10, 26, Math.PI * 1.25).rotateX(Math.PI / 2).rotateY(-Math.PI * 0.125), m, 0, 0.5, -0.02); g.add(drape); for (const s of [1, -1]) g.add(mesh(new THREE.CapsuleGeometry(0.042, 0.3, 4, 10).scale(1.2, 1, 0.6), m, s * 0.115, 0.33, 0.125)); if (c.spots) { const d = std(0x2a1608, 0.9), q = new THREE.SphereGeometry(0.014, 8, 6).scale(1, 1, 0.5); for (let i = 0; i < 18; i++) g.add(mesh(q, d, (i % 2 ? 1 : -1) * (0.09 + (i % 3) * 0.025), 0.17 + (i / 18) * 0.33, 0.153)); } p.torso?.add(g); return g; },
  coat: (p, c = {}) => { const m = std(c.color ?? 0xb98a55, 0.85, { side: THREE.DoubleSide }), open = 0.95, tube = (r0, r1, h, y) => mesh(new THREE.CylinderGeometry(r0, r1, h, 26, 1, true, open / 2, Math.PI * 2 - open).scale(1.12, 1, 0.92), m, 0, y, 0), g = group(tube(0.19, 0.2, 0.46, 0.3), tube(0.2, 0.262, 0.6, -0.23)); p.torso?.add(g); return g; },
};
/** things: { hat: true, shawl: { color }, … }. Returns what was put on, by name. */
export const dressUp = (person, things = {}) => Object.fromEntries(Object.entries(things).map(([k, v]) => [k, EXTRAS[k](person, v === true ? {} : v)]));
