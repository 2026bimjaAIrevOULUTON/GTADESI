// Streams the NCR world in 500 m tiles. No engine code here: plain data, ground
// height, collision and road lookup. Tiles arrive through <script> tags because
// fetch() is blocked when the game is opened by double-click from a ZIP.
//
// Metres, x east, y up, z south. Heading h means forward = (sin h, 0, cos h).

export const KIND = { HOUSE: 0, TOWER: 1, OFFICE: 2, RETAIL: 3, SHED: 4, CIVIC: 5, TEMPLE: 6, DENSE: 7, WALL: 8, SOCIETY: 9, MALL: 10, LUXE: 11, ARCADE: 12, SHOP: 0x40 };
export const AREA = { PARK: 0, GRASS: 1, WOOD: 2, FARM: 3, WATER: 4, PAVED: 5, SAND: 6, PITCH: 7, GARDEN: 8, COURT: 9 };
export const ROAD = { METRO: 20, RAILWAY: 21 };       // 0 motorway … 6 residential … 10 track, 11 footpath
export const PROP = { SIGNAL: 0, LAMP: 1, BUS_STOP: 2, PYLON: 3 };

const CELL = 25;
const key = (i, j) => (i + 32768) * 65536 + (j + 32768);
const bytesOf = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

async function inflate(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

function decodeTile(tx, tz, size, B, names) {
  const X = tx * size, Z = tz * size;
  let p = 0;
  const u8 = () => B[p++];
  const u16 = () => { const v = B[p] | (B[p + 1] << 8); p += 2; return v; };
  const planes = (n) => { const a = new Int32Array(n); for (let i = 0; i < n; i++) a[i] = B[p + i] | (B[p + n + i] << 8); p += 2 * n; return a; };
  const signed = (v) => (v << 16) >> 16;
  const t = { key: `${tx}_${tz}`, tx, tz, x: X, z: Z, size, buildings: [], roads: [], junctions: [], areas: [], props: [] };

  const n = u16();
  if (n) {
    const dx = planes(n), cz = planes(n), w = planes(n), d = planes(n);
    let cx = 0;
    for (let i = 0; i < n; i++) {
      cx += signed(dx[i]);
      const a = (B[p + i] / 256) * (Math.PI / 2), c = Math.cos(a), s = Math.sin(a);
      const x = X + cx / 10, z = Z + cz[i] / 10, hw = w[i] / 20, hd = d[i] / 20;
      const pts = new Float64Array([
        x - c * hw + s * hd, z - s * hw - c * hd, x + c * hw + s * hd, z + s * hw - c * hd,
        x + c * hw - s * hd, z + s * hw + c * hd, x - c * hw - s * hd, z - s * hw + c * hd]);
      const k = B[p + 2 * n + i];
      t.buildings.push({ x, z, pts, h: B[p + n + i], kind: k & 15, shop: (k & 64) !== 0, box: true, area: 4 * hw * hd, y: 0 });
    }
    p += 3 * n;
  }
  for (let i = u16(); i > 0; i--) {
    const x = X + u16() / 10, z = Z + u16() / 10, h = u8(), k = u8(), m = u8(), q = planes(2 * m);
    const pts = new Float64Array(2 * m);
    let area = 0;
    for (let j = 0; j < m; j++) { pts[2 * j] = x + signed(q[2 * j]) / 10; pts[2 * j + 1] = z + signed(q[2 * j + 1]) / 10; }
    for (let j = 0, o = m - 1; j < m; o = j++) area += (pts[2 * o] - x) * (pts[2 * j + 1] - z) - (pts[2 * j] - x) * (pts[2 * o + 1] - z);
    if (area < 0) for (let j = 0; j < m >> 1; j++) for (const e of [0, 1]) { const o = 2 * (m - 1 - j) + e, v = pts[2 * j + e]; pts[2 * j + e] = pts[o]; pts[o] = v; }
    t.buildings.push({ x, z, pts, h, kind: k & 15, shop: (k & 64) !== 0, box: false, area: Math.abs(area) / 2, y: 0 });
  }
  const nr = u16();
  let total = 0;
  for (let i = 0; i < nr; i++) {
    const cls = u8(), fl = u8(), width = u8() / 10, name = names[u16()], m = u8();
    t.roads.push({ cls, width, name, bridge: (fl & 1) !== 0, link: (fl & 2) !== 0, pts: new Float64Array(2 * m) });
    total += m;
  }
  if (nr) {
    const dx = planes(total), dz = planes(total);
    let k = 0;
    for (const r of t.roads) {
      let x = 0, z = 0;
      for (let j = 0; j < r.pts.length; j += 2, k++) { x += signed(dx[k]); z += signed(dz[k]); r.pts[j] = X + x / 10; r.pts[j + 1] = Z + z / 10; }
    }
  }
  const nj = u16();
  if (nj) {
    const q = planes(2 * nj);
    for (let i = 0; i < nj; i++) t.junctions.push({ x: X + q[2 * i] / 10, z: Z + q[2 * i + 1] / 10, r: B[p + i] / 10 });
    p += nj;
  }
  for (let i = u16(); i > 0; i--) {
    const kind = u8(), m = u16() * 6, q = planes(m), tris = new Float64Array(m);
    for (let j = 0; j < m; j += 2) { tris[j] = X + q[j] / 10; tris[j + 1] = Z + q[j + 1] / 10; }
    t.areas.push({ kind, tris });
  }
  for (let i = u16(); i > 0; i--) { const kind = u8(); t.props.push({ kind, x: X + u16() / 10, z: Z + u16() / 10 }); }
  return t;
}

export class World {
  /** base: folder of the tile files, relative to the page. radius: how far to stream, in metres. */
  constructor({ base = "world/data/", radius = 1000 } = {}) {
    this.base = base; this.radius = radius;
    this.tiles = new Map(); this.index = null;
    this._regions = new Map(); this._cells = new Map(); this._roadCells = new Map();
    this._on = []; this._off = [];
  }

  onTile(cb) { this._on.push(cb); for (const t of this.tiles.values()) cb(t); }
  onUnload(cb) { this._off.push(cb); }

  /** Loads the index and terrain. Resolves with the index (places, bounds, attribution). */
  async init() {
    const waiting = World._waiting ??= new Map();
    globalThis.WORLD_INDEX ??= (d) => waiting.get("index")?.(d);
    globalThis.WORLD_REGION ??= (k, d) => waiting.get(k)?.(d);
    this.index = await this._script("index");
    const T = this.index.terrain, b = bytesOf(T.data);
    this._ground = new Int16Array(b.buffer, 0, T.nx * T.nz);
    this._have = new Set(this.index.regions);
    return this.index;
  }

  _script(name) {
    return new Promise((ok, fail) => {
      const el = document.createElement("script");
      const done = (d) => { World._waiting.delete(name); el.remove(); d ? ok(d) : fail(new Error(`World file missing: ${name}.js`)); };
      World._waiting.set(name, done);
      el.onerror = () => done(null);
      el.src = `${this.base}${name}.js`;
      document.head.append(el);
    });
  }

  _region(k) {
    let r = this._regions.get(k);
    if (r) { this._regions.delete(k); this._regions.set(k, r); return r; }        // most recent last
    r = { tiles: null };
    this._regions.set(k, r);
    this._script(k).then(async (d) => {
      const bytes = await inflate(bytesOf(d.data));
      r.names = d.names;
      r.tiles = new Map(d.tiles.map(([tx, tz, at, len]) => [`${tx}_${tz}`, bytes.subarray(at, at + len)]));
    }).catch((e) => { console.warn(e.message); r.tiles = new Map(); });
    while (this._regions.size > 24) this._regions.delete(this._regions.keys().next().value);
    return r;
  }

  /** Call every frame. Adds at most `budget` tiles, nearest first. Returns how many are still to come. */
  update(x, z, budget = 1) {
    if (!this.index) return Infinity;
    const S = this.index.tile, R = this.radius, G = this.index.region, want = [];
    const away = (tx, tz) => Math.hypot(Math.max(tx * S - x, 0, x - (tx + 1) * S), Math.max(tz * S - z, 0, z - (tz + 1) * S));
    for (let tx = Math.floor((x - R) / S); tx <= Math.floor((x + R) / S); tx++)
      for (let tz = Math.floor((z - R) / S); tz <= Math.floor((z + R) / S); tz++) {
        const d = away(tx, tz);
        if (d <= R && !this.tiles.has(`${tx}_${tz}`)) want.push([d, tx, tz]);
      }
    for (const [k, t] of this.tiles) if (away(t.tx, t.tz) > R + S / 2) this._remove(k, t);
    want.sort((a, b) => a[0] - b[0]);
    let left = 0;
    for (const [, tx, tz] of want) {
      const rk = `${Math.floor(tx / G)}_${Math.floor(tz / G)}`;
      if (!this._have.has(rk)) continue;
      const r = this._region(rk);
      if (!r.tiles) { left++; continue; }
      const bytes = r.tiles.get(`${tx}_${tz}`);
      if (!bytes) continue;
      if (budget-- > 0) this._add(decodeTile(tx, tz, S, bytes, r.names)); else left++;
    }
    return left;
  }

  /** True once the ground under this point has its buildings and roads. */
  ready(x, z) { const S = this.index?.tile; return !!S && this.tiles.has(`${Math.floor(x / S)}_${Math.floor(z / S)}`); }

  _put(map, size, x0, z0, x1, z1, v) {
    for (let i = Math.floor(x0 / size); i <= Math.floor(x1 / size); i++)
      for (let j = Math.floor(z0 / size); j <= Math.floor(z1 / size); j++) {
        const k = key(i, j); let a = map.get(k); if (!a) map.set(k, a = []); a.push(v);
      }
  }

  _add(t) {
    for (const b of t.buildings) {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, y = Infinity;
      for (let i = 0; i < b.pts.length; i += 2) {
        const x = b.pts[i], z = b.pts[i + 1];
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
        y = Math.min(y, this.groundAt(x, z));
      }
      b.y = y; b.tile = t.key;
      this._put(this._cells, CELL, x0, z0, x1, z1, b);
    }
    for (const r of t.roads) {
      if (r.cls >= 20) continue;
      for (let i = 0; i + 3 < r.pts.length; i += 2) {
        const [a, b, c, d] = r.pts.subarray(i, i + 4);
        this._put(this._roadCells, 50, Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d), { a, b, c, d, r, tile: t.key });
      }
    }
    this.tiles.set(t.key, t);
    for (const cb of this._on) cb(t);
  }

  _remove(k, t) {
    this.tiles.delete(k);
    const S = this.index.tile;
    for (const [map, size] of [[this._cells, CELL], [this._roadCells, 50]]) {
      const m = Math.ceil(400 / size), n = S / size;             // footprints can reach over the edge
      for (let i = t.tx * n - m; i < (t.tx + 1) * n + m; i++)
        for (let j = t.tz * n - m; j < (t.tz + 1) * n + m; j++) {
          const q = key(i, j), a = map.get(q);
          if (!a) continue;
          const f = a.filter((v) => v.tile !== k);
          if (f.length) map.set(q, f); else map.delete(q);
        }
    }
    for (const cb of this._off) cb(t);
  }

  /** Ground height. The map is flat across each half of a 250 m square, and meshes use the same split. */
  groundAt(x, z) {
    const T = this.index.terrain, g = this._ground;
    const fx = Math.min(Math.max((x - T.x0) / T.step, 0), T.nx - 1.001), fz = Math.min(Math.max((z - T.z0) / T.step, 0), T.nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, o = j * T.nx + i;
    const b = g[o + 1], c = g[o + T.nx];
    const h = u + v <= 1 ? g[o] + (b - g[o]) * u + (c - g[o]) * v : g[o + T.nx + 1] + (c - g[o + T.nx + 1]) * (1 - u) + (b - g[o + T.nx + 1]) * (1 - v);
    return h / 10;
  }

  /** Every building a circle touches: [{nx, nz, depth, building}], normals pointing out. */
  collide(x, z, r, y = null) {
    const seen = new Set(), out = [];
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++)
        for (const b of this._cells.get(key(i, j)) || []) {
          if (seen.has(b) || (y !== null && y > b.y + b.h)) continue;
          seen.add(b);
          const P = b.pts, n = P.length;
          let best = Infinity, bx = 0, bz = 0, ex = 0, ez = 0, inside = false;
          for (let k = 0, o = n - 2; k < n; o = k, k += 2) {
            const ax = P[o], az = P[o + 1], dx = P[k] - ax, dz = P[k + 1] - az;
            const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
            const qx = x - ax - t * dx, qz = z - az - t * dz, d = qx * qx + qz * qz;
            if (d < best) { best = d; bx = qx; bz = qz; ex = dz; ez = -dx; }
            if ((P[k + 1] > z) !== (az > z) && x < ((ax - P[k]) * (z - P[k + 1])) / (az - P[k + 1]) + P[k]) inside = !inside;
          }
          const d = Math.sqrt(best);
          if (!inside && d >= r) continue;
          if (d > 1e-6) out.push({ nx: (inside ? -bx : bx) / d, nz: (inside ? -bz : bz) / d, depth: inside ? r + d : r - d, building: b });
          else { const l = Math.hypot(ex, ez) || 1; out.push({ nx: ex / l, nz: ez / l, depth: r, building: b }); }
        }
    return out;
  }

  /** Distance to the first wall or roof along a ray (unit direction), or null. */
  raycast(o, d, max = 100) {
    const seen = new Set();
    let hit = max;
    const steps = Math.ceil(max / 12);
    for (let s = 0; s <= steps; s++) {
      const t = (max * s) / steps, cx = Math.floor((o.x + d.x * t) / CELL), cz = Math.floor((o.z + d.z * t) / CELL);
      for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++)
        for (const b of this._cells.get(key(i, j)) || []) {
          if (seen.has(b)) continue;
          seen.add(b);
          const P = b.pts, top = b.y + b.h;
          let inside = false;
          const tr = d.y < 0 ? (top - o.y) / d.y : -1, rx = o.x + d.x * tr, rz = o.z + d.z * tr;
          for (let k = 0, q = P.length - 2; k < P.length; q = k, k += 2) {
            const ax = P[q], az = P[q + 1], ex = P[k] - ax, ez = P[k + 1] - az, den = d.x * ez - d.z * ex;
            if (Math.abs(den) > 1e-9) {
              const w = ((ax - o.x) * ez - (az - o.z) * ex) / den, u = ((ax - o.x) * d.z - (az - o.z) * d.x) / den;
              if (w >= 0 && w < hit && u >= 0 && u <= 1 && o.y + d.y * w <= top) hit = w;
            }
            if ((P[k + 1] > rz) !== (az > rz) && rx < ((ax - P[k]) * (rz - P[k + 1])) / (az - P[k + 1]) + P[k]) inside = !inside;
          }
          if (inside && tr >= 0 && tr < hit) hit = tr;
        }
    }
    return hit < max ? hit : null;
  }

  /**
   * Nearest road, or null. x,z is the closest point on its centre line; heading is the legal direction
   * on the side you are on (India drives on the left); laneX,laneZ is the middle of that side.
   * maxClass skips small roads: 4 = main roads only.
   */
  nearestRoad(x, z, max = 200, maxClass = 10) {
    let best = max * max, s = null, bx = 0, bz = 0;
    const ci = Math.floor(x / 50), cj = Math.floor(z / 50);
    for (let ring = 0; ring <= Math.ceil(max / 50); ring++) {
      if (s && best < ((ring - 1) * 50) ** 2) break;
      for (let i = ci - ring; i <= ci + ring; i++) for (let j = cj - ring; j <= cj + ring; j++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== ring) continue;
        for (const g of this._roadCells.get(key(i, j)) || []) {
          if (g.r.cls > maxClass) continue;
          const dx = g.c - g.a, dz = g.d - g.b, t = Math.max(0, Math.min(1, ((x - g.a) * dx + (z - g.b) * dz) / (dx * dx + dz * dz || 1)));
          const qx = g.a + t * dx, qz = g.b + t * dz, d = (x - qx) ** 2 + (z - qz) ** 2;
          if (d < best) { best = d; s = g; bx = qx; bz = qz; }
        }
      }
    }
    if (!s) return null;
    let dx = s.c - s.a, dz = s.d - s.b; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    if ((x - bx) * dz - (z - bz) * dx < 0) { dx = -dx; dz = -dz; }
    const w = s.r.width;
    return { x: bx, z: bz, heading: Math.atan2(dx, dz), width: w, name: s.r.name, cls: s.r.cls, distance: Math.sqrt(best), laneX: bx + (dz * w) / 4, laneZ: bz - (dx * w) / 4, road: s.r };
  }

  streetName(x, z) {
    const r = this.nearestRoad(x, z, 60);
    return r?.name || "";
  }
}
