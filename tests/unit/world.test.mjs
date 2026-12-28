import test from 'node:test';
import assert from 'node:assert/strict';
import { circleVsBox, ColliderGrid, rayVsGrid } from '../../src/core/collision.js';
import { createWorld, carve } from '../../src/world/index.js';
import { SITE } from '../../src/world/site.js';
import { rng, wrapAngle } from '../../src/core/math.js';
import { THEME } from '../../src/theme.js';
import { installMapShim } from './mapshim.mjs';

installMapShim();
const world = await createWorld(THEME, { radius: 600 });

test('a building outline gives way to the walk-in tower', () => {
  const L = new Float64Array([0, 0, 60, 0, 60, 20, 20, 20, 20, 60, 0, 60]);        // an L-shaped block
  const cut = carve(L, { x: 50, z: 10, hw: 12, hd: 12, heading: 0 });
  assert.ok(cut !== L && cut.length >= 8);
  for (let i = 0; i < cut.length; i += 2) assert.ok(cut[i] <= 38 + 1e-9, 'nothing is left where the tower stands');
  assert.equal(carve(L, { x: 200, z: 200, hw: 12, hd: 12, heading: 0 }), L, 'far buildings are untouched');
  assert.equal(carve(new Float64Array([0, 0, 8, 0, 8, 8, 0, 8]), { x: 4, z: 4, hw: 12, hd: 12, heading: 0.3 }), null, 'a swallowed building goes');
});

test('the real map loads round the start and the tower has its plot to itself', () => {
  const t = world.tower;
  assert.ok(world.map.tiles.size >= 4 && world.roads.segs.length > 100);
  assert.equal(t.x, SITE.tower.x);
  for (const [lx, lz] of [[0, 0], [-13, -7], [13, 7], [13, -7], [-13, 7], [0, 8]]) {
    const [x, z] = t.toWorld(lx, lz);
    assert.equal(world.map.collide(x, z, 0.3, 0.3).length, 0, `map building still at tower point ${lx},${lz}`);
  }
  assert.ok(world.map.collide(t.x, t.z, 0.5).length > 0, 'trees and lamps are kept out of the tower');
  assert.match(world.credit, /OpenStreetMap/);
});

test('the walk from the front door to the road and the waiting car is clear', () => {
  const e = world.tower.entrance, c = world.spawn.car;
  assert.equal(world.collide(e.x, e.z, 0.32, 1.7, 0).length, 0);
  assert.ok(Math.hypot(c.x - e.x, c.z - e.z) < 25, 'car waits near the door');
  assert.equal(world.map.collide(c.x, c.z, 1.2, 0).length, 0);
  assert.ok(world.onRoad(c.x, c.z));
});

test('traffic keeps left and always has a way onward', () => {
  const net = world.roads, R = rng(3);
  for (let k = 0; k < 300; k++) {
    const q = net.random(world.tower.x, world.tower.z, 0, 600, () => R.next());
    assert.ok(q, 'a road is found');
    const o = net.laneOffset(q.seg), i = q.i - q.dir, [dx, dz] = net.heading(q.seg, i, q.dir), [lx, lz] = net.lanePoint(q.seg, q.i, q.dir, o);
    // Left of travel: the lane point is on the left of the centre line.
    const [tx, tz] = net.tangent(q.seg, q.i, q.dir), side = (lx - q.seg.pts[2 * q.i]) * tz - (lz - q.seg.pts[2 * q.i + 1]) * tx;
    assert.ok(side > 0 && dx * dx + dz * dz > 0.99);
    assert.ok(net.exits(q.seg, q.i, q.dir).length > 0, 'no dead stop');
  }
});

test('gates and shops from the map are where the game expects them', () => {
  assert.ok(world.info.gates.length >= 5 && world.info.shops.some((s) => s.kind === 'medical store'));
  const g = world.info.gates.find((q) => q.number === 3);
  assert.equal(world.placeName(g.x, g.z, 0), 'Gate 3');
  assert.equal(world.district(0, 0), 'Sector 76, Noida');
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
});
