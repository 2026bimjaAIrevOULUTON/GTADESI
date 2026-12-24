// The city plan as plain data: no rendering here, so it can be tested in Node.
import { rng } from '../core/math.js';
import { ColliderGrid } from '../core/collision.js';

export const N = 5;            // blocks per side
export const PITCH = 80;       // metres between road centres
export const ROAD = 8;         // half the road width
export const BLOCK = PITCH / 2 - ROAD; // half a block, pavement included
export const WALK = 4;         // pavement width
export const LOT = BLOCK - WALK;
export const KERB = 0.16;
export const LANE = 2.7;       // lane centre, from the road centre
export const PARK = 6.7;       // kerbside parking centre
export const STOP = 12.8;      // stop line, from the junction centre
export const EDGE = (N * PITCH) / 2 + ROAD;
export const METRO = 3;        // which x-road carries the elevated line
export const BAY = 3.5, FLOOR = 3.3; // facade module

export const roadAt = (i) => (i - N / 2) * PITCH;
export const blockCentre = (b) => roadAt(b) + PITCH / 2;

// S the home society with the walk-in tower
// T towers, O offices, M market, P park, F fuel and parking, C construction
export const PLAN = [
  'TOMTT',
  'MMPOM',
  'TMSMF',
  'OFMTO',
  'TTMCT',
];

/** Pavement height under a point: 0 on the road, KERB on a block. */
export function groundAt(x, z) {
  const dist = (v) => Math.abs(v - (Math.floor((v + EDGE - ROAD) / PITCH) + 0.5 - N / 2) * PITCH);
  if (Math.abs(x) > EDGE || Math.abs(z) > EDGE) return KERB;
  if (Math.abs(x) > EDGE - ROAD || Math.abs(z) > EDGE - ROAD) return 0;
  return dist(x) < BLOCK && dist(z) < BLOCK ? KERB : 0;
}

