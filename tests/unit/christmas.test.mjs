import test from 'node:test';
import assert from 'node:assert/strict';
import { EVENTS, eventsOn } from '../../src/story/events.js';
import { NAMES, ORDER, PARCELS, parcelTalk } from '../../src/missions/christmas.js';
import { Talk } from '../../src/missions/talk.js';
import { THEME } from '../../src/theme.js';

const E = EVENTS.find((e) => e.id === 'christmas');

test('the night opens on 25 December only', () => {
  assert.deepEqual(eventsOn(new Date(2026, 11, 25, 0, 1)), [E]); assert.deepEqual(eventsOn(new Date(2026, 11, 24, 23, 59)), []);
});

test('every Christmas line has a speaker the game can show, and names it can fill', () => {
  const all = { ...E.talks, ...Object.fromEntries(E.parcels.map((p) => ['parcel ' + p.id, parcelTalk(p)])) };
  for (const [name, nodes] of Object.entries(all)) for (const [id, n] of Object.entries(nodes)) {
    assert.ok(NAMES[n.who], `${name}/${id}: ${n.who}`); assert.ok((n.choices || []).length <= 4, `${name}/${id}: more choices than buttons`);
    for (const c of n.choices || []) assert.ok(!c.to || nodes[c.to], `${name}/${id}: "${c.to}" is missing`);
  }
  for (const m of JSON.stringify(all).matchAll(/\{(\w+)\}/g)) assert.ok(THEME.names[m[1]], `no name for ${m[0]}`);
});

test('the game reacts to every step the story asks for', () => {
  const acts = new Set(Object.values(E.talks).flatMap((t) => Object.values(t).flatMap((n) => [n.act, ...(n.choices || []).map((c) => c.act)])).filter(Boolean));
  assert.deepEqual([...acts].sort(), ['bucket', 'clueChhaya', 'done', 'form', 'parcel', 'parcel:drain', 'parcel:moth', 'passed', 'sign', 'silence', 'snow', 'stamp', 'suit'].sort());
  assert.equal(ORDER[0], 'suit'); assert.equal(ORDER.at(-1), 'gift');
});

test('only the nameless parcel can be picked, and any parcel can be put back', () => {
  assert.deepEqual(E.parcels.map((p) => p.id).sort(), Object.keys(PARCELS).sort());
  for (const p of E.parcels) {
    let picked = null; const on = (a) => { if (a.startsWith('pick:')) { picked = a.slice(5); return p.wrong ? 'stop' : null; } return null; };
    const t = new Talk(parcelTalk(p), { on }); t.next(0); assert.equal(t.id, 'shake'); t.next(1); assert.equal(t.id, 'listen'); t.next(2);
    assert.equal(picked, p.id); assert.equal(t.over, !!p.wrong, p.id); if (!p.wrong) { assert.equal(t.id, 'no'); assert.ok(PARCELS[p.id].no); t.next(); }
    assert.ok(t.over); const back = new Talk(parcelTalk(p)); back.next(3); assert.ok(back.over);
  }
});
