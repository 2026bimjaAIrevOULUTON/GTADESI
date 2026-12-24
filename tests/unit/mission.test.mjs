import test from 'node:test';
import assert from 'node:assert/strict';
import { TALKS, CAST, FLOWERS, VIBE } from '../../src/missions/laalbahi.story.js';
import { Talk } from '../../src/missions/talk.js';
import { Guard, SIGHT } from '../../src/missions/guard.js';
import { makePlaces, SPOTS, CLUB } from '../../src/missions/places.js';
import { createWorld } from '../../src/world/index.js';
import { THEME } from '../../src/theme.js';
import { installMapShim } from './mapshim.mjs';

installMapShim();
const places = makePlaces(), world = await createWorld(THEME, { radius: 600 });
for (const p of Object.values(places)) world.addPlace(p);

test('every line has a speaker and every branch leads somewhere', () => {
  for (const [name, nodes] of Object.entries(TALKS)) {
    const seen = new Set(), todo = ['start', ...(name === 'genda' ? ['again', 'deal', 'fail', 'cringe'] : [])];
    while (todo.length) {
      const id = todo.pop(); if (seen.has(id)) continue; seen.add(id);
      const n = nodes[id]; assert.ok(n, `${name}: no node "${id}"`); assert.ok(CAST[n.who], `${name}/${id}: unknown speaker`); assert.ok(n.text.length);
      if (n.to) todo.push(n.to);
      for (const c of n.choices || []) { assert.ok(c.to, `${name}/${id}: a choice goes nowhere`); assert.ok(n.choices.length <= 4); todo.push(c.to); }
    }
    assert.deepEqual(Object.keys(nodes).filter((k) => !seen.has(k)), [], `${name}: nodes nobody can reach`);
  }
  for (const m of JSON.stringify(TALKS).matchAll(/\{(\w+)\}/g)) assert.ok(THEME.names[m[1]], `no name for ${m[0]}`);
  for (const k of Object.keys(FLOWERS)) assert.ok(TALKS[k], `Manjari has nothing to say about ${k}`);
});

/** Plays Manjari's interview, choosing by a rule, and returns the final mood and the node it was judged from. */
function interview(choose) {
  let v = VIBE.start, judged = null; const t = new Talk(TALKS.genda, { vibe: (d) => { v = Math.max(0, Math.min(VIBE.max, v + d)); if (v <= 0) t.detour = 'cringe'; }, on: (a) => { if (a === 'judge') { judged = v >= VIBE.pass ? 'deal' : 'fail'; return judged; } if (a === 'fail') judged = 'fail'; return null; } });
  for (let i = 0; i < 80 && !t.over; i++) t.next(t.choices ? choose(t.choices) : 0);
  assert.ok(t.over); return judged;
}
test('honest answers win Manjari over, cringe does not', () => {
  const by = (f) => (c) => c.map((q, i) => [f(q.vibe ?? 0), i]).sort((a, b) => b[0] - a[0])[0][1];
  assert.equal(interview(by((v) => v)), 'deal');
  assert.equal(interview(by((v) => -v)), 'fail');
  assert.equal(interview(by((v) => -Math.abs(v))), 'fail', 'playing it safe is not enough');
});

test('stalls, doors and people stand on clear ground beside the road', () => {
  const clear = (x, z, what) => { assert.equal(world.collide(x, z, 0.32, 1.7, 0).length, 0, `${what} is blocked`); assert.ok(!world.onRoad(x, z), `${what} is on the road`); };
  for (const [id, s] of Object.entries(SPOTS)) clear(s.x, s.z, id);
  for (const k of ['flowers', 'shop', 'tailor', 'back']) {
    const p = places[k]; clear(...p.toWorld(0, p.hd + 0.9), `the front of ${p.name}`);
    for (const [lx, lz] of [[-p.hw, -p.hd], [p.hw, -p.hd]]) assert.equal(world.map.collide(...p.toWorld(lx, lz), 0.05, 0.3).length, 0, `${p.name} runs into a wall`);
  }
});

test('interiors have their own floor and walls and leave the map alone', () => {
  const c = places.club, [x, z] = c.toWorld(0, 0);
  assert.equal(world.groundAt(x, z, c.y), c.y); assert.equal(world.placeName(x, z, c.y), 'Club Jhilmil'); assert.ok(world.indoors(x, z, c.y));
  assert.ok(world.groundAt(x, z) > -2, 'the street above is untouched');
  assert.ok(world.collide(...c.toWorld(12.9, 0), 0.32, c.y + 1.7, c.y).length > 0, 'the wall is solid');
  assert.ok(world.raycast({ x, y: c.y + 1.5, z }, { x: 0, y: 1, z: 0 }, 30) < 4, 'so is the ceiling');
});

test('guard routes, the light board, the office and the way out are all walkable', () => {
  const c = places.club, free = (x, z) => c.collide(...c.toWorld(x, z), 0.3, c.y + 1.7, c.y, []).length === 0;
  const walk = (pts, what) => { for (let i = 0; i + 1 < pts.length; i++) for (let t = 0; t <= 1; t += 0.02) { const x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, z = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t; assert.ok(free(x, z), `${what} blocked at ${x.toFixed(1)}, ${z.toFixed(1)}`); } };
  for (const k of ['hall', 'office', 'lovely']) walk([...CLUB[k], CLUB[k][0]], `${k} route`);
  for (const p of CLUB.office) walk([p, CLUB.toBoard[0]], 'leaving the office door');
  walk(CLUB.toBoard, 'the way to the board');
  walk([CLUB.entry, [-12, 2.2], [-9, 1.6], [-7.7, -5.6]], 'the way in'); walk([CLUB.door, CLUB.desk], 'the office');
});

test('a guard sees ahead, not behind, less in the dark and never through a wall', () => {
  const open = { sees: () => true }, g = new Guard([[0, 0, 1], [0, 5, 1]]); g.h = 0;
  assert.ok(g.notice(open, 0, 4, false) > 0); assert.equal(g.notice(open, 0, -4, false), 0); assert.equal(g.notice(open, 0, 4, true), 0);
  assert.equal(g.notice(open, 0, SIGHT.range + 1, false), 0); assert.equal(g.notice({ sees: () => false }, 0, 4, false), 0);
  assert.ok(!places.club.sees(10.4, -1.6, 10.4, -6.5), 'the office wall hides the desk');
});

test('a distracted guard goes to the board, waits and comes back to the route', () => {
  const g = new Guard(CLUB.office); g.distract(CLUB.toBoard, 8); let away = 0, reached = false;
  for (let i = 0; i < 60 * 60 && g.lure; i++) { g.update(1 / 60); away++; if (Math.hypot(g.x + 6.6, g.z + 5.6) < 0.2) reached = true; }
  assert.ok(reached && !g.lure); assert.ok(away / 60 > 20, 'long enough to reach the office');
});
