import * as THREE from 'three';

const col = new THREE.Color();

/** Collects quads and boxes into one geometry, so a whole district is a handful of draw calls. */
export class MeshBuilder {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.s = []; this.i = []; }
  /** Four corners counter-clockwise as seen from the front. */
  quad(a, b, c, d, { uv = [0, 0, 1, 1], color = 0xffffff, seed = 0 } = {}) {
    const k = this.p.length / 3;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    col.set(color);
    const [u0, v0, u1, v1] = uv;
    for (const [pt, u, v] of [[a, u0, v0], [b, u1, v0], [c, u1, v1], [d, u0, v1]]) {
      this.p.push(pt[0], pt[1], pt[2]); this.n.push(nx, ny, nz); this.uv.push(u, v); this.c.push(col.r, col.g, col.b); this.s.push(seed);
    }
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  /** Wall facing (nx,nz), centred at (x,z), width w, from y0 to y1. */
  wall(x, z, nx, nz, w, y0, y1, opt) {
    const tx = -nz, tz = nx, h = w / 2; // tangent: to the viewer's right is -t
    this.quad([x + tx * h, y0, z + tz * h], [x - tx * h, y0, z - tz * h], [x - tx * h, y1, z - tz * h], [x + tx * h, y1, z + tz * h], opt);
  }
  /** Flat quad facing up. */
  floor(x, z, sx, sz, y, opt = {}) {
    const uv = opt.uv || [0, 0, sx / (opt.tile || 1), sz / (opt.tile || 1)];
    this.quad([x - sx / 2, y, z + sz / 2], [x + sx / 2, y, z + sz / 2], [x + sx / 2, y, z - sz / 2], [x - sx / 2, y, z - sz / 2], { ...opt, uv });
  }
  /** Flat quad rotated about y by r, for road paint. */
  decal(x, z, len, wid, r, y, opt) {
    const s = Math.sin(r), c = Math.cos(r), P = (a, b) => [x + a * c + b * s, y, z - a * s + b * c];
    this.quad(P(-wid / 2, len / 2), P(wid / 2, len / 2), P(wid / 2, -len / 2), P(-wid / 2, -len / 2), opt);
  }
  box(x, y, z, sx, sy, sz, opt = {}, { top = true, bottom = false, tile = 0 } = {}) {
    const y0 = y, y1 = y + sy, o = (w, h) => (tile ? { ...opt, uv: [0, 0, w / tile, h / tile] } : opt);
    this.wall(x, z + sz / 2, 0, 1, sx, y0, y1, o(sx, sy)); this.wall(x, z - sz / 2, 0, -1, sx, y0, y1, o(sx, sy));
    this.wall(x + sx / 2, z, 1, 0, sz, y0, y1, o(sz, sy)); this.wall(x - sx / 2, z, -1, 0, sz, y0, y1, o(sz, sy));
    if (top) this.floor(x, z, sx, sz, y1, { ...opt, tile: tile || 1, uv: tile ? undefined : opt.uv });
    if (bottom) this.quad([x - sx / 2, y0, z - sz / 2], [x + sx / 2, y0, z - sz / 2], [x + sx / 2, y0, z + sz / 2], [x - sx / 2, y0, z + sz / 2], opt);
  }
  /** Append another geometry, transformed, with a flat colour. */
  add(geo, matrix, color = 0xffffff) {
    const g = geo.index ? geo.toNonIndexed() : geo, pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
    const k = this.p.length / 3, v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(matrix);
    col.set(color);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(matrix); this.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z);
      this.uv.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0); this.c.push(col.r, col.g, col.b); this.s.push(0); this.i.push(k + i);
    }
  }
  get empty() { return this.i.length === 0; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(this.s, 1));
    g.setIndex(this.i); g.computeBoundingSphere();
    return g;
  }
}
