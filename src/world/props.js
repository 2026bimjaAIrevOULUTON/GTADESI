// Prop models (CC0, see THIRD_PARTY.md): furniture, plants and street clutter drawn in place of plain boxes
// when the props/ folder is beside the game. Each arrives through a <script> tag: props/<name>.js calls PROP(name, base64 glb).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const waiting = new Map();
const script = (src, hook) => new Promise((ok) => { const el = document.createElement('script'); hook(ok, el); el.onerror = () => { el.remove(); ok(null); }; el.src = src; document.head.append(el); });

/** Resolves with { name: model } for the names that are there. Each model stands on y = 0 at its own origin. */
export async function loadProps(names, base = 'props/') {
  const listed = await script(`${base}index.js`, (ok, el) => { globalThis.PROPS = (ids) => { el.remove(); ok(new Set(ids)); }; });
  if (!listed) return {};
  globalThis.PROP = (name, data) => waiting.get(name)?.(data);
  const out = {}, loader = new GLTFLoader();
  await Promise.all(names.filter((n) => listed.has(n)).map(async (name) => {
    const b64 = await script(`${base}${name}.js`, (ok, el) => waiting.set(name, (d) => { el.remove(); ok(d); }));
    if (!b64) return;
    const bin = atob(b64), buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    const gltf = await new Promise((ok) => loader.parse(buf.buffer, '', ok, () => ok(null)));
    if (!gltf) return;
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
    out[name] = gltf.scene;
  }));
  return out;
}

/** One copy of a model. ry turns it about the upright axis; scale may be one number or [x, y, z]. */
export function placeProp(model, x, y, z, ry = 0, scale = 1) {
  const o = model.clone(true); o.position.set(x, y, z); o.rotation.y = ry;
  Array.isArray(scale) ? o.scale.set(...scale) : o.scale.setScalar(scale);
  return o;
}

/** Many copies of a model drawn in as few calls as it has parts. matrices: THREE.Matrix4 list. */
export function instanceProp(model, matrices) {
  const group = new THREE.Group(), m = new THREE.Matrix4();
  model.traverse((o) => {
    if (!o.isMesh) return;
    const mesh = new THREE.InstancedMesh(o.geometry, o.material, matrices.length);
    matrices.forEach((mat, i) => mesh.setMatrixAt(i, m.multiplyMatrices(mat, o.matrixWorld)));
    mesh.castShadow = mesh.receiveShadow = true; mesh.computeBoundingSphere(); group.add(mesh);
  });
  return group;
}
