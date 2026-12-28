import * as THREE from 'three';
import { THEME } from './theme.js';
import { Input } from './core/input.js';
import { Audio } from './core/audio.js';
import { createPost, LOOKS } from './core/post.js';
import { clamp, damp, lerp, lerpAngle, wrapAngle, rng } from './core/math.js';
import { createWorld } from './world/index.js';
import { makeTextures } from './world/textures.js';
import { buildBoards } from './world/boards.js';
import { WorldView } from '../world/view.js';
import { createAir } from './fx/air.js';
import { buildDressing } from './world/dressing.js';
import { loadPhotos, photoMaps, photoGround, loadSkyLight } from './world/photo.js';
import { loadProps } from './world/props.js';
import { Sky } from './world/sky.js';
import { buildTower } from './world/towerview.js';
import { Player } from './entities/player.js';
import { loadCharacter, makePerson } from './entities/rig.js';
import { Traffic } from './entities/traffic.js';
import { collideVehicles } from './entities/vehicle.js';
import { Hud, Menu } from './ui/hud.js';
import { LaalBahi } from './missions/laalbahi.js';
import { CAST_IDS, eyeLevel } from './entities/cast.js';
import { makePlaces } from './missions/places.js';
import { Live } from './live/index.js';
import { Overhead } from './live/overhead.js';

const TEST = /[?&#]test/.test(location.href);
const SAVE_KEY = 'gtadesi.save.v1';
// Low, Medium, High, Ultra. ratio: render scale. ao: ambient occlusion samples and strength. detail: near-player geometry.
const QUALITY = [
  { name: 'Low', ratio: 0.8, shadow: 1024, smooth: 0, bloom: false, ao: null, detail: 0, cars: 12, peds: 12, parkedSkip: 3, lamps: 2, radius: 650, near: 300 },
  { name: 'Medium', ratio: 1, shadow: 2048, smooth: 0, bloom: true, ao: { samples: 8, strength: 0.85 }, detail: 1, cars: 18, peds: 10, parkedSkip: 2, lamps: 4, radius: 850, near: 400 },
  { name: 'High', ratio: 1, shadow: 2048, smooth: 4, bloom: true, ao: { samples: 12, strength: 1 }, detail: 2, cars: 22, peds: 12, parkedSkip: 2, lamps: 5, radius: 1000, near: 460 },
  { name: 'Ultra', ratio: 1.5, shadow: 4096, smooth: 4, bloom: true, ao: { samples: 16, strength: 1 }, detail: 2, cars: 28, peds: 26, parkedSkip: 1, lamps: 6, radius: 1200, near: 520 },
];
const store = {
  load() { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; } },
  save(d) { try { localStorage.setItem(SAVE_KEY, JSON.stringify(d)); } catch { /* private mode: play without saving */ } },
};

