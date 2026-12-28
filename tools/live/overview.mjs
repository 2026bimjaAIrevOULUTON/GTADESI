// Distils the whole NCR map into one small file for the overhead screen: main roads, metro, railways and big water.
// Run after world/data changes: node tools/live/overview.mjs   (reads world/data, writes src/live/overview.data.js)
import { writeFileSync } from 'node:fs';
import { installMapShim } from '../../tests/unit/mapshim.mjs';
import { World, AREA } from '../../world/loader.js';

installMapShim();
const map = new World(), index = await map.init(), S = index.tile, G = index.region;
const lines = [], water = [];
map._add = (t) => {                                              // only the plain tile data is needed, not collision
  map.tiles.set(t.key, t);
  for (const r of t.roads) if (r.cls <= 3 || r.cls >= 20) lines.push({ g: r.cls >= 20 ? r.cls - 16 : r.cls, pts: r.pts, link: r.link });
  for (const a of t.areas) if (a.kind === AREA.WATER) for (let i = 0; i < a.tris.length; i += 6) water.push(a.tris.subarray(i, i + 6));
};
map._remove = (k) => map.tiles.delete(k);
map.radius = 1;
for (const k of index.regions) {
  const [rx, rz] = k.split('_').map(Number), r = map._region(k);
  while (!r.tiles) await new Promise((ok) => setImmediate(ok));
  for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) { const x = (rx * G + i + 0.5) * S, z = (rz * G + j + 0.5) * S; while (map.update(x, z, 9) > 0) await new Promise((ok) => setImmediate(ok)); }
}

// Join pieces of the same class end to end, then drop points that hardly bend the line.
const key = (g, x, z) => `${g}:${Math.round(x)}:${Math.round(z)}`, ends = new Map();
let parts = lines.filter((l) => !l.link).map((l) => ({ g: l.g, p: Array.from({ length: l.pts.length / 2 }, (_, i) => [l.pts[2 * i], l.pts[2 * i + 1]]) }));
for (const q of parts) for (const e of [q.p[0], q.p[q.p.length - 1]]) { const k = key(q.g, ...e); if (!ends.has(k)) ends.set(k, []); ends.get(k).push(q); }
for (const q of parts) {
  if (q.dead) continue;
  for (let turn = 0; turn < 2; turn++) {
    for (;;) {
      const e = q.p[q.p.length - 1], here = key(q.g, ...e), next = (ends.get(here) || []).filter((o) => !o.dead && o !== q && (key(q.g, ...o.p[0]) === here || key(q.g, ...o.p[o.p.length - 1]) === here));
      if (!next.length) break;
      const o = next[0], pts = key(q.g, ...o.p[0]) === key(q.g, ...e) ? o.p : o.p.slice().reverse();
      q.p.push(...pts.slice(1)); o.dead = true;
      const k = key(q.g, ...q.p[q.p.length - 1]); ends.set(k, (ends.get(k) || []).map((v) => (v === o ? q : v)));
    }
    q.p.reverse();
  }
}
parts = parts.filter((q) => !q.dead);
const simplify = (p, tol) => {
  if (p.length < 3) return p;
  const [a, b] = [p[0], p[p.length - 1]], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
  let at = 0, far = tol;
  for (let i = 1; i < p.length - 1; i++) { const d = l > 1 ? Math.abs((p[i][0] - a[0]) * dz - (p[i][1] - a[1]) * dx) / l : Math.hypot(p[i][0] - a[0], p[i][1] - a[1]); if (d > far) { far = d; at = i; } }
  return at ? [...simplify(p.slice(0, at + 1), tol).slice(0, -1), ...simplify(p.slice(at), tol)] : [a, b];
};
const TOL = [18, 18, 20, 26, 14, 20], MIN = [0, 0, 150, 260, 100, 400], Q = 10, groups = [[], [], [], [], [], []];
for (const q of parts) {
  let len = 0; for (let i = 1; i < q.p.length; i++) len += Math.hypot(q.p[i][0] - q.p[i - 1][0], q.p[i][1] - q.p[i - 1][1]);
  if (len < MIN[q.g]) continue;
  const p = simplify(q.p, TOL[q.g]), out = []; let ox = 0, oz = 0;
  for (const [x, z] of p) { const ix = Math.round(x / Q), iz = Math.round(z / Q); if (out.length && ix === ox && iz === oz) continue; out.push(ix - ox, iz - oz); ox = ix; oz = iz; }
  if (out.length >= 4) groups[q.g].push(out);
}
// Water as a coarse bitmap: rivers and lakes are only backdrop here.
const [x0, z0, x1, z1] = index.bounds, C = 100, nx = Math.ceil((x1 - x0) / C), nz = Math.ceil((z1 - z0) / C), bits = new Uint8Array(nx * nz);
for (const t of water) {
  const [ax, az, bx, bz, cx, cz] = t, side = (px, pz, qx, qz, x, z) => (qx - px) * (z - pz) - (qz - pz) * (x - px);
  for (let j = Math.floor((Math.min(az, bz, cz) - z0) / C); j <= (Math.max(az, bz, cz) - z0) / C; j++) for (let i = Math.floor((Math.min(ax, bx, cx) - x0) / C); i <= (Math.max(ax, bx, cx) - x0) / C; i++) {
    if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
    const x = x0 + (i + 0.5) * C, z = z0 + (j + 0.5) * C, a = side(ax, az, bx, bz, x, z), b = side(bx, bz, cx, cz, x, z), c = side(cx, cz, ax, az, x, z);
    if ((a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0)) bits[j * nx + i] = 1;
  }
}
// Drop ponds of a few cells: at this scale they are only specks.
const seen = new Uint8Array(bits.length);
for (let s = 0; s < bits.length; s++) {
  if (!bits[s] || seen[s]) continue;
  const lake = [s]; seen[s] = 1;
  for (let h = 0; h < lake.length; h++) { const i = lake[h] % nx, j = (lake[h] - i) / nx; for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) { const k = b * nx + a; if (a >= 0 && b >= 0 && a < nx && b < nz && bits[k] && !seen[k]) { seen[k] = 1; lake.push(k); } } }
  if (lake.length < 7) for (const k of lake) bits[k] = 0;
}
const runs = []; let last = 0, run = 0;
for (const b of bits) { if (b === last) run++; else { runs.push(run); run = 1; last = b; } } runs.push(run);

const data = { step: Q, roads: groups, water: { x: x0, z: z0, cell: C, nx, nz, runs } };
const text = `// Made by tools/live/overview.mjs from world/data (${index.source}). ${index.attribution}, ODbL 1.0. Do not edit.\nexport default ${JSON.stringify(data)};\n`;
writeFileSync(new URL('../../src/live/overview.data.js', import.meta.url), text);
console.log(`${groups.map((g) => g.length).join('/')} lines, ${groups.flat(2).length / 2} points, ${runs.length} water runs, ${(text.length / 1024).toFixed(0)} KB`);
