// The story of RAAT KI EMI as data, plus the few rules needed to play it. No drawing, no DOM: missions import from here.
import { CAST, LEDGER } from './cast.js';
import { SEASONS_A } from './seasons-1-3.js';
import { SEASONS_B } from './seasons-4-7.js';
import { CRIME_ENDINGS, MARRIAGE_ENDINGS, FINAL_IMAGE } from './endings.js';

export { EVENTS, eventsOn } from './events.js';
export { BUILT_IN, KINDS, beatsFor, readBeat } from './beats.js';
export { CAST, LEDGER, CRIME_ENDINGS, MARRIAGE_ENDINGS, FINAL_IMAGE };
export const TITLE = 'Raat Ki EMI';
export const SEASONS = [...SEASONS_A, ...SEASONS_B];
export const CHAPTERS = SEASONS.flatMap((s) => s.chapters.map((c) => ({ ...c, season: s.n })));

/** What the story counts. Everything else is a flag. */
export const METERS = {
  naam: 'Reputation. Opens doors and raises prices.',
  garmi: 'Police heat. Fades slowly and never quite reaches zero.',
  udhaar: 'Time borrowed from tomorrow with jugnu. Only Arush\'s player sees it.',
  bharosaS: 'How far Sukriti trusts Arush.',
  bharosaA: 'How far Arush trusts Sukriti.',
};
const FLOOR = { naam: 0, garmi: 0, udhaar: 0 };

const byId = new Map(CHAPTERS.map((c) => [c.id, c]));

export function chapter(id) {
  const c = byId.get(id);
  if (!c) throw new Error(`No chapter "${id}"`);
  return c;
}

export function newStory() {
  return { at: CHAPTERS[0].id, flags: [], done: {}, meters: Object.fromEntries(Object.keys(METERS).map((k) => [k, 0])) };
}

export const has = (state, flag) => state.flags.includes(flag);
const withFlags = (state, flags) => ({ ...state, flags: [...new Set([...state.flags, ...flags])] });

/** One player tells the other their private information. Some secrets open an extra option. */
export function shareSecret(state, chapterId) {
  const { tell } = chapter(chapterId).coop.secret;
  return tell ? withFlags(state, [tell]) : state;
}

/** The choices on offer now. An option with `needs` stays hidden until its flag is set. */
export function options(state, chapterId) {
  return chapter(chapterId).choice.options.filter((o) => !o.needs || has(state, o.needs));
}

/** True when the plain version of a romance chapter should play: someone declined, or the marriage is closed. */
export function playsPlain(state, chapterId, optIn = { arush: true, sukriti: true }) {
  return !!chapter(chapterId).romance && (!optIn.arush || !optIn.sukriti || has(state, 'closed_marriage'));
}

function advance(state, chapterId) {
  const next = CHAPTERS[CHAPTERS.findIndex((c) => c.id === chapterId) + 1];
  return { ...state, at: next ? next.id : null };
}

export function choose(state, chapterId, optionId) {
  if (chapterId in state.done) throw new Error(`Chapter "${chapterId}" is already finished`);
  const option = options(state, chapterId).find((o) => o.id === optionId);
  if (!option) throw new Error(`Chapter "${chapterId}" has no open option "${optionId}"`);
  const meters = { ...state.meters };
  for (const [k, v] of Object.entries(option.add ?? {})) meters[k] = Math.max(FLOOR[k] ?? -Infinity, meters[k] + v);
  const next = withFlags({ ...state, meters, done: { ...state.done, [chapterId]: optionId } }, option.set ?? []);
  return advance(next, chapterId);
}

/** Finish a romance chapter in its plain version. It changes no meter and sets no flag, so declining costs nothing. */
export function skip(state, chapterId) {
  if (!chapter(chapterId).skip) throw new Error(`Chapter "${chapterId}" has no plain version`);
  if (chapterId in state.done) throw new Error(`Chapter "${chapterId}" is already finished`);
  return advance({ ...state, done: { ...state.done, [chapterId]: 'skip' } }, chapterId);
}

export function crimeEnding(state) {
  return CRIME_ENDINGS.find(({ when }) =>
    (when.all ?? []).every((f) => has(state, f)) &&
    !(when.not ?? []).some((f) => has(state, f)) &&
    Object.entries(when.min ?? {}).every(([k, v]) => state.meters[k] >= v));
}

/** `answers` holds each player's private answer in the last chapter: { arush, sukriti }, as option ids of s7c4. */
export function marriageEnding(state, answers) {
  const trust = Math.min(state.meters.bharosaS, state.meters.bharosaA);
  const given = [answers.arush, answers.sukriti].map((a) => `want_${a}`);
  return MARRIAGE_ENDINGS.find((e) => {
    if (e.id === 'chai_baaki') return true;
    const agreed = e.either ? given.includes(e.answer) : given.every((g) => g === e.answer);
    return agreed && trust >= e.trust && (!e.needs || has(state, e.needs));
  });
}
