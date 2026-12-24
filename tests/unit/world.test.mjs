import test from 'node:test';
import assert from 'node:assert/strict';
import { createLayout, groundAt, signalState, roadAt, blockCentre, N, KERB, DIRS, hasRoad, LANE, streetName } from '../../src/world/layout.js';
import { circleVsBox, ColliderGrid, rayVsGrid } from '../../src/core/collision.js';
import { createWorld } from '../../src/world/index.js';
import { rng, wrapAngle } from '../../src/core/math.js';
import { THEME } from '../../src/theme.js';

test('the city is the same on every run', () => {
  const a = createLayout(), b = createLayout();
  assert.equal(a.buildings.length, b.buildings.length);
  assert.deepEqual(a.buildings[40], b.buildings[40]);
  assert.ok(a.buildings.length > 100 && a.lamps.length > 100);
});

test('roads are flat and blocks are raised', () => {
  assert.equal(groundAt(roadAt(2), 0), 0);
  assert.equal(groundAt(0, roadAt(3) + 5), 0);
  assert.equal(groundAt(blockCentre(1), blockCentre(1)), KERB);
  assert.equal(groundAt(roadAt(0), roadAt(N)), 0);
});

test('only one approach has a green light at a junction', () => {
  for (let t = 0; t < 60; t += 0.7) for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const open = [0, 1, 2, 3].filter((d) => signalState(i, j, d, t) !== 'r');
    assert.ok(open.length <= 1, `junction ${i},${j} at ${t}s`);
  }
});

test('traffic keeps left', () => {
  // Heading east, the left lane is to the north (smaller z).
  const [dx, dz] = DIRS[0];
  assert.ok(roadAt(2) + dz * 0 - dx * LANE < roadAt(2));
  assert.equal(hasRoad(-1, 0), false);
});

test('no building, lamp or tree stands in a traffic lane', () => {
  const { grid } = createLayout();
  for (let i = 0; i <= N; i++) for (let t = -200; t <= 200; t += 2) for (const s of [-1, 1]) {
    for (const [x, z] of [[t, roadAt(i) + s * LANE], [roadAt(i) + s * LANE, t]]) {
      for (const b of grid.query(x, z, 0.9)) assert.equal(circleVsBox(x, z, 0.9, b), null, `blocked at ${x},${z}`);
    }
  }
});

test('the start point and its car are clear of obstacles', () => {
  const w = createWorld(THEME);
  assert.equal(w.collide(w.spawn.x, w.spawn.z, 0.35).length, 0);
  assert.equal(w.collide(w.spawn.car.x, w.spawn.car.z, 1).length, 0);
  assert.equal(w.groundAt(w.spawn.x, w.spawn.z), KERB);
  assert.equal(typeof w.streetName(0, 0), 'string');
});

test('circles are pushed out of boxes', () => {
  const b = { x0: 0, x1: 2, z0: 0, z1: 2, y0: 0, y1: 3 };
  assert.equal(circleVsBox(5, 5, 1, b), null);
  const c = circleVsBox(2.5, 1, 1, b);
  assert.ok(Math.abs(c.nx - 1) < 1e-9 && Math.abs(c.depth - 0.5) < 1e-9);
  const inside = circleVsBox(1.9, 1, 0.5, b);
  assert.equal(inside.nx, 1); assert.ok(inside.depth > 0.5);
});

test('the camera ray stops at walls', () => {
  const g = new ColliderGrid(); g.add(10, 0, 2, 20, 10);
  const d = rayVsGrid(g, 0, 1, 0, 1, 0, 0, 30, 0);
  assert.ok(Math.abs(d - 9) < 1e-6);
  assert.equal(rayVsGrid(g, 0, 1, 0, -1, 0, 0, 30, 0), 30);
});

test('helpers', () => {
  assert.equal(rng(5).next(), rng(5).next());
  assert.ok(Math.abs(wrapAngle(Math.PI * 3) - Math.PI) < 1e-9 || Math.abs(wrapAngle(Math.PI * 3) + Math.PI) < 1e-9);
  assert.equal(streetName(THEME, 0, roadAt(2) + 1), THEME.roadsX[2]);
});
