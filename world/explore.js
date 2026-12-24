// Small page for looking around the world without the game: fly or walk anywhere in NCR.
import * as THREE from "three";
import { World } from "./loader.js";
import { WorldView } from "./view.js";

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: location.hash.includes("still") });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(65, 1, 0.3, 2600);
scene.fog = new THREE.Fog(0xd8cbb5, 350, 1300);
const hemi = new THREE.HemisphereLight(0xdfe9f5, 0x9c8a70, 1.5), sun = new THREE.DirectionalLight(0xffe6c0, 3.2);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.25;
Object.assign(sun.shadow.camera, { left: -170, right: 170, top: 170, bottom: -170, near: 10, far: 900 });
scene.add(hemi, sun, sun.target);

const world = new World({ base: "data/", radius: 1200 }), view = new WorldView(THREE, world, scene);
const $ = (id) => document.getElementById(id), keys = new Set();
let yaw = 0.6, pitch = -0.18, walk = false, night = 0, last = 0, frames = 0, since = 0;

function setNight(v) {
  night = v; view.setNight(v);
  const c = new THREE.Color(0xd8cbb5).lerp(new THREE.Color(0x141a2a), v);
  scene.background = c; scene.fog.color = c; hemi.intensity = 1.5 - 1.15 * v; sun.intensity = 3.2 - 2.9 * v; sun.color.set(v > 0.5 ? 0x9fb4e0 : 0xffe6c0);
}
function go(x, z, up = 55) { camera.position.set(x, world.groundAt(x, z) + up, z); }
function size() { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener("resize", size); size(); setNight(0);
addEventListener("keydown", (e) => { keys.add(e.code); if (e.code === "KeyN") setNight(night ? 0 : 1); if (e.code === "KeyF") { walk = !walk; if (walk) { const r = world.nearestRoad(camera.position.x, camera.position.z, 300); if (r) { camera.position.x = r.x; camera.position.z = r.z; } } } });
addEventListener("keyup", (e) => keys.delete(e.code)); addEventListener("blur", () => keys.clear());
renderer.domElement.addEventListener("pointermove", (e) => { if (e.buttons) { yaw -= e.movementX * 0.004; pitch = Math.max(-1.5, Math.min(1.5, pitch - e.movementY * 0.004)); } });

function step(dt) {
  const p = camera.position, on = (k) => (keys.has(k) ? 1 : 0);
  const f = on("KeyW") + on("ArrowUp") - on("KeyS") - on("ArrowDown"), s = on("KeyD") + on("ArrowRight") - on("KeyA") - on("ArrowLeft");
  const v = (walk ? 5 : 45) * (on("ShiftLeft") ? 4 : 1) * dt, sx = Math.sin(yaw), cz = Math.cos(yaw);
  p.x += (sx * f - cz * s) * v; p.z += (cz * f + sx * s) * v;
  if (walk) { for (const c of world.collide(p.x, p.z, 0.4)) { p.x += c.nx * c.depth; p.z += c.nz * c.depth; } p.y = world.groundAt(p.x, p.z) + 1.7; }
  else p.y = Math.max(world.groundAt(p.x, p.z) + 1.7, p.y + (on("KeyE") - on("KeyQ")) * v);
  camera.lookAt(p.x + sx * Math.cos(pitch), p.y + Math.sin(pitch), p.z + cz * Math.cos(pitch));
  sun.target.position.set(p.x + sx * 90, world.groundAt(p.x, p.z), p.z + cz * 90);
  sun.position.copy(sun.target.position).add(new THREE.Vector3(-230, 300, -160));
  return world.update(p.x, p.z) + view.update(p.x, p.z);
}
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const left = step(dt); renderer.render(scene, camera);
  frames++; since += dt;
  if (since > 0.5) { const i = renderer.info.render; $("street").textContent = world.streetName(camera.position.x, camera.position.z) || "Unnamed lane"; $("stat").textContent = `${walk ? "Walking" : "Flying"}. ${Math.round(frames / since)} fps, ${(i.triangles / 1000).toFixed(0)}k triangles, ${i.calls} draw calls${left ? `, loading ${left}` : ""}. WASD, drag, Shift, E/Q, F walk, N night`; frames = 0; since = 0; }
  requestAnimationFrame(frame);
}
async function start() {
const index = await world.init().catch((e) => { $("street").textContent = "Map files not found. Keep the data folder next to this page."; throw e; });
for (const [name, [x, z]] of Object.entries(index.places)) { const b = document.createElement("button"); b.textContent = name; b.onclick = () => { go(x, z); b.blur(); }; $("bar").append(b); }
go(...index.places["Sector 76, Noida"]);
globalThis.explorer = { THREE, world, view, camera, renderer, scene, step, setNight, look: (y, p) => { yaw = y; pitch = p; }, setWalk: (v) => { walk = v; } };
if (!location.hash.includes("still")) requestAnimationFrame(frame);
}
start();
