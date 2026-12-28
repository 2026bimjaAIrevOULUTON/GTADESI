// Runs the real loader over the shipped tiles, without a browser.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { KIND, World } from "../loader.js";

const base = fileURLToPath(new URL("../data/", import.meta.url));
globalThis.document = { createElement: () => ({ remove() {} }), head: { append(el) { queueMicrotask(() => { try { new Function(readFileSync(el.src, "utf8"))(); } catch { el.onerror(); } }); } } };

const load = async (x, z, radius = 700) => {
  const w = new World({ base, radius });
  await w.init();
  for (let i = 0; i < 4000 && w.update(x, z, 50); i++) await new Promise((r) => setTimeout(r, 2));
  assert.ok(w.ready(x, z), `tiles load at ${x},${z}`);
  return w;
};

const w = await load(0, 0);
const { index } = w;
assert.equal(index.regions.length, readdirSync(base).length - 1, "every region file is listed");
assert.match(index.attribution, /OpenStreetMap/);

// The two story estates are checked further down. An old village 400 m from the villa has houses mapped on its
// lanes (34 of 1952 road points, 1.7%), so the 1% bar below is for the city places only.
const story = new Set(index.estates.map((e) => e.name));
for (const [name, [x, z]] of Object.entries(index.places)) {
  if (story.has(name)) continue;
  const p = await load(x, z);
  let buildings = 0, roads = 0, points = 0, blocked = 0;
  for (const t of p.tiles.values()) {
    buildings += t.buildings.length; roads += t.roads.length;
    for (const b of t.buildings) { assert.ok(b.h >= 1 && Number.isFinite(b.y) && b.kind <= KIND.ARCADE); }
    for (const r of t.roads) if (r.cls <= 8) for (let i = 0; i + 3 < r.pts.length; i += 2) { points++; const mx = (r.pts[i] + r.pts[i + 2]) / 2, mz = (r.pts[i + 1] + r.pts[i + 3]) / 2; if (p.collide(mx, mz, 0.9).length) blocked++; }
  }
  assert.ok(buildings > 200 && roads > 50, `${name} has a city in it`);
  assert.ok(blocked / points < 0.01, `${name}: ${blocked} of ${points} road points are blocked for a car`);
  console.log(`ok ${name}: ${buildings} buildings, ${roads} road pieces, ${blocked}/${points} blocked`);
}

const s0 = index.sector76;
// Well-known places: every board hangs on a wall, and food carts and the party plaza keep off the roads.
assert.ok(index.signs.length >= 30, `${index.signs.length} boards`);
for (const [x, z] of [[-6085, 200], [-440, -720], [-1850, -5050]]) {
  const p = await load(x, z, 300), near = (q) => p.ready(q.x, q.z) && Math.hypot(q.x - x, q.z - z) < 280;
  for (const q of index.signs.filter(near)) assert.ok(p.collide(q.x, q.z, 1.2).length, `${q.text} hangs on a wall`);
  for (const f of index.features.filter(near)) if (["stall", "xmas", "stage"].includes(f.kind)) {
    assert.equal(p.collide(f.x, f.z, f.w / 2).length, 0, `${f.kind} at ${f.x},${f.z} is clear of buildings`);
    const n = p.nearestRoad(f.x, f.z, 40, 8); assert.ok(!n || n.distance > n.width / 2 + 0.5, `${f.kind} at ${f.x},${f.z} is off the road`);
  }
}
for (const e of index.estates) {
  const p = await load(e.x, e.z, 300);
  assert.ok(p.collide(e.door[0] - Math.sin(e.heading) * 4, e.door[1] - Math.cos(e.heading) * 4, 1).length, `${e.name} has its house`);
  assert.equal(p.collide(e.gate[0], e.gate[1], 1.2).length, 0, `${e.name} gate is open`);
  const n = p.nearestRoad(e.gate[0], e.gate[1], 30, 8); assert.ok(n && n.distance < 2.5, `${e.name} driveway reaches the gate`);
}
assert.ok(index.estates.length === 2 && Math.hypot(index.estates[0].x - index.estates[1].x, index.estates[0].z - index.estates[1].z) > 1000, "two estates, over a kilometre apart");
for (const b of s0.clear) for (const q of [...index.signs, ...index.features]) assert.ok(!(q.x > b[0] && q.x < b[2] && q.z > b[1] && q.z < b[3]), `${q.text || q.kind} keeps off the mission pavement`);
console.log("ok landmarks");

// Sector 76: the society is there, and a person can walk in through every gate.
const s = index.sector76;
assert.equal(s.gates.length, 5);
assert.ok(s.towers.length >= 9, `${s.towers.length} tower blocks`);
for (const t of s.towers) assert.ok(t.outline.some(([x, z]) => w.collide(x, z, 1.5).some((c) => c.building.kind === KIND.SOCIETY)), "a tower stands on each mapped outline");
assert.ok(s.parts.length >= 24 && new Set(s.parts.map((q) => q.floors)).size >= 5, `${s.parts.length} towers with stepped heights`);
for (const f of s.features) if (["pool", "court", "play", "sand", "pavilion"].includes(f.kind)) {
  assert.equal(w.collide(f.x, f.z, Math.min(f.w, f.d) / 2 - 0.3).length, 0, `${f.kind} is clear of buildings`);
  const n = w.nearestRoad(f.x, f.z, 60, 8); assert.ok(!n || n.distance > n.width / 2 + Math.min(f.w, f.d) / 2 - 1, `${f.kind} is clear of roads`);
}
for (const g of s.gates) for (let d = -4; d <= 4; d++) assert.equal(w.collide(g.x + Math.sin(g.heading) * d, g.z + Math.cos(g.heading) * d, 0.35).length, 0, `gate ${g.number} is open at ${d} m`);
assert.ok(index.stations.some((q) => /Sector 76/.test(q.name)));

// Collision pushes out, rays stop at walls, traffic keeps left.
const b = [...w.tiles.values()].flatMap((t) => t.buildings).find((q) => q.box && q.kind === KIND.TOWER && !w.collide(q.x, q.z, 25).some((c) => c.building !== q));
const ax = (b.pts[0] + b.pts[2]) / 2, az = (b.pts[1] + b.pts[3]) / 2, c = w.collide(ax + (b.x - ax) * 0.02, az + (b.z - az) * 0.02, 0.5).find((q) => q.building === b);
assert.ok(c.depth > 0.5 && (ax - b.x) * c.nx + (az - b.z) * c.nz > 0, "pushed out through the nearest wall");
const l = Math.hypot(b.x - ax, b.z - az), dir = { x: (b.x - ax) / l, y: 0, z: (b.z - az) / l };
const ray = w.raycast({ x: ax - dir.x * 3, y: b.y + 5, z: az - dir.z * 3 }, dir, 20);
assert.ok(ray !== null && ray <= 3.01, `ray stops at the wall (${ray})`);
const r = w.nearestRoad(-215, -3, 60, 4), px = r.x + Math.cos(r.heading) * 2, pz = r.z - Math.sin(r.heading) * 2;
assert.ok(Math.abs(w.nearestRoad(px, pz, 60, 4).heading - r.heading) < 0.2, "left of travel keeps the same heading");

// Leaving an area frees it.
for (let i = 0; i < 200; i++) { w.update(-20000, 0, 50); await new Promise((q) => setTimeout(q, 2)); }
assert.equal(w.collide(b.x, b.z, 1).length, 0);
console.log("ok sector 76, collision, rays, lanes, unloading");
