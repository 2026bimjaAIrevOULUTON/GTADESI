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
await p.goto(page);
await p.waitForFunction(() => window.__game, null, { timeout: 120000 });

const r = await p.evaluate(() => {
  const g = window.__game, pl = g.player, out = {};
  g.play(); g.step(30);
  out.draw = { ...g.render() };
  out.start = document.querySelector('#hud .street').textContent;
  const x0 = pl.x, z0 = pl.z; g.look(g.tower.heading + Math.PI, 0.2);
  g.step(150, 1 / 60, { moveY: 1, moveX: 0 }); out.walked = Math.hypot(pl.x - x0, pl.z - z0);
  g.step(2); out.indoors = document.querySelector('#hud .street').textContent;
  // Ride the lift down.
  const [lx, lz] = g.tower.toWorld(-2.8, -2.2); pl.place(lx, lz, 0, g.tower.levelY(7));
  g.step(2); g.step(1, 1 / 60, {}, { use: true }); g.step(900); out.liftY = pl.y;
  // Then out to the car parked in front of the tower.
  const car = g.world.spawn.car; pl.place(car.x, car.z - 2.2, 0); g.step(5);
  g.step(1, 1 / 60, {}, { use: true }); out.inCar = !!pl.vehicle;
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
await browser.close();
console.log(JSON.stringify(r, null, 1));
assert.deepEqual(errors, []);
assert.equal(r.start, 'Home · Balcony'); assert.equal(r.indoors, 'Home');
assert.ok(r.walked > 3, 'player walks');
assert.ok(Math.abs(r.liftY - 0.18) < 0.01, 'lift reaches the ground floor');
assert.ok(r.inCar, 'player gets into the car');
assert.ok(r.kmh > 40, 'car accelerates');
assert.ok(r.turnedRight, 'steering right turns right');
assert.ok(r.stopped < 1 && r.gotOut, 'car stops and player gets out');
assert.ok(r.traffic.cars > 10 && r.traffic.moving > 3 && r.traffic.broken === 0, 'traffic keeps flowing');
assert.ok(r.night > 0.9 && r.hud.length > 0);
assert.ok(r.tiles >= 9, 'the real map is loaded');
assert.match(r.credit, /OpenStreetMap contributors/);
console.log('browser smoke test passed');
