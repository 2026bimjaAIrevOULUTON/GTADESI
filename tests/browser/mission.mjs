// Plays "Laal Bahi" from Raghu's stall to both endings in the built game. Run: npm run build && npm run test:mission
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/')('playwright')); }
const page = pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), '../../index.html')).href + '?test';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await browser.newPage({ viewport: { width: 640, height: 360 } }), errors = [];
p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await p.goto(page); await p.waitForFunction(() => window.__game, null, { timeout: 120000 });

const r = await p.evaluate(() => {
  const g = window.__game, m = g.mission, P = g.player, C = g.places.club, out = {};
  g.play(); g.step(5); g.traffic.vehicles.length = 0; g.traffic.update = () => {};            // the story is what is on test here
  const label = () => m.action()?.label, use = () => { g.step(1, 1 / 60, {}, { use: true }); };
  const settle = () => { for (let i = 0; i < 300 && (m.trans || m.pending); i++) g.step(1); };
  /** Reads the conversation through. picks: which choice to take, by node, or the first. */
  const chat = (picks = {}) => { let n = 0; while (m.talk && n++ < 80) { const t = m.talk, id = t.id; if (t.choices) { g.step(200); g.step(1, 1 / 60, {}, { number: picks[id] || 1 }); } else { g.step(1, 1 / 60, {}, { ok: true }); g.step(1, 1 / 60, {}, { ok: true }); } } settle(); return m.s.stage; };
  const near = (id) => { const n = m.people[id], h = n.h; P.place(n.x + Math.sin(h) * 1.7, n.z + Math.cos(h) * 1.7, 0, n.y); g.step(2); };
  const at = (place, lx, lz) => { const [x, z] = place.toWorld(lx, lz); P.place(x, z, 0, place.indoor ? place.y : undefined); g.step(2); };
  const visit = (picks) => { at(g.places.shop, 0, 1.7); use(); settle(); at(g.places.inn, 0.1, 0.7); use(); return chat(picks); };
  const buy = (n) => { at(g.places.flowers, 0.6, 1.9); use(); chat({ start: n }); return m.s.flower; };

  near('ravi'); use(); chat(); out.asked = m.s.stage; out.advance = g.state.cash;
  near('shambhu'); use(); chat(); near('masterji'); use(); chat(); out.clues = m.s.gate && m.s.tailor;
  buy(1); visit(); out.roses = { flower: m.s.flower, given: m.s.given, outside: !m.where };
  buy(3); visit(); out.jasmine = m.s.given;
  out.right = buy(2); visit({ q1: 3, q2: 2 }); out.cringe = { stage: m.s.stage, given: m.s.given, outside: !m.where };
  visit({ q1: 2, q2: 1, q3: 3, q4: 2 }); out.won = m.s.stage;
  const enter = (n) => { near('titu'); use(); chat({ start: n }); return m.s.stage; };
  out.wrongPickle = enter(2); out.lemon = enter(3);

  // Sneak in on foot, waiting on the dance floor until the way is clear, as a player would.
  const go = (x, z) => { for (let i = 0; i < 900; i++) { const [a, b] = C.toLocal(P.x, P.z), dx = x - a, dz = z - b; if (Math.hypot(dx, dz) < 0.35) return true; if (m.busy) return false; g.look(C.heading + Math.atan2(dx, dz), 0.3); g.step(1, 1 / 60, { moveX: 0, moveY: 1 }); } return false; };
  const wait = (ok) => { for (let i = 0; i < 2400 && !ok() && !m.busy; i++) g.step(1); };
  const run = () => {
    const [hall, office, lovely] = m.guards; wait(() => hall.x > 0 || hall.z < -4);
    if (!(go(-12, 2.2) && go(-9, 1.6))) return 'in'; wait(() => hall.x > 0);
    if (!go(-7.7, -5.6)) return 'board'; const board = label(); use();
    if (!(board.startsWith('Light board') && go(-3.6, -3.4) && go(-3.4, 0.5) && go(3.8, 0.5))) return 'floor';
    wait(() => office.x < 0 && hall.x < 0); if (!(go(6.6, -0.6) && go(8.45, -3.1))) return 'door'; use();
    if (!(go(8.6, -5) && go(10.2, -6.2))) return 'desk'; use(); chat(); if (m.s.stage !== 'escape') return 'bahi';
    if (!(go(8.6, -5) && go(8.45, -2.8) && go(6.6, -0.6) && go(3.8, 0.5) && go(-3.6, 1.8))) return 'back over the floor';
    wait(() => hall.x > 0 && lovely.x > 4); if (!(go(-6.4, 3.9) && go(-7.9, 4) && go(-8.4, 5.6) && go(-11, 7) && go(-12, 7.7))) return 'passage';
    const last = label(); use(); settle(); return last;
  };
  out.break = []; for (let i = 0; i < 4; i++) { const how = run(); settle(); chat(); out.break.push(how); if (m.s.stage === 'deliver') break; enter(3); }
  out.haveBahi = m.s.stage;
  const kept = JSON.stringify(m.s), cash = g.state.cash;
  near('moth'); use(); chat({ start: 2 }); out.refusedMoth = m.s.stage;
  visit(); out.kept = { ending: m.s.ending, paid: g.state.cash - cash };
  Object.assign(m.s, JSON.parse(kept)); g.state.cash = cash; m.dress(); near('moth'); use(); chat({ start: 1 }); out.sold = { ending: m.s.ending, paid: g.state.cash - cash };
  g.step(2); out.errandsBack = document.querySelector('#hud .task').textContent;

  // Getting caught puts the player outside with the mission still on.
  m.s.stage = 'club'; m.dress(); enter(3); m.alarm = 0.99; { const q = m.guards[0], [x, z] = C.toWorld(q.x + Math.sin(q.h) * 1.5, q.z + Math.cos(q.h) * 1.5); P.place(x, z, 0, C.y); g.step(20); } settle(); chat();
  out.caught = { stage: m.s.stage, outside: !m.where, catches: m.s.catches };
  g.render(); return out;
});
await browser.close();
console.log(JSON.stringify(r, null, 1));
assert.deepEqual(errors, []);
assert.equal(r.asked, 'ask'); assert.equal(r.advance, 500); assert.ok(r.clues);
assert.deepEqual(r.roses, { flower: null, given: false, outside: true }); assert.equal(r.jasmine, false); assert.equal(r.right, 'genda');
assert.deepEqual(r.cringe, { stage: 'ask', given: true, outside: true }); assert.equal(r.won, 'club');
assert.equal(r.wrongPickle, 'club'); assert.equal(r.lemon, 'inside');
assert.equal(r.haveBahi, 'deliver', 'the ledger can be carried out unseen');
assert.equal(r.refusedMoth, 'deliver'); assert.deepEqual(r.kept, { ending: 'kept', paid: 2500 }); assert.deepEqual(r.sold, { ending: 'sold', paid: 6000 });
assert.match(r.errandsBack, /Delivery run/); assert.equal(r.caught.stage, 'club'); assert.ok(r.caught.outside && r.caught.catches > 0);
console.log('mission playthrough passed');
