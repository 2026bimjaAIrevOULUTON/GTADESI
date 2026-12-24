// The one object gameplay talks to: the real streamed map (world/loader.js) plus the walk-in home tower.
import { World as MapWorld } from '../../world/loader.js';
import { createTower, HOME, HALF_W, HALF_D } from './tower.js';
import { RoadNet } from './roads.js';
import { SITE } from './site.js';
import { UNDER } from './places.js';

/** Cuts a convex-enough polygon [x0,z0,x1,z1,…] with a half-plane, keeping where keep(x,z) >= 0. */
function clip(pts, keep) {
  const out = [];
  for (let i = 0, n = pts.length; i < n; i += 2) {
    const ax = pts[i], az = pts[i + 1], bx = pts[(i + 2) % n], bz = pts[(i + 3) % n], da = keep(ax, az), db = keep(bx, bz);
    if (da >= 0) out.push(ax, az);
    if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); out.push(ax + (bx - ax) * t, az + (bz - az) * t); }
  }
  return out;
}
const areaOf = (p) => { let a = 0; for (let i = 0, n = p.length; i < n; i += 2) a += p[i] * p[(i + 3) % n] - p[(i + 2) % n] * p[i + 1]; return Math.abs(a) / 2; };

/**
 * Makes room for a rectangle (centre x,z, half sizes hw,hd, turned by heading) in a building outline.
 * Returns the outline to keep, or null when the building should go altogether. Untouched outlines come back as they are.
 */
export function carve(pts, rect) {
  const s = Math.sin(rect.heading), c = Math.cos(rect.heading);
  const lx = (x, z) => (x - rect.x) * c - (z - rect.z) * s, lz = (x, z) => (x - rect.x) * s + (z - rect.z) * c;
  const sides = [(x, z) => lx(x, z) - rect.hw, (x, z) => -lx(x, z) - rect.hw, (x, z) => lz(x, z) - rect.hd, (x, z) => -lz(x, z) - rect.hd];
  let inside = Array.from(pts);
  for (const f of sides) { inside = clip(inside, (x, z) => -f(x, z)); if (inside.length < 6) return pts; }
  if (areaOf(inside) < 0.5) return pts;
  let best = null, bestArea = 0;
  for (const f of sides) { const p = clip(pts, f), a = p.length >= 6 ? areaOf(p) : 0; if (a > bestArea) { bestArea = a; best = p; } }
  return bestArea > 60 ? new Float64Array(best) : null;
}