export function createLayout(seed = 7601) {
  const R = rng(seed);
  const grid = new ColliderGrid();
  const L = { grid, blocks: [], buildings: [], trees: [], lamps: [], poles: [], parked: [], stalls: [], billboards: [], walls: [], tanks: [], pillars: [], benches: [], canopies: [], cranes: [], signals: [], footprints: [], gates: [] };

  const building = (b) => {
    L.buildings.push({ y: KERB, seed: R.int(0, 1e6), ...b });
    grid.add(b.x, b.z, b.w, b.d, KERB + b.floors * FLOOR);
  };
  const wall = (x, z, sx, sz, h = 1.5, kind = 'wall') => { L.walls.push({ x, z, sx, sz, h, kind }); grid.add(x, z, sx, sz, KERB + h); };
  const tree = (x, z, s = 1) => { L.trees.push({ x, z, s: s * R.range(0.8, 1.25), r: R.range(0, 6.28), palm: R.chance(0.18) }); grid.add(x, z, 0.5, 0.5, 4); };

  for (let bz = 0; bz < N; bz++) for (let bx = 0; bx < N; bx++) {
    const type = PLAN[bz][bx], cx = blockCentre(bx), cz = blockCentre(bz);
    L.blocks.push({ bx, bz, cx, cz, type });

    if (type === 'T') {
      // A gated society: four slabs around a small garden.
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const w = BAY * R.int(4, 5), d = BAY * R.int(4, 5);
        building({ x: cx + sx * 15.5, z: cz + sz * 15.5, w, d, floors: R.int(12, 22), style: 'resi', tint: R.int(0, 7), balconies: true });
      }
      const g = 4.5;
      for (const s of [-1, 1]) {
        wall(cx + s * (LOT + g) / 2, cz - LOT, LOT - g, 0.3); wall(cx + s * (LOT + g) / 2, cz + LOT, LOT - g, 0.3);
        wall(cx - LOT, cz + s * (LOT + g) / 2, 0.3, LOT - g); wall(cx + LOT, cz + s * (LOT + g) / 2, 0.3, LOT - g);
      }
      for (const [x, z] of [[-3.5, -3.5], [3.5, 3.5], [-3.5, 3.5], [3.5, -3.5]]) tree(cx + x, cz + z, 0.8);
    } else if (type === 'S') {
      // The home society: the walk-in tower at the back, a gated compound, garden and parking in front.
      L.towerPose = { x: cx, z: cz - 13, heading: 0 };
      L.footprints.push({ x: cx, z: cz - 13, w: 30, d: 18 });
      const gate = 3.6;
      wall(cx, cz - LOT, LOT * 2, 0.3, 2); wall(cx - LOT, cz, 0.3, LOT * 2, 2); wall(cx + LOT, cz, 0.3, LOT * 2, 2);
      for (const s of [-1, 1]) wall(cx + s * (LOT + gate) / 2, cz + LOT, LOT - gate, 0.3, 2);
      wall(cx + gate + 1.6, cz + LOT - 1.8, 2.2, 2.2, 2.6, 'cabin');
      L.gates.push({ x: cx, z: cz + LOT, half: gate, label: 'GATE 3' });
      for (const [tx, tz] of [[-22, 4], [-22, 12], [-22, 20], [-14, 24], [20, 2], [22, 10], [22, 18], [14, 24], [-10, 14], [10, 14]]) tree(cx + tx, cz + tz, 0.9);
      for (const bz of [8, 18]) { L.benches.push({ x: cx - 6, z: cz + bz, r: Math.PI / 2 }); L.benches.push({ x: cx + 6, z: cz + bz, r: -Math.PI / 2 }); }
      for (let i = 0; i < 4; i++) L.parked.push({ x: cx - 12 + i * 3.1, z: cz + 2.6, h: Math.PI, lot: true });
      L.drive = { x: cx, z0: cz - 1.5, z1: cz + LOT, w: 6.4, fore: { x: cx, z: cz + 1.6, w: 34, d: 7 } };
    } else if (type === 'O') {
      const w = BAY * R.int(8, 11), d = BAY * R.int(8, 11);
      building({ x: cx, z: cz, w, d, floors: R.int(4, 6), style: 'glass', tint: R.int(0, 7), podium: true });
      const f = R.int(20, 34);
      building({ x: cx + R.range(-3, 3), z: cz + R.range(-3, 3), w: BAY * R.int(5, 7), d: BAY * R.int(5, 7), floors: f, style: 'glass', tint: R.int(0, 7), crown: true });
      for (let i = -2; i <= 2; i++) { tree(cx + i * 11, cz - 25, 0.7); tree(cx + i * 11, cz + 25, 0.7); }
    } else if (type === 'M' || type === 'C') {
      // Terraces of narrow shops facing all four streets, with a service yard inside.
      const depth = BAY * 3;
      for (const [ax, side] of [[0, -1], [0, 1], [1, -1], [1, 1]]) {
        if (type === 'C' && ax === 1) continue;
        const span = ax === 0 ? LOT : LOT - depth - 1.2;
        let p = -span;
        while (p < span - BAY * 2) {
          let n = R.int(2, 4);
          if (p + n * BAY > span) n = Math.floor((span - p) / BAY);
          if (n < 2) break;
          const len = n * BAY, mid = p + len / 2, off = side * (LOT - depth / 2);
          const floors = R.int(2, 6), alley = R.chance(0.14);
          if (!alley) building(ax === 0
            ? { x: cx + mid, z: cz + off, w: len, d: depth, floors, style: 'old', tint: R.int(0, 7), shop: { nx: 0, nz: side } }
            : { x: cx + off, z: cz + mid, w: depth, d: len, floors, style: 'old', tint: R.int(0, 7), shop: { nx: side, nz: 0 } });
          p += len + (alley ? 0 : 0.02);
        }
      }
      if (type === 'C') {
        building({ x: cx, z: cz, w: BAY * 6, d: BAY * 5, floors: 15, style: 'frame', tint: 0 });
        L.cranes.push({ x: cx + 15, z: cz });
        grid.add(cx + 15, cz, 2.2, 2.2, 70);
      }
      for (let i = 0; i < 3; i++) {
        const s = R.pick([-1, 1]), along = R.range(-22, 22), ax = R.chance(0.5);
        const x = cx + (ax ? along : s * (LOT + 1.1)), z = cz + (ax ? s * (LOT + 1.1) : along);
        L.stalls.push({ x, z, r: ax ? (s > 0 ? 0 : Math.PI) : s * Math.PI / 2, tint: R.int(0, 5) });
        grid.add(x, z, ax ? 2 : 1.3, ax ? 1.3 : 2, 2.2);
      }
    } else if (type === 'P') {
      for (let i = 0; i < 26; i++) {
        const a = R.range(0, 6.28), r = R.range(11, 26);
        tree(cx + Math.cos(a) * r, cz + Math.sin(a) * r, 1.2);
      }
      for (let i = 0; i < 6; i++) L.benches.push({ x: cx + Math.cos(i * 1.047) * 8.5, z: cz + Math.sin(i * 1.047) * 8.5, r: Math.PI / 2 - i * 1.047 });
      grid.add(cx, cz, 5, 5, 1);
    } else if (type === 'F') {
      L.canopies.push({ x: cx, z: cz - 12 });
      for (const s of [-1, 1]) { grid.add(cx + s * 6, cz - 12, 1.2, 3, 5.5); }
      building({ x: cx - 17, z: cz - 14, w: BAY * 3, d: BAY * 3, floors: 1, style: 'old', tint: 3, shop: { nx: 1, nz: 0 } });
      for (let i = 0; i < 9; i++) for (const row of [12, 22]) {
        if (R.chance(0.6)) L.parked.push({ x: cx - 21 + i * 5, z: cz + row, h: row === 12 ? 0 : Math.PI });
      }
    }

    // Street furniture on every pavement.
    for (const [nx, nz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      for (const t of [-20, 6.5]) {
        const e = BLOCK - 0.8, x = cx + nx * e + (nz ? t : 0), z = cz + nz * e + (nx ? t : 0);
        L.lamps.push({ x, z, nx, nz }); grid.add(x, z, 0.3, 0.3, 8);
      }
      if (type !== 'M' && type !== 'C') for (const t of [-11, 15]) {
        const e = BLOCK - 1, x = cx + nx * e + (nz ? t : 0), z = cz + nz * e + (nx ? t : 0);
        if (R.chance(0.75)) tree(x, z, 0.75);
      }
      // Cars at the kerb face the way traffic flows on that side (India drives on the left).
      for (const t of [-13, -7, 0, 12, 18]) {
        const busy = type === 'M' ? 0.4 : 0.16;
        if (!R.chance(busy)) continue;
        const e = PITCH / 2 - PARK, dir = nz ? [nz, 0] : [0, -nx];
        // The block lies to the left of traffic, so forward = rotate(outward normal).
        L.parked.push({ x: cx + nx * e + (nz ? t : 0), z: cz + nz * e + (nx ? t : 0), h: Math.atan2(dir[0], dir[1]), kerb: true });
      }
    }
    if (type === 'M' || type === 'O') L.billboards.push({ bx, bz, x: cx + (R.chance(0.5) ? 18 : -18), z: cz - LOT + 4, i: L.billboards.length % 4 });
  }

  // Elevated metro: pillars down the middle of one avenue.
  const mz = roadAt(METRO);
  for (let x = -EDGE + 20; x < EDGE; x += 20) {
    if (Math.abs(((x + EDGE - ROAD) % PITCH + PITCH) % PITCH) < 14 || Math.abs(((x + EDGE - ROAD) % PITCH + PITCH) % PITCH) > PITCH - 14) continue;
    L.pillars.push({ x, z: mz }); grid.add(x, mz, 1.7, 1.7, 9);
  }

  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) for (let d = 0; d < 4; d++) {
    const [dx, dz] = DIRS[d];
    if (!hasRoad(i - dx, j - dz)) continue; // nothing arrives from off the map
    const x = roadAt(i) - dx * (STOP - 1.4) + dz * (ROAD + 0.7), z = roadAt(j) - dz * (STOP - 1.4) - dx * (ROAD + 0.7);
    L.signals.push({ i, j, d, x, z }); grid.add(x, z, 0.25, 0.25, 5);
  }

  // City limits: a solid barrier just past the outer kerb.
  const E2 = EDGE + 3.5, len = E2 * 2 + 4;
  for (const s of [-1, 1]) { grid.add(s * (E2 + 1), 0, 2, len, 60); grid.add(0, s * (E2 + 1), len, 2, 60); }
  return L;
}

// Travel directions: +x, +z, -x, -z. Left of (dx,dz) is (dz,-dx).
export const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
export const hasRoad = (i, j) => i >= 0 && i <= N && j >= 0 && j <= N;

export const PHASE = 6.5, CLEAR = 2.2;
/** 'g', 'y' or 'r' for traffic arriving at junction (i,j) heading in direction d. One approach goes at a time. */
export function signalState(i, j, d, time) {
  const slot = PHASE + CLEAR, t = (time + ((i * 7 + j * 11) % 4) * slot) % (slot * 4);
  const active = Math.floor(t / slot);
  if (active !== d) return 'r';
  return t - active * slot < PHASE ? 'g' : 'y';
}

/** Name of the road nearest a point, for the HUD. */
export function streetName(theme, x, z) {
  const i = Math.round(x / PITCH + N / 2), j = Math.round(z / PITCH + N / 2);
  const di = Math.abs(x - roadAt(i)), dj = Math.abs(z - roadAt(j));
  return dj <= di ? theme.roadsX[Math.min(N, Math.max(0, j))] : theme.roadsZ[Math.min(N, Math.max(0, i))];
}