async function boot() {
  const saved = store.load();
  const settings = { quality: 2, volume: 0.8, vibration: true, sensitivity: 1, invertY: false, view: 'third', live: true, weather: 0, clock: false, ...(saved.settings || {}) };
  // ?quality=0..3 picks a preset for one run, for comparing them.
  const forced = new URLSearchParams(location.search).get('quality');
  const ownQuality = settings.quality;
  if (forced !== null && QUALITY[+forced]) settings.quality = +forced;
  const Q = QUALITY[settings.quality] || QUALITY[2];
  const canvas = document.getElementById('game');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); }
  catch { document.getElementById('boot').innerHTML = '<b>This browser could not start 3D graphics.</b><br>Try a current version of Chrome, Edge, Firefox or Safari, and switch on hardware acceleration in its settings.'; return; }
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.15, 1500);
  const bootEl = document.getElementById('boot');
  const world = await createWorld(THEME, { radius: Q.radius, onProgress: (t) => { bootEl.textContent = t; } }), tex = await makeTextures(THEME, world.tower);
  const places = makePlaces(); for (const p of Object.values(places)) { if (!p.indoor) p.y = world.groundAt(p.x, p.z); world.addPlace(p); }
  THEME.credit = world.credit;
  const uniforms = { night: { value: 0 } };
  // The real map: drawn by the map's own light renderer, a tile at a time.
  // Photo textures, from Medium quality up and only when the textures folder sits beside the game.
  const photos = Q.detail > 0 ? await loadPhotos(['plaster-painted', 'plaster-interior', 'tile-vitrified', 'wood-teak', 'asphalt-plain', 'pavers-interlock', 'dirt', 'grass-patchy', 'concrete-floor']) : {};
  tex.props = Q.detail > 0 ? await loadProps(['sofa-large', 'coffee-table', 'dining-table', 'dining-chair', 'cushion', 'potted-plant-b', 'plastic-chair', 'ac-outdoor-unit', 'dustbin', 'trash-bag', 'cardboard-box']) : {};
  const faceFill = new THREE.PointLight(0xffe6cc, 0, 7, 1.6), fillSide = new THREE.Vector3(); scene.add(faceFill);
  const skyLight = Q.detail > 0 ? await loadSkyLight(renderer) : null;      // photographed skies light the scene from Medium quality up
  const pm = (name, unit) => (photos[name] ? photoMaps(photos[name], unit) : null);
  tex.photo = { plaster: pm('plaster-painted', 3), interior: pm('plaster-interior', 3), tile: pm('tile-vitrified', 0.6), wood: pm('wood-teak', 1.2) };
  const view = new WorldView(THREE, world.map, scene, { near: Q.near });
  if (Object.keys(photos).length) { const old = view.uniforms.uGround.value; view.uniforms.uGround.value = photoGround(old, photos, { 0: 'asphalt-plain', 1: 'pavers-interlock', 2: 'dirt', 3: 'grass-patchy', 6: 'concrete-floor' }, Q.detail > 1 ? 1024 : 512); old.dispose(); }
  while (view.update(world.spawn.x, world.spawn.z) > 0) { /* build everything round the start before the first frame */ }
  const boards = buildBoards(world); scene.add(boards.group);
  const dressing = buildDressing(world, boards.boards, [0, 0.6, 1, 1.3][settings.quality] ?? 1, tex.props); scene.add(dressing);
  const air = createAir(scene, { halos: Q.detail ? 40 : 0, motes: [0, 160, 260][Q.detail] });
  const towerView = buildTower(world.tower, tex, uniforms, Q.detail); scene.add(towerView.group);
  const sky = new Sky(scene, renderer);
  // Rigged characters load from the characters/ folder when they are there. ?player=id swaps the player's model for a check.
  const cast = THEME.characters, pick = new URLSearchParams(location.search).get('player');
  const [playerPack, homePack, ...streetPacks] = await Promise.all([pick || cast.player, cast.home?.id, ...cast.street].map((id) => loadCharacter(id)));
  const player = new Player(THEME, world, playerPack); scene.add(player.group);
  // Each street walker may have a lighter model for distance, named <id>_far.
  await Promise.all(streetPacks.map(async (p, i) => { if (p) p.far = await loadCharacter(`${cast.street[i]}_far`); }));
  const traffic = new Traffic(scene, world, THEME, tex, Q, Q.detail > 0 ? streetPacks.filter(Boolean) : []);
  // Someone at home: she stands in the living room of the flat.
  const home = cast.home && makePerson(homePack, { skin: 0xb9805a, top: 0xc75b7a, legs: 0xe9e2d0, kurta: true, longHair: true, height: 0.95, shoes: 0xd8d2c6 });
  if (home) { const T = world.tower, [hx, hz] = T.toWorld(7.4, 5.2); home.root.position.set(hx, T.levelY(7), hz); home.root.rotation.y = T.heading + 2.6; scene.add(home.root); }
  const input = new Input(canvas), audio = new Audio(), hud = new Hud(THEME, world);
  // Tests pick their own feed address, so an automated run never goes online by accident.
  const live = new Live(scene, { sky, traffic, settings, base: TEST ? new URLSearchParams(location.search).get('feed') : THEME.liveFeed });
  const post = createPost(renderer, scene, camera, Q.smooth, Q.ao);
  const R = rng(Date.now() & 0xffff);

  // A few real lights that hop to whichever street lamps are nearest, plus the player's headlights.
  const lampLights = Array.from({ length: Q.lamps }, () => { const l = new THREE.PointLight(0xffb469, 0, 26, 1.5); scene.add(l); return l; });
  const LAMP = new THREE.Color(0xffb469), ROOM = new THREE.Color(0xffe6c4);
  const roomLights = world.tower.lights.map((l) => { const [wx, wz] = world.tower.toWorld(l.x, l.z); return new THREE.Vector3(wx, l.y - 0.5, wz); });
  const headlight = new THREE.SpotLight(0xfff1d6, 0, 70, 0.55, 0.7, 1.2); scene.add(headlight, headlight.target);

  // ---------- state ----------
  const state = { time: 0, hour: saved.hour ?? THEME.startHour, cash: saved.cash ?? 0, paused: true, started: false, camYaw: world.spawn.h, camPitch: 0.16, camDist: 0, camMode: 0, lookIdle: 9, fps: 60, ratio: Q.ratio, runs: saved.runs ?? 0, first: settings.view === 'first', carLook: 0, doorsUsed: saved.doorsUsed ?? 0, footTime: 0, driveTime: 0 };
  player.place(world.spawn.x, world.spawn.z, world.spawn.h, world.spawn.y);
  // A car waiting at the kerb next to the start point.
  const starter = traffic.spawn('sedan', world.spawn.car.x, world.spawn.car.z, world.spawn.car.h); starter.parked = true;

  // ---------- errands: something to do until the story arrives ----------
  // Stops are the shops the map lists, the society gates, and a few street corners further out.
  const spots = boards.boards.map((b) => ({ ...b.stop, name: `the ${b.kind}` }));
  for (const g of world.info.gates) { const r = world.map.nearestRoad(g.x, g.z, 40); if (r) spots.push({ x: r.laneX, z: r.laneZ, name: `Gate ${g.number}` }); }
  for (let k = 0; k < 14; k++) { const q = world.roads.random(world.spawn.x, world.spawn.z, 250, 800, () => R.next(), (g) => g.cls <= 6); if (q) spots.push({ x: q.x + q.dz * 1.5, z: q.z - q.dx * 1.5, name: world.map.streetName(q.x, q.z) || 'the street corner' }); }
  const marker = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.6, 0.2), toneMapped: false, transparent: true, opacity: 0.9 });
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xffa51f, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.06, 6, 40).rotateX(Math.PI / 2), ringMat); ring.position.y = 0.12;
  const beamMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.5, 26, 24, 1, true).translate(0, 13, 0), beamMat);
  marker.add(ring, beamMesh); scene.add(marker);
  const errand = { stage: 0, spot: null, from: null, pay: 0 };
  const setMarker = (s, drop) => { errand.spot = s; marker.position.set(s.x, world.groundAt(s.x, s.z), s.z); ringMat.color.setRGB(drop ? 0.2 : 3, drop ? 2.6 : 1.6, drop ? 2.4 : 0.2); beamMat.color.set(drop ? 0x19d3c5 : 0xffa51f); };
  const nextErrand = () => {
    let s; do { s = R.pick(spots); } while (Math.hypot(s.x - player.x, s.z - player.z) < 60 && spots.length > 1);
    errand.stage = 0; setMarker(s, false);
  };
  nextErrand();

  // ---------- story ----------
  // At the club Sukriti wears her party sari when that model is in the folder; otherwise the one from home.
  const castPacks = Object.fromEntries(await Promise.all(CAST_IDS.map(async (id) => [id, await loadCharacter(id === 'wife' ? 'sonakshi_sari' : id)])));
  const mission = new LaalBahi({ packs: { ...castPacks, wife: castPacks.wife || homePack }, scene, world, places, tex, theme: THEME, player, hud, audio, input, state, sky: () => sky, save: () => persist() }, saved.mission);
  // Street dressing keeps clear of where the story's people stand and of the doors the player walks up to.
  for (const n of Object.values(mission.people)) if (!n.place) dressing.userData.clearAround(n.x, n.z, 4);
  for (const p of Object.values(places)) if (!p.indoor) { const [fx, fz] = p.toWorld(0, p.hd + 1.5); dressing.userData.clearAround(fx, fz, Math.max(3, p.hw + 1)); }
  const STILL = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, lookDX: 0, lookDY: 0, run: false, throttle: 0, brake: 0, steer: 0, handbrake: false, horn: false, lookBack: false };
  let goal = null, roomLit = [];

  // ---------- menus ----------
  const applySettings = (what) => {
    input.vibration = settings.vibration; input.sensitivity = settings.sensitivity; input.invertY = settings.invertY; audio.setVolume(settings.volume);
    const q = QUALITY[settings.quality]; state.ratio = q.ratio; sky.setShadowSize(q.shadow); post.bloom.enabled = q.bloom; resize();
    if (what === 'view') setView(settings.view === 'first', false);
    if (what === 'quality') hud.toast('Some graphics changes apply the next time you open the game.');
    live.tick = 0; persist();
  };
  /** First person or over the shoulder. The choice is saved. */
  const setView = (first, say = true) => {
    state.first = first; settings.view = first ? 'first' : 'third'; state.carLook = 0; state.camDist = 0; state.camPitch = clamp(state.camPitch, -0.35, 0.6);
    if (say) { hud.toast(first ? 'First person view' : 'Third person view'); audio.tick(); persist(); }
  };
  const persist = () => store.save({ settings: forced !== null ? { ...settings, quality: ownQuality } : settings, cash: state.cash, hour: state.hour, runs: state.runs, doorsUsed: state.doorsUsed, mission: mission.data(), x: player.vehicle ? player.vehicle.x : player.x, z: player.vehicle ? player.vehicle.z : player.z });
  const resume = () => { input.clicked = false; state.paused = false; state.started = true; menu.hide(); audio.start(); audio.suspend(false); input.lockPointer(); document.body.classList.add('playing'); };
  const pause = () => { if (!state.started) return; city.hide(); input.pressedKeys.clear(); THEME.perf = `${Math.round(state.fps)} frames a second on ${QUALITY[settings.quality].name}`; state.paused = true; menu.show('pause'); audio.suspend(true); input.unlockPointer(); document.body.classList.remove('playing'); persist(); };
  const menu = new Menu(THEME, settings, {
    play: () => { resume(); if (mission.night.due()) mission.night.start(); else hud.toast(mission.event ? 'Jhilmil ki Christmas abhi chal rahi hai. Raghu wait kar raha hai.' : mission.active ? 'Raghu ka phone: "Bhai, neeche aa. Gate 3, chai stall. Teen raat ka hisaab hai."' : 'You are home. Take the lift or the stairs down, then follow the orange beam.'); },
    event: () => { resume(); mission.night.toggle(); }, eventItem: () => mission.night.item(),
    story: () => mission.toggle(), storyItem: () => mission.storyItem(),
    resume, settings: applySettings, tick: () => audio.tick(), rumble: () => input.rumble(0.6, 0.6, 180),
    reset: () => { mission.leaveInterior(); if (player.vehicle) player.exit(scene); player.place(world.spawn.x, world.spawn.z, world.spawn.h, world.spawn.y); resume(); },
  });
  menu.credits = () => live.credits;
  // The city from above: the game holds still while it is open, the sky keeps moving.
  const city = new Overhead(THEME, world, live, () => { city.hide(); resume(); });
  const openCity = () => { state.paused = true; audio.suspend(true); input.unlockPointer(); document.body.classList.remove('playing'); city.show(player, errand.spot ? [{ x: errand.spot.x, z: errand.spot.z, color: errand.stage ? '#19d3c5' : '#ffa51f' }] : []); };
  input.onDeviceChange = (pad) => hud.setPad(pad);
  input.onPad = (on, id) => {
    const name = /dualsense|0ce6|0df2/i.test(id) ? 'DualSense' : /dualshock|09cc|05c4|wireless controller/i.test(id) ? 'PlayStation controller' : /xbox|xinput/i.test(id) ? 'Xbox controller' : 'Game controller';
    menu.setPadName(on ? name : null); hud.toast(on ? `${name} connected` : 'Controller disconnected', on ? 'good' : '');
    if (on) audio.chime(true); else if (state.started && !state.paused) pause();
  };
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && !input.usingPad && state.started && !state.paused && !TEST) pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  canvas.addEventListener('click', () => { if (!state.paused) input.lockPointer(); });
  addEventListener('beforeunload', persist);

  function resize() {
    const w = innerWidth, h = innerHeight, ratio = Math.min(devicePixelRatio || 1, 2) * state.ratio;
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); post.resize(w, h, ratio);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);

  // ---------- simulation ----------
  const nearest = () => { let best = null, bd = 4 ** 2; for (const v of traffic.vehicles) { if (v.ai || Math.abs(v.y - player.y) > 1.5) continue; const d = (v.x - player.x) ** 2 + (v.z - player.z) ** 2; if (d < bd) { bd = d; best = v; } } return best; };
  traffic.onPedHit = (v, sp) => { if (v.driver) { audio.crash(sp * 0.6); input.rumble(0.7, 0.9, 200); } };
  let stepAcc = 0, lampTick = 0, saveTick = 0, slowFrames = 0, override = null;

  function simulate(dt, a, hit) {
    state.time += dt; state.hour = live.clock ?? (state.hour + (dt * THEME.minutesPerSecond) / 60) % 24;
    if (hit.time && live.clock != null) hud.toast('The clock follows real Noida time. Change it in Settings to skip ahead.');
    else if (hit.time) { state.hour = (state.hour + 3) % 24; hud.toast('Three hours later'); }
    mission.update(dt, hit); if (mission.busy) { a = STILL; hit = {}; }
    const v = player.vehicle, act = mission.action(), below = !!mission.where;
    world.update(dt);
    if (world.tower.lift.arrived) { world.tower.lift.arrived = false; audio.chime(true); }
    const liftAct = !v && world.tower.liftAction(player.x, player.z, player.y), doorAct = !v && !below && world.tower.doorAction(player.x, player.z, player.y, state.camYaw);
    if (v) state.driveTime += dt; else state.footTime += dt;
    if (hit.use && act) act.run();
    else if (hit.use && liftAct) { liftAct.go(); audio.door(); }
    else if (hit.use && doorAct) { if (doorAct.go()) { audio.door(); input.rumble(0.2, 0.1, 60); state.doorsUsed++; state.doorWait = 0; } else hud.toast('Step out of the doorway to close it'); }
    else if (hit.use && !below) {
      if (v) { if (v.speed < 3) { if (player.exit(scene)) audio.door(); else hud.toast('No room to get out here'); } else hud.toast('Slow down to get out'); }
      else { const n = nearest(); if (n) { player.enter(n); n.parked = false; audio.door(); state.lookIdle = 9; } }
    }
    if (hit.radio && player.vehicle) audio.toggleRadio();
    if (hit.view) setView(!state.first);
    if (hit.camera && state.first) hud.toast('Camera distance works in third person');
    else if (hit.camera) state.camMode = (state.camMode + 1) % 3;
    if (hit.look) { post.look = (post.look + 1) % LOOKS.length; hud.toast(`Look: ${LOOKS[post.look]}`); }

    if (player.vehicle) { const c = player.vehicle; c.throttle = a.throttle; c.brake = a.brake; c.steer = a.steer; c.handbrake = a.handbrake; c.lights = sky.night > 0.35; }
    player.step(dt, a, hit, state.camYaw, state.first);
    traffic.update(dt, state.time, player.vehicle || player, sky.night);
    for (const c of traffic.vehicles) c.step(dt, world);
    collideVehicles(traffic.vehicles);
    // Cars push a player on foot aside.
    if (!player.vehicle && !below) for (const c of traffic.vehicles) {
      if (Math.abs(c.x - player.x) + Math.abs(c.z - player.z) > 8) continue;
      for (const off of c.probes) { const cx = c.x + Math.sin(c.h) * off, cz = c.z + Math.cos(c.h) * off, dx = player.x - cx, dz = player.z - cz, d = Math.hypot(dx, dz), min = c.radius + 0.3; if (d < min && d > 1e-3) player.push(dx / d, dz / d, min - d); }
    }
    if (player.vehicle) { player.x = player.vehicle.x; player.z = player.vehicle.z; player.y = player.vehicle.y; player.h = player.vehicle.h; }

    // Errand: reach the beam, then carry the parcel to the next one.
    goal = mission.active ? mission.goal() : null;
    const s = goal ? null : errand.spot, speed = player.vehicle ? player.vehicle.speed : player.speed;
    if (s && Math.hypot(s.x - player.x, s.z - player.z) < 3.4 && speed < 5) {
      if (errand.stage === 0) {
        let t; do { t = R.pick(spots); } while (Math.hypot(t.x - s.x, t.z - s.z) < 110 && spots.length > 2);
        errand.pay = Math.round(Math.hypot(t.x - s.x, t.z - s.z) * 1.5 / 10) * 10 + 60; errand.stage = 1; setMarker(t, true);
        audio.chime(true); input.rumble(0.3, 0.5, 120); hud.toast(`Parcel picked up. Take it to ${t.name}, at the teal beam.`);
      } else {
        state.cash += errand.pay; state.runs++; audio.chime(true); input.rumble(0.5, 0.8, 250); hud.toast(`Delivered. ${THEME.currency}${errand.pay} earned.`, 'good'); nextErrand(); persist();
      }
    }
  }

  const setLens = (fov, near) => { if (Math.abs(camera.fov - fov) > 0.05 || camera.near !== near) { camera.fov = fov; camera.near = near; camera.updateProjectionMatrix(); } };
  /** Through the hero's own eyes. The body is hidden, so it can never block the view. */
  function firstPerson(dt, a, v, moved) {
    player.group.visible = false; state.camDist = 0;
    if (v) {
      const sp = v.speed, [sx, sy, sz] = v.T.seat, s = Math.sin(v.h), c = Math.cos(v.h);
      state.carLook = clamp(state.carLook - a.lookX * dt - a.lookDX, -2.3, 2.3);
      if (state.lookIdle > 1.2 && sp > 1.5) { state.carLook *= 1 - damp(3, dt); state.camPitch += (0.04 - state.camPitch) * damp(2, dt); }
      state.camPitch = clamp(state.camPitch, -0.7, 0.7); state.camYaw = wrapAngle(v.h + state.carLook);
      const yaw = a.lookBack ? v.h + Math.PI : state.camYaw, fx = sz + 0.12;
      camPos.set(v.x + c * sx + s * fx, v.y + eyeInCar(v), v.z - s * sx + c * fx);
      camTarget.set(Math.sin(yaw) * Math.cos(state.camPitch), -Math.sin(state.camPitch), Math.cos(yaw) * Math.cos(state.camPitch)).add(camPos);
    } else {
      state.camPitch = clamp(state.camPitch, -1.35, 1.35);
      const yaw = state.camYaw;
      camPos.set(player.x, player.y + eyeLevel(player.person), player.z);
      camTarget.set(Math.sin(yaw) * Math.cos(state.camPitch), -Math.sin(state.camPitch), Math.cos(yaw) * Math.cos(state.camPitch)).add(camPos);
    }
    camera.position.copy(camPos); camera.lookAt(camTarget);
    setLens(v ? 68 + clamp(v.speed / 45, 0, 1) * 10 : 72, 0.06);
  }
  // A plain dashboard and wheel, shown only from the driver's seat.
  const cockpit = new THREE.Group(), wheel = new THREE.Group(), dash = new THREE.Mesh(new THREE.BoxGeometry(1, 0.24, 0.34), new THREE.MeshStandardMaterial({ color: 0x24272b, roughness: 0.9 })), rubber = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.7 });
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.016, 8, 32), rubber), new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.035, 0.02), rubber), new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 16).rotateX(Math.PI / 2), rubber));
  const column = new THREE.Group(); column.rotation.x = 0.42; column.add(wheel); cockpit.add(dash, column); cockpit.visible = false;
  const eyeInCar = (v) => Math.min(v.T.seat[1] + 0.62, v.T.h - 0.22);
  let seen = null;
  function updateCockpit(v) {
    const show = state.first && !!v && !mission.shot; cockpit.visible = show;
    if (seen && (!show || seen !== v)) { seen.glass.visible = true; seen = null; }
    if (!show) return;
    seen = v; v.glass.visible = false;                              // the glass is a mirror from outside, so look past it from inside
    if (cockpit.parent !== v.shell) v.shell.add(cockpit);
    const [sx, , sz] = v.T.seat, eye = eyeInCar(v); dash.scale.x = v.T.wid - 0.22; dash.position.set(0, eye - 0.31, sz + 0.86); column.position.set(sx, eye - 0.27, sz + 0.52); wheel.rotation.z = v.steerVis * 1.6;
  }

  const camPos = new THREE.Vector3(), camTarget = new THREE.Vector3(), dir = new THREE.Vector3(), tmp = new THREE.Vector3();
  function updateCamera(dt, a) {
    const shot = mission.shot;
    if (shot) {                                                   // a conversation: cut to the speaker
      camera.position.set(shot.x, shot.y, shot.z); camera.lookAt(shot.tx, shot.ty, shot.tz); player.group.visible = Math.hypot(shot.x - player.x, shot.z - player.z) > 0.7; state.camDist = 0;
      setLens(shot.fov, 0.15); return;
    }
    const v = player.vehicle, moved = Math.abs(a.lookX) + Math.abs(a.lookDX) + Math.abs(a.lookY) + Math.abs(a.lookDY) > 0.002;
    state.lookIdle = moved ? 0 : state.lookIdle + dt;
    if (!(state.first && v)) state.camYaw = wrapAngle(state.camYaw - a.lookX * dt - a.lookDX);
    state.camPitch += a.lookY * dt + a.lookDY;
    if (state.first) { firstPerson(dt, a, v, moved); return; }
    state.camPitch = clamp(state.camPitch, -0.35, 1.1);
    let dist, height, fov = 58, yaw = state.camYaw;
    if (v) {
      const big = v.T.len > 6 ? 2 : 1, sp = v.speed;
      // Swing back behind the car when the player leaves the camera alone.
      if (state.lookIdle > 1.2 && sp > 1.5) { const back = v.forward < -1 ? v.h + Math.PI : Math.atan2(v.vx * 0.5 + Math.sin(v.h) * sp, v.vz * 0.5 + Math.cos(v.h) * sp); state.camYaw = lerpAngle(state.camYaw, back, damp(2.6, dt)); state.camPitch += (0.2 - state.camPitch) * damp(1.5, dt); }
      yaw = a.lookBack ? v.h + Math.PI : state.camYaw;
      dist = ([5.6, 8.2, 3.9][state.camMode] + sp * 0.035) * big; height = [1.35, 1.7, 1.15][state.camMode] * (big > 1 ? 2 : v.T.h / 1.5);
      fov = 58 + clamp(sp / 45, 0, 1) * 20;
      camTarget.set(v.x, v.y + height, v.z);
    } else {
      const inside = world.indoors(player.x, player.z, player.y);
      dist = inside ? [2.3, 2.9, 1.6][state.camMode] : [3.5, 5.2, 2.4][state.camMode]; if (inside) fov = 66; if (mission.where) dist = mission.where.camera * [1, 1.25, 0.7][state.camMode]; camTarget.set(player.x, player.y + 1.52, player.z);
      // Look over the right shoulder, as far out as the wall beside the hero allows.
      dir.set(-Math.cos(yaw), 0, Math.sin(yaw)); camTarget.addScaledVector(dir, Math.max(0, Math.min(0.32, world.raycast(camTarget, dir, 0.36) - 0.04)));
    }
    dir.set(-Math.sin(yaw) * Math.cos(state.camPitch), Math.sin(state.camPitch), -Math.cos(yaw) * Math.cos(state.camPitch));
    const free = world.raycast(camTarget, dir, dist);
    state.camDist = free < state.camDist ? free : lerp(state.camDist, free, damp(5, dt));
    camPos.copy(camTarget).addScaledVector(dir, Math.max(0.05, state.camDist - 0.15));
    // Stay above the ground behind the hero. Only surfaces below the hero's shoulders count: the floor of the storey above is a ceiling.
    camPos.y = Math.max(camPos.y, world.groundAt(camPos.x, camPos.z, Math.min(camPos.y + 0.3, camTarget.y - 0.6)) + 0.25);
    camera.position.copy(camPos); camera.lookAt(camTarget);
    // Backed into a corner there is no room to see the hero whole: hide them rather than fill the screen with a head.
    player.group.visible = !!v || state.camDist > (player.group.visible ? 0.6 : 0.75);
    setLens(camera.fov + (fov - camera.fov) * damp(4, dt), v || state.camDist > 3.2 ? 0.15 : 0.08);
  }

  // Street lamp heads the map renderer has drawn, read back from its meshes so the real lights sit exactly on them.
  const lampCache = new WeakMap(), M = new THREE.Matrix4();
  function lampsNear(x, z) {
    const out = [];
    for (const p of Object.values(places)) if (!p.indoor) for (const q of p.lights) { const [lx, lz] = p.toWorld(q.x, q.z), d = (lx - x) ** 2 + (lz - z) ** 2; if (d < 60 * 60) out.push([d, Object.assign(new THREE.Vector3(lx, p.y + q.y, lz), { lamp: q })]); }
    for (const s of view.shown.values()) {
      const t = s.tile; if (!s.group || Math.max(t.x - x, x - t.x - t.size, t.z - z, z - t.z - t.size) > 60) continue;
      let pts = lampCache.get(s.group);
      if (!pts) {
        pts = [];
        s.group.traverse((o) => { if (o.isInstancedMesh && o.geometry === view.shapes.head) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); pts.push(new THREE.Vector3(0, 7.35, 0.7).applyMatrix4(M)); } });
        lampCache.set(s.group, pts);
      }
      for (const p of pts) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < 80 * 80) out.push([d, p]); }
    }
    return out.sort((p, q) => p[0] - q[0]);
  }

  function updateLights(dt) {
    const night = sky.night; uniforms.night.value = night;
    renderer.toneMappingExposure = lerp(1.0, 1.0, night);
    lampTick -= dt;
    if (lampTick <= 0) {
      lampTick = 0.25; const n = QUALITY[settings.quality].lamps, f = tmp.set(player.x + Math.sin(state.camYaw) * 8, 0, player.z + Math.cos(state.camYaw) * 8);
      // Indoors the same few lights become ceiling lights; outdoors they sit on the nearest street lamps.
      const room = mission.where;
      if (room) {
        roomLit = room.lights.slice().sort((p, q) => { const [px, pz] = room.toLocal(player.x, player.z); return Math.hypot(p.x - px, p.z - pz) - Math.hypot(q.x - px, q.z - pz); });
        lampLights.forEach((l, i) => { const q = roomLit[i]; if (!q) { l.intensity = 0; return; } const [x, z] = room.toWorld(q.x, q.z); l.position.set(x, room.y + q.y, z); l.color.setHex(q.color); l.distance = q.distance; l.intensity = q.intensity * room.power; });
      } else if (world.indoors(player.x, player.z, player.y)) {
        const near = roomLights.map((p) => [(p.x - player.x) ** 2 + (p.z - player.z) ** 2 + ((p.y - player.y - 2.5) * 3) ** 2, p]).sort((p, q) => p[0] - q[0]);
        lampLights.forEach((l, i) => { l.position.copy(near[i][1]); l.color.copy(ROOM); l.distance = 11; l.intensity = 4.2; });
      } else {
        const near = lampsNear(f.x, f.z); air.setLamps(near.map((p) => p[1]));
        lampLights.forEach((l, i) => { const p = near[i]?.[1]; if (p) l.position.copy(p); if (p?.lamp) l.color.setHex(p.lamp.color); else l.color.copy(LAMP); l.distance = p?.lamp?.distance ?? 26; l.intensity = i < n && p ? night * (p.lamp?.intensity ?? 34) : 0; });
      }
    }
    const room = mission.where;
    if (room) {                                                   // no sky down here, and club lights move with the beat
      sky.sun.visible = false; const club = room === places.club; sky.hemi.intensity = club ? 1.5 - 0.7 * room.power : 0.9; scene.environmentIntensity = club ? 0.2 : 0.3;
      if (club) { sky.hemi.color.setHex(room.power < 1 ? 0x6f8fe0 : 0x9a86d8); sky.hemi.groundColor.setHex(0x2a2440); }                 // a blackout goes blue, not black
      lampLights.forEach((l, i) => { const q = roomLit[i]; if (q) l.intensity = q.intensity * room.power * (q.beat ? 0.72 + 0.4 * Math.sin(state.time * 6.6 + q.beat * 2) : 1); });
    } else sky.sun.visible = true;
    const v = player.vehicle;
    if (v && v.lights) { headlight.intensity = 520; headlight.position.set(v.x + Math.sin(v.h) * (v.T.len / 2), v.y + 0.75, v.z + Math.cos(v.h) * (v.T.len / 2)); headlight.target.position.set(v.x + Math.sin(v.h) * 30, 0, v.z + Math.cos(v.h) * 30); }
    else headlight.intensity = 0;
    ring.rotation.y += dt * 0.8; marker.scale.y = 1; beamMat.opacity = (0.13 + 0.05 * Math.sin(state.time * 3)) * clamp((Math.hypot(marker.position.x - player.x, marker.position.z - player.z) - 2.5) / 14, 0, 1);   // gone by the time the player stands in it
  }

  function updateHud(a, dt = 0) {
    const act = mission.action(), target = goal?.targets[0]; document.body.classList.toggle('talking', !!mission.talk);
    marker.visible = goal ? !!target && !mission.busy : true;
    if (target) { marker.position.set(target.x, world.groundAt(target.x, target.z), target.z); ringMat.color.setRGB(3, 0.6, 1.4); beamMat.color.set(0xa8325e); } else if (!goal) setMarker(errand.spot, !!errand.stage);
    const v = player.vehicle, near = !v && !mission.where && nearest(), liftAct = !v && world.tower.liftAction(player.x, player.z, player.y), doorAct = !v && !mission.where && world.tower.doorAction(player.x, player.z, player.y, state.camYaw);
    // The first two doors teach the button. After that a shut door only reminds a player who stands at it for a while.
    state.doorWait = doorAct && !doorAct.door.open ? (state.doorWait || 0) + dt : 0;
    const showDoor = doorAct && (state.doorsUsed < 4 || state.doorWait > 3);
    const offer = act?.label || liftAct?.label || (showDoor && doorAct.label) || (near && !doorAct && `Drive the ${near.T.name.toLowerCase()}`) || '';
    // Reminders of the basic keys step aside once the player has had time to learn them. The pause menu keeps the full list.
    const prompts = mission.busy ? [] : v ? (state.driveTime < 40 ? [['use', 'Get out'], ['handbrake', 'Handbrake'], ['horn', 'Horn'], ['radio', 'Radio'], ['view', 'First or third person']] : []) : state.footTime < 60 ? [['run', 'Run'], ['jump', 'Jump'], ['view', 'First or third person'], ['city', 'City from above']] : [];
    const upstairs = !v && player.y > 3 && world.tower.contains(player.x, player.z, 0.3);
    const d = errand.spot ? Math.round(Math.hypot(errand.spot.x - player.x, errand.spot.z - player.z)) : 0;
    hud.update({
      district: world.district(player.x, player.z), street: world.placeName(player.x, player.z, player.y), hour: state.hour, cash: state.cash, driving: !!v, kmh: v ? v.speed * 3.6 : 0, rev: v ? clamp(Math.abs(v.forward) / v.T.top, 0, 1) : 0,
      car: v ? v.T.name : '', radio: audio.radioOn ? ['Raat FM', 'Bijli Beats'][audio.station] : '', prompts, offer: mission.busy ? '' : offer, player, heading: state.first && !v ? state.camYaw : player.h,
      task: upstairs ? (goal ? 'Lift ya seedhi se neeche jao. Phir: ' + goal.text : 'Take the lift or the stairs down to the street') : goal ? goal.text + (target ? ` · ${Math.round(Math.hypot(target.x - player.x, target.z - player.z))} m` : '') : errand.stage === 0 ? `Delivery run: collect the parcel from ${errand.spot.name} · ${d} m` : `Deliver the parcel to ${errand.spot.name} · ${d} m · ${THEME.currency}${errand.pay}`,
      blips: goal ? goal.targets.map((t) => ({ ...t, color: '#ff5f9a' })) : errand.spot ? [{ x: errand.spot.x, z: errand.spot.z, color: errand.stage ? '#19d3c5' : '#ffa51f' }] : [],
    });
  }

  function frame(dt, render = true) {
    const a = input.poll(); let hit = input.hit;
    if (override) Object.assign(a, override.a), Object.assign(hit, override.hit || {});
    if (menu.open) { menu.input(hit); hit = {}; }                    // a button that worked the menu must not also act in the game
    else if (city.open) city.input(a, hit, dt, input.usingPad, input.keys);
    else if (hit.pause) pause();
    else if (hit.city && !state.paused) openCity();
    if (!state.paused) {
      stepAcc = Math.min(stepAcc + dt, 0.1);
      let first = true;
      while (stepAcc >= 1 / 60) { simulate(1 / 60, a, first ? hit : {}); first = false; stepAcc -= 1 / 60; }
      const v = player.vehicle;
      if (v && v.impact > 1.2) { audio.crash(v.impact); input.rumble(clamp(v.impact / 12, 0.2, 1), clamp(v.impact / 9, 0.2, 1), 120 + v.impact * 14); }
      for (const c of traffic.vehicles) { if (c !== v && c.impact > 2.5 && (c.x - player.x) ** 2 + (c.z - player.z) ** 2 < 900) audio.crash(c.impact * 0.5); c.impact = 0; }
      if (v && v.slip > 0.5 && v.speed > 6) input.rumble(0.25, 0, 60);
      if (player.stepSound) audio.step(player.speed > 3);
      const honk = traffic.vehicles.some((c) => c.ai?.honk && (c.x - player.x) ** 2 + (c.z - player.z) ** 2 < 1600);
      audio.update({ driving: !!v, rev: v ? Math.abs(v.forward) / v.T.top : 0, throttle: v ? v.throttle : 0, speed: v ? v.speed : 0, slip: v ? v.slip : 0, horn: (v && a.horn) || honk, night: sky.night, rain: live.fx?.rain, indoors: !!mission.where || world.indoors(player.x, player.z, player.y), club: mission.where === places.club ? 0.42 * places.club.power : 0 });
      updateCamera(dt, a); updateCockpit(v); updateHud(a, dt);
      saveTick += dt; if (saveTick > 20) { saveTick = 0; persist(); }
    } else if (!state.started) {
      // Slow fly-round behind the title.
      const t = performance.now() / 1000 * 0.04 + 2.6, T = world.tower; camera.position.set(T.x + Math.sin(t) * 150, 92 + Math.sin(t * 2) * 10, T.z + Math.cos(t) * 150); camera.lookAt(T.x, 30, T.z);
      state.time += dt; traffic.update(dt, state.time, player, sky.night); for (const c of traffic.vehicles) c.step(dt, world); collideVehicles(traffic.vehicles);
      player.person.animate(dt, 0, 'ground');
    }
    if (!!mission.event !== state.nightOn) live.holdClock(state.nightOn = !!mission.event); state.hour = live.clock ?? state.hour;       // a dated night keeps its own hour
    live.update(dt, state.hour, state.time, camera, !!mission.where || world.indoors(camera.position.x, camera.position.z, camera.position.y - 1.5)); city.draw(dt, performance.now() / 1000, input.usingPad);
    sky.update(state.hour, state.time, state.started ? player : camera.position);
    const inRoom = state.started && world.indoors(player.x, player.z, player.y);
    skyLight?.apply(scene, state.hour, inRoom);
    // Indoors, a soft warm light rides beside the camera so faces are lit from the front, not only from the ceiling.
    faceFill.intensity += ((inRoom ? 2.2 : 0) - faceFill.intensity) * Math.min(1, dt * 4);
    if (faceFill.intensity > 0.01) { faceFill.position.copy(camera.position).add(fillSide.set(0.9, 0.15, 0).applyQuaternion(camera.quaternion)); }
    const focus = state.started ? player : world.tower;
    world.stream(focus.x, focus.z); view.update(focus.x, focus.z); view.setNight(sky.night); boards.update(sky.night);
    if (home) { const near = Math.abs(player.y - home.root.position.y) < 6 && (player.x - home.root.position.x) ** 2 + (player.z - home.root.position.z) ** 2 < 40 * 40; home.root.visible = near; if (near) home.animate(dt, 0, 'ground'); }   // drawn only from her own floor
    towerView.update(dt, sky.night); updateLights(dt); air.update(state.time, sky.night, camera, state.started && world.indoors(player.x, player.z, player.y));
    if (render && !city.open) { renderer.info.reset(); post.render(state.time, sky.night, player.vehicle ? clamp(player.vehicle.speed / 45, 0, 1) : 0); }
  }

  applySettings();
  bootEl.remove(); document.body.classList.add('ready');

  if (TEST) {
    // Hooks for automated checks: the clock only moves when a test steps it.
    window.__game = { THREE, dressing, mission, places, tower: world.tower, home, packs: { player: playerPack, home: homePack }, view, boards, spots, camera, state, player, traffic, world, sky, settings, renderer, errand, post, menu, input, live, city,
      play: () => { resume(); },
      step: (n = 1, dt = 1 / 60, a = {}, hit = {}) => { for (let i = 0; i < n; i++) { override = { a, hit: i === 0 ? hit : {} }; frame(dt, false); } override = null; },
      render: () => { frame(0, true); return renderer.info.render; },
      // A still from a fixed camera, for before-and-after comparisons.
      shot: (p, t, fov = 60) => { frame(0, false); camera.fov = fov; camera.updateProjectionMatrix(); camera.position.set(...p); camera.lookAt(...t); player.group.visible = true; renderer.info.reset(); post.render(state.time, sky.night, 0); return renderer.info.render; },
      setHour: (h) => { state.hour = h; }, look: (yaw, pitch) => { state.camYaw = yaw; state.camPitch = pitch; state.lookIdle = 0; } };
    return;
  }
  let last = performance.now();
  renderer.setAnimationLoop(() => {
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
    frame(dt);
    // If the machine struggles, drop the render resolution a notch instead of stuttering.
    state.fps = lerp(state.fps, 1 / Math.max(dt, 0.001), 0.05);
    slowFrames = state.fps < 38 && !state.paused ? slowFrames + 1 : 0;
    if (slowFrames > 240 && state.ratio > 0.55) { state.ratio = Math.max(0.55, state.ratio - 0.15); slowFrames = 0; resize(); }
  });
}
boot().catch((e) => { console.error(e); const b = document.getElementById('boot'); if (b) b.textContent = 'The game could not start: ' + e.message; });
