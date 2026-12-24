// Street life that stands still: rows of motorbikes, fruit carts under umbrellas, blue tarpaulins over shop fronts, crates.
// Each kind is one small merged model drawn many times. Purely for looks: nothing here blocks the way.
import * as THREE from 'three';
import { MeshBuilder } from './meshbuilder.js';
import { instanceProp } from './props.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
const at = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(sx, sy, sz)).clone();
const hash = (a, b, c = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };
const BOX = new THREE.BoxGeometry(1, 1, 1), WHEEL = new THREE.CylinderGeometry(0.3, 0.3, 0.1, 12).rotateZ(Math.PI / 2), BALL = new THREE.IcosahedronGeometry(1, 0);
const WHITE = 0xffffff, TYRE = 0x18191b, METAL = 0x70767c;

// Models face +z, stand on y = 0. White parts take the instance colour; the rest keep their own.
const TORUS = new THREE.TorusGeometry(0.25, 0.05, 6, 14).rotateY(Math.PI / 2), DISC = new THREE.CylinderGeometry(0.2, 0.2, 0.02, 10).rotateZ(Math.PI / 2);
const TUBE = new THREE.CylinderGeometry(1, 1, 1, 6), BLOB = new THREE.SphereGeometry(1, 9, 6);
/** A round tube from a to b, radius r. */
function tube(b, a0, a1, r, color) {
  const A = new THREE.Vector3(...a0), B = new THREE.Vector3(...a1), d = B.clone().sub(A), len = d.length();
  b.add(TUBE, new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(r, len, r)), color);
}
function wheel(b, z, R = 0.3) { const k = R / 0.305; b.add(TORUS, at(0, R, z, 0, 0, 0, k), TYRE); b.add(DISC, at(0, R, z, 0, 0, 0, 3, k * 0.3, k * 0.3), METAL); b.add(DISC, at(0, R, z, 0, 0, 0, 0.8, k * 1.0, k * 1.0), 0x9aa0a6); }
function motorbike() {
  const b = new MeshBuilder();
  wheel(b, -0.64); wheel(b, 0.68);
  b.add(BLOB, at(0, 0.8, 0.14, 0.12, 0, 0, 0.15, 0.13, 0.3), WHITE);               // tank
  b.add(BLOB, at(0, 0.5, 0.02, 0, 0, 0, 0.13, 0.17, 0.2), 0x33363a);               // engine
  b.add(BOX, at(0, 0.44, 0.02, 0, 0, 0, 0.3, 0.06, 0.16), 0x55595e);               // crankcase fins
  b.add(BLOB, at(0, 0.8, -0.36, -0.04, 0, 0, 0.14, 0.06, 0.34), 0x131313);         // seat
  b.add(BLOB, at(0, 0.7, -0.74, -0.3, 0, 0, 0.1, 0.05, 0.2), WHITE);               // tail piece
  b.add(BOX, at(0, 0.66, -0.9, 0, 0, 0, 0.1, 0.05, 0.03), 0x8a1010);               // tail lamp
  for (const sx of [-0.07, 0.07]) { tube(b, [sx, 0.3, 0.68], [sx, 0.98, 0.34], 0.022, METAL); tube(b, [sx, 0.34, -0.64], [sx, 0.66, -0.3], 0.018, 0x1b1b1d); }   // fork, rear shocks
  tube(b, [0, 0.9, 0.3], [0, 0.62, -0.2], 0.03, 0x1b1b1d); tube(b, [0, 0.62, -0.2], [0, 0.34, -0.5], 0.025, 0x1b1b1d);     // frame
  tube(b, [-0.33, 1.02, 0.3], [0.33, 1.02, 0.3], 0.016, 0x1c1c1c);                 // handlebar
  for (const sx of [-0.31, 0.31]) tube(b, [sx, 1.02, 0.3], [sx * 0.8, 1.02, 0.3], 0.024, 0x0c0c0c);
  b.add(BLOB, at(0, 0.92, 0.46, 0, 0, 0, 0.09, 0.09, 0.07), 0xe8e4d8);             // headlamp
  b.add(BLOB, at(0, 0.6, 0.68, 0, 0, 0, 0.065, 0.03, 0.3), WHITE);                 // front mudguard
  tube(b, [0.13, 0.36, 0.1], [0.15, 0.32, -0.82], 0.04, METAL);                    // exhaust
  tube(b, [-0.1, 0.3, -0.1], [-0.3, 0.02, -0.05], 0.012, 0x222222);                // side stand
  return b.build();
}
function scooter() {
  const b = new MeshBuilder();
  wheel(b, -0.56, 0.22); wheel(b, 0.62, 0.22);
  b.add(BOX, at(0, 0.3, 0.05, 0, 0, 0, 0.32, 0.06, 0.56), 0x2a2c2e);               // footboard
  b.add(BLOB, at(0, 0.5, -0.46, 0, 0, 0, 0.2, 0.25, 0.42), WHITE);                 // body under the seat
  b.add(BLOB, at(0, 0.76, -0.42, 0, 0, 0, 0.15, 0.06, 0.34), 0x15130f);            // seat
  b.add(BLOB, at(0, 0.62, 0.42, -0.25, 0, 0, 0.19, 0.4, 0.07), WHITE);             // front apron
  b.add(BLOB, at(0, 1.0, 0.36, 0, 0, 0, 0.17, 0.07, 0.09), WHITE);                 // handlebar cowl
  tube(b, [-0.3, 1.0, 0.33], [0.3, 1.0, 0.33], 0.018, 0x111111);
  tube(b, [0, 0.24, 0.62], [0, 0.98, 0.36], 0.025, 0x1b1b1d);                      // steering column
  b.add(BLOB, at(0, 1.0, 0.44, 0, 0, 0, 0.07, 0.05, 0.03), 0xe8e4d8);              // headlamp
  b.add(BLOB, at(0, 0.36, 0.62, 0, 0, 0, 0.07, 0.03, 0.24), WHITE);                // front mudguard
  b.add(BOX, at(0, 0.62, -0.88, 0, 0, 0, 0.12, 0.05, 0.03), 0x8a1010);             // tail lamp
  tube(b, [-0.1, 0.26, -0.1], [-0.28, 0.02, -0.05], 0.012, 0x222222);
  return b.build();
}
function cart() {
  const b = new MeshBuilder(), fruit = [0xe07a1f, 0xd8b21c, 0xb8232a, 0x6c9a2d];
  b.add(BOX, at(0, 0.82, 0, 0, 0, 0, 1.25, 0.08, 2.0), 0x7b5a3a);                  // bed
  for (const x of [-0.58, 0.58]) b.add(BOX, at(x, 0.9, 0, 0, 0, 0, 0.05, 0.12, 2.0), 0x2f6d8a);
  for (const [x, z] of [[-0.62, -0.6], [0.62, -0.6], [-0.62, 0.6], [0.62, 0.6]]) { b.add(WHEEL, at(x, 0.36, z, 0, 0, 0, 1.2, 1.2, 1.2), 0x26282b); b.add(BOX, at(x * 0.86, 0.6, z, 0, 0, 0, 0.05, 0.44, 0.05), METAL); }
  for (let i = 0; i < 4; i++) for (let k = 0; k < 9; k++) b.add(BALL, at(-0.4 + (k % 3) * 0.4 + (hash(i, k) - 0.5) * 0.1, 0.95 + (k > 5 ? 0.1 : 0), -0.78 + i * 0.5 + Math.floor(k / 3) * 0.14, 0, 0, 0, 0.1), fruit[i]);
  b.add(BOX, at(0.5, 1.75, -0.85, 0, 0, 0, 0.04, 1.8, 0.04), METAL);               // umbrella pole
  b.add(new THREE.ConeGeometry(1.35, 0.45, 8, 1, true), at(0.5, 2.7, -0.85), WHITE);
  return b.build();
}
function crates() {
  const b = new MeshBuilder();
  for (const [x, y, z, r, c] of [[0, 0.16, 0, 0.1, 0x2e6fb0], [0.02, 0.48, 0.02, -0.15, 0xb03a2e], [0.62, 0.16, 0.1, 0.4, 0x2e6fb0], [-0.5, 0.2, -0.2, 0.2, 0x9a7a4c]]) b.add(BOX, at(x, y, z, 0, r, 0, 0.56, 0.32, 0.4), c);
  b.add(new THREE.CylinderGeometry(0.22, 0.2, 0.62, 10), at(-0.55, 0.71, -0.2), 0x3d78c4);       // water can
  return b.build();
}
function tarp() {
  const b = new MeshBuilder();
  b.add(BOX, at(0, 2.55, 1.2, 0.22, 0, 0, 3.6, 0.03, 2.6), WHITE);                 // sheet sloping away from the wall
  for (const x of [-1.7, 1.7]) b.add(BOX, at(x, 1.14, 2.4, 0, 0, 0, 0.05, 2.28, 0.05), 0x8a7a5a);
  return b.build();
}

