// Opens the built index.html straight from disk, the way a player would, and plays for a few seconds.
// Run: npm run build && npm run test:browser   (needs Playwright with Chromium installed)
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/')('playwright')); }
const page = pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), '../../index.html')).href + '?test';

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await p.goto(page, { timeout: 120000 });
await p.waitForFunction(() => window.__game, null, { timeout: 120000 });

const r = await p.evaluate(() => {
  const g = window.__game, pl = g.player, out = {};
  g.play(); g.step(30);
  out.draw = { ...g.render() };
  out.start = document.querySelector('#hud .street').textContent;
  const x0 = pl.x, z0 = pl.z; g.look(g.tower.heading + Math.PI, 0.2);
  g.step(150, 1 / 60, { moveY: 1, moveX: 0 }); out.walked = Math.hypot(pl.x - x0, pl.z - z0);
  g.step(2); out.indoors = document.querySelector('#hud .street').textContent;
  // Looking straight down in the corridor keeps the camera under the ceiling and the hero in view.
  { const [x, z] = g.tower.toWorld(6, 0); pl.place(x, z, 0, g.tower.levelY(7)); out.high = 0; out.lost = 0; for (let i = 0; i < 8; i++) { g.look(i * 0.785, 1.1); g.step(40); out.high = Math.max(out.high, g.camera.position.y - pl.y); if (!pl.group.visible) out.lost++; } }
  { const c = g.world.spawn.car, v = g.traffic.vehicles.find((q) => !q.ai && Math.hypot(q.x - c.x, q.z - c.z) < 3); pl.place(v.x, v.z - 2.5, 0, 21.18); pl.grounded = false; g.step(1, 1 / 60, {}, { use: true }); out.carFromAbove = !!pl.vehicle; }
  // The front door: shut, opened with one press, shut with the next.
  { const [x, z] = g.tower.toWorld(6, 2.1), door = g.tower.doors[0], offer = () => document.querySelector('#hud .offer.on span')?.textContent; pl.place(x, z, 0, g.tower.levelY(7)); g.look(g.tower.heading + Math.PI, 0.1); g.step(2);
    out.door = [offer(), door.open]; g.step(1, 1 / 60, {}, { use: true }); g.step(40); out.door.push(offer(), door.open); g.step(1, 1 / 60, {}, { use: true }); out.door.push(door.open);
    g.state.doorsUsed = 9; g.step(5); out.door.push(offer() || 'quiet'); }
  // First person: eyes at head height, body hidden, and back again.
  g.step(1, 1 / 60, {}, { view: true }); g.step(3); out.first = { eye: g.camera.position.y - pl.y, hidden: !pl.group.visible, saved: g.settings.view };
  g.step(1, 1 / 60, {}, { view: true }); g.step(60); out.third = pl.group.visible && !g.state.first;
  // Ride the lift down.
  const [lx, lz] = g.tower.toWorld(-2.8, -2.2); pl.place(lx, lz, 0, g.tower.levelY(7));
  g.step(2); g.step(1, 1 / 60, {}, { use: true }); g.step(900); out.liftY = pl.y;
  // Then out to the car parked in front of the tower.
  const car = g.world.spawn.car; pl.place(car.x, car.z - 2.2, 0); g.step(5);
  g.step(1, 1 / 60, {}, { use: true }); out.inCar = !!pl.vehicle;
  if (pl.vehicle) { g.step(30); const v = pl.vehicle, p = new g.THREE.Vector3(); let top = null; pl.group.traverse((o) => { if (o.isBone && /^head$/i.test(o.name)) top = o; }); pl.group.updateWorldMatrix(true, true); out.headroom = top ? v.y + v.T.h - top.getWorldPosition(p).y : 1; }
  g.step(60, 1 / 60, { throttle: 0, brake: 1, steer: 0 }); g.step(60, 1 / 60, { throttle: 0, brake: 0, steer: 0, handbrake: true });
  const road = g.world.map.nearestRoad(-250, -5, 80, 4); pl.vehicle.place(road.laneX, road.laneZ, road.heading); g.step(2);
  out.mainRoad = document.querySelector('#hud .street').textContent;
  g.step(240, 1 / 60, { throttle: 1, brake: 0, steer: 0 }); out.kmh = pl.vehicle.speed * 3.6;
  const h0 = pl.vehicle.h; g.step(30, 1 / 60, { throttle: 0.3, steer: 1 }); out.turnedRight = pl.vehicle.h < h0;
  g.step(600, 1 / 60, { throttle: 0, brake: 0, steer: 0, handbrake: true }); out.stopped = pl.vehicle.speed;
  g.step(1, 1 / 60, {}, { use: true }); out.gotOut = !pl.vehicle;
  g.step(3600);
  const ai = g.traffic.vehicles.filter((v) => v.ai);
  out.traffic = { cars: ai.length, moving: ai.filter((v) => v.speed > 1).length, broken: g.traffic.vehicles.filter((v) => !isFinite(v.x + v.z + v.h)).length };
  out.peds = g.traffic.peds.length; out.tiles = g.world.map.tiles.size;
  out.credit = (g.menu.show('pause'), document.querySelector('#menu .credit').textContent); g.menu.hide();
  out.hud = document.querySelector('#hud .street').textContent;
  g.setHour(22); g.step(2); g.render(); out.night = g.sky.night;
  return out;
});
// A packed rigged model takes the place of the built-in player figure, and plays its clips.
const { writeFileSync, rmSync, mkdirSync } = await import('node:fs');
const { pack, writeList } = await import('../../tools/pack-character.mjs'); const { sampleRig } = await import('../fixtures/sample-rig.mjs');
const dir = join(dirname(fileURLToPath(import.meta.url)), '../../characters'), sample = join(dir, 'test-sample.js');
mkdirSync(dir, { recursive: true }); writeFileSync(sample, pack(sampleRig(), 'test-sample', 1.7)); writeList(dir);
let rig;
try {
  await p.goto(page + '&player=test-sample', { timeout: 120000 });
  await p.waitForFunction(() => window.__game, null, { timeout: 120000 });
  rig = await p.evaluate(() => {
    const g = window.__game, pl = g.player, per = pl.person; g.play(); g.step(10);
    const out = { rigged: !!per.pack, clips: Object.keys(per.actions || {}), idle: per.now, skinned: 0 };
    per.root.traverse((o) => { if (o.isSkinnedMesh) out.skinned++; });
    const box = new g.THREE.Box3().setFromObject(per.root); out.tall = box.max.y - box.min.y;
    g.look(g.tower.heading + Math.PI, 0.2); let steps = 0;
    for (let i = 0; i < 120; i++) { g.step(1, 1 / 60, { moveY: 1, moveX: 0 }); if (pl.stepSound) steps++; }
    out.walking = per.now; out.steps = steps; out.home = !!g.home; g.render();
    return out;
  });
} finally { rmSync(sample); writeList(dir); }
console.log(JSON.stringify(rig));
await browser.close();
console.log(JSON.stringify(r, null, 1));
assert.deepEqual(errors, []);
assert.equal(r.start, 'Home · Balcony'); assert.equal(r.indoors, 'Home');
assert.ok(r.walked > 3, 'player walks');
assert.ok(r.high < 2.8 && r.lost === 0, `the camera stays under the ceiling (${r.high.toFixed(2)} m) with the hero in view`);
assert.equal(r.carFromAbove, false, 'a car on the street cannot be entered from floor 7');
assert.deepEqual(r.door, ['Open the front door', false, 'Close the front door', true, false, 'quiet']);
assert.ok(r.first.eye > 1.3 && r.first.eye < 1.8 && r.first.hidden && r.first.saved === 'first' && r.third, 'first person and back');
assert.ok(Math.abs(r.liftY - 0.18) < 0.01, 'lift reaches the ground floor');
assert.ok(r.inCar, 'player gets into the car');
assert.ok(r.headroom > 0.05, `the driver sits inside the car, not on it (${r.headroom.toFixed(2)} m under the roof)`);
assert.ok(r.kmh > 40, 'car accelerates');
assert.ok(r.turnedRight, 'steering right turns right');
assert.ok(r.stopped < 1 && r.gotOut, 'car stops and player gets out');
assert.ok(r.traffic.cars > 10 && r.traffic.moving > 3 && r.traffic.broken === 0, 'traffic keeps flowing');
assert.ok(r.night > 0.9 && r.hud.length > 0);
assert.ok(r.tiles >= 9, 'the real map is loaded');
assert.match(r.credit, /OpenStreetMap contributors/);
assert.ok(rig.rigged && rig.skinned === 1 && rig.idle === 'idle' && rig.walking === 'walk', 'the packed model replaces the built-in figure');
assert.ok(Math.abs(rig.tall - 1.7) < 0.05 && rig.steps >= 2 && rig.home, 'it is scaled to its height and reports footsteps');
console.log('browser smoke test passed');
