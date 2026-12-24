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
    [x, z] = at(6, 1); assert.equal(t.collide(x, z, 0.32, y + 1.7, y, []).length, 0, 'front doorway is open');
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
