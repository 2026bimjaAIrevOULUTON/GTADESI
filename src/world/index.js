// The one object gameplay talks to. A streamed, generated world can replace this
// whole file as long as it offers the same functions.
import { createLayout, groundAt, streetName, KERB } from './layout.js';
import { circleVsBox, rayVsGrid } from '../core/collision.js';

export function createWorld(theme) {
  const layout = createLayout();
  const tmp = [], hits = [];
  return {
    layout,
    spawn: { x: 3, z: -30.4, h: Math.PI, car: { x: 4.5, z: -33.3, h: -Math.PI / 2 } },
    update() {},
    groundAt,
    /** Every solid thing a circle touches. top limits it to obstacles that start below that height. */
    collide(x, z, r, top = 2, feet = 0) {
      hits.length = 0;
      for (const b of layout.grid.query(x, z, r + 0.5, tmp)) {
        if (b.y0 > top || b.y1 < feet + 0.3) continue;
        const c = circleVsBox(x, z, r, b); if (c) hits.push(c);
      }
      return hits;
    },
    raycast(o, d, max) { return rayVsGrid(layout.grid, o.x, o.y, o.z, d.x, d.y, d.z, max); },
    streetName: (x, z) => streetName(theme, x, z),
    kerb: KERB,
  };
}
