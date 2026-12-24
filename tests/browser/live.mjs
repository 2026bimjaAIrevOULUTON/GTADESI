// The live world in the built game: with a working feed, with a broken one, and with none. No real internet is used.
// Run: npm run build && npm run test:browser
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/')('playwright')); }
const page = pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), '../../index.html')).href + '?test';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function open(feed, answer) {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } }), p = await ctx.newPage(), errors = [], asked = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route(/^https?:/, (r) => { asked.push(r.request().url()); return answer ? answer(r) : r.abort(); });
  await p.goto(page + feed); await p.waitForFunction(() => window.__game, null, { timeout: 90000 });
  return { p, errors, asked, close: () => ctx.close() };
}
const now = Date.now(), orbit = (k) => ({ name: k ? `SL-${k}` : 'ISS (ZARYA)', epoch: now - 3600000, n: 15.1, e: 0.001, i: 60, node: k * 9, peri: 0, m: k * 31, drag: 0 });
const files = { 'weather.json': { at: now - 1200000, tempC: 27, humidity: 93, windKph: 20, windDeg: 100, visibilityM: 2400, cloud: 1, rainRate: 0.9, storm: false, fogReported: false, dust: false }, 'satellites.json': { at: now - 1200000, list: Array.from({ length: 60 }, (_, k) => orbit(k)) }, 'beats.json': { at: now, list: [{ id: 'x', kind: 'weather' }] } };
const FEED = '&feed=' + encodeURIComponent('https://feed.test/');

const working = open(FEED, (r) => r.fulfill({ json: files[r.request().url().split('/').pop()], headers: { 'access-control-allow-origin': '*' } })).then(async (t) => {
  await t.p.evaluate(() => { const g = window.__game; g.play(); g.step(2); }); await t.p.waitForFunction(() => window.__game.live.feed.saved.beats);
  const r = await t.p.evaluate(() => {
    const g = window.__game, out = {}; g.live.tick = 0; g.step(400); out.source = g.live.source; out.text = g.live.text; out.rain = g.live.fx.rain; out.real = g.live.realOrbits; out.air = g.live.air.length;
    // Weather order: a scene, then the player's own setting, then a story beat, then the real report.
    const L = g.live, now = () => { L.tick = 0; g.step(1); return `${L.source} ${L.text}`; }, order = []; out.beats = L.beats?.list.length; L.suggest('fog'); order.push(now()); g.settings.weather = 1; order.push(now()); L.force('rain'); order.push(now()); L.force(null); g.settings.weather = 0; L.suggest(null); order.push(now()); out.order = order; g.settings.live = false; out.off = L.beats; g.settings.live = true; L.fx = null; L.tick = 0; g.step(2);
    const c = g.world.spawn.car; g.player.place(c.x, c.z - 3, 0); g.step(3); g.render(); out.falling = g.live.rain.visible;
    // The city screen: opens on M, holds the game still, closes again.
    g.step(1, 1 / 60, {}, { city: true }); out.open = g.city.open; const t0 = g.state.time; g.step(60, 1 / 60, { moveX: 1 }); out.held = g.state.time === t0; out.side = document.querySelector('#city aside').textContent; out.credit = document.querySelector('#city .credit2').textContent;
    const px = g.city.base.getContext('2d').getImageData(0, 0, g.city.base.width, g.city.base.height).data, seen = new Set(); for (let i = 0; i < px.length; i += 4004) seen.add(px[i] << 16 | px[i + 1] << 8 | px[i + 2]); out.colours = seen.size;
    g.step(1, 1 / 60, {}, { city: true }); out.closed = !g.city.open && !g.state.paused; g.step(30); out.goes = g.state.time > t0;
    g.step(1, 1 / 60, {}, { city: true }); g.city.hide(); g.state.paused = false;
    // Late at night most drivers have gone home; at rush hour they are back.
    const out1 = () => g.traffic.vehicles.filter((v) => v.ai && !v.away).length;
    g.live.force('clear'); g.setHour(3); g.step(2); g.state.hour = 3; for (let k = 0; k < 40; k++) { g.setHour(3); g.step(60); } out.late = out1(); for (let k = 0; k < 30; k++) { g.setHour(18.5); g.step(60); } out.rush = out1(); out.lost = g.traffic.vehicles.filter((v) => v.away).length;
    g.settings.clock = true; g.step(2); const d = new Date(Date.now() + 19800000); out.clock = Math.abs(g.state.hour - d.getUTCHours() - d.getUTCMinutes() / 60) < 0.05; g.live.holdClock(true); g.state.hour = 3; g.step(2); out.scene = Math.abs(g.state.hour - 3) < 0.5; g.live.holdClock(false); g.step(1); out.back = Math.abs(g.state.hour - d.getUTCHours() - d.getUTCMinutes() / 60) < 0.1;
    return out;
  });
  assert.deepEqual(t.errors, []); assert.equal(r.source, 'live'); assert.equal(r.text, 'Heavy rain'); assert.ok(r.rain > 0.6 && r.falling && r.real && r.air > 3);
  assert.equal(r.beats, 1); assert.equal(r.off, null); assert.deepEqual(r.order, ['story Dense fog', 'chosen Clear', 'chosen Thunderstorm', 'live Heavy rain']);
  assert.ok(r.open && r.held && r.closed && r.goes, 'the city screen opens, holds the game and closes'); assert.ok(r.colours > 12, 'and draws a map');
  assert.match(r.side, /27°.*Heavy rain.*Real report/s); assert.match(r.credit, /OpenStreetMap.*NOAA.*CelesTrak/); assert.ok(r.late < 7 && r.rush > 15, `drivers ${r.late} late, ${r.rush} at rush hour`); assert.ok(r.clock); assert.ok(r.scene, 'a scene can hold its own hour'); assert.ok(r.back, 'the real clock returns after the scene');
  await t.close(); return r;
});
const broken = open(FEED).then(async (t) => {
  const r = await t.p.evaluate(async () => { const g = window.__game; g.play(); g.step(30); await new Promise((ok) => setTimeout(ok, 300)); g.step(300); g.render(); return { source: g.live.source, sats: g.live.orbits.length, credits: g.live.credits.length, wx: g.live.wx.tempC }; });
  assert.deepEqual(t.errors, []); assert.ok(t.asked.length >= 1 && t.asked.length <= 3, 'asks once for each file, then waits'); assert.equal(r.source, 'simulated'); assert.ok(r.sats > 50 && r.credits === 0 && Number.isFinite(r.wx)); await t.close(); return r;
});
const off = open('').then(async (t) => {
  await t.p.evaluate(() => { const g = window.__game; g.settings.live = false; g.play(); g.step(300); });
  assert.deepEqual(t.errors, []); assert.deepEqual(t.asked, [], 'no internet requests at all'); await t.close();
});
try { const [a] = await Promise.all([working, broken, off]); console.log(JSON.stringify(a)); console.log('live world test passed'); } finally { await browser.close(); }