const BIKE_PAINT = [0x1c1c1e, 0xb3202a, 0x23406e, 0xd8d8d4, 0x2f2f33, 0x7a1a1d, 0x556b7a];
const SCOOT_PAINT = [0xe9e6de, 0x8fb6c9, 0xb3202a, 0x2c2c30, 0xd9c063, 0x6c7a86];
const SHADE = [0xd94b3b, 0xf2c230, 0x2f8f5b, 0xf0ede4, 0x2d6fb5];

/** boards: the shop boards from boards.js (x, z, nx, nz = where each shopfront is and which way it faces). */
export function buildDressing(world, boards, amount = 1, props = {}) {
  const group = new THREE.Group(); group.name = 'dressing';
  if (amount <= 0) return group;
  const lists = { bike: [], scooter: [], cart: [], crates: [], tarp: [] }, extra = { 'plastic-chair': [], dustbin: [], 'trash-bag': [], 'cardboard-box': [] };
  const drop = (name, x, z, h, s = 1) => { if (props[name] && clear(x, z, 0.4)) extra[name].push(new THREE.Matrix4().compose(new THREE.Vector3(x, world.map.groundAt(x, z), z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, h, 0)), new THREE.Vector3(s, s, s))); };
  const put = (kind, x, z, h, color, s = 1) => lists[kind].push({ x, z, h, color, s });
  // Places the story uses stay empty: the map's own list of [x0, z0, x1, z1] boxes, plus the chai stall by the tower.
  const keep = world.info.clear || [], spots = [[-191.6, -21.9, 5]];
  const clear = (x, z, r) => !keep.some(([x0, z0, x1, z1]) => x > x0 - 1 && x < x1 + 1 && z > z0 - 1 && z < z1 + 1) && !spots.some(([sx, sz, sr]) => (x - sx) ** 2 + (z - sz) ** 2 < sr * sr) && !world.map.collide(x, z, r, 0.2).length && !world.onRoad(x, z);
  for (const [i, b] of boards.entries()) {
    const tx = b.nz, tz = -b.nx, face = Math.atan2(b.nx, b.nz);                    // along the shopfront, and facing out from it
    if (!b.post && hash(i, 3) < 0.75 && !keep.some(([x0, z0, x1, z1]) => b.x > x0 - 2 && b.x < x1 + 2 && b.z > z0 - 2 && b.z < z1 + 2)) put('tarp', b.x + b.nx * 0.05, b.z + b.nz * 0.05, face, 0x2f6fc0);
    // A loose row of two-wheelers nosed in toward the shops, a few metres out from the wall.
    const n = Math.round((4 + hash(i, 1) * 5) * amount), d = 3.6 + hash(i, 2) * 1.2, start = -n * 0.45 + (hash(i, 4) - 0.5) * 6;
    for (let k = 0; k < n; k++) {
      const u = start + k * 0.9 + (hash(i, k, 7) - 0.5) * 0.25, x = b.x + b.nx * d + tx * u, z = b.z + b.nz * d + tz * u;
      if (!clear(x, z, 0.6)) continue;
      const sc = hash(i, k, 9) < 0.42, paint = sc ? SCOOT_PAINT : BIKE_PAINT;
      put(sc ? 'scooter' : 'bike', x, z, face + Math.PI + (hash(i, k, 11) - 0.5) * 0.5, paint[Math.floor(hash(i, k, 13) * paint.length)]);
    }
    if (hash(i, 5) < 0.6) { const u = start - 3.2, x = b.x + b.nx * (d + 0.6) + tx * u, z = b.z + b.nz * (d + 0.6) + tz * u; if (clear(x, z, 1.2)) put('cart', x, z, face + Math.PI / 2 + (hash(i, 6) - 0.5) * 0.6, SHADE[Math.floor(hash(i, 8) * SHADE.length)]); }
    // Shop-front clutter from the prop models: a chair or two by the door, a bin, rubbish and boxes at the side.
    if (hash(i, 31) < 0.7) for (let k = 0; k < 1 + Math.floor(hash(i, 32) * 2.5); k++) drop('plastic-chair', b.x + b.nx * (1.1 + hash(i, k, 33) * 0.5) + tx * (-1.2 + k * 0.8), b.z + b.nz * (1.1 + hash(i, k, 33) * 0.5) + tz * (-1.2 + k * 0.8), face + (hash(i, k, 34) - 0.5) * 1.2);
    if (hash(i, 35) < 0.4) drop('dustbin', b.x + b.nx * 1.0 + tx * 3.6, b.z + b.nz * 1.0 + tz * 3.6, hash(i, 36) * 6);
    if (hash(i, 37) < 0.5) for (let k = 0; k < 3; k++) drop(k === 1 ? 'cardboard-box' : 'trash-bag', b.x + b.nx * (0.6 + k * 0.25) - tx * (3.4 + hash(i, k, 38) * 0.8), b.z + b.nz * (0.6 + k * 0.25) - tz * (3.4 + hash(i, k, 38) * 0.8), hash(i, k, 39) * 6, 0.85 + hash(i, k, 40) * 0.4);
    for (const s of [-1, 1]) if (hash(i, s, 15) < 0.55) { const x = b.x + b.nx * 0.7 + tx * s * 2.9, z = b.z + b.nz * 0.7 + tz * s * 2.9; if (clear(x, z, 0.5)) put('crates', x, z, face + hash(i, s, 17) * 0.6, 0xffffff); }
  }
  // Outside each society gate: a couple of carts and a few bikes waiting on the verge.
  for (const [i, g] of (world.info.gates || []).entries()) {
    const fx = Math.sin(g.heading), fz = Math.cos(g.heading), sx = fz, sz = -fx;
    for (const out of [1, -1]) for (let k = 0; k < 4; k++) {
      const u = (5.5 + k * 1.0) * (hash(i, out, 3) < 0.5 ? 1 : -1), x = g.x + fx * out * 6 + sx * u, z = g.z + fz * out * 6 + sz * u;
      if (!clear(x, z, 0.6)) continue;
      if (k === 3 && hash(i, out, 5) < 0.7) put('cart', x + sx * 1.5, z + sz * 1.5, g.heading + Math.PI / 2, SHADE[Math.floor(hash(i, out, 8) * SHADE.length)]);
      else put(hash(i, k, out) < 0.5 ? 'scooter' : 'bike', x, z, g.heading + (out > 0 ? Math.PI : 0) + (hash(i, k, 21) - 0.5) * 0.4, BIKE_PAINT[Math.floor(hash(i, k, 23) * BIKE_PAINT.length)]);
    }
  }
  const geo = { bike: motorbike(), scooter: scooter(), cart: cart(), crates: crates(), tarp: tarp() }, C = new THREE.Color();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide });
  for (const [kind, list] of Object.entries(lists)) {
    if (!list.length) continue;
    const mesh = new THREE.InstancedMesh(geo[kind], mat, list.length);
    list.forEach((p, i) => {
      // Two-wheelers lean on their side stands.
      const lean = kind === 'bike' || kind === 'scooter' ? 0.16 : 0;
      mesh.setMatrixAt(i, M.compose(V.set(p.x, world.map.groundAt(p.x, p.z), p.z), Q.setFromEuler(E.set(0, p.h, lean, 'YXZ')), S.set(p.s, p.s, p.s))); mesh.setColorAt(i, C.set(p.color));
    });
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.computeBoundingSphere(); group.add(mesh);
  }
  /** Take away anything standing within r metres of a spot, e.g. where a mission places people. */
  group.userData.clearAround = (x, z, r = 4) => {
    const P = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0); let n = 0;
    for (const mesh of group.children) { for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, M); P.setFromMatrixPosition(M); if ((P.x - x) ** 2 + (P.z - z) ** 2 < r * r) { mesh.setMatrixAt(i, zero); n++; } } mesh.instanceMatrix.needsUpdate = true; }
    return n;
  };
  for (const [name, list] of Object.entries(extra)) if (list.length) for (const mesh of [...instanceProp(props[name], list).children]) group.add(mesh);
  group.userData.counts = Object.fromEntries([...Object.entries(lists), ...Object.entries(extra)].map(([k, l]) => [k, l.length]));
  return group;
}
