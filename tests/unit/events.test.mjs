import test from 'node:test';
import assert from 'node:assert/strict';
import { CAST, EVENTS, eventsOn, BUILT_IN, beatsFor, readBeat } from '../../src/story/index.js';

const people = new Set([...CAST.map((c) => c.id), 'player', 'wife', 'inspector']);

test('Christmas opens on 25 December only, in any year', () => {
  assert.deepEqual(eventsOn(new Date(2026, 11, 25, 0, 1)).map((e) => e.id), ['christmas']);
  assert.deepEqual(eventsOn(new Date(2031, 11, 25, 23, 59)).map((e) => e.id), ['christmas']);
  assert.deepEqual(eventsOn(new Date(2026, 11, 24, 23, 59)), []);
  assert.deepEqual(eventsOn(new Date(2026, 11, 26)), []);
});

test('every event conversation can be finished', () => {
  for (const e of EVENTS) {
    for (const id of [...e.cast, ...Object.keys(e.outfits)]) assert.ok(people.has(id), id);
    for (const [name, talk] of Object.entries(e.talks)) {
      const ends = (id, seen = new Set()) => {
        assert.ok(talk[id], `${name}.${id} is missing`);
        if (seen.has(id)) return false;
        const n = talk[id], next = [...(n.choices ?? []).map((c) => c.to), n.to].filter(Boolean);
        assert.ok(e.cast.includes(n.who), `${name}.${id}: ${n.who}`);
        return next.length ? next.every((x) => ends(x, new Set([...seen, id]))) : true;
      };
      assert.ok(ends('start'), name);
      const used = new Set(['start', ...Object.values(talk).flatMap((n) => [n.to, ...(n.choices ?? []).map((c) => c.to)])]);
      for (const id of Object.keys(talk)) assert.ok(used.has(id), `${name}.${id} is never reached`);
    }
    assert.equal(e.parcels.filter((p) => p.wrong).length, 1);
    for (const o of e.choice.options) assert.ok(!o.add && !o.set, 'events leave the main story alone');
  }
});

test('built-in beats are all valid and work with no online file', () => {
  assert.ok(BUILT_IN.every(readBeat));
  assert.ok(beatsFor(new Date(2026, 11, 25)).some((b) => b.event === 'christmas'));
  assert.deepEqual(beatsFor(new Date(2026, 5, 1)), []);
  for (const bad of [null, {}, { list: 'x' }, { list: [null, 3] }]) assert.equal(beatsFor(new Date(2026, 11, 25), bad).length, 3);
});

test('an online beat is cleaned, dated, and can replace a built-in one', () => {
  const at = new Date(2026, 11, 25);
  const list = [
    { id: 'a', kind: 'phone', from: '2026-12-25', to: '2026-12-25', who: 'moth', text: 'Aaj mat aana.', script: 'alert(1)' },
    { id: 'old', kind: 'board', from: '2025-12-25', to: '2025-12-25', text: 'PURANA' },
    { id: 'xmas-board', kind: 'board', from: '2026-12-25', to: '2026-12-25', text: 'NAYA' },
  ];
  const got = beatsFor(at, { at: 1, list });
  assert.deepEqual(got.find((b) => b.id === 'a'), { id: 'a', kind: 'phone', from: '2026-12-25', to: '2026-12-25', who: 'moth', text: 'Aaj mat aana.' });
  assert.ok(!got.some((b) => b.id === 'old'));
  assert.equal(got.find((b) => b.id === 'xmas-board').text, 'NAYA');
  const base = { id: 'x', kind: 'radio', from: '2026-12-25', to: '2026-12-25', who: 'ravi', text: 'ok' };
  for (const bad of [{ kind: 'code' }, { kind: 'constructor' }, { who: 'somebody' }, { text: 'x'.repeat(241) }, { text: '<img src=x onerror=alert(1)>' }, { from: '12-25' }, { to: '2026-12-01' }]) assert.equal(readBeat({ ...base, ...bad }), null, JSON.stringify(bad));
});
