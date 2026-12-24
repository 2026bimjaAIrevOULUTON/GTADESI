// A walk-in apartment tower as plain data: every wall, floor, stair and piece of furniture is a box.
// No graphics code here. src/world/towerview.js draws it, and the world object uses it for walking and collisions.
// Everything is in the tower's own frame: x along the front, z toward the front door, y up from the plinth.
import { ColliderGrid, circleVsBox, rayVsBox, rayVsGrid } from '../core/collision.js';

export const FH = 3;                // floor to floor
export const LEVELS = 17;           // ground plus 16 storeys
export const HOME = 7;              // the storey with the furnished flat
export const HALF_W = 15, HALF_D = 9;
export const BASE = 0.18;           // plinth above the road
const T = 0.14;                     // interior wall thickness
const STAIR = { x0: -1.3, x1: 1.3, top: -2.2, bottom: -5, end: -6.2 };
const LIFT = { x0: -3.9, x1: -1.7, z0: -3.4, z1: -1, door0: -3.4, door1: -2.2, speed: 2.6 };

const WALL = 0xece6da, CEIL = 0xf4f1ea, WOOD = 0x6b4a2f, DARKWOOD = 0x3d2a1c, STEEL = 0x9aa1a6;

export function createTower({ x = 0, z = 0, heading = 0, name = 'E', flatLabel = 'E-70X', tint = 0xd9c7a6 } = {}) {
  const grid = new ColliderGrid(6);
  const boxes = [], quads = [], steps = [], labels = [], lights = [], glass = [], fans = [];
  const sn = Math.sin(heading), cs = Math.cos(heading);
  const Y = (k) => BASE + k * FH;

  /** A visible box. Solid ones also go in the collision grid. */
  // Boxes made while `tag` is set stand in for a prop model: the view leaves them out when that model is there. They stay solid either way.
  let tag = null; const props = [];
  const prop = (name, px, py, pz, ry = 0, scale = 1) => props.push({ name, x: px, y: py, z: pz, ry, scale });
  const box = (bx, by, bz, sx, sy, sz, color, { mat = 'paint', solid = true, bottom = false, glow = 0 } = {}) => {
    boxes.push({ x: bx, y: by, z: bz, sx, sy, sz, color, mat, bottom, glow, prop: tag });
    if (solid) grid.add(bx, bz, sx, sz, by + sy, by);
  };
  /**
   * A wall along one axis with door and window openings cut out.
   * axis 'x': runs along x at z = c. openings are [from, to, sill, head] measured from the floor.
   */
  const wall = (axis, c, a0, a1, yb, h, openings = [], color = WALL, t = T) => {
    const piece = (p0, p1, y0, y1) => { if (p1 - p0 < 0.01 || y1 - y0 < 0.01) return; const mid = (p0 + p1) / 2, len = p1 - p0; axis === 'x' ? box(mid, y0, c, len, y1 - y0, t, color) : box(c, y0, mid, t, y1 - y0, len, color); };
    let at = a0;
    for (const [o0, o1, sill = 0, head = 2.1] of [...openings].sort((p, q) => p[0] - q[0])) {
      piece(at, o0, yb, yb + h); piece(o0, o1, yb, yb + sill); piece(o0, o1, yb + head, yb + h); at = o1;
    }
    piece(at, a1, yb, yb + h);
  };
  const slab = (x0, x1, z0, z1, k, color = 0xffffff, mat = 'tile') => box((x0 + x1) / 2, Y(k) - 0.2, (z0 + z1) / 2, x1 - x0, 0.2, z1 - z0, color, { mat, bottom: true });
  const H = LEVELS * FH;

  // ---------- shell, corridor, stair well and lift shaft: the same on every storey ----------
  const shell = (axis, c, a0, a1, openings) => wall(axis, c, a0, a1, BASE, H, openings, tint, 0.24);
  shell('x', -HALF_D + 0.12, -HALF_W, HALF_W, []);
  shell('z', -HALF_W + 0.12, -HALF_D, HALF_D, []);
  wall('z', HALF_W - 0.12, -HALF_D, HALF_D, BASE, H, [], tint, 0.24);
  // Front wall: open at the lobby door, and left out along the home flat, which builds its own.
  wall('x', HALF_D - 0.12, -HALF_W, 3, BASE, H, [[-1.6, 1.6, 0, 2.5]], tint, 0.24);
  wall('x', HALF_D - 0.12, 3, HALF_W, BASE, HOME * FH, [], tint, 0.24);
  wall('x', HALF_D - 0.12, 3, HALF_W, Y(HOME + 1), H - (HOME + 1) * FH, [], tint, 0.24);

  wall('x', -1, -14, STAIR.x0, BASE, H, [[LIFT.door0, LIFT.door1, 0, H]]);  // lift doorway is closed by the door check below
  wall('x', -1, STAIR.x1, 14, BASE, H);
  wall('x', 1, -14, -1.6, BASE, H); wall('x', 1, 1.6, 5.5, BASE, H); wall('x', 1, 6.5, 14, BASE, H);
  wall('x', 1, -1.6, 1.6, Y(1), H - FH);                                   // above the lobby opening
  wall('x', 1, 5.5, 6.5, BASE, HOME * FH); wall('x', 1, 5.5, 6.5, Y(HOME) + 2.1, H - HOME * FH - 2.1); // around the home door
  wall('z', -14, -1, 1, BASE, H); wall('z', 14, -1, 1, BASE, H);
  wall('z', STAIR.x0, STAIR.end, -1, BASE, H); wall('z', STAIR.x1, STAIR.end, -1, BASE, H); wall('x', STAIR.end, STAIR.x0, STAIR.x1, BASE, H);
  wall('z', 0, STAIR.bottom, STAIR.top, BASE, H, [], 0xd8d2c6, 0.16);     // spine between the two flights
  wall('z', LIFT.x0, LIFT.z0, LIFT.z1, BASE, H, [], 0x8f959a); wall('x', LIFT.z0, LIFT.x0, LIFT.x1, BASE, H, [], 0x8f959a); wall('z', LIFT.x1, LIFT.z0, LIFT.z1, BASE, H, [], 0x8f959a);

  for (let k = 0; k < LEVELS; k++) {
    slab(-14, 14, -1, 1, k, 0xe9e4da);
    slab(STAIR.x0, STAIR.x1, STAIR.top, -1, k, 0xcfc9bd);
    if (k < LEVELS - 1) {
      slab(STAIR.x0, STAIR.x1, STAIR.end, STAIR.bottom, k + 0.5, 0xcfc9bd);
      steps.push({ k, x: (STAIR.x0 - 0.08) / 2, z0: STAIR.top, dir: -1, y: Y(k) }, { k, x: (STAIR.x1 + 0.08) / 2, z0: STAIR.bottom, dir: 1, y: Y(k) + FH / 2 });
    }
    labels.push({ kind: 'floor', n: k, x: -1.75, y: Y(k) + 1.6, z: -0.92, nx: 0, nz: 1, w: 0.42, h: 0.42 });
    labels.push({ kind: 'liftdoor', k, x: (LIFT.door0 + LIFT.door1) / 2, y: Y(k) + 1.05, z: -0.99, nx: 0, nz: 1, w: 1.2, h: 2.1 });
    lights.push({ x: 0, y: Y(k) + 2.75, z: 0, k, room: 'hall' }, { x: 0, y: Y(k) + 2.75, z: -3.6, k, room: 'stairs' });
    if (k !== HOME && k > 0) for (const dx of [5.5, -6.5, 10.5, -11]) labels.push({ kind: 'door', x: dx + 0.5, y: Y(k) + 1.05, z: 0.92, nx: 0, nz: -1, w: 1, h: 2.1 });
    if (k > 0) for (const dx of [-6, 9]) labels.push({ kind: 'door', x: dx, y: Y(k) + 1.05, z: -0.92, nx: 0, nz: 1, w: 1, h: 2.1 });
    box(0, Y(k) + 2.86, 0, 1.2, 0.05, 0.16, 0xfff4d6, { solid: false, glow: 1 });
    // Balconies on the front of the other flats, matching the home one.
    if (k > 0 && k !== HOME) for (const bx of [6, -6]) { box(bx, Y(k) - 0.15, HALF_D + 0.75, 5.4, 0.15, 1.5, 0xd8d2c6, { solid: false, bottom: true }); box(bx, Y(k), HALF_D + 1.47, 5.4, 1.05, 0.06, 0xbfc5c8, { solid: false }); }
    if (k === HOME) { box(-6, Y(k) - 0.15, HALF_D + 0.75, 5.4, 0.15, 1.5, 0xd8d2c6, { solid: false, bottom: true }); box(-6, Y(k), HALF_D + 1.47, 5.4, 1.05, 0.06, 0xbfc5c8, { solid: false }); }
  }
  box(0, BASE + H, 0, HALF_W * 2, 0.25, HALF_D * 2, 0x77736d, { mat: 'paint' });              // roof
  box(0, BASE + H + 0.25, -3.5, 7, 2.6, 6, tint, { solid: false });                            // lift machine room
  box(-9, BASE + H + 0.25, 3, 2, 1.6, 2, 0x18191b, { solid: false }); box(9, BASE + H + 0.25, 3, 2, 1.6, 2, 0x18191b, { solid: false });

  // ---------- ground floor lobby ----------
  {
    const y = Y(0);
    slab(-1.6, 1.6, 1, HALF_D, 0, 0xd9d2c4);
    wall('z', -1.6, 1, HALF_D, y, FH, [], 0xe2dccf); wall('z', 1.6, 1, HALF_D, y, FH, [], 0xe2dccf);
    box(0, y + 2.8, 5, 3.2, 0.2, 8, CEIL, { solid: false, bottom: true });
    box(-1.15, y, 3.2, 0.5, 1.05, 1.8, WOOD, { mat: 'wood' });                                   // guard's desk
    box(-1.2, y, 4.6, 0.4, 0.45, 0.4, 0x2a2a2a);                                               // stool
    box(1.25, y, 6, 0.5, 0.42, 2.2, 0x7a5a3c, { mat: 'wood' });                                 // waiting bench
    labels.push({ kind: 'notice', x: 1.52, y: y + 1.6, z: 3.4, nx: -1, nz: 0, w: 1.4, h: 0.9 }, { kind: 'letterbox', x: -1.52, y: y + 1.45, z: 6.6, nx: 1, nz: 0, w: 1.8, h: 1 });
    labels.push({ kind: 'sign', x: 0, y: y + 2.95, z: HALF_D + 0.02, nx: 0, nz: 1, w: 3.4, h: 0.8 });
    box(0, y + 2.5, HALF_D + 0.9, 4.4, 0.16, 1.9, 0xd8d2c6, { solid: false, bottom: true });     // porch canopy
    box(-2, y, HALF_D + 1.7, 0.2, 2.5, 0.2, 0xd8d2c6); box(2, y, HALF_D + 1.7, 0.2, 2.5, 0.2, 0xd8d2c6);
    lights.push({ x: 0, y: y + 2.6, z: 5, k: 0, room: 'lobby' });
    box(0, y + 2.76, 5, 0.9, 0.05, 0.9, 0xfff4d6, { solid: false, glow: 1 });
  }

  // ---------- the home flat: living room, kitchen corner, two bedrooms, bathroom, balcony ----------
  const home = { x0: 3, x1: 15, z0: 1, z1: HALF_D, y: Y(HOME) };
  {
    const y = home.y, f = (bx, bz, sx, sz, h, color, o = {}) => box(bx, y + (o.up || 0), bz, sx, h, sz, color, o);
    slab(3, 9, 1, 9, HOME, 0xf2ede2); slab(9, 15, 4.6, 9, HOME, 0xd9b98a, 'wood'); slab(9, 12.2, 1, 4.6, HOME, 0xd9b98a, 'wood'); slab(12.2, 15, 1, 4.6, HOME, 0x9fc4cf);
    box(9, y + 2.8, 5, 12, 0.2, 8, CEIL, { solid: false, bottom: true });                          // ceiling
    wall('z', 3, 1, 9, y, FH - 0.2);                                                             // party wall
    wall('z', 9, 1, 9, y, FH - 0.2, [[2.3, 3.2], [4.8, 5.7]]);                                     // doors to the bedrooms
    wall('x', 4.6, 9, 14.88, y, FH - 0.2, [[13.2, 14]]);                                         // bathroom door from the main bedroom
    wall('z', 12.2, 1, 4.6, y, FH - 0.2);
    // Front wall of the flat: wide opening to the balcony, window in the bedroom.
    wall('x', HALF_D - 0.12, 3, 15, y - 0.2, FH + 0.2, [[4.8, 7.2, 0.2, 2.35], [10.6, 13.2, 1.1, 2.3]], tint, 0.24);
    glass.push({ x: 11.9, y: y + 1.5, z: HALF_D - 0.12, w: 2.6, h: 1.2, nx: 0, nz: 1 }, { x: 7.8, y: y + 1.07, z: HALF_D - 0.3, w: 1.2, h: 2.15, nx: 0, nz: 1 });
    box(11.9, y + 0.9, HALF_D - 0.12, 2.6, 0.02, 0.24, 0, { solid: true, mat: 'none' });         // keeps people from stepping through the window
    // Balcony with a railing you cannot step over.
    const b = { x0: 3.3, x1: 8.7, z1: HALF_D + 1.5 };
    box(6, y - 0.2, HALF_D + 0.75, 5.4, 0.2, 1.5, 0xb9856a, { mat: 'tile', bottom: true });
    box(6, y, b.z1 - 0.03, 5.4, 1.1, 0.06, 0xbfc5c8); box(b.x0 + 0.03, y, HALF_D + 0.75, 0.06, 1.1, 1.5, 0xbfc5c8); box(b.x1 - 0.03, y, HALF_D + 0.75, 0.06, 1.1, 1.5, 0xbfc5c8);
    box(6, y + 1.1, b.z1 - 0.03, 5.5, 0.05, 0.1, STEEL, { solid: false });
    tag = 'plastic-chair'; f(3.75, HALF_D + 0.5, 0.5, 0.5, 0.42, 0xe8e4da); f(3.75, HALF_D + 0.72, 0.5, 0.06, 0.85, 0xe8e4da, { solid: false });   // plastic chair
    tag = null; prop('plastic-chair', 3.75, y, HALF_D + 0.6, 0.3);
    tag = 'potted-plant-b'; f(8.3, HALF_D + 1.1, 0.4, 0.4, 0.35, 0xa65a3a); f(8.3, HALF_D + 1.1, 0.5, 0.5, 0.55, 0x3f7a35, { up: 0.35, solid: false });  // plant
    f(7.7, HALF_D + 1.15, 0.3, 0.3, 0.28, 0xa65a3a); f(7.7, HALF_D + 1.15, 0.36, 0.36, 0.4, 0x4f8a3a, { up: 0.28, solid: false });
    tag = null; prop('potted-plant-b', 8.3, y, HALF_D + 1.1); prop('potted-plant-b', 7.7, y, HALF_D + 1.15, 2, 0.6);
    tag = 'ac-outdoor-unit'; f(8.25, HALF_D + 0.35, 0.8, 0.35, 0.6, 0xdedbd2, { up: 2.0, solid: false });                 // AC outdoor unit
    tag = null; prop('ac-outdoor-unit', 8.25, y + 1.9, HALF_D + 0.26);
    f(5.2, HALF_D + 1.2, 1.6, 0.03, 0.03, STEEL, { up: 1.75, solid: false }); for (const [dx, c] of [[-0.5, 0xc75b7a], [0, 0x1f4f8a], [0.45, 0xe9e2d0]]) f(5.2 + dx, HALF_D + 1.2, 0.4, 0.02, 0.6, c, { up: 1.15, solid: false }); // washing line
    lights.push({ x: 6, y: y + 2.5, z: 5.2, k: HOME, room: 'living' }, { x: 12, y: y + 2.5, z: 6.8, k: HOME, room: 'bed' });

    // Living room.
    tag = 'sofa-large'; f(3.55, 6.4, 0.9, 2.3, 0.42, 0x4a6272, { mat: 'cloth' }); f(3.2, 6.4, 0.25, 2.3, 0.85, 0x3f5565, { mat: 'cloth' });    // sofa
    f(3.55, 5.15, 0.9, 0.2, 0.6, 0x3f5565, { mat: 'cloth' }); f(3.55, 7.65, 0.9, 0.2, 0.6, 0x3f5565, { mat: 'cloth' });
    f(3.5, 6.0, 0.4, 0.4, 0.14, 0xd9a514, { up: 0.42, solid: false, mat: 'cloth' }); f(3.5, 6.9, 0.4, 0.4, 0.14, 0xb3122b, { up: 0.42, solid: false, mat: 'cloth' });
    tag = null; prop('sofa-large', 3.55, y, 6.4, Math.PI / 2, 0.84);
    tag = 'coffee-table'; f(5.2, 6.4, 0.6, 1.1, 0.4, DARKWOOD, { mat: 'wood' });                                       // coffee table
    tag = null; prop('coffee-table', 5.2, y, 6.4);
    f(5.6, 6.4, 3.0, 2.2, 0.012, 0x8a3b2e, { solid: false, mat: 'cloth' });                      // rug
    f(8.7, 6.75, 0.42, 1.6, 0.5, DARKWOOD, { mat: 'wood' });                                      // TV unit
    box(8.88, y + 0.95, 6.75, 0.05, 0.78, 1.38, 0x0c0e12, { solid: false }); labels.push({ kind: 'tv', x: 8.85, y: y + 1.34, z: 6.75, nx: -1, nz: 0, w: 1.3, h: 0.7 });
    f(8.75, 8.4, 0.35, 0.35, 1.5, 0xc9b28a, { solid: false }); box(8.75, y + 1.5, 8.4, 0.5, 0.35, 0.5, 0xffe2a8, { solid: false, glow: 1 });  // floor lamp
    labels.push({ kind: 'art', x: 3.08, y: y + 1.7, z: 6.4, nx: 1, nz: 0, w: 1.5, h: 0.8 }, { kind: 'calendar', x: 5.05, y: y + 1.6, z: 1.08, nx: 0, nz: 1, w: 0.4, h: 0.6 });
    f(4.75, 8.72, 0.5, 0.08, 2.3, 0xc8b89a, { solid: false, mat: 'cloth' }); f(7.25, 8.72, 0.5, 0.08, 2.3, 0xc8b89a, { solid: false, mat: 'cloth' });  // curtains
    fans.push({ x: 6, y: y + 2.5, z: 6.2 }, { x: 12, y: y + 2.5, z: 6.9 });
    // Dining and kitchen corner.
    tag = 'dining-table'; f(7.6, 2.9, 0.85, 1.4, 0.74, WOOD, { mat: 'wood' });
    tag = null; prop('dining-table', 7.6, y, 2.9, Math.PI / 2, [0.62, 0.84, 0.62]);
    tag = 'dining-chair'; for (const [dx, dz] of [[-0.7, -0.35], [-0.7, 0.35], [0.7, -0.35], [0.7, 0.35]]) f(7.6 + dx, 2.9 + dz, 0.4, 0.4, 0.45, DARKWOOD, { solid: false, mat: 'wood' });
    tag = null; for (const [dx, dz] of [[-0.7, -0.35], [-0.7, 0.35], [0.7, -0.35], [0.7, 0.35]]) prop('dining-chair', 7.6 + dx, y, 2.9 + dz, dx < 0 ? Math.PI / 2 : -Math.PI / 2);
    f(3.35, 2.4, 0.6, 2.6, 0.9, 0xd8d2c6); f(4.2, 1.35, 1.1, 0.6, 0.9, 0xd8d2c6); box(3.35, y + 0.9, 2.4, 0.64, 0.04, 2.64, 0x2a2c2f, { solid: false }); box(4.2, y + 0.9, 1.35, 1.14, 0.04, 0.64, 0x2a2c2f, { solid: false });
    f(3.3, 2.2, 0.5, 0.6, 0.12, 0x1a1a1a, { up: 0.94, solid: false });                           // hob
    f(3.25, 2.4, 0.4, 2.6, 0.7, 0xb07a4a, { up: 1.55, solid: false, mat: 'wood' });              // wall cabinets
    f(3.42, 4.15, 0.7, 0.7, 1.75, 0xb8bec2);                                                     // fridge
    f(6.9, 1.3, 0.9, 0.3, 0.5, DARKWOOD, { mat: 'wood' }); f(6.0, 1.55, 0.9, 0.6, 0.012, 0x6a4a2a, { solid: false });  // shoe rack, doormat
    // Main bedroom.
    f(12.9, 6.8, 2.05, 1.85, 0.48, 0xe9e2d0, { mat: 'cloth' }); f(13.95, 6.8, 0.12, 1.95, 1.05, DARKWOOD, { mat: 'wood' });
    f(12.45, 6.8, 1.1, 1.85, 0.06, 0x35527a, { up: 0.48, solid: false, mat: 'cloth' }); f(13.5, 6.35, 0.4, 0.6, 0.12, 0xffffff, { up: 0.5, solid: false }); f(13.5, 7.25, 0.4, 0.6, 0.12, 0xffffff, { up: 0.5, solid: false });
    f(13.7, 8.1, 0.45, 0.45, 0.5, DARKWOOD, { mat: 'wood' }); box(13.7, y + 0.5, 8.1, 0.22, 0.3, 0.22, 0xffe2a8, { solid: false, glow: 1 });   // bedside table, clear of the bathroom door
    f(9.42, 8.0, 0.6, 1.7, 2.15, 0x8a6a4a, { mat: 'wood' });                                     // wardrobe
    f(10.9, 8.72, 0.4, 0.08, 2.2, 0x9a4a3a, { solid: false, mat: 'cloth' }); f(12.9, 8.72, 0.4, 0.08, 2.2, 0x9a4a3a, { solid: false, mat: 'cloth' });
    // Second bedroom and bathroom.
    f(11.6, 2.0, 1.0, 1.9, 0.45, 0xe9e2d0, { mat: 'cloth' }); f(11.6, 2.0, 1.0, 1.3, 0.06, 0x2f6b4a, { up: 0.45, solid: false, mat: 'cloth' });
    f(9.9, 4.2, 1.3, 0.6, 0.74, WOOD, { mat: 'wood' }); f(9.9, 3.6, 0.42, 0.42, 0.45, 0x2a2a2a, { solid: false });
    box(9.9, y + 0.76, 4.25, 0.5, 0.32, 0.03, 0x15171a, { solid: false });
    f(14.5, 1.45, 0.5, 0.6, 0.42, 0xf2f2f2); f(12.65, 3.9, 0.5, 0.6, 0.85, 0xf2f2f2); f(13.4, 1.25, 0.9, 0.06, 1.0, 0xbfe0ea, { up: 1.2, solid: false });
    labels.push({ kind: 'plate', x: 6.75, y: y + 1.6, z: 0.92, nx: 0, nz: -1, w: 0.34, h: 0.16 });
  }

  // ---------- lift ----------
  const lift = { floor: HOME, y: Y(HOME), target: HOME, moving: false, door: 1, wait: 0 };
  const doorBox = { x0: LIFT.door0, x1: LIFT.door1, z0: -1.07, z1: -0.93, y0: 0, y1: 0 };

  // ---------- doors that open and close ----------
  // at: the hinge. along: the way the shut leaf runs from it. into: the way it stands when open. All in the tower's frame.
  const doors = [
    { id: 'front', name: 'front door', at: [5.5, 1], along: [1, 0], into: [0, 1], w: 1 },
    { id: 'bed2', name: 'door', at: [9, 2.3], along: [0, 1], into: [1, 0], w: 0.9 },
    { id: 'bed1', name: 'door', at: [9, 4.8], along: [0, 1], into: [1, 0], w: 0.9 },
    { id: 'bath', name: 'bathroom door', at: [14, 4.6], along: [-1, 0], into: [0, -1], w: 0.8 },
  ].map((d) => {
    const leaf = ([ax, az], off, t) => { const x0 = d.at[0] + ax * off, z0 = d.at[1] + az * off, x1 = x0 + ax * d.w, z1 = z0 + az * d.w, px = az ? t / 2 : 0, pz = ax ? t / 2 : 0; return { x0: Math.min(x0, x1) - px, x1: Math.max(x0, x1) + px, z0: Math.min(z0, z1) - pz, z1: Math.max(z0, z1) + pz, y0: Y(HOME), y1: Y(HOME) + 2.1 }; };
    return { ...d, open: false, swing: 0, y: Y(HOME), mid: [d.at[0] + (d.along[0] * d.w) / 2, d.at[1] + (d.along[1] * d.w) / 2], shut: leaf(d.along, 0, T), wide: leaf(d.into, T / 2, 0.05) };
  });
  /** What a door blocks right now: its opening when shut, its own leaf once it stands open, nothing while it swings open. */
  const doorSolid = (d) => (!d.open ? d.shut : d.swing > 0.97 ? d.wide : null);

  // Things only the camera bumps into: ceilings that are too high for anyone to touch.
  const above = new ColliderGrid(6);
  above.add(9, 5, 12, 8, home.y + 3, home.y + 2.8); above.add(0, 5, 3.2, 8, BASE + 3, BASE + 2.8);
  const rayGrid = (ox, oy, oz, dx, dy, dz, max, pad) => {
    let best = Math.min(rayVsGrid(grid, ox, oy, oz, dx, dy, dz, max, pad), rayVsGrid(above, ox, oy, oz, dx, dy, dz, max, pad));
    for (const d of doors) { const b = doorSolid(d); if (b) best = Math.min(best, rayVsBox(b, ox, oy, oz, dx, dy, dz, best, pad)); }
    if (lift.door < 0.85 || lift.moving) best = Math.min(best, rayVsBox({ x0: LIFT.door0, x1: LIFT.door1, z0: -1.07, z1: -0.93, y0: oy - 3, y1: oy + 3 }, ox, oy, oz, dx, dy, dz, best, pad));
    if (ox > LIFT.x0 && ox < LIFT.x1 && oz > LIFT.z0 && oz < LIFT.z1) best = Math.min(best, rayVsBox({ x0: LIFT.x0, x1: LIFT.x1, z0: LIFT.z0, z1: LIFT.z1, y0: lift.y + 2.3, y1: lift.y + 2.4 }, ox, oy, oz, dx, dy, dz, best, pad));   // the car's roof
    // Stair flights are solid wedges from their lower landing up to the treads.
    for (let t = 0.1; t < best; t += 0.1) if (inFlight(ox + dx * t, oy + dy * t, oz + dz * t, pad)) return t - 0.1;
    return best;
  };
  const inFlight = (px, py, pz, pad) => {
    if (px < STAIR.x0 || px > STAIR.x1 || pz > STAIR.top || pz < STAIR.bottom) return false;
    const up = ((STAIR.top - pz) / (STAIR.top - STAIR.bottom)) * (FH / 2), from = px < 0 ? 0 : FH / 2, rise = px < 0 ? up : FH / 2 - up;
    const j = Math.floor((py + pad - BASE - from) / FH), foot = Y(j) + from;
    return j >= 0 && j < LEVELS - 1 && py > foot - pad && py < foot + rise + pad;
  };

  const toLocal = (wx, wz) => { const dx = wx - x, dz = wz - z; return [dx * cs - dz * sn, dx * sn + dz * cs]; };
  const toWorld = (lx, lz) => [x + lx * cs + lz * sn, z - lx * sn + lz * cs];
  const tmp = [];
  const inRect = (lx, lz, x0, x1, z0, z1) => lx >= x0 && lx <= x1 && lz >= z0 && lz <= z1;

  const tower = {
    x, z, heading, name, flatLabel, tint, boxes, props, quads, steps, labels, lights, glass, fans, lift, doors, grid, home,
    halfW: HALF_W, halfD: HALF_D, height: BASE + H, toLocal, toWorld, levelY: Y,
    spawn: (() => { const [wx, wz] = toWorld(6, HALF_D + 0.8); return { x: wx, z: wz, y: Y(HOME), h: heading }; })(),
    entrance: (() => { const [wx, wz] = toWorld(0, HALF_D + 3); return { x: wx, z: wz }; })(),

    contains(wx, wz, pad = 0) { const [lx, lz] = toLocal(wx, wz); return Math.abs(lx) <= HALF_W + pad && lz >= -HALF_D - pad && lz <= HALF_D + 1.6 + pad; },

    /** Highest floor, stair or lift surface at or just below feet height y. Returns null when there is none. */
    groundAt(wx, wz, y) {
      const [lx, lz] = toLocal(wx, wz), reach = y + 0.55;
      let best = null; const take = (h) => { if (h <= reach && (best === null || h > best)) best = h; };
      const k = Math.max(0, Math.min(LEVELS - 1, Math.floor((reach - BASE) / FH)));
      if (inRect(lx, lz, LIFT.x0, LIFT.x1, LIFT.z0, LIFT.z1)) { take(lift.y); return best; }
      if (inRect(lx, lz, STAIR.x0, STAIR.x1, STAIR.end, STAIR.top)) {
        for (const j of [k - 1, k]) {
          if (j < 0 || j >= LEVELS - 1) continue;
          if (lz <= STAIR.bottom) take(Y(j) + FH / 2);
          else if (lx < 0) take(Y(j) + (FH / 2) * ((STAIR.top - lz) / (STAIR.top - STAIR.bottom)));
          else take(Y(j) + FH / 2 + (FH / 2) * ((lz - STAIR.bottom) / (STAIR.top - STAIR.bottom)));
        }
        if (lx < 0 && lz > STAIR.bottom && k === 0) take(Y(0));
        return best;
      }
      for (const j of [k - 1, k]) {
        if (j < 0) continue;
        if (inRect(lx, lz, -14, 14, -1.07, 1.07) || inRect(lx, lz, STAIR.x0, STAIR.x1, STAIR.top, -1)) take(Y(j));
        if (j === 0 && inRect(lx, lz, -1.6, 1.6, 1, HALF_D + 0.2)) take(Y(0));
        if (j === HOME && (inRect(lx, lz, 3, 15, 0.9, HALF_D + 0.1) || inRect(lx, lz, 3.3, 8.7, HALF_D, HALF_D + 1.5))) take(Y(HOME));
      }
      return best;
    },

    /** Contacts for a circle at feet height. Returns { nx, nz, depth } in world directions. */
    collide(wx, wz, r, top, feet, out) {
      const [lx, lz] = toLocal(wx, wz);
      const hit = (b) => { if (b.y0 > top || b.y1 < feet + 0.3) return; const c = circleVsBox(lx, lz, r, b); if (c) out.push({ nx: c.nx * cs + c.nz * sn, nz: -c.nx * sn + c.nz * cs, depth: c.depth }); };
      for (const b of grid.query(lx, lz, r + 0.3, tmp)) hit(b);
      // Lift doors are shut unless the car is standing open at this storey.
      const k = Math.round((feet - BASE) / FH);
      if (!(lift.door > 0.85 && !lift.moving && k === lift.floor)) { doorBox.y0 = feet - 1; doorBox.y1 = feet + 3; hit(doorBox); }
      for (const d of doors) { const b = doorSolid(d); if (b) hit(b); }
      return out;
    },
    raycast(o, d, max) {
      const [lx, lz] = toLocal(o.x, o.z), dx = d.x * cs - d.z * sn, dz = d.x * sn + d.z * cs;
      return rayGrid(lx, o.y, lz, dx, d.y, dz, max, 0.12);
    },

    /** What the lift offers a person standing at wx,wz with feet at y: null, or { label, go }. */
    liftAction(wx, wz, y) {
      const [lx, lz] = toLocal(wx, wz), k = Math.round((y - BASE) / FH);
      if (Math.abs(y - Y(k)) > 0.4 || lift.moving) return null;
      const inside = inRect(lx, lz, LIFT.x0, LIFT.x1, LIFT.z0, LIFT.z1 - 0.4) && k === lift.floor;   // clear of the sliding doors
      if (inside) { const to = k === 0 ? HOME : 0; return { label: to === 0 ? 'Lift to the ground floor' : `Lift to floor ${to}`, go: () => tower.sendLift(to) }; }
      const atDoor = inRect(lx, lz, LIFT.door0 - 0.6, LIFT.door1 + 0.6, -1, 0.9);
      if (atDoor && k !== lift.floor) return { label: 'Call the lift', go: () => tower.sendLift(k) };
      return null;
    },
    /**
     * The door a person at wx,wz can work, facing yaw: null, or { door, label, go }.
     * go() returns false when somebody is standing where the leaf has to shut.
     */
    doorAction(wx, wz, y, yaw = null) {
      const [lx, lz] = toLocal(wx, wz); let best = null, bd = 1.7;
      for (const d of doors) {
        if (Math.abs(y - d.y) > 0.5) continue;
        const dx = d.mid[0] - lx, dz = d.mid[1] - lz, dist = Math.hypot(dx, dz); if (dist >= bd) continue;
        if (yaw !== null && dist > 0.75) { const a = yaw - heading; if ((dx * Math.sin(a) + dz * Math.cos(a)) / dist < 0.35) continue; }
        bd = dist; best = d;
      }
      return best && { door: best, label: `${best.open ? 'Close' : 'Open'} the ${best.name}`, go: () => { if (best.open && circleVsBox(lx, lz, 0.33, best.shut)) return false; best.open = !best.open; return true; } };
    },
    sendLift(k) { if (lift.moving || k === lift.floor) return; lift.target = k; lift.moving = true; lift.wait = 0.9; },
    update(dt) {
      for (const d of doors) d.swing = d.open ? Math.min(1, d.swing + dt * 2.8) : Math.max(0, d.swing - dt * 2.8);
      if (lift.moving) {
        lift.door = Math.max(0, lift.door - dt * 1.6);
        if (lift.door <= 0) {
          if (lift.wait > 0) lift.wait -= dt;
          else {
            const goal = Y(lift.target), step = LIFT.speed * dt;
            if (Math.abs(goal - lift.y) <= step) { lift.y = goal; lift.floor = lift.target; lift.moving = false; lift.arrived = true; }
            else lift.y += Math.sign(goal - lift.y) * step;
          }
        }
      } else lift.door = Math.min(1, lift.door + dt * 1.6);
    },
    /** Which storey a height is on, for the display. */
    levelOf: (y) => Math.max(0, Math.min(LEVELS - 1, Math.round((y - BASE) / FH))),
    LIFT, STAIR,
  };
  return tower;
}
