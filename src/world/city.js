// Turns the plain-data layout into meshes. Gameplay never reads these meshes, only the layout.
import * as THREE from 'three';
import { MeshBuilder } from './meshbuilder.js';
import { rng, TAU } from '../core/math.js';
import { N, PITCH, ROAD, BLOCK, WALK, LOT, KERB, EDGE, STOP, METRO, BAY, FLOOR, roadAt, DIRS, hasRoad, signalState } from './layout.js';

const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), E3 = new THREE.Euler();
const mat4 = (x, y, z, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0) => M4.compose(V.set(x, y, z), Q.setFromEuler(E3.set(rx, ry, rz, 'YXZ')), S.set(sx, sy, sz)).clone();

/** Facade material: windows light up at random after dark, and walls pick up large-scale grime. */
export function facadeMaterial(t, uniforms, { rough = 0.85, metal = 0, lit = 0.55, warm = 1, env = 0.4 } = {}) {
  const m = new THREE.MeshStandardMaterial({ map: t.map, emissiveMap: t.glow, emissive: 0xffffff, vertexColors: true, roughness: rough, metalness: metal, envMapIntensity: env });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = uniforms.night; sh.uniforms.uLit = { value: lit }; sh.uniforms.uWarm = { value: warm };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSeed; varying float vSeed; varying vec3 vWp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeed = aSeed; vWp = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uNight, uLit, uWarm; varying float vSeed; varying vec3 vWp;
      float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float grime = vnoise(vec2(vWp.x + vWp.z, vWp.y) * 0.11) * 0.6 + vnoise(vec2(vWp.x - vWp.z, vWp.y * 2.0) * 0.37) * 0.4;
        diffuseColor.rgb *= mix(0.72, 1.06, grime);`)
      .replace('#include <emissivemap_fragment>', `
        // Whole numbers only: the hash turns the tiniest rounding difference into noise.
        float sd = floor(vSeed * 997.0 + 0.5);
        vec2 cell = floor(vMapUv + 0.0001) + vec2(sd, floor(sd * 0.37));
        float r = h21(cell), r2 = h21(cell + 7.0);
        float on = step(r, uLit * uNight * (0.55 + 0.45 * h21(vec2(sd, 3.0))));
        vec3 tintW = mix(vec3(1.0, 0.72, 0.38), vec3(0.72, 0.86, 1.0), step(uWarm, r2));
        tintW = mix(tintW, vec3(0.45, 0.6, 1.0), step(0.93, r2));
        totalEmissiveRadiance = texture2D(emissiveMap, vEmissiveMapUv).rgb * tintW * on * (0.45 + 0.75 * r2);`);
  };
  return m;
}

export function buildCity(L, tex, theme, uniforms) {
  const root = new THREE.Group(); root.name = 'city';
  const R = rng(99);
  const mesh = (builder, material, { cast = true, receive = true, name } = {}) => {
    if (builder.empty) return null;
    const m = new THREE.Mesh(builder.build(), material); m.castShadow = cast; m.receiveShadow = receive; m.name = name || ''; m.matrixAutoUpdate = false; root.add(m); return m;
  };

  // ---------- ground ----------
  const road = new MeshBuilder(), pave = new MeshBuilder(), kerb = new MeshBuilder(), paint = new MeshBuilder(), lawn = new MeshBuilder(), yard = new MeshBuilder();
  const W = EDGE + 3.5;
  road.floor(0, 0, W * 2, W * 2, 0, { tile: 9 });
  const white = { color: 0xd9d6cc }, yellow = { color: 0xd1a12a };
  for (const b of L.blocks) {
    const { cx, cz, type } = b;
    // Pavement ring, kerb faces, then the inner lot.
    for (const s of [-1, 1]) {
      pave.floor(cx, cz + s * (BLOCK - WALK / 2), BLOCK * 2, WALK, KERB, { tile: 3 });
      pave.floor(cx + s * (BLOCK - WALK / 2), cz, WALK, LOT * 2, KERB, { tile: 3 });
      kerb.wall(cx, cz + s * BLOCK, 0, s, BLOCK * 2, 0, KERB, { uv: [0, 0, BLOCK * 2, 1] });
      kerb.wall(cx + s * BLOCK, cz, s, 0, BLOCK * 2, 0, KERB, { uv: [0, 0, BLOCK * 2, 1] });
    }
    (type === 'P' || type === 'T' || type === 'S' ? lawn : yard).floor(cx, cz, LOT * 2, LOT * 2, KERB, { tile: type === 'P' || type === 'T' || type === 'S' ? 5 : 6, color: type === 'F' ? 0x77777a : type === 'C' ? 0xa08c6c : 0xffffff });
    if (type === 'P') { yard.floor(cx, cz, 7, 7, KERB + 0.02, { tile: 3 }); for (const r of [0, 1]) yard.decal(cx, cz, LOT * 2, 2.2, r * Math.PI / 2, KERB + 0.015, { uv: [0, 0, 1, 10], color: 0xcbb99a }); }
    if (type === 'S' && L.drive) { const d = L.drive; yard.floor(d.x, (d.z0 + d.z1) / 2, d.w, d.z1 - d.z0, KERB + 0.012, { tile: 6, color: 0x8a8a8c }); yard.floor(d.fore.x, d.fore.z, d.fore.w, d.fore.d, KERB + 0.012, { tile: 6, color: 0x8a8a8c }); for (let i = 0; i <= 4; i++) paint.decal(d.x - 13.55 + i * 3.1, d.fore.z + 1, 4.4, 0.1, 0, KERB + 0.02, white); }
    if (type === 'F') for (let i = 0; i <= 9; i++) for (const row of [12, 22]) paint.decal(cx - 23.5 + i * 5, cz + row, 4.6, 0.12, 0, KERB + 0.012, white);
  }
  // Outer pavement beyond the ring road.
  for (const s of [-1, 1]) { pave.floor(0, s * (EDGE + 1.75), W * 2, 3.5, KERB, { tile: 3 }); pave.floor(s * (EDGE + 1.75), 0, 3.5, EDGE * 2, KERB, { tile: 3 }); kerb.wall(0, s * EDGE, 0, -s, EDGE * 2, 0, KERB); kerb.wall(s * EDGE, 0, -s, 0, EDGE * 2, 0, KERB); }

  // Road paint: centre dashes, edge lines, stop lines and zebra crossings.
  for (let i = 0; i <= N; i++) for (let b = 0; b < N; b++) {
    const c = roadAt(i), mid = roadAt(b) + PITCH / 2, half = PITCH / 2 - STOP;
    for (const ax of [0, 1]) {
      const P = (along, across) => (ax ? [c + across, mid + along] : [mid + along, c + across]), rot = ax ? 0 : Math.PI / 2;
      for (let d = -half + 1.5; d < half - 1; d += 6) { const [x, z] = P(d + 1.5, 0); paint.decal(x, z, 3, 0.14, rot, 0.012, i === METRO && !ax ? yellow : white); }
      for (const s of [-1, 1]) {
        let [x, z] = P(0, s * (ROAD - 2.55)); paint.decal(x, z, half * 2, 0.1, rot, 0.012, { color: 0x9a9890 });
        [x, z] = P(s * half, -s * ROAD / 2 * 0.52); paint.decal(x, z, 0.35, ROAD * 0.62, rot, 0.012, white);  // stop line on the arriving side
        for (let k = -3; k <= 3; k++) { [x, z] = P(s * (half + 2.3), k * 1.05); paint.decal(x, z, 2.6, 0.5, rot, 0.012, white); }
      }
    }
  }
  const stdMat = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  mesh(road, new THREE.MeshStandardMaterial({ map: tex.road, roughnessMap: tex.roadRough, roughness: 1, metalness: 0, envMapIntensity: 0.9 }), { cast: false, name: 'road' });
  mesh(pave, stdMat({ map: tex.paving, roughness: 0.9 }), { cast: false });
  mesh(kerb, stdMat({ map: tex.concrete, roughness: 0.9, color: 0xbdb9b0 }), { cast: false });
  mesh(lawn, stdMat({ map: tex.grass, roughness: 1 }), { cast: false });
  mesh(yard, stdMat({ map: tex.concrete, roughness: 0.95 }), { cast: false });
  const paintMesh = mesh(paint, stdMat({ roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { cast: false });
  if (paintMesh) paintMesh.renderOrder = 1;

  // ---------- buildings ----------
  const walls = { resi: new MeshBuilder(), old: new MeshBuilder(), glass: new MeshBuilder(), frame: new MeshBuilder() };
  const roofs = new MeshBuilder(), shopsB = new MeshBuilder(), trim = new MeshBuilder(), awn = new MeshBuilder();
  const tanks = [], acs = [];
  const glassTints = [0x9fc2d6, 0x7fb0a8, 0xb9a98a, 0x8a9fc6, 0xa7b4bd, 0x6fa3b8, 0xc2b28f, 0x94b39a];
  for (const b of L.buildings) {
    const h = b.floors * FLOOR, y0 = b.y, y1 = y0 + h, bays = [Math.round(b.w / BAY), Math.round(b.d / BAY)];
    const color = b.style === 'glass' ? glassTints[b.tint] : b.style === 'frame' ? 0xffffff : theme.plaster[b.tint];
    const seed = (b.seed % 997) / 997, wb = walls[b.style];
    for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const w = nx ? b.d : b.w, n = nx ? bays[1] : bays[0], px = b.x + nx * b.w / 2, pz = b.z + nz * b.d / 2;
      const front = b.shop && b.shop.nx === nx && b.shop.nz === nz;
      wb.wall(px, pz, nx, nz, w, y0 + (front ? FLOOR : 0), y1, { uv: [0, front ? 1 : 0, n, b.floors], color, seed });
      if (front) {
        // One shop per bay, a little taller than a storey, with a projecting awning over some.
        for (let k = 0; k < n; k++) {
          const off = (k - (n - 1) / 2) * BAY, sx = px - nz * off + nx * 0.03, sz = pz + nx * off + nz * 0.03;
          const id = R.int(0, 15), u = (id % 4) / 4, v = 1 - (Math.floor(id / 4) + 1) / 4;
          shopsB.wall(sx, sz, nx, nz, BAY, y0, y0 + FLOOR, { uv: [u + 0.002, v + 0.002, u + 0.248, v + 0.248] });
          if (R.chance(0.45)) {
            const ac = [0xb3122b, 0x1f5fa8, 0x0a6b3b, 0xd9a514, 0x444444][R.int(0, 4)], d = 1.5;
            const a = [sx + nz * BAY * 0.48, y0 + FLOOR * 0.71, sz - nx * BAY * 0.48], bq = [sx - nz * BAY * 0.48, y0 + FLOOR * 0.71, sz + nx * BAY * 0.48];
            const lo = (p) => [p[0] + nx * d, y0 + FLOOR * 0.71 - 0.45, p[2] + nz * d];
            awn.quad(lo(a), lo(bq), bq, a, { color: ac }); awn.quad(a, bq, lo(bq), lo(a), { color: ac });
          }
        }
      }
      if (b.balconies) for (let f = 1; f < b.floors; f += 1) for (let k = 0; k < n; k += 2) {
        const off = (k - (n - 1) / 2) * BAY;
        trim.box(px - nz * off + nx * 0.5, y0 + f * FLOOR - 0.12, pz + nx * off + nz * 0.5, nx ? 1 : BAY * 0.86, 1.05, nx ? BAY * 0.86 : 1, { color: 0xd8d2c6 }, { bottom: true });
      }
    }
    roofs.floor(b.x, b.z, b.w, b.d, y1, { tile: 4 });
    for (const s of [-1, 1]) { // parapet
      trim.box(b.x, y1, b.z + s * (b.d / 2 - 0.1), b.w, 0.7, 0.2, { color: b.style === 'glass' ? 0x9aa3a8 : color });
      trim.box(b.x + s * (b.w / 2 - 0.1), y1, b.z, 0.2, 0.7, b.d - 0.4, { color: b.style === 'glass' ? 0x9aa3a8 : color });
    }
    if (b.style === 'frame') continue;
    if (b.crown) { trim.box(b.x, y1, b.z, b.w * 0.5, 3, b.d * 0.5, { color: 0x3a4248 }); trim.box(b.x + b.w * 0.15, y1 + 3, b.z, 0.25, 9, 0.25, { color: 0xc8ccd0 }); L.beacons = (L.beacons || []); L.beacons.push([b.x + b.w * 0.15, y1 + 12.2, b.z]); }
    else {
      const n = b.style === 'resi' ? 3 : R.int(1, 2);
      for (let k = 0; k < n; k++) tanks.push(mat4(b.x + R.range(-0.3, 0.3) * b.w, y1 + 0.75 + (b.style === 'resi' ? 1 : 0.2), b.z + R.range(-0.3, 0.3) * b.d, 0, R.range(0.85, 1.1)));
      if (b.style === 'resi') trim.box(b.x, y1, b.z, 3.4, 2.6, 3.4, { color: 0xcfc8bb });
    }
    if (b.style === 'old') for (let f = 1; f < b.floors; f++) if (R.chance(0.5)) {
      const { nx, nz } = b.shop, off = R.range(-0.35, 0.35) * (nx ? b.d : b.w);
      acs.push(mat4(b.x + nx * (b.w / 2 + 0.28) - nz * off, y0 + f * FLOOR + 0.5, b.z + nz * (b.d / 2 + 0.28) + nx * off, Math.atan2(nx, nz)));
    }
  }
  mesh(walls.resi, facadeMaterial(tex.resi, uniforms, { lit: 0.62, warm: 0.8 }), { name: 'resi' });
  mesh(walls.old, facadeMaterial(tex.old, uniforms, { lit: 0.45, warm: 0.85, rough: 0.92 }), { name: 'old' });
  mesh(walls.glass, facadeMaterial(tex.glass, uniforms, { lit: 0.38, warm: 0.25, rough: 0.14, metal: 0.75, env: 1.25 }), { name: 'glass' });
  mesh(walls.frame, facadeMaterial(tex.frame, uniforms, { lit: 0 }), { name: 'frame' });
  mesh(roofs, stdMat({ map: tex.roof, roughness: 1 }), { cast: false });
  const shopMat = new THREE.MeshStandardMaterial({ map: tex.shops.map, emissiveMap: tex.shops.glow, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.7 });
  mesh(shopsB, shopMat, { cast: false, name: 'shops' });
  mesh(awn, stdMat({ roughness: 0.8, side: THREE.DoubleSide }));

  const inst = (geo, material, list, cast = true) => {
    if (!list.length) return null;
    const m = new THREE.InstancedMesh(geo, material, list.length); list.forEach((mm, i) => m.setMatrixAt(i, mm));
    m.castShadow = cast; m.receiveShadow = true; m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); root.add(m); return m;
  };
  inst(new THREE.CylinderGeometry(0.75, 0.8, 1.5, 12), new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.55 }), tanks);
  inst(new THREE.BoxGeometry(0.9, 0.6, 0.45), new THREE.MeshStandardMaterial({ color: 0xdedbd2, roughness: 0.6 }), acs, false);

  // ---------- walls, furniture, metro ----------
  const iron = 0x2b2f33;
  for (const w of L.walls) trim.box(w.x, KERB, w.z, w.sx, w.h, w.sz, { color: 0xc9bfae });
  for (const g of L.gates) { for (const s of [-1, 1]) { trim.box(g.x + s * (g.half + 0.3), KERB, g.z, 0.7, 3.2, 0.7, { color: 0xb9472f }); trim.box(g.x + s * (g.half + 0.3), KERB + 3.2, g.z, 0.9, 0.2, 0.9, { color: 0xe9e2d0 }); } trim.box(g.x, KERB + 3.6, g.z, g.half * 2 + 1.5, 0.9, 0.3, { color: 0x17324d }, { bottom: true }); trim.box(g.x + g.half - 0.2, KERB + 1.0, g.z + 0.6, 0.12, 0.12, 0.12, { color: 0x333333 }); trim.box(g.x + 0.4, KERB + 2.3, g.z + 0.6, g.half * 1.7, 0.1, 0.1, { color: 0xd9a514 }); }
  for (const p of L.pillars) { trim.box(p.x, 0, p.z, 1.7, 8.2, 1.7, { color: 0xa9a59d }); trim.box(p.x, 8.2, p.z, 2.4, 0.9, 7.4, { color: 0xa9a59d }, { bottom: true }); }
  const mz = roadAt(METRO);
  trim.box(0, 9.1, mz, EDGE * 2 + 60, 0.7, 7.8, { color: 0xb3afa6 }, { bottom: true });
  for (const s of [-1, 1]) trim.box(0, 9.8, mz + s * 3.8, EDGE * 2 + 60, 0.9, 0.2, { color: 0x9d9990 });
  for (const b of L.benches) { const m = mat4(b.x, KERB, b.z, b.r); trim.add(new THREE.BoxGeometry(1.7, 0.08, 0.5).translate(0, 0.45, 0), m, 0x6b4a2c); trim.add(new THREE.BoxGeometry(1.7, 0.5, 0.07).translate(0, 0.75, -0.24), m, 0x6b4a2c); trim.add(new THREE.BoxGeometry(1.5, 0.45, 0.4).translate(0, 0.22, 0), m, iron); }
  for (const c of L.canopies) { trim.box(c.x, 5.4, c.z, 19, 0.7, 9, { color: 0xe9e6df }, { bottom: true }); trim.box(c.x, 5.25, c.z, 19.2, 0.25, 9.2, { color: 0xc22b2b }); for (const s of [-1, 1]) { trim.box(c.x + s * 6, KERB, c.z, 0.5, 5.3, 0.5, { color: 0xd8d4cc }); trim.box(c.x + s * 6, KERB, c.z, 1.1, 1.5, 2.6, { color: 0xb6392f }); } }
  for (const c of L.cranes) { trim.box(c.x, KERB, c.z, 1.6, 66, 1.6, { color: 0xd9a514 }); trim.box(c.x - 8, KERB + 66, c.z, 44, 1.3, 1.3, { color: 0xd9a514 }, { bottom: true }); trim.box(c.x + 10, KERB + 63, c.z, 4, 3, 2.4, { color: 0x6c6c6c }); }
  for (const s of L.stalls) {
    const m = mat4(s.x, KERB, s.z, s.r), c = [0xd9a514, 0x1f5fa8, 0xb3122b, 0x0a6b3b, 0xe2571e, 0x7a3fa0][s.tint];
    trim.add(new THREE.BoxGeometry(1.9, 0.9, 1.1).translate(0, 0.65, 0), m, 0x6e4b2a); trim.add(new THREE.BoxGeometry(2.3, 0.07, 1.6).translate(0, 2.15, 0), m, c);
    for (const [x, z] of [[-0.9, -0.5], [0.9, -0.5], [-0.9, 0.5], [0.9, 0.5]]) trim.add(new THREE.BoxGeometry(0.05, 2.1, 0.05).translate(x, 1.05, z), m, iron);
    for (const x of [-0.7, 0.7]) trim.add(new THREE.CylinderGeometry(0.28, 0.28, 0.06, 10).rotateZ(Math.PI / 2).translate(x * 1.45, 0.28, 0), m, 0x222222);
  }
  // Street lamps: pole, arm and a head that glows after dark.
  const heads = [], pools = [], lampPts = [];
  for (const l of L.lamps) {
    const m = mat4(l.x, KERB, l.z, Math.atan2(l.nx, l.nz));
    trim.add(new THREE.CylinderGeometry(0.07, 0.11, 7.6, 6).translate(0, 3.8, 0), m, iron);
    trim.add(new THREE.BoxGeometry(0.08, 0.08, 2.6).translate(0, 7.55, 1.25), m, iron);
    heads.push(mat4(l.x + l.nx * 2.45, KERB + 7.45, l.z + l.nz * 2.45, Math.atan2(l.nx, l.nz)));
    pools.push(mat4(l.x + l.nx * 3.6, 0.045, l.z + l.nz * 3.6, 0, 8.5)); pools.push(mat4(l.x - l.nx * 1.7, KERB + 0.03, l.z - l.nz * 1.7, 0, 3.1));
    lampPts.push(new THREE.Vector3(l.x + l.nx * 2.45, KERB + 7.2, l.z + l.nz * 2.45));
  }
  // Billboards on legs above the shop terraces.
  const bbB = new MeshBuilder();
  for (const b of L.billboards) {
    const u = (b.i % 2) / 2, v = 1 - (Math.floor(b.i / 2) + 1) / 2, y = 23;
    bbB.wall(b.x, b.z - 0.16, 0, -1, 14, y, y + 7, { uv: [u, v, u + 0.5, v + 0.5] });
    trim.box(b.x, y - 0.3, b.z, 14.4, 7.6, 0.3, { color: iron }, { bottom: true });
    for (const s of [-1, 1]) trim.box(b.x + s * 4.5, KERB, b.z + 0.3, 0.35, y, 0.35, { color: iron });
  }
  const bbMat = new THREE.MeshStandardMaterial({ map: tex.billboards, emissiveMap: tex.billboards, emissive: 0xffffff, emissiveIntensity: 0.1, roughness: 0.6 });
  mesh(bbB, bbMat, { cast: false });
  mesh(trim, stdMat({ map: tex.plain, roughness: 0.85 }), { name: 'trim' });

  const headMat = new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xffc27a, emissiveIntensity: 0 });
  inst(new THREE.BoxGeometry(0.34, 0.12, 0.8), headMat, heads, false);
  const poolGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({ map: tex.glow, color: 0xffb060, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const poolMesh = inst(poolGeo, poolMat, pools, false); poolMesh.receiveShadow = false; poolMesh.renderOrder = 2;

  // ---------- trees ----------
  const trunks = [], crowns = [], fronds = [];
  for (const t of L.trees) {
    const y = KERB;
    if (t.palm) { trunks.push(mat4(t.x, y, t.z, t.r, 0.6 * t.s, 1.55 * t.s, 0.6 * t.s)); fronds.push(mat4(t.x, y + 6.2 * t.s, t.z, t.r, t.s)); }
    else { trunks.push(mat4(t.x, y, t.z, t.r, t.s)); for (const [ox, oy, oz, sc] of [[0, 4.6, 0, 2.3], [1.2, 3.9, 0.5, 1.5], [-1.1, 4.1, -0.6, 1.6], [0.2, 5.6, -0.4, 1.4]]) crowns.push(mat4(t.x + ox * t.s, y + oy * t.s, t.z + oz * t.s, t.r + ox, sc * t.s, sc * t.s * 0.85, sc * t.s)); }
  }
  inst(new THREE.CylinderGeometry(0.13, 0.22, 4, 6).translate(0, 2, 0), new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 1 }), trunks);
  const leafGeo = new THREE.IcosahedronGeometry(1, 1); { const p = leafGeo.attributes.position, r = rng(4); for (let i = 0; i < p.count; i++) { const k = 1 + 0.22 * Math.sin(p.getX(i) * 5.1 + p.getY(i) * 3.3) + 0.12 * Math.sin(p.getZ(i) * 7.7); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } leafGeo.computeVertexNormals(); r.next(); }
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f6b2f, roughness: 0.95, flatShading: true });
  const crownMesh = inst(leafGeo, leafMat, crowns);
  if (crownMesh) { const c = new THREE.Color(); crowns.forEach((_, i) => crownMesh.setColorAt(i, c.setHSL(0.26 + R.range(-0.04, 0.05), 0.42, R.range(0.22, 0.34)))); }
  const frondB = new MeshBuilder(); for (let i = 0; i < 9; i++) frondB.add(new THREE.PlaneGeometry(0.7, 3.4, 1, 4).translate(0, 1.7, 0).rotateX(1.15 + (i % 3) * 0.2), mat4(0, 0, 0, i * TAU / 9), 0x4f7f33);
  inst(frondB.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), fronds);

  // ---------- traffic signals ----------
  const sigPole = [], lens = [];
  for (const s of L.signals) {
    const [dx, dz] = DIRS[s.d], ry = Math.atan2(-dx, -dz); // face the traffic that is arriving
    sigPole.push(mat4(s.x, KERB, s.z, ry));
    for (let k = 0; k < 3; k++) lens.push({ s, k, m: mat4(s.x - dx * 0.17, KERB + 4.55 - k * 0.42, s.z - dz * 0.17, ry) });
  }
  const poleB = new MeshBuilder(); poleB.add(new THREE.CylinderGeometry(0.07, 0.09, 3.6, 6).translate(0, 1.8, 0), mat4(0, 0, 0), 0x2b2f33); poleB.add(new THREE.BoxGeometry(0.42, 1.45, 0.3).translate(0, 4.13, 0), mat4(0, 0, 0), 0x15171a);
  inst(poleB.build(), stdMat({ roughness: 0.7 }), sigPole);
  const lensMesh = inst(new THREE.CircleGeometry(0.15, 12), new THREE.MeshBasicMaterial({ toneMapped: false }), lens.map((l) => l.m), false);
  const lensCol = [new THREE.Color(4, 0.25, 0.2), new THREE.Color(3.4, 2, 0.2), new THREE.Color(0.25, 3.6, 1.1)], off = [new THREE.Color(0.1, 0.02, 0.02), new THREE.Color(0.1, 0.07, 0.01), new THREE.Color(0.02, 0.1, 0.04)];
  let lastSig = -1;

  // Aircraft-warning beacons and the metro train.
  const beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.3, 0.2), toneMapped: false });
  for (const b of L.beacons || []) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), beaconMat); m.position.set(...b); root.add(m); }
  const train = new THREE.Group(), trainMat = new THREE.MeshStandardMaterial({ color: 0xd9dde0, roughness: 0.35, metalness: 0.6 }), winMat = new THREE.MeshStandardMaterial({ color: 0x111820, emissive: 0xfff0c8, emissiveIntensity: 1.4, roughness: 0.2 });
  for (let k = 0; k < 4; k++) { const car = new THREE.Mesh(new THREE.BoxGeometry(21, 3.3, 2.9), trainMat); car.position.set(k * 22, 1.9, 0); car.castShadow = true; const w = new THREE.Mesh(new THREE.BoxGeometry(19.5, 1, 2.96), winMat); w.position.set(k * 22, 2.4, 0); const st = new THREE.Mesh(new THREE.BoxGeometry(21.05, 0.35, 2.94), new THREE.MeshStandardMaterial({ color: 0x19a39a, roughness: 0.5 })); st.position.set(k * 22, 1.2, 0); train.add(car, w, st); }
  train.position.set(-400, 9.8, mz - 1.9); root.add(train);

  root.updateMatrixWorld(true);
  return {
    root, lampPts, train,
    update(time, night, dt) {
      shopMat.emissiveIntensity = 0.04 + night * 0.85; bbMat.emissiveIntensity = 0.1 + night * 0.8;
      headMat.emissiveIntensity = night * 6; poolMat.opacity = night * 0.26;
      beaconMat.color.setRGB(0.3 + 5 * night * (Math.sin(time * 3) > 0.2 ? 1 : 0.05), 0.05, 0.04);
      // The train runs end to end, waits out of sight, then comes back the other way.
      const span = EDGE + 130, cyc = (time * 0.035) % 2, dir = cyc < 1 ? 1 : -1, f = cyc % 1;
      train.position.x = dir > 0 ? -span + f * 2.6 * span - 66 : span - f * 2.6 * span;
      train.position.z = mz + (dir > 0 ? -1.9 : 1.9);
      const tick = Math.floor(time * 4);
      if (tick !== lastSig) {
        lastSig = tick;
        lens.forEach((l, i) => { const st = signalState(l.s.i, l.s.j, l.s.d, time), on = (st === 'r' && l.k === 0) || (st === 'y' && l.k === 1) || (st === 'g' && l.k === 2); lensMesh.setColorAt(i, on ? lensCol[l.k] : off[l.k]); });
        lensMesh.instanceColor.needsUpdate = true;
      }
    },
  };
}
