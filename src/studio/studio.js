// Character studio: a viewer any agent can drive with plain JSON commands.
// studio.run({do:'play', clip:'walk'})   studio.run([{...}, {...}])   studio.help()
// From another window or an iframe parent: postMessage({studio:{do:'snapshot'}, id:1}) and listen for {studio:'result', id, result}.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { upgrade } from '../characters/materials.js';
import { POSES, FACES, SHOTS, HELP } from './library.js';

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.8;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x6e6f73);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.95;
const spot = (x, y, z, i, c, shadow) => { const l = new THREE.SpotLight(c, i, 0, 0.5, 0.8, 2); l.position.set(x, y, z); l.target.position.set(0, 1.1, 0); scene.add(l, l.target); if (shadow) { l.castShadow = true; l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -0.0004; l.shadow.normalBias = 0.008; l.shadow.radius = 6; } return l; };
const lights = [spot(-1.2, 2.3, 3.4, 16, 0xfff1e4, true), spot(2.6, 2, 2.6, 8, 0xe8f0ff), spot(1.5, 2.6, -2.8, 9, 0xffffff), spot(-1.8, 2.4, -2.6, 7, 0xffffff)];
const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x77787c, roughness: 0.9 })); floor.receiveShadow = true; scene.add(floor);
const camera = new THREE.PerspectiveCamera(22, 1, 0.05, 50);
const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true;

const S = { model: null, mixer: null, clips: [], action: null, bones: {}, rest: {}, meshes: [], info: {}, paused: false, auto: true, look: null, blink: true, t: 0, saved: {} };
try { S.saved = JSON.parse(localStorage.getItem('studio.poses') || '{}'); } catch { /* private mode */ }

const fail = (m) => { throw new Error(m); };
const need = () => S.model || fail('No character is loaded. Use {do:"load", url:"…"} first.');

async function load(o) {
  let buf;
  if (o.base64) buf = Uint8Array.from(atob(o.base64), (c) => c.charCodeAt(0)).buffer;
  else if (o.buffer) buf = o.buffer;
  else if (o.url) buf = await (await fetch(o.url)).arrayBuffer();
  else fail('load needs url, base64 or buffer');
  const g = await new GLTFLoader().parseAsync(buf, '');
  if (S.model) scene.remove(S.model);
  const cache = new Map();
  S.model = g.scene; S.meshes = []; S.bones = {}; S.rest = {};
  g.scene.traverse((n) => {
    if (n.isBone) { S.bones[n.name] = n; S.rest[n.name] = [n.position.clone(), n.quaternion.clone()]; }
    if (!n.isMesh) return;
    if (!cache.has(n.material)) cache.set(n.material, upgrade(n.material));
    n.material = cache.get(n.material);
    n.castShadow = !/cornea|lash|eye|teeth|tongue/.test(n.name); n.receiveShadow = !/cornea|eye_/.test(n.name); n.frustumCulled = false;
    if (/cornea|lash/.test(n.name)) n.renderOrder = 3;
    if (n.material.name.startsWith('hair')) n.geometry.setAttribute('strand', n.geometry.getAttribute('color_1') || n.geometry.getAttribute('_strand'));
    S.meshes.push(n);
  });
  scene.add(S.model);
  S.mixer = new THREE.AnimationMixer(S.model); S.clips = g.animations; S.action = null;
  S.info = (g.scene.children[0] && g.scene.children[0].userData.character) || g.scene.userData.character || {};
  camShot({ shot: 'full' });
  if (S.clips.find((c) => c.name === 'idle')) play({ clip: 'idle' });
  return list();
}

function list() {
  need();
  const ex = new Set(); S.meshes.forEach((m) => Object.keys(m.morphTargetDictionary || {}).forEach((k) => ex.add(k)));
  return { character: S.info, clips: S.clips.map((c) => ({ name: c.name, seconds: +c.duration.toFixed(2) })), poses: [...Object.keys(POSES), ...Object.keys(S.saved)], faces: Object.keys(FACES), morphs: [...ex], bones: Object.keys(S.bones), parts: S.meshes.map((m) => m.name), shots: Object.keys(SHOTS) };
}

