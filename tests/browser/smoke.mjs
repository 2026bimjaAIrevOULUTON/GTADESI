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
  const x0 = pl.x, z0 = pl.z; g.look(Math.PI, 0.2);
  g.step(90, 1 / 60, { moveY: 1, moveX: 0, run: true }); out.walked = Math.hypot(pl.x - x0, pl.z - z0);
  g.step(60, 1 / 60, { moveY: -1, moveX: 0 }); g.step(40);
  g.step(1, 1 / 60, {}, { use: true }); out.inCar = !!pl.vehicle;
  g.step(240, 1 / 60, { throttle: 1, brake: 0, steer: 0 }); out.kmh = pl.vehicle.speed * 3.6;
  const h0 = pl.vehicle.h; g.step(30, 1 / 60, { throttle: 0.3, steer: 1 }); out.turnedRight = pl.vehicle.h < h0;
  g.step(600, 1 / 60, { throttle: 0, brake: 0, steer: 0, handbrake: true }); out.stopped = pl.vehicle.speed;
  g.step(1, 1 / 60, {}, { use: true }); out.gotOut = !pl.vehicle;
  g.step(3600);
  const ai = g.traffic.vehicles.filter((v) => v.ai);
  out.traffic = { cars: ai.length, moving: ai.filter((v) => v.speed > 1).length, broken: g.traffic.vehicles.filter((v) => !isFinite(v.x + v.z + v.h)).length };
  out.peds = g.traffic.peds.length;
  out.hud = document.querySelector('#hud .street').textContent;
  g.setHour(22); g.step(2); g.render(); out.night = g.sky.night;
  return out;
});
await browser.close();
console.log(JSON.stringify(r, null, 1));
assert.deepEqual(errors, []);
assert.ok(r.walked > 5, 'player walks');
assert.ok(r.inCar, 'player gets into the car');
assert.ok(r.kmh > 40, 'car accelerates');
assert.ok(r.turnedRight, 'steering right turns right');
assert.ok(r.stopped < 1 && r.gotOut, 'car stops and player gets out');
assert.ok(r.traffic.cars > 10 && r.traffic.moving > 3 && r.traffic.broken === 0, 'traffic keeps flowing');
assert.ok(r.night > 0.9 && r.hud.length > 0);
console.log('browser smoke test passed');
