import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../../src/story/index.js';

const ids = new Set(S.CAST.map((c) => c.id));
const allOptions = S.CHAPTERS.flatMap((c) => c.choice.options.map((o) => ({ c, o })));
const settable = new Set([...allOptions.flatMap(({ o }) => o.set ?? []), ...S.CHAPTERS.map((c) => c.coop.secret.tell).filter(Boolean)]);

// Plays the whole story, choosing with `pick(options, chapter, state)`; returning null takes the plain version.
function play(pick, { share = true } = {}) {
  let s = S.newStory();
  while (s.at) {
    const c = S.chapter(s.at);
    if (share) s = S.shareSecret(s, c.id);
    const o = pick(S.options(s, c.id), c, s);
    s = o ? S.choose(s, c.id, o.id) : S.skip(s, c.id);
  }
  return s;
}
const best = (score) => (opts) => opts.reduce((a, b) => (score(b) > score(a) ? b : a));
const trust = (o) => Math.min(o.add?.bharosaS ?? 0, 0) * 5 + (o.add?.bharosaS ?? 0) + (o.add?.bharosaA ?? 0) * 1.5;

test('ids are unique and every link points at a real character', () => {
  assert.equal(ids.size, S.CAST.length);
  assert.equal(new Set(S.CHAPTERS.map((c) => c.id)).size, S.CHAPTERS.length);
  for (const c of S.CAST) {
    assert.ok(c.age >= 18, c.name);
    for (const f of ['name', 'alias', 'was', 'role', 'why', 'who', 'wants', 'needs', 'secret', 'line', 'tell']) assert.ok(c[f], `${c.id}.${f}`);
    assert.ok(Object.keys(c.outfits).length, c.id);
    for (const [to] of c.links) assert.ok(ids.has(to) && to !== c.id, `${c.id} -> ${to}`);
  }
});

test('every chapter is complete and in time order', () => {
  let last = 0;
  for (const s of S.SEASONS) for (const c of s.chapters) {
    assert.ok(c.day >= last && c.day >= s.days[0] && c.day <= s.days[1], `${c.id} is on day ${c.day}`);
    last = c.day;
    assert.match(c.time, /^\d\d:\d\d$/);
    assert.ok(c.title && c.place && c.where && c.story && c.line.length === 2 && c.play.length >= 3, c.id);
    assert.ok(c.coop.arush && c.coop.sukriti && c.coop.secret.text, c.id);
    assert.ok(['arush', 'sukriti', 'both'].includes(c.coop.secret.who), c.id);
    assert.ok(c.choice.options.length >= 2, c.id);
  }
});

test('romance chapters can always be declined, and declining costs nothing', () => {
  for (const c of S.CHAPTERS.filter((x) => x.romance)) {
    assert.ok(c.skip, c.id);
    const before = { ...S.newStory(), at: c.id };
    const after = S.skip(before, c.id);
    assert.deepEqual([after.meters, after.flags], [before.meters, before.flags]);
    assert.ok(S.playsPlain(before, c.id, { arush: true, sukriti: false }));
    assert.ok(!S.playsPlain(before, c.id));
  }
});

test('choices use known meters and only depend on flags that can be set earlier', () => {
  const seen = new Set();
  for (const c of S.CHAPTERS) {
    if (c.coop.secret.tell) seen.add(c.coop.secret.tell);
    for (const o of c.choice.options) {
      for (const k of Object.keys(o.add ?? {})) assert.ok(k in S.METERS, `${c.id}: ${k}`);
      if (o.needs) assert.ok(seen.has(o.needs), `${c.id}.${o.id} needs ${o.needs}`);
    }
    for (const v of c.variants ?? []) assert.ok(seen.has(v.if), `${c.id}: ${v.if}`);
    assert.ok(c.choice.options.some((o) => !o.needs), `${c.id} can get stuck`);
    c.choice.options.forEach((o) => (o.set ?? []).forEach((f) => seen.add(f)));
  }
  for (const e of [...S.CRIME_ENDINGS.flatMap((x) => [...(x.when.all ?? []), ...(x.when.not ?? [])]), ...S.MARRIAGE_ENDINGS.map((x) => x.needs).filter(Boolean)])
    assert.ok(settable.has(e), e);
});

test('all four crime endings can be reached', () => {
  const final = (id) => play((opts, c) => (c.id === 's7c2' ? opts.find((o) => o.id === id) : best(trust)(opts)));
  assert.equal(S.crimeEnding(final('testify')).id, 'on_record');
  assert.equal(S.crimeEnding(final('throne')).id, 'house_account');
  assert.equal(S.crimeEnding(final('walk')).id, 'independent');
  const worst = play(best((o) => (o.set?.includes('asked_help') ? -9 : o.add?.udhaar ?? 0)));
  assert.equal(S.crimeEnding(worst).id, 'guest');
});

test('all four marriage endings can be reached, and need both players', () => {
  const good = play(best((o) => trust(o) + (o.set?.includes('open_marriage') ? 9 : 0)));
  const end = (s, a, b) => S.marriageEnding(s, { arush: a, sukriti: b }).id;
  assert.equal(end(good, 'ek_ghar', 'ek_ghar'), 'ek_ghar');
  assert.equal(end(good, 'khuli_khidki', 'khuli_khidki'), 'khuli_khidki');
  assert.equal(end(good, 'ek_ghar', 'khuli_khidki'), 'chai_baaki');
  assert.equal(end(good, 'ek_ghar', 'do_chaabi'), 'do_chaabi');
  const bad = play(best((o) => -trust(o)));
  assert.equal(end(bad, 'ek_ghar', 'ek_ghar'), 'chai_baaki');
});

test('a couple who decline every romance chapter can still finish and stay together', () => {
  const s = play((opts, c) => (c.romance ? null : best(trust)(opts)));
  assert.equal(S.marriageEnding(s, { arush: 'ek_ghar', sukriti: 'ek_ghar' }).id, 'ek_ghar');
  assert.ok(S.crimeEnding(s));
});

test('a story survives being saved and loaded, and refuses impossible choices', () => {
  const s = S.choose(S.newStory(), 's1c1', 'raghu');
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  assert.equal(s.at, 's1c2');
  assert.throws(() => S.choose(s, 's1c1', 'raghu'), /already finished/);
  assert.throws(() => S.choose({ ...s, at: 's3c3' }, 's3c3', 'clinic'), /no open option/);
});
