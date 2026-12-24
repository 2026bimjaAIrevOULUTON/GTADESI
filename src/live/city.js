// Made-up but believable city movement: how busy the roads are, and airliners using Delhi's airport.
import { clamp } from '../core/math.js';

const at = (v) => { const s = Math.sin(v * 78.233 + 3.1) * 43758.5453; return s - Math.floor(s); };
const curve = (list, h) => { const i = Math.floor(h) % 24, t = h - Math.floor(h); return list[i] + (list[(i + 1) % 24] - list[i]) * t; };
// Road use by hour, midnight first. A typical Noida day: office rush both ways, a long busy evening, quiet after one.
const WEEKDAY = [0.3, 0.2, 0.15, 0.14, 0.18, 0.28, 0.45, 0.66, 0.9, 1, 0.92, 0.78, 0.72, 0.7, 0.7, 0.74, 0.84, 0.96, 1, 1, 0.92, 0.76, 0.58, 0.42];
const WEEKEND = [0.4, 0.28, 0.2, 0.15, 0.16, 0.22, 0.32, 0.42, 0.52, 0.62, 0.7, 0.76, 0.78, 0.75, 0.72, 0.74, 0.8, 0.88, 0.96, 1, 0.98, 0.86, 0.7, 0.54];

/** How busy the roads are, 0 to 1. An estimate: there is no free live traffic source for Noida. */
export function trafficDensity(hour, weekday = 3, rain = 0) { return clamp(curve(weekday === 0 || weekday === 6 ? WEEKEND : WEEKDAY, hour) * (1 + rain * 0.12), 0.12, 1); }
/** Load on one road, 0 free to 1 jammed. Bigger roads fill first; each keeps its own character. */
export const roadLoad = (cls, x, z, density) => clamp(density * (cls <= 1 ? 0.82 : cls === 2 ? 0.78 : 0.62) + (at(Math.round(x / 900) + Math.round(z / 900) * 57) - 0.5) * 0.55 * density, 0, 1);

// Delhi's main airport, 27 km west. Runways lie roughly west-north-west to east-south-east, so the approach passes south of Noida.
export const AIRPORT = { x: -27200, z: -200, bearing: 105 };
const B = (AIRPORT.bearing * Math.PI) / 180, UX = Math.sin(B), UZ = -Math.cos(B);        // unit vector toward the east end

/** True when aircraft land heading west, into a westerly or calm wind: then they come in past Noida. */
export const landsWest = (windDeg, windKph) => windDeg === null || windKph < 6 || Math.cos(((windDeg - (AIRPORT.bearing + 180)) * Math.PI) / 180) >= 0;

/** Aircraft in the air at a moment (seconds). No real flights: each is made from the slot number, so all players see the same sky. */
export function flights(sec, west = true, out = []) {
  out.length = 0;
  const side = west ? 1 : -1;
  const add = (id, kind, x, y, z, hx, hz) => out.push({ id, kind, x, y, z, h: Math.atan2(hx, hz) });
  for (let k = Math.floor(sec / 105) - 6; k <= sec / 105; k++) {          // arrivals: lined up on a three degree slope
    const t = sec - k * 105 - at(k) * 25; if (t < 0) continue;
    const d = 44000 - t * 82; if (d < 0) continue;
    const off = (at(k + 0.5) > 0.5 ? 700 : -700) + clamp((d - 30000) / 14000, 0, 1) * (at(k + 0.2) - 0.5) * 12000;
    add(`A${k}`, 'arrival', AIRPORT.x + UX * d * side - UZ * off, Math.min(2100, 12 + d * 0.0524), AIRPORT.z + UZ * d * side + UX * off, -UX * side, -UZ * side);
  }
  for (let k = Math.floor(sec / 130) - 5; k <= sec / 130; k++) {          // departures climb away over the other end, then fan out
    const t = sec - k * 130 - at(k + 9) * 40; if (t < 0) continue;
    const d = t * (80 + Math.min(60, t * 0.4)); if (d > 60000) continue;
    const turn = (at(k + 4) - 0.5) * 1.6, far = Math.max(0, d - 9000), c = Math.cos(turn), s = Math.sin(turn), ox = -UX * side, oz = -UZ * side, tx = ox * c - oz * s, tz = ox * s + oz * c, near = d - far;
    add(`D${k}`, 'departure', AIRPORT.x + ox * near + tx * far, Math.min(9000, d * 0.13), AIRPORT.z + oz * near + tz * far, far ? tx : ox, far ? tz : oz);
  }
  for (let k = Math.floor(sec / 210) - 3; k <= sec / 210; k++) {          // high traffic passing over
    const t = sec - k * 210 - at(k + 2) * 60; if (t < 0) continue;
    const a = at(k + 7) * Math.PI * 2, d = t * 235 - 60000, off = (at(k + 3) - 0.5) * 50000; if (d > 60000) continue;
    add(`H${k}`, 'high', Math.sin(a) * d + Math.cos(a) * off, 10200 + at(k) * 1500, Math.cos(a) * d - Math.sin(a) * off, Math.sin(a), Math.cos(a));
  }
  return out;
}
