// Collects the real data the game can show and writes it as two small files: weather.json and satellites.json.
// Run by .github/workflows/live-feed.yml. By hand: node tools/live/feed.mjs <folder>
// Neither service answers web pages directly, and both ask not to be polled by every visitor, so one job asks for everyone.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readReport } from '../../src/live/weather.js';

const METAR = 'https://aviationweather.gov/api/data/metar?ids=VIDP&format=json&hours=3';                 // Delhi airport. NOAA/NWS, public domain
const ORBITS = 'https://celestrak.org/NORAD/elements/gp.php?GROUP=visual&FORMAT=json';                  // satellites bright enough to see. CelesTrak
const KEEP_ORBITS = 10 * 3600000;                                                                      // CelesTrak asks for no needless repeats

/** The newest usable report, trimmed to what the game reads. */
export function weatherFile(list) {
  const all = (Array.isArray(list) ? list : []).map(readReport).filter((w) => w && w.tempC !== null).sort((a, b) => b.at - a.at);
  if (!all.length) throw new Error('no usable weather report'); return { source: 'NOAA/NWS Aviation Weather Center, VIDP', ...all[0] };
}
/** Orbits in the short form src/live/astro.js takes. */
export function orbitFile(list, now) {
  const r = (v, d) => Number(Number(v).toFixed(d));
  const out = (Array.isArray(list) ? list : []).map((o) => ({
    name: String(o.OBJECT_NAME || '').slice(0, 28), epoch: Date.parse(/Z$/.test(o.EPOCH) ? o.EPOCH : `${o.EPOCH}Z`), n: Number(o.MEAN_MOTION), e: Number(o.ECCENTRICITY),
    i: r(o.INCLINATION, 4), node: r(o.RA_OF_ASC_NODE, 4), peri: r(o.ARG_OF_PERICENTER, 4), m: r(o.MEAN_ANOMALY, 4), drag: Number(o.MEAN_MOTION_DOT) || 0,
  })).filter((o) => o.epoch > 0 && o.n > 0.5 && o.n < 17.5 && o.e >= 0 && o.e < 0.9 && [o.i, o.node, o.peri, o.m].every(Number.isFinite)).sort((a, b) => /^ISS/.test(b.name) - /^ISS/.test(a.name));
  if (out.length < 10) throw new Error(`only ${out.length} orbits`); return { source: 'CelesTrak (celestrak.org)', at: now, list: out.slice(0, 220) };
}

/** Approved story beats, stamped with the time of copying. The game checks every field again before using one. */
export function beatsFile(text, now) {
  const d = JSON.parse(text); if (!Array.isArray(d?.list) || !d.list.every((b) => b && typeof b === 'object')) throw new Error('beats.json needs { "list": [ ... ] }');
  if (text.length > 100000) throw new Error('beats.json is over 100 KB'); return { at: now, list: d.list };
}

async function get(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'city-game-live-feed/1.0', accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`); return r.json();
}
const old = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] || 'live-data', now = Date.now(); mkdirSync(dir, { recursive: true });
  const jobs = [['weather.json', async () => weatherFile(await get(METAR))], ['satellites.json', async () => { const had = old(join(dir, 'satellites.json')); return had && now - had.at < KEEP_ORBITS ? null : orbitFile(await get(ORBITS), now); }]];
  let failed = 0;
  for (const [name, make] of jobs) {
    // One source failing leaves its last file in place and does not stop the other.
    try { const d = await make(); if (d) writeFileSync(join(dir, name), JSON.stringify(d)); console.log(name, d ? JSON.stringify(d).slice(0, 420) : 'still fresh, kept'); }
    catch (e) { failed++; console.warn(`::warning::${name}: ${e.message}${existsSync(join(dir, name)) ? ' (kept the last one)' : ''}`); }
  }
  // Story beats come from this repository, so what is on main is what was approved. No file there means none are published.
  const beats = fileURLToPath(new URL('../../story/beats.json', import.meta.url)), to = join(dir, 'beats.json');
  if (!existsSync(beats)) rmSync(to, { force: true });
  else try { const d = beatsFile(readFileSync(beats, 'utf8'), now); writeFileSync(to, JSON.stringify(d)); console.log('beats.json', d.list.length, 'beats'); } catch (e) { console.warn(`::warning::beats.json: ${e.message}`); }
  if (failed === jobs.length) process.exit(1);
}
