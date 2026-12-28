import test from 'node:test';
import assert from 'node:assert/strict';
import { createTower, FH, HOME, BASE } from '../../src/world/tower.js';
import { createWorld } from '../../src/world/index.js';
import { THEME } from '../../src/theme.js';
import { installMapShim } from './mapshim.mjs';

installMapShim();
const w = await createWorld(THEME, { radius: 520 });

for (const heading of [0, 0.7, Math.PI / 2]) {
  const t = createTower({ x: 40, z: -25, heading });
  const at = (lx, lz) => t.toWorld(lx, lz);

  test(`start point is on the home balcony, clear of walls (heading ${heading})`, () => {
    const s = t.spawn;
    assert.ok(Math.abs(s.y - (BASE + HOME * FH)) < 1e-9);
    assert.equal(t.groundAt(s.x, s.z, s.y), s.y);
    assert.deepEqual(t.collide(s.x, s.z, 0.32, s.y + 1.7, s.y, []), []);
  });

  test(`the balcony railing and the flat walls are solid (heading ${heading})`, () => {
    const y = t.levelY(HOME);
    let [x, z] = at(6, 10.45); assert.ok(t.collide(x, z, 0.32, y + 1.7, y, []).length > 0, 'railing');
    [x, z] = at(3.1, 5); assert.ok(t.collide(x, z, 0.32, y + 1.7, y, []).length > 0, 'party wall');
    [x, z] = at(6, 9); assert.equal(t.collide(x, z, 0.32, y + 1.7, y, []).length, 0, 'balcony doorway is open');
  });

  test(`doors stay shut until they are worked, and never close on anyone (heading ${heading})`, () => {
    const d = createTower({ x: 40, z: -25, heading }), y = d.levelY(HOME), p = (lx, lz) => d.toWorld(lx, lz), blocked = (lx, lz) => d.collide(...p(lx, lz), 0.32, y + 1.7, y, []).length > 0;
    for (const door of d.doors) {
      const [mx, mz] = door.mid, [ix, iz] = door.into, near = p(mx - ix * 0.8, mz - iz * 0.8);
      assert.ok(blocked(mx, mz), `${door.id} starts shut`);
      const act = d.doorAction(near[0], near[1], y); assert.equal(act.door, door); assert.match(act.label, /^Open/); act.go();
      assert.ok(!blocked(mx, mz), `${door.id} lets you through as soon as it opens`);
      for (let i = 0; i < 60; i++) d.update(1 / 60); assert.equal(door.swing, 1); assert.ok(!blocked(mx, mz), `${door.id} is clear when open`);
      assert.equal(d.doorAction(...p(mx, mz), y).go(), false, 'it does not close on someone in the doorway'); assert.ok(door.open);
      assert.match(d.doorAction(near[0], near[1], y).label, /^Close/); assert.ok(d.doorAction(near[0], near[1], y).go()); assert.ok(blocked(mx, mz));
    }
    const back = Math.atan2(...((q) => [q[0] - p(0, 0)[0], q[1] - p(0, 0)[1]])(p(0, -1)));
    assert.equal(d.doorAction(...p(6, -0.2), y, back), null, 'nothing is offered with your back to the door');
    assert.equal(d.doorAction(...p(6, 0), d.levelY(3)), null, 'other storeys have none');
  });

  test(`every room of the flat can be reached on foot (heading ${heading})`, () => {
    const d = createTower({ x: 40, z: -25, heading }), y = d.levelY(HOME), S = 0.05, seen = new Set(), todo = [[0, 0]], ok = new Map();
    for (const door of d.doors) door.open = true; for (let i = 0; i < 60; i++) d.update(1 / 60);
    const free = (i, j) => { const k = i + ',' + j; if (!ok.has(k)) { const [x, z] = d.toWorld(6 + i * S, 0 + j * S); ok.set(k, d.groundAt(x, z, y) === y && !d.collide(x, z, 0.32, y + 1.7, y, []).length); } return ok.get(k); };
    while (todo.length) { const [i, j] = todo.pop(); if (seen.has(i + ',' + j) || !free(i, j)) continue; seen.add(i + ',' + j); todo.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]); }
    for (const [name, x, z] of [['living room', 6, 5], ['balcony', 6, 9.8], ['main bedroom', 10.6, 5.3], ['second bedroom', 10.4, 2.2], ['bathroom', 13.5, 2.5]]) assert.ok(seen.has(`${Math.round((x - 6) / S)},${Math.round(z / S)}`), name);
  });

  test(`the camera is stopped by ceilings and stairs (heading ${heading})`, () => {
    const up = (lx, lz, k, h = 1.5) => { const [x, z] = t.toWorld(lx, lz); return t.raycast({ x, y: t.levelY(k) + h, z }, { x: 0, y: 1, z: 0 }, 6); };
    for (const [name, lx, lz, k] of [['corridor', 6, 0, 3], ['top corridor', 6, 0, 16], ['living room', 6, 5, HOME], ['bedroom', 11, 5.4, HOME], ['lobby', 0, 5, 0], ['lift', -2.8, -2.2, HOME]]) assert.ok(up(lx, lz, k) < 1.4, name);
    assert.ok(up(-0.7, -4.5, 3, 2.4) < 1.6, 'underside of the flight above');
  });

  test(`stairs connect every storey (heading ${heading})`, () => {
    // Walk down from the home landing to the ground in small steps, following the two flights.
    let y = t.levelY(HOME);
    for (let k = HOME; k > 0; k--) {
      for (let lz = -2.2; lz >= -5.6; lz -= 0.05) { const [x, z] = at(0.7, lz); y = t.groundAt(x, z, y); }
      assert.ok(Math.abs(y - (t.levelY(k) - FH / 2)) < 1e-6, `half landing below floor ${k}`);
      for (let lz = -5.6; lz <= -1.5; lz += 0.05) { const [x, z] = at(-0.7, lz); y = t.groundAt(x, z, y); }
      assert.ok(Math.abs(y - t.levelY(k - 1)) < 1e-6, `floor ${k - 1}`);
    }
  });

  test(`the lift carries a rider from home to the ground (heading ${heading})`, () => {
    const lift = createTower({ x: 40, z: -25, heading });
    const [x, z] = lift.toWorld(-2.8, -2.2); let y = lift.levelY(HOME);
    const act = lift.liftAction(x, z, y); assert.match(act.label, /ground/);
    const [dx, dz] = lift.toWorld(-2.8, -1); // the doorway
    assert.equal(lift.collide(dx, dz, 0.3, y + 1.7, y, []).length, 0, 'door open while parked');
    act.go();
    for (let i = 0; i < 60 * 20; i++) { lift.update(1 / 60); y = lift.groundAt(x, z, y); if (i === 90) assert.ok(lift.collide(dx, dz, 0.3, y + 1.7, y, []).length > 0, 'door shut while moving'); }
    assert.ok(Math.abs(y - lift.levelY(0)) < 1e-6);
    assert.equal(lift.lift.floor, 0);
    assert.match(lift.liftAction(x, z, y).label, /floor 7/);
  });
}

test('the world sends height-aware questions to the tower', () => {
  const s = w.spawn;
  assert.equal(w.groundAt(s.x, s.z, s.y), s.y);
  assert.ok(w.groundAt(s.x, s.z) < 1, 'without a height you get the street level');
  assert.equal(w.placeName(s.x, s.z, s.y), 'Home · Balcony');
  assert.ok(w.indoors(...w.tower.toWorld(6, 5), s.y));
  assert.equal(w.collide(s.car.x, s.car.z, 1).length, 0);
});
