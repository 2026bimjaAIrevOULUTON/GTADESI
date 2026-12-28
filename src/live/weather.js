// Weather for the game: reads a real airport report when there is one, and otherwise makes up a day that fits the season.
import { clamp, lerp, smooth } from '../core/math.js';
import { noidaDay, noidaHour } from './astro.js';

const span = (v, a, b) => clamp((v - a) / (b - a), 0, 1);
const COVER = { CLR: 0, SKC: 0, NSC: 0.05, NCD: 0, CAVOK: 0.05, FEW: 0.2, SCT: 0.45, BKN: 0.75, OVC: 1, OVX: 1 };

/** One METAR record from aviationweather.gov into plain numbers. Returns null when it cannot be used. */
export function readReport(m) {
  const at = Number(m?.obsTime) * 1000; if (!(at > 0)) return null;
  const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  const wx = String(m.wxString || '').toUpperCase(), miles = parseFloat(m.visib), t = num(m.temp), d = num(m.dewp);
  const list = Array.isArray(m.clouds) ? m.clouds : [];
  const rh = t === null || d === null ? null : 100 * Math.exp((17.625 * d) / (243.04 + d) - (17.625 * t) / (243.04 + t));
  return {
    at, tempC: t, humidity: rh === null ? null : Math.round(clamp(rh, 0, 100)), windKph: Math.round((num(m.wspd) || 0) * 1.852), windDeg: num(m.wdir),
    visibilityM: Number.isFinite(miles) ? Math.round(miles * 1609) : null,
    cloud: list.reduce((a, c) => Math.max(a, COVER[c?.cover] ?? 0), COVER[m.cover] ?? 0), rainRate: !/RA|DZ|SH/.test(wx) ? 0 : /\+/.test(wx) ? 0.9 : /-|DZ/.test(wx) ? 0.3 : 0.6,
    storm: /TS/.test(wx), fogReported: /FG/.test(wx), dust: /DU|SA|DS|SS|PO/.test(wx),
  };
}

const hash = (n) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
const between = (list, m) => { const i = Math.floor(m) % 12, t = m - Math.floor(m); return lerp(list[i], list[(i + 1) % 12], t); };
// Typical Delhi region months, January first. Rounded by hand to give each season its character; not a forecast.
const LOW = [8, 11, 16, 22, 26, 28, 27, 26, 25, 19, 13, 9], HIGH = [20, 24, 30, 37, 40, 39, 35, 34, 34, 33, 28, 22];
const SMOG = [0.75, 0.5, 0.35, 0.35, 0.45, 0.4, 0.15, 0.12, 0.2, 0.5, 0.9, 0.85], WET = [0.06, 0.06, 0.05, 0.04, 0.07, 0.2, 0.5, 0.5, 0.28, 0.05, 0.02, 0.04], FOGGY = [0.8, 0.4, 0.05, 0, 0, 0, 0, 0, 0, 0.05, 0.3, 0.75];

/** A made-up but steady weather state for a moment in time: the same moment always gives the same weather. */
export function simulate(ms) {
  const { month, number } = noidaDay(ms), h = noidaHour(ms), mood = hash(number), slot = ms / 7200000, k = Math.floor(slot), f = smooth(0.25, 0.75, slot - k);
  const drift = lerp(hash(k + 0.3), hash(k + 1.3), f), wet = between(WET, month), warm = smooth(5, 15, h) * (1 - smooth(15.5, 29, h)) + (1 - smooth(0, 5, h)) * 0.25;
  const shower = clamp((wet * 1.25 - lerp(hash(k + 0.7), hash(k + 1.7), f)) * 3, 0, 1) * (wet > 0.03 ? 1 : 0);
  const fog = clamp(between(FOGGY, month) * 1.5 - mood, 0, 1) * (smooth(1, 5, h) * (1 - smooth(7.5, 10.5, h)));
  const smog = clamp(between(SMOG, month) * (0.65 + 0.7 * drift) + 0.12 * (1 - warm), 0, 1) * (1 - shower * 0.7);
  const tempC = lerp(between(LOW, month), between(HIGH, month), warm) + (mood - 0.5) * 4 - shower * 4;
  return {
    at: ms, tempC: Math.round(tempC), humidity: Math.round(clamp(80 - warm * 40 + wet * 45 + shower * 20 + fog * 20, 15, 99)), windKph: Math.round(3 + drift * 14 + shower * 12), windDeg: Math.round(month > 5.5 && month < 8.5 ? 95 + drift * 50 : 270 + drift * 50),
    visibilityM: Math.round(fog > 0.05 ? lerp(1800, 90, fog) : lerp(8000, 1300, smog) * (1 - shower * 0.5)), cloud: clamp(wet * 1.1 + drift * 0.45 - 0.1 + shower * 0.6, 0, 1), rainRate: shower, storm: shower > 0.75, fogReported: fog > 0.3, dust: month > 2.7 && month < 5.7 && drift > 0.75,
  };
}

/** Ready-made states for the Settings switch and for story scenes. */
export const PRESETS = {
  clear: { tempC: 26, humidity: 45, windKph: 8, windDeg: 290, visibilityM: 9000, cloud: 0.12, rainRate: 0 },
  haze: { tempC: 21, humidity: 62, windKph: 4, windDeg: 300, visibilityM: 1600, cloud: 0.2, rainRate: 0 },
  fog: { tempC: 9, humidity: 98, windKph: 2, windDeg: 280, visibilityM: 130, cloud: 0.5, rainRate: 0, fogReported: true },
  rain: { tempC: 27, humidity: 94, windKph: 22, windDeg: 110, visibilityM: 2600, cloud: 1, rainRate: 0.8, storm: true },
};

/**
 * What the weather does to the picture, each 0 to 1.
 * The split into bounded strengths, with a floor for each reported kind of weather, is adapted from gods-eye-view
 * (MIT, Copyright (c) 2026 Bilawal Sidhu), src/weatherEffectsMath.js. Ranges are retuned for street level.
 */
export function effects(w) {
  const vis = w.visibilityM ?? 6000, storm = w.storm ? Math.max(0.55, w.rainRate) : 0;
  const rain = w.rainRate > 0 ? Math.max(0.12, storm ? 0.68 : 0, w.rainRate) : 0, fog = Math.max(w.fogReported ? 0.35 : 0, span(1100 - vis, 0, 1000));
  return { cloud: Math.max(w.cloud, storm ? 0.92 : rain ? 0.7 : 0), rain, fog, haze: clamp(Math.max(span(6500 - vis, 0, 5000) * (1 - rain * 0.6), w.dust ? 0.7 : 0), 0, 1), dust: w.dust ? 1 : 0, storm, wind: span(w.windKph, 4, 60), windDeg: w.windDeg ?? 290 };
}

export function describe(w) {
  const e = effects(w);
  if (e.storm && e.rain) return 'Thunderstorm'; if (e.rain > 0.5) return 'Heavy rain'; if (e.rain) return 'Light rain';
  if (e.fog > 0.6) return 'Dense fog'; if (e.fog > 0.15) return 'Fog'; if (w.dust) return 'Dust haze'; if (e.haze > 0.65) return 'Thick haze'; if (e.haze > 0.3) return 'Haze';
  return w.cloud > 0.8 ? 'Overcast' : w.cloud > 0.4 ? 'Partly cloudy' : 'Clear';
}
