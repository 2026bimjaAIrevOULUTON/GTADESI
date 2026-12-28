// Small places the story adds to the map: street stalls and shopfronts at ground level, and walk-in interiors
// that sit far below the map and are reached through a door. Plain data and collisions here; buildPlace() draws one.
// Like the tower, each place has its own frame: x along the front, z toward the front, y up from its floor.
import * as THREE from 'three';
import { MeshBuilder } from './meshbuilder.js';
import { ColliderGrid, circleVsBox, rayVsGrid } from '../core/collision.js';

export const UNDER = -5;            // anything lower than this is inside an interior, not on the map

export class Place {
  /** hw, hd: half sizes of the plot. indoor places have a floor of their own at y. */
  constructor({ name, x, z, y = 0, heading = 0, hw, hd, indoor = false, camera = null }) {
    Object.assign(this, { name, x, z, y, heading, hw, hd, indoor, camera });
    this.grid = new ColliderGrid(6); this.boxes = []; this.labels = []; this.lights = []; this.power = 1; this.tmp = [];
    this.sn = Math.sin(heading); this.cs = Math.cos(heading);
  }
  /** Heights are measured from the place's own floor. mat: paint, tile, wood, cloth, glow or none. */
  box(x, y, z, sx, sy, sz, color, { mat = 'paint', solid = true, bottom = false } = {}) {
    this.boxes.push({ x, y, z, sx, sy, sz, color, mat, bottom });
    if (solid) this.grid.add(x, z, sx, sz, y + sy, y);
    return this;
  }
  /** A board with text: lines are [text, size, colour]. (nx,nz) is the way it faces. */
  label(x, y, z, nx, nz, w, h, bg, lines, glow = 0.5) { this.labels.push({ x, y, z, nx, nz, w, h, bg, lines, glow }); return this; }
  light(x, y, z, color, intensity, distance, beat = 0) { this.lights.push({ x, y, z, color, intensity, distance, beat }); return this; }

  toLocal(wx, wz) { const dx = wx - this.x, dz = wz - this.z; return [dx * this.cs - dz * this.sn, dx * this.sn + dz * this.cs]; }
  toWorld(lx, lz) { return [this.x + lx * this.cs + lz * this.sn, this.z - lx * this.sn + lz * this.cs]; }
  contains(wx, wz, pad = 0) { const [lx, lz] = this.toLocal(wx, wz); return Math.abs(lx) <= this.hw + pad && Math.abs(lz) <= this.hd + pad; }

  collide(wx, wz, r, top, feet, out) {
    const [lx, lz] = this.toLocal(wx, wz), t = top - this.y, f = feet - this.y;
    for (const b of this.grid.query(lx, lz, r + 0.3, this.tmp)) {
      if (b.y0 > t || b.y1 < f + 0.3) continue;
      const c = circleVsBox(lx, lz, r, b); if (c) out.push({ nx: c.nx * this.cs + c.nz * this.sn, nz: -c.nx * this.sn + c.nz * this.cs, depth: c.depth });
    }
    return out;
  }
  raycast(o, d, max, pad = 0.12) {
    const [lx, lz] = this.toLocal(o.x, o.z);
    return rayVsGrid(this.grid, lx, o.y - this.y, lz, d.x * this.cs - d.z * this.sn, d.y, d.x * this.sn + d.z * this.cs, max, pad);
  }
  /** True when nothing solid stands between two points given in the place's own frame, at eye height. */
  sees(ax, az, bx, bz, eye = 1.5) {
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); if (l < 0.05) return true;
    return rayVsGrid(this.grid, ax, eye, az, dx / l, 0, dz / l, l, 0) >= l - 0.02;
  }
}

/** Draws a place: merged boxes, plus one texture holding all of its boards. */
export function buildPlace(place, tex) {
  const group = new THREE.Group(); group.name = place.name; group.position.set(place.x, place.y, place.z); group.rotation.y = place.heading;
  const B = { paint: new MeshBuilder(), tile: new MeshBuilder(), wood: new MeshBuilder(), cloth: new MeshBuilder(), glow: new MeshBuilder() };
  for (const b of place.boxes) if (b.mat !== 'none') B[b.mat].box(b.x, b.y, b.z, b.sx, b.sy, b.sz, { color: b.color }, { bottom: b.bottom, tile: b.mat === 'tile' ? 0.8 : b.mat === 'wood' ? 1.2 : 3 });
  const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  const mats = { paint: std({ roughness: 0.9 }), tile: std({ map: tex.tiles, roughness: 0.32, envMapIntensity: 0.5 }), wood: std({ map: tex.wood, roughness: 0.6 }), cloth: std({ roughness: 0.75 }), glow: new THREE.MeshBasicMaterial({ vertexColors: true }) };
  for (const [k, mb] of Object.entries(B)) if (!mb.empty) { const m = new THREE.Mesh(mb.build(), mats[k]); m.castShadow = !place.indoor && k !== 'glow'; m.receiveShadow = true; group.add(m); }

  let labMat = null;
  if (place.labels.length) {
    const rows = place.labels.length, c = document.createElement('canvas'); c.width = 1024; c.height = 256 * rows;
    const g = c.getContext('2d'), lab = new MeshBuilder(); g.textAlign = 'center'; g.textBaseline = 'middle';
    place.labels.forEach((l, i) => {
      const w = Math.min(1024, Math.round(256 * (l.w / l.h))), y0 = i * 256; g.fillStyle = l.bg; g.fillRect(0, y0, w, 256);
      const total = l.lines.reduce((s, q) => s + q[1], 0); let y = y0 + (256 - total * 1.08) / 2;
      for (const [text, size, color] of l.lines) { g.fillStyle = color; g.font = `700 ${size}px "Khand", "Hind", "Noto Sans Devanagari", sans-serif`; g.fillText(text, w / 2, y + size * 0.56, w - 36); y += size * 1.08; }
      lab.wall(l.x + l.nx * 0.012, l.z + l.nz * 0.012, l.nx, l.nz, l.w, l.y - l.h / 2, l.y + l.h / 2, { uv: [0, 1 - (y0 + 256) / c.height, w / 1024, 1 - y0 / c.height] });
    });
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    labMat = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.4, roughness: 0.6 });
    group.add(new THREE.Mesh(lab.build(), labMat));
  }
  return { group, mats, update(night) { if (labMat) labMat.emissiveIntensity = place.indoor ? 0.45 * place.power + 0.05 : 0.12 + night * 0.75; } };
}
