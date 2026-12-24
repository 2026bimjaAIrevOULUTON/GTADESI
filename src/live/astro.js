// Where the sun, the moon and satellites stand over Noida. Pure maths, good to about half a degree, works offline.
// Directions use the game's axes: x east, y up, z south.
export const NOIDA = { lat: 28.5665, lon: 77.3845 };
const RAD = Math.PI / 180, DAY = 86400000, IST = 5.5 * 3600000;
const sinLat = Math.sin(NOIDA.lat * RAD), cosLat = Math.cos(NOIDA.lat * RAD);

/** The hour of day in Noida, 0 to 24, for a moment in time. */
export const noidaHour = (ms) => (((ms + IST) % DAY) / 3600000);
/** The moment when Noida's clock reads `hour` on the same Noida date as `ms`. */
export const atNoidaHour = (ms, hour) => Math.floor((ms + IST) / DAY) * DAY - IST + hour * 3600000;
/** Month (0 to 11), weekday (0 is Sunday) and a running day number in Noida. */
export function noidaDay(ms) { const d = new Date(ms + IST); return { month: d.getUTCMonth() + (d.getUTCDate() - 1) / 31, weekday: d.getUTCDay(), number: Math.floor((ms + IST) / DAY) }; }

const j2000 = (ms) => ms / DAY - 10957.5;                         // days since 2000-01-01 12:00 UTC
/** Greenwich sidereal angle in radians. */
export const sidereal = (ms) => (280.46061837 + 360.98564736629 * j2000(ms)) * RAD;

/** Turns an equatorial vector into a game direction for an observer in Noida. */
function toSky([X, Y, Z], ms, out = {}) {
  const t = sidereal(ms) + NOIDA.lon * RAD, c = Math.cos(t), s = Math.sin(t);
  const up0 = X * c + Y * s, east = -X * s + Y * c;
  out.x = east; out.y = cosLat * up0 + sinLat * Z; out.z = sinLat * up0 - cosLat * Z;
  return out;
}
function ecliptic(lon, lat, d) {
  const e = (23.439 - 0.00000036 * d) * RAD, cb = Math.cos(lat), x = Math.cos(lon) * cb, y = Math.sin(lon) * cb, z = Math.sin(lat);
  return [x, y * Math.cos(e) - z * Math.sin(e), y * Math.sin(e) + z * Math.cos(e)];
}
/** Unit vector to the sun, equatorial. */
export function sunVector(ms) {
  const d = j2000(ms), g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d;
  return ecliptic((q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, 0, d);
}
export const sunDirection = (ms, out) => toSky(sunVector(ms), ms, out);
export function moonDirection(ms, out) {
  const d = j2000(ms), L = 218.316 + 13.176396 * d, M = (134.963 + 13.064993 * d) * RAD, F = (93.272 + 13.22935 * d) * RAD, D = (297.85 + 12.190749 * d) * RAD, Ms = (357.529 + 0.98560028 * d) * RAD;
  const lon = L + 6.289 * Math.sin(M) + 1.274 * Math.sin(2 * D - M) + 0.658 * Math.sin(2 * D) - 0.186 * Math.sin(Ms);
  const v = toSky(ecliptic(lon * RAD, (5.128 * Math.sin(F) + 0.28 * Math.sin(M + F)) * RAD, d), ms, out);
  const y = v.y - 0.0166, l = Math.hypot(v.x, y, v.z); v.x /= l; v.y = y / l; v.z /= l;   // the moon is near enough for parallax
  return v;
}

// ---------- satellites ----------
const MU = 398600.4418, RE = 6378.137, J2 = 0.00108262668;
/**
 * An orbit ready to run. Mean motion in turns a day, angles in degrees, epoch in milliseconds.
 * Two-body motion with the steady drift from the Earth's bulge: a degree or so out after a few days, plenty for dots in a sky.
 */
export function makeOrbit({ name, epoch, n, e, i, node, peri, m, drag = 0 }) {
  const rate = (n * 2 * Math.PI) / 86400, a = Math.cbrt(MU / (rate * rate)), inc = i * RAD, k = 1.5 * J2 * rate * (RE / (a * (1 - e * e))) ** 2;
  return { name, epoch, rate, drag: (drag * 2 * Math.PI) / 86400 ** 2, a, e, ci: Math.cos(inc), si: Math.sin(inc), node: node * RAD, dNode: -k * Math.cos(inc), peri: peri * RAD, dPeri: k * (2 - 2.5 * Math.sin(inc) ** 2), m: m * RAD };
}
/** Fills out with the direction from Noida (x,y,z), range in km, and whether sunlight reaches the satellite. */
export function lookAt(o, ms, sun, out = {}) {
  const t = (ms - o.epoch) / 1000, M = o.m + o.rate * t + o.drag * t * t;
  let E = M; for (let k = 0; k < 5; k++) E -= (E - o.e * Math.sin(E) - M) / (1 - o.e * Math.cos(E));
  const px = o.a * (Math.cos(E) - o.e), py = o.a * Math.sqrt(1 - o.e * o.e) * Math.sin(E);
  const w = o.peri + o.dPeri * t, n = o.node + o.dNode * t, cw = Math.cos(w), sw = Math.sin(w), cn = Math.cos(n), sn = Math.sin(n);
  const u = px * cw - py * sw, v = px * sw + py * cw, X = u * cn - v * o.ci * sn, Y = u * sn + v * o.ci * cn, Z = v * o.si;
  const st = sidereal(ms) + NOIDA.lon * RAD, x = X - 5604.6 * Math.cos(st), y = Y - 5604.6 * Math.sin(st), z = Z - 3031.9;   // Noida's place on the globe, km
  toSky([x, y, z], ms, out); out.range = Math.hypot(x, y, z); out.x /= out.range; out.y /= out.range; out.z /= out.range;
  const along = X * sun[0] + Y * sun[1] + Z * sun[2]; out.lit = along > 0 || X * X + Y * Y + Z * Z - along * along > RE * RE;
  return out;
}