function play(o) {
  need();
  const clip = S.clips.find((c) => c.name === o.clip) || fail(`No clip named "${o.clip}". Clips: ${S.clips.map((c) => c.name).join(', ')}`);
  const a = S.mixer.clipAction(clip);
  a.reset(); a.setLoop(o.loop === false ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); a.clampWhenFinished = true; a.timeScale = o.speed ?? 1;
  if (S.action && S.action !== a) a.crossFadeFrom(S.action, o.fade ?? 0.3, false);
  a.play(); S.action = a; S.paused = false;
  if (o.at != null) { a.time = o.at; S.mixer.update(0); }
  return { clip: clip.name, seconds: +clip.duration.toFixed(2) };
}

function stop() { need(); S.mixer.stopAllAction(); S.action = null; resetPose(); return {}; }
function resetPose() { for (const k in S.bones) { S.bones[k].position.copy(S.rest[k][0]); S.bones[k].quaternion.copy(S.rest[k][1]); } }

function pose(o) {
  need();
  if (o.clip !== false && S.action) { S.mixer.stopAllAction(); S.action = null; }
  if (o.reset || o.name) resetPose();
  const p = o.name ? (POSES[o.name] || S.saved[o.name] || fail(`No pose named "${o.name}". Poses: ${[...Object.keys(POSES), ...Object.keys(S.saved)].join(', ')}`)) : {};
  if (p.clip) { const c = S.clips.find((x) => x.name === p.clip) || fail(`Pose "${o.name}" needs the clip "${p.clip}", which this character does not have`); play({ clip: p.clip, at: c.duration * p.frac, fade: 0 }); S.paused = true; }
  const all = { ...(p.bones || {}), ...(o.bones || {}) };
  for (const k in all) { const b = S.bones[k] || fail(`No bone named "${k}"`); b.rotation.set(...all[k]); }
  if (p.face) face({ values: p.face });
  return { bones: Object.keys(all).length };
}

function savePose(o) {
  need(); o.name || fail('savePose needs a name');
  const bones = {};
  for (const k in S.bones) { const e = new THREE.Euler().setFromQuaternion(S.bones[k].quaternion); if (Math.abs(e.x) + Math.abs(e.y) + Math.abs(e.z) > 1e-4) bones[k] = [e.x, e.y, e.z].map((v) => +v.toFixed(4)); }
  S.saved[o.name] = { bones };
  try { localStorage.setItem('studio.poses', JSON.stringify(S.saved)); } catch { /* private mode */ }
  return { name: o.name, pose: S.saved[o.name] };
}

function face(o) {
  need();
  const v = o.name ? (FACES[o.name] || fail(`No face named "${o.name}". Faces: ${Object.keys(FACES).join(', ')}`)) : (o.values || {});
  S.meshes.forEach((m) => { const d = m.morphTargetDictionary; if (!d) return; if (o.name || o.reset) m.morphTargetInfluences.fill(0); for (const k in v) if (k in d) m.morphTargetInfluences[d[k]] = v[k]; });
  if (o.blink != null) S.blink = !!o.blink;
  return {};
}

function look(o) { need(); S.look = o.off ? null : (o.at === 'camera' || !o.at ? 'camera' : new THREE.Vector3(...o.at)); return {}; }

function camShot(o) {
  const h = (S.info.height || 1.65) / 1.65;
  const s = o.shot ? (SHOTS[o.shot] || fail(`No shot named "${o.shot}". Shots: ${Object.keys(SHOTS).join(', ')}`)) : null;
  const pos = o.position || s.position.map((v) => v * h), tgt = o.target || s.target.map((v) => v * h);
  camera.position.set(...pos); controls.target.set(...tgt); camera.fov = o.fov || (s ? s.fov : camera.fov); camera.updateProjectionMatrix(); controls.update();
  return { position: pos, target: tgt, fov: camera.fov };
}

function show(o, on) { need(); const want = o.parts || fail('needs parts: a list of part names, or "all"'); S.meshes.forEach((m) => { if (want === 'all' || want.includes(m.name) || want.some((w) => m.name.startsWith(w + '_'))) m.visible = on; }); return { visible: S.meshes.filter((m) => m.visible).map((m) => m.name) }; }

function stage(o) {
  if (o.background) scene.background = new THREE.Color(o.background);
  if (o.floor != null) floor.visible = !!o.floor;
  if (o.exposure) renderer.toneMappingExposure = o.exposure;
  if (o.light != null) lights.forEach((l, i) => { l.intensity = [16, 8, 9, 7][i] * o.light; });
  return {};
}

