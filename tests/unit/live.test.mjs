import test from 'node:test';
import assert from 'node:assert/strict';
import { atNoidaHour, lookAt, makeOrbit, moonDirection, noidaHour, sunDirection, sunVector } from '../../src/live/astro.js';
import { PRESETS, describe, effects, readReport, simulate } from '../../src/live/weather.js';
import { AIRPORT, flights, landsWest, trafficDensity } from '../../src/live/city.js';
import { Feed } from '../../src/live/feed.js';
import { beatsFile, orbitFile, weatherFile } from '../../tools/live/feed.mjs';

const at = (iso) => Date.parse(iso), deg = 180 / Math.PI;

test('the sun rises and sets over Noida when it should', () => {
  // 24 December: up about 07:11, down about 17:30, noon height 90 - 28.57 - 23.4 = 38 degrees, due south.
  const day = at('2026-12-24T06:00:00Z'), y = (h) => sunDirection(atNoidaHour(day, h)).y;
  assert.ok(y(7) < 0 && y(7.4) > 0 && y(17.3) > 0 && y(17.7) < 0);
  const noon = sunDirection(atNoidaHour(day, 12.35)); assert.ok(Math.abs(Math.asin(noon.y) * deg - 38) < 0.6); assert.ok(noon.z > 0.7 && Math.abs(noon.x) < 0.03);
  assert.ok(sunDirection(atNoidaHour(day, 8)).x > 0.6, 'morning sun is in the east');
  assert.ok(Math.asin(sunDirection(atNoidaHour(at('2026-06-21T06:00:00Z'), 12.4)).y) * deg > 84, 'midsummer sun is almost overhead');
  assert.ok(Math.abs(noidaHour(at('2026-12-24T06:00:00Z')) - 11.5) < 1e-9);
});
test('the moon is opposite the sun at full moon and beside it at new moon', () => {
  const gap = (ms) => { const s = sunDirection(ms), m = moonDirection(ms); return Math.acos(s.x * m.x + s.y * m.y + s.z * m.z) * deg; };
  assert.ok(gap(at('2024-04-08T18:20:00Z')) < 1.6, 'eclipse of April 2024'); assert.ok(gap(at('2025-09-07T18:11:00Z')) > 177.5, 'lunar eclipse of September 2025');
});
test('an orbit circles in its own period and is dark in the Earth\'s shadow', () => {
  const t = at('2026-12-24T14:00:00Z'), o = makeOrbit({ name: 'T', epoch: t, n: 15.5, e: 0.0005, i: 51.6, node: 40, peri: 0, m: 0 }), sun = sunVector(t);
  assert.ok(Math.abs(o.a - 6795) < 10); let lit = 0, up = 0, n = 0;
  for (let m = 0; m < 1440; m++) { const q = lookAt(o, t + m * 60000, sun); n++; if (q.lit) lit++; if (q.y > 0) up++; assert.ok(Math.abs(Math.hypot(q.x, q.y, q.z) - 1) < 1e-9 && q.range > 380); }
  assert.ok(lit / n > 0.55 && lit / n < 0.75); assert.ok(up > 20 && up < 120);
});
test('airport reports are read, and bad ones refused', () => {
  const w = readReport({ obsTime: 1798120800, temp: 11, dewp: 10, wdir: 'VRB', wspd: 2, visib: 0.12, wxString: 'FG', clouds: [{ cover: 'OVC', base: 200 }] });
  assert.equal(w.visibilityM, 193); assert.equal(w.windDeg, null); assert.ok(w.humidity > 90); assert.equal(describe(w), 'Dense fog');
  const rain = readReport({ obsTime: 1798120800, temp: 27, dewp: 25, wdir: 110, wspd: 20, visib: '2', wxString: '+TSRA', cover: 'BKN' }); assert.equal(describe(rain), 'Thunderstorm'); assert.ok(effects(rain).cloud > 0.9);
  const haze = readReport({ obsTime: 1798120800, temp: 20, dewp: 9, wspd: 0, visib: 1.24, wxString: 'HZ', clouds: [] }); assert.match(describe(haze), /haze/i);
  assert.equal(describe(readReport({ obsTime: 1798120800, temp: 30, dewp: 9, wspd: 5, visib: '6+', clouds: [] })), 'Clear');
  assert.equal(readReport({}), null); assert.equal(readReport(null), null);
});
test('simulated weather suits the season, stays steady and in range', () => {
  const sum = (from, f) => { let n = 0; for (let k = 0; k < 720; k++) n += f(simulate(at(from) + k * 3600000)); return n / 720; };
  assert.ok(sum('2026-07-20T00:00:00Z', (w) => w.rainRate > 0) > 4 * sum('2026-11-10T00:00:00Z', (w) => w.rainRate > 0)); assert.ok(sum('2026-05-10T00:00:00Z', (w) => w.tempC) > sum('2026-01-01T00:00:00Z', (w) => w.tempC) + 15);
  assert.ok(sum('2026-12-20T00:00:00Z', (w) => effects(w).haze) > sum('2026-08-01T00:00:00Z', (w) => effects(w).haze));
  const t = at('2026-12-24T03:00:00Z'); assert.deepEqual(simulate(t), simulate(t));
  for (let k = 0; k < 9000; k++) for (const v of Object.values(effects(simulate(t + k * 3511000)))) assert.ok(Number.isFinite(v) && v >= 0 && v <= 360);
  for (const p of Object.values(PRESETS)) assert.ok(describe(p));
});
test('traffic follows the day and aircraft follow the wind', () => {
  assert.ok(trafficDensity(18.5) > 0.9 && trafficDensity(3) < 0.2); assert.ok(landsWest(290, 15) && !landsWest(100, 15) && landsWest(null, 0));
  for (const west of [true, false]) for (let t = 0; t < 3000; t += 37) {
    const l = flights(1.8e9 + t, west); assert.ok(l.length >= 5 && l.length <= 40);
    for (const f of l) { assert.ok(f.y > 0 && Number.isFinite(f.x + f.z + f.h)); if (f.kind === 'arrival' && f.y > 60) assert.equal(f.x > AIRPORT.x, west); }
  }
});
test('the feed stays quiet when anything goes wrong, and keeps the last good copy', async () => {
  let now = 1e12, mode = 'good', asked = 0; const store = new Map(), storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const fetcher = async () => { asked++; if (mode === 'down') throw new TypeError('offline'); if (mode === 'html') return { ok: true, json: async () => JSON.parse('<p>') }; if (mode === '404') return { ok: false, status: 404 }; return { ok: true, json: async () => ({ at: now, tempC: 12 }) }; };
  const f = new Feed('https://feed.test/', { fetcher, storage, now: () => now });
  assert.equal(await f.refresh('weather', 1000), true); assert.equal(f.get('weather', 5000).tempC, 12);
  assert.equal(await f.refresh('weather', 1000), false); assert.equal(asked, 1, 'not asked again too soon');
  for (const m of ['down', 'html', '404']) { mode = m; now += 60000; assert.equal(await f.refresh('weather', 1000), false); }
  assert.ok(f.get('weather', 1e9)); assert.equal(f.get('weather', 1000), null, 'old copies are not passed off as current');
  assert.ok(new Feed('x', { fetcher, storage, now: () => now }).get('weather', 1e9), 'kept between sessions');
  assert.equal(await new Feed('', { fetcher, storage: null, now: () => now }).refresh('weather', 1), false);
  assert.equal(new Feed('x', { fetcher, storage: { getItem: () => '{broken', setItem() {} } }).get('weather', 1e9), null);
});
test('the feed files take the services\' formats', () => {
  const o = { OBJECT_NAME: 'ISS (ZARYA)', EPOCH: '2026-12-24T03:12:44.123456', MEAN_MOTION: 15.49, ECCENTRICITY: 0.0004, INCLINATION: 51.63, RA_OF_ASC_NODE: 100.1, ARG_OF_PERICENTER: 20, MEAN_ANOMALY: 340, MEAN_MOTION_DOT: 0.0001 };
  const f = orbitFile([...Array(12).fill({ ...o, OBJECT_NAME: 'SL-16 R/B' }), o, { ...o, MEAN_MOTION: 'x' }], 5); assert.equal(f.list.length, 13); assert.equal(f.list[0].name, 'ISS (ZARYA)'); assert.equal(f.list[0].epoch, Date.parse('2026-12-24T03:12:44.123Z'));
  assert.throws(() => orbitFile('<html>', 5)); assert.throws(() => weatherFile([]));
  assert.deepEqual(beatsFile('{"at":1,"list":[{"id":"a"}]}', 9), { at: 9, list: [{ id: 'a' }] }); for (const bad of ['', '[]', '{"list":[3]}']) assert.throws(() => beatsFile(bad, 9));
  assert.equal(weatherFile([{ obsTime: 100, temp: 1 }, { obsTime: 200, temp: 2 }]).tempC, 2);
});
