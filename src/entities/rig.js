// Characters made outside the game: a rigged glTF model with its own animation clips, drawn in place of the built-in figure.
// The game opens from disk by double-click, where fetch() is blocked, so each model arrives through a <script> tag:
// characters/<id>.js calls CHARACTER(id, { glb: base64, height, clips }). tools/pack-character.mjs writes that file from a .glb.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { damp, clamp } from '../core/math.js';
import { Person } from './person.js';

const packs = new Map(), waiting = new Map();
// Names a clip may go by, first match wins. Anything missing falls back to idle.
const CLIPS = { idle: ['idle', 'stand', 'breathing'], walk: ['walk', 'walking'], run: ['run', 'running', 'jog'], air: ['air', 'jump', 'fall', 'falling'], sit: ['sit', 'sitting', 'drive', 'driving'], down: ['down', 'lying', 'knocked', 'death'] };
const WALK = 1.4, RUN = 6;                       // ground speed each clip is authored for, m/s

/** Loads characters/<id>.js once. Resolves with the pack, or null when the file is not there or cannot be read. */
let listed = null;
/** The ids that characters/index.js says are in the folder, so nothing is asked for that is not there. */
function manifest(base) {
  return (listed ??= new Promise((ok) => {
    const el = document.createElement('script');
    globalThis.CHARACTERS = (ids) => { el.remove(); ok(new Set(ids)); };
    el.onerror = () => { el.remove(); ok(new Set()); };
    el.src = `${base}index.js`; document.head.append(el);
  }));
}

export function loadCharacter(id, base = 'characters/') {
  if (!id) return Promise.resolve(null);
  if (packs.has(id)) return packs.get(id);
  globalThis.CHARACTER ??= (name, data) => waiting.get(name)?.(data);
  const job = manifest(base).then((have) => !have.has(id) ? null : new Promise((ok) => {
    const el = document.createElement('script');
    const done = (pack) => { waiting.delete(id); el.remove(); ok(pack); };
    waiting.set(id, (data) => {
      try {
        const bytes = Uint8Array.from(atob(data.glb), (c) => c.charCodeAt(0));
        new GLTFLoader().parse(bytes.buffer, '', (gltf) => done(makePack(id, gltf, data)), (e) => { console.warn(`Character ${id}: ${e.message || e}`); done(null); });
      } catch (e) { console.warn(`Character ${id}: ${e.message}`); done(null); }
    });
    el.onerror = () => done(null);
    el.src = `${base}${id}.js`;
    document.head.append(el);
  }));
  packs.set(id, job);
  return job;
}

function makePack(id, gltf, data) {
  const scene = gltf.scene; scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene), tall = box.max.y - box.min.y || 1;
  const clips = {};
  for (const [state, names] of Object.entries(CLIPS)) {
    const want = data.clips?.[state] ? [String(data.clips[state]).toLowerCase()] : names;
    clips[state] = gltf.animations.find((c) => want.includes(c.name.toLowerCase())) || gltf.animations.find((c) => want.some((n) => c.name.toLowerCase().includes(n))) || null;
  }
  // Hair cards and skin pick up too much sky as a white sheen, so characters take less of the reflected light than hard surfaces do.
  scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; for (const m of [].concat(o.material)) if ('envMapIntensity' in m) { const hair = m.alphaTest > 0 || /hair|lash|brow/i.test(m.name); m.envMapIntensity = hair ? 0.15 : 0.45; if (/cornea/i.test(m.name)) { m.envMapIntensity = 0.04; m.color.set(0x000000); } /* the clear shell over the eye keeps its glint, not a milky film */ if (hair) { m.roughness = Math.max(m.roughness ?? 1, 0.9); m.metalness = 0; if ('specularIntensity' in m) m.specularIntensity = 0.15; if ('sheen' in m) m.sheen = 0; } } } });
  return { id, scene, clips, height: data.height || tall, scale: (data.height || tall) / tall, lift: -box.min.y, name: data.name || id };
}