function step(dt) {
  S.t += dt;
  if (S.mixer && !S.paused) S.mixer.update(dt);
  if (S.model && S.blink) { const p = S.t % 4.2, v = p < 0.14 ? Math.sin((p / 0.14) * Math.PI) : 0; S.meshes.forEach((m) => { const d = m.morphTargetDictionary; if (d && 'eyeBlinkLeft' in d) { m.morphTargetInfluences[d.eyeBlinkLeft] = Math.max(v, 0); m.morphTargetInfluences[d.eyeBlinkRight] = Math.max(v, 0); } }); }
  if (S.model && S.look && S.bones.head) {
    const hd = S.bones.head, tgt = S.look === 'camera' ? camera.position : S.look, p = hd.getWorldPosition(new THREE.Vector3());
    const pq = hd.parent.getWorldQuaternion(new THREE.Quaternion()).invert(), d = tgt.clone().sub(p).normalize().applyQuaternion(pq);
    const yaw = THREE.MathUtils.clamp(Math.atan2(d.x, d.z), -0.9, 0.9), pitch = THREE.MathUtils.clamp(-Math.asin(d.y), -0.5, 0.5);
    hd.quaternion.setFromEuler(new THREE.Euler(pitch * 0.8, yaw * 0.8, 0, 'YXZ'));
  }
}

function draw() { controls.update(); renderer.render(scene, camera); }

function snapshot(o = {}) {
  const w = o.width || 1024, h = o.height || 1024, old = renderer.getSize(new THREE.Vector2()), pr = renderer.getPixelRatio(), a = camera.aspect;
  renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL(o.type === 'png' ? 'image/png' : 'image/jpeg', o.quality || 0.92);
  renderer.setPixelRatio(pr); renderer.setSize(old.x, old.y, false); camera.aspect = a; camera.updateProjectionMatrix();
  return { image: url, width: w, height: h };
}

function frames(o) {
  need(); const n = o.count || 24, fps = o.fps || 12, out = [], auto = S.auto;
  S.auto = false; if (o.clip) play({ clip: o.clip, at: o.from || 0 });
  for (let i = 0; i < n; i++) { if (i) step(1 / fps); out.push(snapshot(o).image); }
  S.auto = auto;
  return { frames: out, fps };
}

const DO = {
  help: () => HELP, list, load, play, stop, pose, savePose, face, look, camera: camShot, stage, snapshot, frames,
  pause: () => { S.paused = true; return {}; }, resume: () => { S.paused = false; return {}; },
  seek: (o) => { need(); S.action || fail('Nothing is playing'); S.action.time = o.time || 0; S.mixer.update(0); return { time: S.action.time }; },
  step: (o) => { S.auto = false; step(o.dt ?? 1 / 30); draw(); return { time: S.t }; },
  clock: (o) => { S.auto = o.auto !== false; return { auto: S.auto }; },
  show: (o) => show(o, true), hide: (o) => show(o, false),
  wait: (o) => new Promise((r) => setTimeout(() => r({}), (o.seconds || 0) * 1000)),
};

export async function run(cmd) {
  if (typeof cmd === 'string') cmd = JSON.parse(cmd);
  if (Array.isArray(cmd)) { const out = []; for (const c of cmd) out.push(await run(c)); return out; }
  const f = DO[cmd.do];
  if (!f) return { ok: false, error: `Unknown command "${cmd.do}". Commands: ${Object.keys(DO).join(', ')}` };
  try { const r = await f(cmd); window.dispatchEvent(new CustomEvent('studio', { detail: cmd })); return { ok: true, ...r }; } catch (e) { return { ok: false, error: e.message }; }
}

export function mount(el) {
  el.append(renderer.domElement);
  const fit = () => { const w = el.clientWidth || 800, h = el.clientHeight || 600; renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  new ResizeObserver(fit).observe(el); fit(); camShot({ shot: 'full' });
  let last = performance.now();
  const loop = (now) => { const dt = Math.min(0.1, (now - last) / 1000); last = now; if (S.auto) { step(dt); draw(); } requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  addEventListener('message', async (e) => { const d = e.data; if (!d || !d.studio || d.studio === 'result') return; const result = await run(d.studio); (e.source || window).postMessage({ studio: 'result', id: d.id, result }, '*'); });
}

window.studio = { run, help: () => HELP, state: S };
