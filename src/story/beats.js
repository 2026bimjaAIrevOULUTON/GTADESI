// Story beats: small things that change with the days, such as a radio line, a phone message, a shop board or the weather.
// Beats are data only, and a new one needs no new build of the game. The game always has BUILT_IN; an online file can add to it.
// The online file has the shape { at: <ms>, list: [beat, ...] }, like the other live files.
import { CAST } from './cast.js';
import { EVENTS } from './events.js';

const people = new Set(CAST.map((c) => c.id));
// Plain text only. Whoever shows a beat must still use textContent, never innerHTML.
const text = (max) => (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= max && !/[<>]/.test(v);

/** What a beat may do. Anything else in a file is ignored. */
export const KINDS = {
  radio: { who: (v) => people.has(v), text: text(240) },
  phone: { who: (v) => people.has(v), text: text(240) },
  board: { text: text(40) },
  weather: { sky: (v) => ['fog', 'haze', 'rain', 'clear'].includes(v) },
  crowd: { level: (v) => typeof v === 'number' && v >= 0 && v <= 1 },
  event: { event: (v) => EVENTS.some((e) => e.id === v) },
};
const DATE = /^\d{4}-\d\d-\d\d$/, YEARLY = /^\d\d-\d\d$/;

/** A clean copy with only the known fields, or null if anything is wrong. */
export function readBeat(b) {
  const fields = b && Object.hasOwn(KINDS, b.kind) ? KINDS[b.kind] : null;
  if (!fields || !text(60)(b.id)) return null;
  const dates = [b.from, b.to];
  if (!dates.every((d) => DATE.test(d)) && !dates.every((d) => YEARLY.test(d))) return null;
  if (b.from > b.to) return null;
  const out = { id: b.id, kind: b.kind, from: b.from, to: b.to };
  for (const [k, ok] of Object.entries(fields)) { if (!ok(b[k])) return null; out[k] = b[k]; }
  return out;
}

export const BUILT_IN = [
  { id: 'xmas-night', kind: 'event', from: '12-25', to: '12-25', event: 'christmas' },
  { id: 'xmas-board', kind: 'board', from: '12-20', to: '12-25', text: 'SANTA CHAHIYE. DADHI APNI LAO.' },
  { id: 'xmas-radio', kind: 'radio', from: '12-24', to: '12-25', who: 'ravi', text: 'Aaj raat Jhilmil mein snow girega! Foam ka hai, par feeling original hai!' },
  { id: 'fog-radio', kind: 'radio', from: '12-26', to: '12-31', who: 'sonakshi', text: 'Kohra itna hai ki shehar ne apni awaaz sun li. Dheere chalao. Ghar wahin hai.' },
  { id: 'lohri-board', kind: 'board', from: '01-10', to: '01-13', text: 'MOONGFALI, REWRI, AUR SACH. SAB TAAZA.' },
];

const pad = (n) => String(n).padStart(2, '0');

/** Today's beats by the player's own clock. `file` is the online file or null; an online beat replaces a built-in one with the same id. */
export function beatsFor(date, file = null) {
  const md = `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`, ymd = `${date.getFullYear()}-${md}`;
  const all = new Map();
  for (const b of [...BUILT_IN, ...(Array.isArray(file?.list) ? file.list : [])]) { const ok = readBeat(b); if (ok) all.set(ok.id, ok); }
  return [...all.values()].filter((b) => { const t = DATE.test(b.from) ? ymd : md; return b.from <= t && t <= b.to; });
}