/** Same calls as the built-in Person: root to place it, animate(dt, speed, state) every frame. */
export class RiggedPerson {
  constructor(pack, look = {}) {
    this.pack = pack; this.look = { height: 1, ...look };
    this.root = new THREE.Group(); this.root.scale.setScalar(this.look.height);
    const model = (this.model = clone(pack.scene)); model.scale.multiplyScalar(pack.scale); model.position.y = pack.lift * pack.scale; this.root.add(model);
    this.mixer = new THREE.AnimationMixer(model); this.actions = {}; this.weight = {};
    for (const [state, clip] of Object.entries(pack.clips)) {
      if (!clip) continue;
      const a = this.mixer.clipAction(clip); a.play(); a.setEffectiveWeight(0); a.time = Math.random() * clip.duration;
      if (state === 'down' || state === 'sit') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      this.actions[state] = a; this.weight[state] = 0;
    }
    this.now = this.actions.idle ? 'idle' : Object.keys(this.actions)[0]; if (this.now) this.weight[this.now] = 1;
    this.sitHeight = 0.56 - 0.5 * pack.height;      // how far the seated figure drops, so the hips meet the seat
  }
  has(state) { return !!this.actions[state]; }

  /** speed in m/s along the ground. state: 'ground' | 'air' | 'sit' | 'down'. Returns true on the frames a foot lands. */
  animate(dt, speed, state = 'ground') {
    // Set `far` on a figure a long way off: its skeleton is then worked out one frame in four, which nobody can see from there.
    if (this.far) { this.wait = (this.wait || 0) + 1; this.owed = (this.owed || 0) + dt; if (this.wait % 4) return false; dt = this.owed; this.owed = 0; }
    let want = state === 'ground' ? (speed < 0.25 ? 'idle' : speed < 3.4 || !this.has('run') ? 'walk' : 'run') : state;
    if (!this.has(want)) want = want === 'run' ? 'walk' : 'idle';
    if (!this.has(want)) want = this.now;
    if (want !== this.now) { const a = this.actions[want]; if (want === 'down' || want === 'sit') a.reset().play(); this.now = want; }
    for (const [k, a] of Object.entries(this.actions)) {
      this.weight[k] += ((k === want ? 1 : 0) - this.weight[k]) * damp(k === 'down' ? 14 : 9, dt);
      a.setEffectiveWeight(this.weight[k]);
    }
    const walk = this.actions.walk, run = this.actions.run;
    if (walk) walk.timeScale = clamp(speed / WALK, 0.5, 2.6);
    if (run) run.timeScale = clamp(speed / RUN, 0.6, 1.5);
    // Two footfalls per stride: report the frames the stride clip passes its start or its halfway point.
    const gait = want === 'run' ? run : want === 'walk' ? walk : null, before = gait ? (gait.time / gait.getClip().duration) % 1 : 0;
    this.mixer.update(dt);
    if (!gait) return false;
    const after = (gait.time / gait.getClip().duration) % 1;
    return after < before || (before < 0.5 && after >= 0.5);
  }
}

/** A rigged person with a lighter stand-in for distance. Set `far` each frame; only the model being shown is animated. */
export class LodPerson {
  constructor(pack, look = {}) {
    this.full = new RiggedPerson(pack, look); this.light = new RiggedPerson(pack.far, look);
    this.root = new THREE.Group(); this.root.add(this.full.root, this.light.root); this.far = false; this.light.root.visible = false;
    this.sitHeight = this.full.sitHeight;
  }
  has(state) { return this.full.has(state); }
  animate(dt, speed, state = 'ground') {
    const swap = this.far && !this.wasFar ? 1 : !this.far && this.wasFar ? -1 : 0; this.wasFar = this.far;
    if (swap) { this.full.root.visible = !this.far; this.light.root.visible = this.far; }
    const p = this.far ? this.light : this.full; p.far = this.far;
    return p.animate(dt, speed, state);
  }
}

/** A person to put in the world: the loaded model when there is one, the built-in figure otherwise. */
export function makePerson(pack, look, shadows = true) { return pack ? (pack.far ? new LodPerson(pack, look) : new RiggedPerson(pack, look)) : new Person(look, shadows); }
