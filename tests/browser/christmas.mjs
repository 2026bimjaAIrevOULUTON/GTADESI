// Plays "Jhilmil Ki Christmas" from the Santa suit to the keepsakes in the built game. Run: npm run build && npm run test:christmas
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/')('playwright')); }
const page = pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), '../../index.html')).href + '?test' + (process.argv.includes('--first') ? '&first' : '');
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await browser.newPage({ viewport: { width: 640, height: 360 } }), errors = [];
p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await p.goto(page); await p.waitForFunction(() => window.__game, null, { timeout: 120000 });

const r = await p.evaluate((first) => {
  const g = window.__game, m = g.mission, N = m.night, P = g.player, C = g.places.club, out = {};
  g.play(); g.step(5); g.traffic.vehicles.length = 0; g.traffic.update = () => {};
  if (first) { g.step(1, 1 / 60, {}, { view: true }); out.first = g.state.first; }
  const label = () => m.action()?.label, use = () => { g.step(1, 1 / 60, {}, { use: true }); };
  const settle = () => { for (let i = 0; i < 400 && (m.trans || m.pending); i++) g.step(1); };
  const chat = (picks = {}) => { let n = 0; while (m.talk && n++ < 80) { const t = m.talk, id = t.id; if (t.choices) { g.step(200); g.step(1, 1 / 60, {}, { number: picks[id] || 1 }); } else { g.step(1, 1 / 60, {}, { ok: true }); g.step(1, 1 / 60, {}, { ok: true }); } } settle(); return N.s.stage; };
  const near = (id) => { const n = m.people[id], h = n.h; P.place(n.x + Math.sin(h) * 1.7, n.z + Math.cos(h) * 1.7, 0, n.y); g.step(2); };
  const at = (place, lx, lz) => { const [x, z] = place.toWorld(lx, lz); P.place(x, z, 0, place.indoor ? place.y : undefined); g.step(2); };
  const before = JSON.stringify(m.s), cash = g.state.cash, own = m.people;
  out.due = [N.due(new Date(2026, 11, 25, 0, 5)), N.due(new Date(2026, 11, 24, 23, 55)), N.due(new Date(2027, 11, 25))];

  N.start(); settle(); out.opened = { stage: N.s.stage, goal: m.goal().text, menu: N.item()[0] };
  near('ravi'); out.raghu = label(); use(); out.suit = chat({ ask: 1 }); out.santa = !!N.suit;
  near('lovely'); use(); out.form = chat();
  // Santa runs, and the beard goes.
  for (let i = 0; i < 150 && !N.dropped; i++) g.step(1, 1 / 60, { moveX: 0, moveY: 1, run: true }); out.beard = { fell: !!N.dropped, goal: m.goal().text, only: label() };
  if (N.dropped) { P.place(N.dropped.position.x + 0.5, N.dropped.position.z, 0); g.step(2); use(); } out.beard.back = !N.dropped && N.suit.beard.visible;
  near('masterji'); use(); chat({ start: 2 }); near('shambhu'); use(); chat(); out.two = [N.s.stamp, N.s.bucket, N.s.stage];
  at(g.places.shop, 0, 1.7); use(); settle(); at(g.places.inn, 0.1, 0.7); out.boutique = label(); use(); out.permit = chat({ start: 1 });
  at(g.places.inn, 0, 3); use(); settle(); at(g.places.back, 0, 1.9); out.door = label(); use(); settle(); out.inside = m.where === C;

  near('wife'); use(); chat(); out.beat = !!N.beat;
  // Hit six drops, miss two.
  for (let i = 0, hits = 0; i < 4000 && N.beat; i++) { const B = N.beat; if (B.t > 1.88 && hits < 6 && B.n === hits) { hits++; g.step(1, 1 / 60, {}, { ok: true }); } else g.step(1); }
  out.snow = { stage: N.s.stage, level: N.s.snow, foam: N.suit.foam.visible };
  near('moth'); use(); out.moth = chat({ start: 2 });
  near('chhaya'); use(); chat(); out.clue = N.s.clue;
  const parcel = (i) => { const [x, z] = C.toWorld(0.0 + [-2.2, -1.5, 0.1, 1.6, 2.25][i], [4.6, 6.1, 6.25, 6, 4.5][i] - (i === 2 ? 0 : 0)); P.place(x, z, 0, C.y); g.step(2); const l = label(); use(); g.step(3); return l; };
  out.pickLabel = parcel(0); out.lifted = N.look; chat({ start: 1, shake: 3 }); out.wrongGuess = N.s.stage;
  parcel(4); out.lifted2 = N.look; out.drain = chat({ start: 1, shake: 3 }); out.choice = N.s.choice;
  near('inspector'); use(); out.passed = chat();
  near('wife'); use(); chat(); out.hush = { on: !!N.hush, quiet: m.g.audio.quiet };
  for (let i = 0; i < 1500 && N.hush; i++) g.step(1); out.hushEnd = { talk: m.talk?.id, quiet: m.g.audio.quiet };
  chat({ hers: 2 }); for (let i = 0; i < 900 && (N.cut || m.trans); i++) g.step(1); settle(); g.step(5);
  out.end = { on: N.on, event: !!m.event, kept: N.kept, home: g.world.placeName(P.x, P.z, P.y), suit: !!N.suit, sameStory: JSON.stringify(m.s) === before, cash: g.state.cash - cash, people: m.people === own, saved: m.data().christmas.kept };
  { const [x, z] = g.world.tower.toWorld(5.2, 5.35); P.place(x, z, 0, g.world.tower.home.y); g.step(2); out.tape = label(); use(); g.step(5); out.playing = N.tape > 0; }

  // Second night: give the parcel back, then leave halfway. Laal Bahi picks up where it was.
  N.start(); settle(); N.stage('parcel'); at(g.places.back, 0, 1.9); use(); settle(); parcel(4); chat({ start: 2, listen: 3 }); out.back = { choice: N.s.choice, stage: N.s.stage, moth: N.people.moth.here, crown: N.crown.visible };
  N.toggle(); settle(); g.step(5); out.left = { on: N.on, outside: !m.where, goal: m.goal().text, people: m.people === own, sameStory: JSON.stringify(m.s) === before };
  near('ravi'); out.ledger = label();
  g.render(); return out;
}, process.argv.includes('--first'));
await browser.close();
console.log(JSON.stringify(r, null, 1));
assert.deepEqual(errors, []);
assert.deepEqual(r.due, [true, false, true]); assert.equal(r.opened.stage, 'suit');
assert.equal(r.raghu, 'Baat karo: Raghu'); assert.equal(r.suit, 'form'); assert.ok(r.santa); assert.equal(r.form, 'permit');
assert.ok(r.beard.fell && r.beard.back, 'running drops the beard and it can be picked up'); assert.equal(r.beard.only, 'Dadhi uthao');
assert.deepEqual(r.two, [true, true, 'permit']); assert.equal(r.permit, 'snow'); assert.equal(r.door, 'Party mein jao'); assert.ok(r.inside);
assert.ok(r.beat); assert.equal(r.snow.stage, 'moth'); assert.equal(r.snow.level, 0.25 + 0.75 * 6 / 8); assert.ok(r.snow.foam);
assert.equal(r.moth, 'parcel'); assert.ok(r.clue); assert.equal(r.pickLabel, 'Parcel uthao'); assert.equal(r.lifted, 0); assert.equal(r.wrongGuess, 'parcel');
assert.equal(r.lifted2, 4); assert.equal(r.drain, 'inspector'); assert.equal(r.choice, 'drain'); assert.equal(r.passed, 'gift');
assert.deepEqual(r.hush, { on: true, quiet: true }); assert.deepEqual(r.hushEnd, { talk: 'after', quiet: false });
assert.deepEqual(r.end, { on: false, event: false, kept: true, home: 'Home', suit: false, sameStory: true, cash: 0, people: true, saved: true });
assert.match(r.tape, /Cassette/); assert.ok(r.playing);
assert.deepEqual(r.back, { choice: 'moth', stage: 'inspector', moth: false, crown: true });
assert.deepEqual(r.left, { on: false, outside: true, goal: r.left.goal, people: true, sameStory: true }); assert.match(r.left.goal, /Raghu/); assert.equal(r.ledger, 'Baat karo: Raghu');
console.log('christmas playthrough passed');
