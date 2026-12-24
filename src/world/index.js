// The one object gameplay talks to. A streamed, generated world can replace this
// whole file as long as it offers the same functions.
import { createLayout, groundAt as streetGround, streetName, KERB } from './layout.js';
import { circleVsBox, rayVsGrid } from '../core/collision.js';
import { createTower, HOME } from './tower.js';

export function createWorld(theme) {
  const layout = createLayout();
  // The walk-in tower sits wherever the layout says. Position and heading are parameters, so it can move onto a real footprint.
  const tower = createTower({ ...layout.towerPose, name: theme.tower.name, flatLabel: theme.tower.flatLabel, tint: theme.tower.tint });
  const tmp = [], hits = [];
  return {
    layout, tower,
    spawn: { ...tower.spawn, car: { x: layout.towerPose.x + 6, z: layout.towerPose.z + 15.6, h: Math.PI } },
    update(dt) { tower.update(dt); },
    /** Height of the surface to stand on. Pass feet height y to get floors, stairs and the lift inside buildings. */
    groundAt(x, z, y) {
      if (y !== undefined && tower.contains(x, z, 0.3)) { const g = tower.groundAt(x, z, y); if (g !== null) return g; }
      return streetGround(x, z);
    },
    /** Every solid thing a circle touches between feet and top heights. */
    collide(x, z, r, top = 1.4, feet = 0) {
      hits.length = 0;
      for (const b of layout.grid.query(x, z, r + 0.5, tmp)) {
        if (b.y0 > top || b.y1 < feet + 0.3) continue;
        const c = circleVsBox(x, z, r, b); if (c) hits.push(c);
      }
      if (tower.contains(x, z, r + 1)) tower.collide(x, z, r, top, feet, hits);
      return hits;
    },
    raycast(o, d, max) {
      let best = rayVsGrid(layout.grid, o.x, o.y, o.z, d.x, d.y, d.z, max);
      if (tower.contains(o.x, o.z, max + 1)) best = Math.min(best, tower.raycast(o, d, max));
      return best;
    },
    /** True when a point at feet height y is indoors. */
    indoors(x, z, y) { if (!tower.contains(x, z, 0)) return false; const [lx, lz] = tower.toLocal(x, z); return lz < tower.halfD && tower.groundAt(x, z, y) !== null; },
    placeName(x, z, y) {
      if (tower.contains(x, z, 0.2) && tower.groundAt(x, z, y) !== null && (y > 1 || tower.toLocal(x, z)[1] < tower.halfD)) {
        const k = tower.levelOf(y), [lx, lz] = tower.toLocal(x, z);
        if (k === HOME && lx > 3 && lz > 0.9) return lz > tower.halfD ? 'Home · Balcony' : 'Home';
        return `Tower ${tower.name} · ${k === 0 ? 'Ground floor' : 'Floor ' + k}`;
      }
      return streetName(theme, x, z);
    },
    streetName: (x, z) => streetName(theme, x, z),
    kerb: KERB,
  };
}