/** Loads the map round the start point, then resolves with the world. onProgress(text) reports the wait. */
export async function createWorld(theme, { base = 'world/data/', radius = 1000, onProgress = () => {} } = {}) {
  const map = new MapWorld({ base, radius });
  const tower = createTower({ ...SITE.tower, name: theme.tower.name, flatLabel: theme.tower.flatLabel, tint: theme.tower.tint });
  const rect = { x: tower.x, z: tower.z, heading: tower.heading, hw: HALF_W + 0.4, hd: HALF_D + 0.4 };

  // The mapped block gives way where the walk-in tower stands. Runs before anything draws or collides with the tile.
  map.onTile((t) => {
    for (let k = t.buildings.length - 1; k >= 0; k--) {
      const b = t.buildings[k]; if (Math.hypot(b.x - tower.x, b.z - tower.z) > 400) continue;
      const kept = carve(b.pts, rect); if (kept === b.pts) continue;
      if (kept) { b.pts = kept; b.box = false; b.area = areaOf(kept); continue; }
      t.buildings.splice(k, 1);
      for (const [q, a] of map._cells) { const f = a.filter((v) => v !== b); if (f.length !== a.length) { if (f.length) map._cells.set(q, f); else map._cells.delete(q); } }
    }
  });
  // Places the story adds: stalls stand on the map, interiors lie far below it (see places.js).
  const stalls = [], interiors = [];
  const interiorAt = (x, z, y) => (y < UNDER ? interiors.find((p) => p.contains(x, z, 1)) || null : null);

  // Trees and lamp posts the map scatters must stay out of the tower too: it asks collide() with no height.
  const mapCollide = map.collide.bind(map);
  map.collide = (x, z, r, y = null) => {
    const hits = mapCollide(x, z, r, y);
    if (y === null && (tower.contains(x, z, r + 0.5) || stalls.some((p) => p.contains(x, z, r + 0.5)))) hits.push({ nx: 0, nz: 1, depth: r, building: null });
    return hits;
  };
  const roads = new RoadNet(map);

  onProgress('LOADING SECTOR 76');
  const index = await map.init();
  for (let i = 0; i < 3000 && map.update(tower.x, tower.z, 4) > 0; i++) await new Promise((ok) => setTimeout(ok, 4));
  if (!map.ready(tower.x, tower.z)) throw new Error('The map files are missing. Keep the "world" folder next to index.html.');

  const info = index.sector76 || { gates: [], shops: [] };
  const hits = [];
  // A car waits on the nearest road to the front door, on the tower's side of it.
  const door = tower.entrance, near = map.nearestRoad(door.x, door.z, 80);
  let car = { x: door.x + 7, z: door.z, h: tower.heading + Math.PI / 2 };
  if (near) {
    const ux = Math.sin(near.heading), uz = Math.cos(near.heading), sx = door.x - near.x, sz = door.z - near.z, sl = Math.hypot(sx, sz) || 1, o = Math.max(0.6, near.width / 2 - 1.2);
    car = { x: near.x + (sx / sl) * o + ux * 7, z: near.z + (sz / sl) * o + uz * 7, h: near.heading };
  }

  const world = {
    map, tower, roads, info, credit: index.attribution, spawn: { ...tower.spawn, car },
    /** Adds a Place. Do this before the map is drawn, so trees and lamps keep clear of stalls. */
    addPlace(p) { (p.indoor ? interiors : stalls).push(p); return p; },
    /** The interior at this point and feet height, or null out on the map and in the tower. */
    interiorAt,
    /** Moves the lift. */
    update(dt) { tower.update(dt); },
    /** Call every frame: loads the map round x,z as the player moves. Returns how many tiles are still to come. */
    stream(x, z) { return map.update(x, z, 1); },
    /** Height of the surface to stand on. Pass feet height y to get floors, stairs and the lift inside the tower. */
    groundAt(x, z, y) {
      if (y < UNDER) { const p = interiorAt(x, z, y); if (p) return p.y; }
      if (y !== undefined && tower.contains(x, z, 0.3)) { const g = tower.groundAt(x, z, y); if (g !== null) return g; }
      return map.groundAt(x, z);
    },
    /** Every solid thing a circle touches between feet and top heights. */
    collide(x, z, r, top = 1.4, feet = 0) {
      hits.length = 0;
      if (feet < UNDER) { const p = interiorAt(x, z, feet); return p ? p.collide(x, z, r, top, feet, hits) : hits; }
      for (const p of stalls) if (p.contains(x, z, r + 1)) p.collide(x, z, r, top, feet, hits);
      for (const c of mapCollide(x, z, r, feet + 0.3)) hits.push(c);
      if (tower.contains(x, z, r + 1)) tower.collide(x, z, r, top, feet, hits);
      return hits;
    },
    raycast(o, d, max) {
      if (o.y < UNDER) { const p = interiorAt(o.x, o.z, o.y); return p ? p.raycast(o, d, max) : max; }
      let best = map.raycast(o, d, max) ?? max;
      if (tower.contains(o.x, o.z, max + 1)) best = Math.min(best, tower.raycast(o, d, max));
      for (const p of stalls) if (p.contains(o.x, o.z, max + 1)) best = Math.min(best, p.raycast(o, d, max));
      return best;
    },
    /** True on a road surface (not a footpath). */
    onRoad(x, z) { const n = map.nearestRoad(x, z, 12, 10); return !!n && n.distance < n.width / 2; },
    /** True when a point at feet height y is indoors. */
    indoors(x, z, y) { if (y < UNDER) return true; if (!tower.contains(x, z, 0)) return false; const lz = tower.toLocal(x, z)[1]; return lz < tower.halfD && tower.groundAt(x, z, y) !== null; },
    placeName(x, z, y) {
      const inside = interiorAt(x, z, y); if (inside) return inside.name;
      if (tower.contains(x, z, 0.2) && tower.groundAt(x, z, y) !== null && (y > 1 || tower.toLocal(x, z)[1] < tower.halfD)) {
        const k = tower.levelOf(y), [lx, lz] = tower.toLocal(x, z);
        if (k === HOME && lx > 3 && lz > 0.9) return lz > tower.halfD ? 'Home · Balcony' : 'Home';
        return `Tower ${tower.name} · ${k === 0 ? 'Ground floor' : 'Floor ' + k}`;
      }
      for (const g of info.gates) if (Math.hypot(g.x - x, g.z - z) < 9) return `Gate ${g.number}`;
      return map.streetName(x, z) || world.district(x, z);
    },
    streetName: (x, z) => map.streetName(x, z),
    /** The named place this point belongs to. */
    district(x, z) {
      let best = 'NCR', bd = 4000;
      for (const [name, [px, pz]] of Object.entries(index.places || {})) { const d = Math.hypot(px - x, pz - z); if (d < bd) { bd = d; best = name; } }
      return best;
    },
  };
  return world;
}
