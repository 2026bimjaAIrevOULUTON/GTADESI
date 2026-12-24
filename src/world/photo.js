// Photo textures (CC0, see THIRD_PARTY.md) laid over the painted ones when the textures/ folder is beside the game.
// Each arrives through a <script> tag: textures/<name>.js calls TEXTURE(name, { size, color, normal, orm }) with the pictures as data URLs.
// Without the folder the game still runs on its own painted textures.
import * as THREE from 'three';

const waiting = new Map();
function script(src, hook) {
  return new Promise((ok) => { const el = document.createElement('script'); hook(ok, el); el.onerror = () => { el.remove(); ok(null); }; el.src = src; document.head.append(el); });
}
const image = (url) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = url; });

/** Resolves with { name: { size, color, normal, orm } } holding decoded images, for the names that are there. */
export async function loadPhotos(names, base = 'textures/') {
  const listed = await script(`${base}index.js`, (ok, el) => { globalThis.TEXTURES = (ids) => { el.remove(); ok(new Set(ids)); }; });
  if (!listed) return {};
  globalThis.TEXTURE = (name, data) => waiting.get(name)?.(data);
  const out = {};
  await Promise.all(names.filter((n) => listed.has(n)).map(async (name) => {
    const data = await script(`${base}${name}.js`, (ok, el) => waiting.set(name, (d) => { el.remove(); ok(d); }));
    if (!data) return;
    const set = { size: data.size };
    for (const k of ['color', 'normal', 'orm']) if (data[k]) set[k] = await image(data[k]);
    if (set.color) out[name] = set;
  }));
  return out;
}

function texture(img, srgb, repeat, aniso) {
  const t = new THREE.Texture(img); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
  return t;
}
/** Three.js textures for one material. unit: how many metres one step of the mesh's texture coordinates covers. */
export function photoMaps(set, unit, aniso = 8) {
  const r = unit / set.size;
  return { map: texture(set.color, true, r, aniso), normalMap: set.normal ? texture(set.normal, false, r, aniso) : null, ormMap: set.orm ? texture(set.orm, false, r, aniso) : null };
}

/**
 * Repaints layers of the map's ground texture stack from photos. Each layer covers `span` metres a side.
 * The photo keeps its detail but is pulled to the layer's own average colour, so the map's tints still read as intended.
 */
export function photoGround(stack, photos, layers, size = 1024, span = 6) {
  const old = stack.image, depth = old.depth, data = new Uint8Array(size * size * 4 * depth);
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d', { willReadFrequently: true });
  const small = document.createElement('canvas'); small.width = small.height = old.width; const sg = small.getContext('2d');
  for (let i = 0; i < depth; i++) {
    const src = old.data.subarray(i * old.width * old.height * 4, (i + 1) * old.width * old.height * 4), set = photos[layers[i]];
    let mean = [0, 0, 0]; for (let p = 0; p < src.length; p += 4) { mean[0] += src[p]; mean[1] += src[p + 1]; mean[2] += src[p + 2]; }
    mean = mean.map((v) => v / (src.length / 4));
    if (!set) {                                                                     // no photo for this one: keep the painted layer, scaled up
      sg.putImageData(new ImageData(new Uint8ClampedArray(src), old.width, old.height), 0, 0); g.drawImage(small, 0, 0, size, size);
    } else {
      const n = Math.max(1, Math.round(span / set.size)), s = size / n;             // whole repeats, so the layer still tiles
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) g.drawImage(set.color, x * s, y * s, s, s);
    }
    const px = g.getImageData(0, 0, size, size).data;
    if (set) {
      const m = [0, 0, 0]; for (let p = 0; p < px.length; p += 16) { m[0] += px[p]; m[1] += px[p + 1]; m[2] += px[p + 2]; }
      const gain = m.map((v, k) => Math.min(2.2, Math.max(0.45, mean[k] / (v / (px.length / 16)))));
      for (let p = 0; p < px.length; p += 4) { px[p] = Math.min(255, px[p] * gain[0]); px[p + 1] = Math.min(255, px[p + 1] * gain[1]); px[p + 2] = Math.min(255, px[p + 2] * gain[2]); }
    }
    data.set(px, i * size * size * 4);
  }
  const t = new THREE.DataArrayTexture(data, size, size, depth);
  t.colorSpace = stack.colorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = stack.anisotropy; t.needsUpdate = true;
  return t;
}
