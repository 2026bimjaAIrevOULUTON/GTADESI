// Draws World tiles with three.js. Pass in the game's own THREE and scene.
// Buildings are plain boxes: one draw call per tile, detail from the textures.
import { AREA, KIND, PROP, ROAD } from "./loader.js";
import { BAY, FACADE_BAYS, FACADE_FLOORS, FLOOR, GROUND, LAYER, facadeArray, groundArray, palmTexture, treeTexture } from "./textures.js";

const hash = (x, z, s = 0) => { let h = Math.imul(Math.round(x * 10) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(Math.round(z * 10) + s * 7919, 0xc2b2ae35); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };

class Mesh {                                        // growing vertex buffers
  constructor() { this.p = []; this.n = []; this.u = []; this.a = []; this.b = []; this.i = []; this.count = 0; }
  v(x, y, z, nx, ny, nz, u, v, a, b) { this.p.push(x, y, z); this.n.push(nx * 127, ny * 127, nz * 127, 0); this.u.push(u, v); this.a.push(a[0], a[1], a[2], a[3]); this.b.push(b[0], b[1], b[2], b[3]); return this.count++; }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  build(THREE) {
    if (!this.count) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(this.n), 4, true));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(this.u), 2));
    g.setAttribute("aTint", new THREE.BufferAttribute(new Uint8Array(this.a), 4, true));
    g.setAttribute("aInfo", new THREE.BufferAttribute(new Uint8Array(this.b), 4));
    g.setIndex(this.count > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1));
    g.computeBoundingSphere();
    return g;
  }
}

const PASTEL = [[255, 250, 240], [246, 232, 208], [240, 214, 190], [226, 232, 222], [232, 222, 236], [250, 226, 170], [214, 226, 232], [236, 200, 178]];

const PINK = [226, 158, 164], GREY = [206, 204, 198];     // the pink wash belongs to the Sector 76 station only

export class WorldView {
  /** near: distance within which trees, lamps and every small building are drawn. */
  constructor(THREE, world, scene, { near = 520, shadows = true } = {}) {
    Object.assign(this, { THREE, world, scene, near, shadows });
    this.group = new THREE.Group(); this.group.name = "ncr-world"; scene.add(this.group);
    this.uniforms = { uNight: { value: 0 }, uFacade: { value: facadeArray(THREE) }, uGround: { value: groundArray(THREE) } };
    this.mats = this._materials();
    this.shapes = this._shapes();
    this.shown = new Map();
    world.onTile((t) => this.shown.set(t.key, { tile: t, lod: -1, group: null }));
    world.onUnload((t) => { const s = this.shown.get(t.key); if (s) { this._clear(s); this.shown.delete(t.key); } });
  }

  /** 0 = day, 1 = night: lights windows, shops and street lamps. */
  setNight(v) { this.uniforms.uNight.value = v; this.mats.lampHead.color.setRGB(0.55 + v * 2, 0.53 + v * 1.45, 0.48 + v * 0.7); }

  /** Call every frame. Builds at most one tile mesh, nearest first. Returns how many are waiting. */
  update(x, z) {
    let best = null, bd = Infinity, waiting = 0;
    for (const s of this.shown.values()) {
      const t = s.tile, d = Math.hypot(Math.max(t.x - x, 0, x - t.x - t.size), Math.max(t.z - z, 0, z - t.z - t.size));
      const lod = d < (s.lod === 1 ? this.near + 80 : this.near) ? 1 : 0;       // slack stops flicker at the boundary
      if (lod === s.lod) continue;
      waiting++;
      if (d < bd) { bd = d; best = s; s.want = lod; }
    }
    if (best) { const old = { group: best.group }; best.group = this._tile(best.tile, best.want === 1); best.lod = best.want; this.group.add(best.group); this._clear(old); waiting--; }
    return waiting;
  }

  dispose() { for (const s of this.shown.values()) this._clear(s); this.group.removeFromParent(); for (const m of [...Object.values(this.mats), ...Object.values(this.solid || {})]) m.dispose(); this.uniforms.uFacade.value.dispose(); this.uniforms.uGround.value.dispose(); }

  _clear(s) { if (!s.group) return; s.group.removeFromParent(); s.group.traverse((o) => { if (o.userData.own) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); o.userData.dispose?.(); }); s.group = null; }

  _materials() {
    const T = this.THREE, U = this.uniforms;
    const patch = (m, id, head, body, extra = "") => {
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, U);
        s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>
          attribute vec4 aTint; attribute vec4 aInfo; varying vec4 vTint; varying vec4 vInfo; varying vec2 vMap;`)
          .replace("#include <begin_vertex>", "#include <begin_vertex>\n vTint = aTint; vInfo = aInfo; vMap = uv;");
        s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
          precision highp sampler2DArray; uniform sampler2DArray uFacade, uGround; uniform float uNight;
          varying vec4 vTint; varying vec4 vInfo; varying vec2 vMap; float gGlass = 0.; vec3 gLight = vec3(0.);
          float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
          float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1., 0.)), f.x), mix(h21(i + vec2(0., 1.)), h21(i + 1.), f.x), f.y); }
          ${head}`)
          .replace("#include <map_fragment>", body)
          .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(roughness, 0.16, gGlass);")
          .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += gLight;");
      };
      m.customProgramCacheKey = () => `ncr-${id}`;
      return m;
    };
    const std = (o = {}) => new T.MeshStandardMaterial({ roughness: 0.92, metalness: 0, ...o });
    const buildings = patch(std(), "building", "", `
      float layer = floor(vInfo.x + .5), shop = floor(vInfo.y + .5), seed = floor(vInfo.z + .5);
      vec2 cell = vMap; bool isRoof = vInfo.w > .5;
      vec2 st = isRoof ? cell : vec2(cell.x + mod(seed, 4.), cell.y);
      vec2 dx = dFdx(cell) / 4., dy = dFdy(cell) / 4.;
      vec2 q = st / 4.;
      if (!isRoof && shop > .5 && cell.y < 1.) { layer = shop; q = vec2(q.x, (floor(mod(seed, 4.)) + clamp(cell.y, .01, .99)) / 4.); }
      // Rows are drawn top-down on the canvas, so flip v.
      vec4 tx = textureGrad(uFacade, vec3(q.x, 1. - q.y, layer), vec2(dx.x, -dx.y), vec2(dy.x, -dy.y));
      float glass = isRoof ? 0. : tx.a;
      diffuseColor.rgb = tx.rgb * mix(vTint.rgb, vec3(1.), max(glass, shop > .5 && cell.y < 1. ? .8 : 0.));
      if (!isRoof) {
        diffuseColor.rgb *= mix(.62, 1., smoothstep(0., .9, cell.y));              // dirt and shade at the foot
        float r = h21(floor(vec2(st.x + .02, cell.y)) + seed * 3.1);
        bool isShop = shop > .5 && cell.y < 1.;
        float lit = isShop ? 1. : step(.52, r);
        vec3 warm = mix(vec3(1., .72, .38), vec3(.82, .92, 1.), step(.86, r));
        gLight = uNight * lit * glass * warm * (isShop ? 1.5 : .85) * (.35 + tx.rgb);
        if (isShop && glass < .1) gLight += uNight * tx.rgb * .35;
        gGlass = glass;
      }`);
    const surface = (o, id) => patch(std(o), id, "", `
      float layer = floor(vInfo.x + .5);
      vec4 tx = texture(uGround, vec3(vMap / 6., layer));
      if (layer > 1.5 && layer < 2.5) {                       // open land: dry grass in patches
        float g = vnoise(vMap / 38.) * .6 + vnoise(vMap / 11.) * .3 + vnoise(vMap / 2.7) * .1;
        tx.rgb = mix(tx.rgb, texture(uGround, vec3(vMap / 5., 3.)).rgb * vec3(1.25, 1.12, .85), smoothstep(.4, .62, g) * .7);
      }
      vec3 far = texture(uGround, vec3(vMap / 47., layer)).rgb;
      diffuseColor.rgb = tx.rgb * vTint.rgb * mix(.8, 1.2, far.g * 1.6);
      if (layer > 4.5 && layer < 5.5) gGlass = .92;
      gLight = vTint.rgb * vTint.rgb * uNight * vInfo.y * 1.3;`);              // lamps, screens and party lights
    // Lane paint is computed from distance across the road, so it stays sharp at any distance.
    const road = patch(std({ polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12 }), "road", "", `
      float cls = floor(vInfo.x + .5), hw = vTint.a * 255. / 20., a = abs(vMap.x), aa = fwidth(vMap.x) + .001;
      vec3 c = texture(uGround, vec3(vMap / 6., cls > 20.5 ? 7. : (cls > 8.5 && cls < 9.5) || (cls > 10.5 && cls < 11.5) ? 1. : cls > 9.5 && cls < 10.5 ? 2. : 0.)).rgb;
      c *= mix(.82, 1.12, texture(uGround, vec3(vMap.yx / 31., 6.)).g * 1.3);
      vec3 paint = vec3(.86, .85, .8); float worn = .55 + .45 * h21(floor(vMap * 3.));
      if (cls < 5.5) {
        float edge = smoothstep(.09 + aa, .09, abs(a - (hw - .35)));
        c = mix(c, cls < 2.5 ? vec3(.86, .66, .2) : paint, edge * worn);
        if (cls < 2.5) {
          c = mix(c, paint, smoothstep(.08 + aa, .08, abs(a - hw * .5)) * step(fract(vMap.y / 9.), .36) * worn);
          c = mix(c, paint, smoothstep(.07 + aa, .07, abs(a - .16)) * worn);
        } else c = mix(c, paint, smoothstep(.08 + aa, .08, a) * step(fract(vMap.y / 7.), .45) * worn);
      } else if (cls < 8.5) c = mix(c, vec3(.55, .49, .4), smoothstep(hw - .7, hw, a) * .75);
      if (cls < 4.5) {                                          // black and white kerb blocks
        float k = smoothstep(hw - .24 - aa, hw - .24, a); c = mix(c, mix(vec3(.05), vec3(.8), step(.5, fract(vMap.y / 2.))), k * .85);
      }
      if (vInfo.y > .5) {                                       // inside the society: pale concrete, green and yellow kerbs
        c = texture(uGround, vec3(vMap / 6., 6.)).rgb * vec3(1.12, 1.04, .92); c *= mix(1., .72, smoothstep(.03 + aa, .03, abs(fract(vMap.y / 5.) - .5) * 5.));
        c = mix(c, mix(vec3(.1, .33, .13), vec3(.82, .6, .06), step(.5, fract(vMap.y / 1.6))), smoothstep(hw - .2 - aa, hw - .2, a));
      }
      if (cls > 20.5) { float rail = smoothstep(.06 + aa, .05, abs(a - .84)); c = mix(c, vec3(.36, .3, .27), step(a, 1.35) * step(fract(vMap.y / .65), .38)); c = mix(c, vec3(.72), rail); }
      diffuseColor.rgb = c;`);
    const tree = new T.MeshStandardMaterial({ map: treeTexture(T), alphaTest: 0.45, roughness: 1 });
    const palm = new T.MeshStandardMaterial({ map: palmTexture(T), alphaTest: 0.4, roughness: 1 });
    return { palm, buildings, ground: surface({}, "ground"), area: surface({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }, "area"),
      foot: surface({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }, "foot"), road, structure: surface({}, "structure"), tree,
      pole: new T.MeshStandardMaterial({ color: 0x5c6166, roughness: 0.6, metalness: 0.5 }), lampHead: new T.MeshBasicMaterial({ color: 0x8c8780 }) };
  }

  _shapes() {
    const T = this.THREE;
    const card = new Mesh();                              // two crossed cards, both faces, normals up for soft light
    for (const [x, z] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const k = [255, 255, 255, 255], o = [0, 0, 0, 0]; card.quad(card.v(-x / 2, 0, -z / 2, 0, 1, 0, 0, 0, k, o), card.v(x / 2, 0, z / 2, 0, 1, 0, 1, 0, k, o), card.v(x / 2, 1, z / 2, 0, 1, 0, 1, 1, k, o), card.v(-x / 2, 1, -z / 2, 0, 1, 0, 0, 1, k, o)); }
    const pole = new T.CylinderGeometry(0.06, 0.1, 7.5, 5, 1, true).translate(0, 3.75, 0);
    return { tree: card.build(T), pole, head: new T.BoxGeometry(0.28, 0.12, 1.5).translate(0, 7.5, 0.7) };
  }

  _tile(t, full) {
    const T = this.THREE, g = new T.Group(), M = this.mats;
    const add = (m, mat, cast, receive, order = 0) => { const geo = m.build(T); if (!geo) return; const o = new T.Mesh(geo, mat); o.userData.own = true; o.castShadow = cast && this.shadows; o.receiveShadow = receive && this.shadows; o.renderOrder = order; o.position.set(t.x, 0, t.z); o.matrixAutoUpdate = false; o.updateMatrix(); g.add(o); };
    add(this._ground(t), M.ground, false, true);
    add(this._areas(t), M.area, false, true, 1);
    const { foot, road } = this._roads(t);
    if (full) add(foot, M.foot, false, true, 2);
    add(road, M.road, false, true, 3);
    add(this._buildings(t, full), M.buildings, true, true);
    add(this._metro(t), M.structure, true, true);
    if (full) add(this._features(t), M.structure, true, true);
    if (full) this._signs(t, g);
    if (full) { this._props(t, g); this._gates(t, g); this._stations(t, g); }
    return g;
  }

  _ground(t) {
    const m = new Mesh(), S = this.world.index.terrain.step, n = t.size / S, I = [GROUND.SOIL, 0, 0, 0], c = [235, 228, 215, 255];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const q = (a, b) => m.v(a * S, this.world.groundAt(t.x + a * S, t.z + b * S), b * S, 0, 1, 0, a * S, b * S, c, I);
      const a = q(i, j), b = q(i, j + 1), d = q(i + 1, j), e = q(i + 1, j + 1);
      m.i.push(a, b, d, d, b, e);                       // same diagonal as World.groundAt
    }
    return m;
  }

  _areas(t) {
    const m = new Mesh(), L = { [AREA.PARK]: [GROUND.GRASS, [225, 240, 205]], [AREA.GRASS]: [GROUND.GRASS, [240, 235, 200]], [AREA.WOOD]: [GROUND.GRASS, [170, 185, 150]], [AREA.FARM]: [GROUND.FARM, [240, 240, 225]], [AREA.WATER]: [GROUND.WATER, [235, 245, 240]], [AREA.PAVED]: [GROUND.CONCRETE, [215, 210, 200]], [AREA.SAND]: [GROUND.SOIL, [255, 240, 215]], [AREA.PITCH]: [GROUND.SOIL, [235, 200, 160]], [AREA.GARDEN]: [GROUND.GRASS, [225, 235, 205]], [AREA.COURT]: [GROUND.CONCRETE, [70, 118, 185]] };
    const rank = [2, 1, 2, 1, 4, 3, 3, 3, 1, 4];
    for (const a of [...t.areas].sort((p, q) => rank[p.kind] - rank[q.kind])) {
      const [layer, c] = L[a.kind], y = 0.015 + rank[a.kind] * 0.006;
      for (let i = 0; i < a.tris.length; i += 6) {
        const id = [0, 2, 4].map((k) => { const x = a.tris[i + k], z = a.tris[i + k + 1]; return m.v(x - t.x, this.world.groundAt(x, z) + y, z - t.z, 0, 1, 0, x - t.x, z - t.z, [...c, 255], [layer, 0, 0, 0]); });
        const [A, B, C] = id, P = m.p, w = (P[3 * B] - P[3 * A]) * (P[3 * C + 2] - P[3 * A + 2]) - (P[3 * C] - P[3 * A]) * (P[3 * B + 2] - P[3 * A + 2]);
        if (w < 0) m.i.push(A, B, C); else m.i.push(A, C, B);
      }
    }
    return m;
  }

  /** Centre line with extra points wherever the ground bends. */
  _drape(pts) {
    const S = this.world.index.terrain.step, out = [];
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const x = pts[i], z = pts[i + 1], dx = pts[i + 2] - x, dz = pts[i + 3] - z, cut = [0];
      for (const [a, d] of [[x, dx], [z, dz], [x + z, dx + dz]]) if (Math.abs(d) > 0.5) for (let k = Math.ceil(Math.min(a, a + d) / S); k * S < Math.max(a, a + d); k++) { const f = (k * S - a) / d; if (f > 0.01 && f < 0.99) cut.push(f); }
      cut.sort((a, b) => a - b);
      for (const f of cut) out.push([x + dx * f, z + dz * f]);
    }
    out.push([pts[pts.length - 2], pts[pts.length - 1]]);
    return out;
  }

  _ribbon(m, t, L, half, lift, tint, info, height = null) {
    const n = L.length; let along = 0, prev = null;
    for (let i = 0; i < n; i++) {
      const a = L[Math.max(0, i - 1)], b = L[Math.min(n - 1, i + 1)], p = L[i];
      let d1x = p[0] - a[0], d1z = p[1] - a[1], d2x = b[0] - p[0], d2z = b[1] - p[1];
      const l1 = Math.hypot(d1x, d1z), l2 = Math.hypot(d2x, d2z);
      if (l1 > 1e-6) { d1x /= l1; d1z /= l1; } if (l2 > 1e-6) { d2x /= l2; d2z /= l2; }
      let x = d1x + d2x, z = d1z + d2z; const l = Math.hypot(x, z);
      if (l < 1e-6) { x = d1x; z = d1z; } else { x /= l; z /= l; }
      const mit = l1 > 1e-6 && l2 > 1e-6 ? Math.min(1.8, 1 / Math.max(0.35, x * d1x + z * d1z)) : 1;
      along += l1;
      const ox = z * half * mit, oz = -x * half * mit, y = height ?? this.world.groundAt(p[0], p[1]) + lift;
      const A = m.v(p[0] + ox - t.x, y, p[1] + oz - t.z, 0, 1, 0, -half, along, tint, info), B = m.v(p[0] - ox - t.x, y, p[1] - oz - t.z, 0, 1, 0, half, along, tint, info);
      if (prev) m.quad(prev[0], prev[1], B, A);
      prev = [A, B];
    }
  }

  _roads(t) {
    const foot = new Mesh(), road = new Mesh();
    const list = t.roads.filter((r) => r.cls !== ROAD.METRO).sort((a, b) => (a.cls === ROAD.RAILWAY) - (b.cls === ROAD.RAILWAY) || b.cls - a.cls);
    for (const r of list) {
      const L = this._drape(r.pts), hw = r.width / 2;
      if (r.cls <= 6 && !r.link) this._ribbon(foot, t, L, hw + (r.cls <= 4 ? 2 : 0.7), 0.045, [235, 230, 222, 255], [r.cls <= 4 ? GROUND.PAVER : GROUND.CONCRETE, 0, 0, 0]);
      this._ribbon(road, t, L, hw, 0.06 + (10 - Math.min(10, r.cls)) * 0.003, [255, 255, 255, Math.round(hw * 20)], [r.cls, r.cls >= 5 && r.cls < 9 && this._inSociety(r.pts[0], r.pts[1]) && this._inSociety(r.pts[r.pts.length - 2], r.pts[r.pts.length - 1]) ? 1 : 0, 0, 0]);
    }
    const c = [255, 255, 255, 255];                                 // plain surface over the crossing
    for (const j of t.junctions) {
      const I = [8, this._inSociety(j.x, j.z) ? 1 : 0, 0, 0];
      const y = this.world.groundAt(j.x, j.z) + 0.096, o = road.v(j.x - t.x, y, j.z - t.z, 0, 1, 0, 0, 0, c, I);
      let p = -1, first = -1;
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2, x = Math.cos(a) * j.r, z = Math.sin(a) * j.r, v = road.v(j.x + x - t.x, y, j.z + z - t.z, 0, 1, 0, x, z, c, I); if (p >= 0) road.i.push(o, v, p); else first = v; p = v; }
      road.i.push(o, first, p);
    }
    return { foot, road };
  }

  _buildings(t, full) {
    const T = this.THREE, m = new Mesh();
    for (const b of t.buildings) {
      if (!full && b.h < 13 && b.area < 110) continue;
      const r = hash(b.x, b.z), r2 = hash(b.x, b.z, 1), seed = Math.floor(r * 255);
      let layer, tint = PASTEL[Math.floor(r2 * PASTEL.length)];
      switch (b.kind) {
        case KIND.TOWER: layer = hash(t.x + Math.floor((b.x - t.x) / 170), t.z + Math.floor((b.z - t.z) / 170)) > 0.5 ? LAYER.TOWER_A : LAYER.TOWER_B; break;      // same look within a society
        case KIND.SOCIETY: layer = LAYER.SOCIETY; tint = [255, 255, 255]; break;
        case KIND.MALL: layer = LAYER.MALL; tint = [255, 252, 246]; break;
        case KIND.ARCADE: layer = LAYER.ARCADE; tint = [255, 255, 255]; break;
        case KIND.LUXE: layer = LAYER.LUXE; tint = [255, 255, 255]; break;
        case KIND.OFFICE: layer = b.h > 18 || r > 0.6 ? LAYER.GLASS : LAYER.OFFICE; tint = [235, 240, 244]; break;
        case KIND.RETAIL: layer = b.h > 18 ? LAYER.LUXE : r > 0.5 ? LAYER.OFFICE : LAYER.PLOT; break;
        case KIND.SHED: layer = LAYER.SHED; tint = r > 0.7 ? [190, 215, 235] : [245, 243, 238]; break;
        case KIND.CIVIC: layer = LAYER.CIVIC; tint = [255, 250, 240]; break;
        case KIND.TEMPLE: layer = LAYER.TEMPLE; tint = [255, 255, 255]; break;
        case KIND.DENSE: layer = r > 0.72 ? LAYER.BRICK : LAYER.DENSE; break;
        case KIND.WALL: layer = LAYER.WALL; tint = [235, 226, 208]; break;
        default: layer = r > 0.9 ? LAYER.BRICK : r > 0.72 ? LAYER.DENSE : LAYER.PLOT;
      }
      const shop = b.shop ? (r2 > 0.5 ? LAYER.SHOPS_A : LAYER.SHOPS_B) : 0, c = [...tint, 255];
      const P = b.pts, n = P.length, floors = b.kind === KIND.WALL ? b.h / 4 : Math.max(1, Math.round(b.h / FLOOR)), y0 = b.y - 0.3, y1 = b.y + b.h, parapet = b.kind === KIND.SHED || b.kind === KIND.WALL ? 0 : 0.28;
      for (let i = 0, o = n - 2; i < n; o = i, i += 2) {
        const x0 = P[o] - t.x, z0 = P[o + 1] - t.z, x1 = P[i] - t.x, z1 = P[i + 1] - t.z, dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz);
        if (l < 0.05) continue;
        const nx = dz / l, nz = -dx / l, bays = Math.max(l < 2 ? 0.4 : 1, Math.round(l / BAY)), I = [layer, shop, seed, 0];
        const A = m.v(x0, y0, z0, nx, 0, nz, bays, 0, c, I), B = m.v(x1, y0, z1, nx, 0, nz, 0, 0, c, I), C = m.v(x1, y1, z1, nx, 0, nz, 0, floors + parapet, c, I), D = m.v(x0, y1, z0, nx, 0, nz, bays, floors + parapet, c, I);
        m.quad(A, D, C, B);
      }
      const I = [b.kind === KIND.SHED ? LAYER.SHED : b.kind === KIND.WALL ? LAYER.ROOF : r > 0.35 ? LAYER.ROOF_TANKS : LAYER.ROOF, 0, seed, 1], R = [], w = [225, 220, 212, 255];
      // Roof texture follows the building, not the compass.
      const ex = P[2] - P[0], ez = P[3] - P[1], el = Math.hypot(ex, ez) || 1, ux = ex / el, uz = ez / el;
      for (let i = 0; i < n; i += 2) { const x = P[i] - P[0], z = P[i + 1] - P[1]; R.push(m.v(P[i] - t.x, y1, P[i + 1] - t.z, 0, 1, 0, (x * ux + z * uz) / BAY + (seed % 4), (x * uz - z * ux) / BAY, w, I)); }
      if (b.box) m.quad(R[0], R[3], R[2], R[1]);
      else {
        const ring = []; for (let i = 0; i < n; i += 2) ring.push(new T.Vector2(P[i], P[i + 1]));
        for (const [i, j, k] of T.ShapeUtils.triangulateShape(ring, [])) { const q = (ring[j].x - ring[i].x) * (ring[k].y - ring[i].y) - (ring[k].x - ring[i].x) * (ring[j].y - ring[i].y); if (q < 0) m.i.push(R[i], R[j], R[k]); else m.i.push(R[i], R[k], R[j]); }
      }
    }
    return m;
  }

  _inSociety(x, z) {
    const P = this.world.index.sector76?.outline || [];
    let c = false;
    for (let i = 0, o = P.length - 1; i < P.length; o = i++) if ((P[i][1] > z) !== (P[o][1] > z) && x < ((P[o][0] - P[i][0]) * (z - P[i][1])) / (P[o][1] - P[i][1]) + P[i][0]) c = !c;
    return c;
  }

  /** An upright box (or anything convex): ring of [x,z], from y0 to y1. */
  _prism(m, t, ring, y0, y1, color, layer = GROUND.CONCRETE, soffit = -1) {
    const T = this.THREE, n = ring.length, c = [...color.slice(0, 3), 255], I = [layer, color[3] || 0, 0, 0], X = (p) => p[0] - t.x, Z = (p) => p[1] - t.z;
    let area = 0; for (let i = 0, o = n - 1; i < n; o = i++) area += ring[o][0] * ring[i][1] - ring[i][0] * ring[o][1];
    if (area < 0) ring = [...ring].reverse();
    for (let i = 0, o = n - 1; i < n; o = i++) {
      const p = ring[o], q = ring[i], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = (q[1] - p[1]) / l, nz = -(q[0] - p[0]) / l;
      m.quad(m.v(X(p), y0, Z(p), nx, 0, nz, l, y0, c, I), m.v(X(p), y1, Z(p), nx, 0, nz, l, y1, c, I), m.v(X(q), y1, Z(q), nx, 0, nz, 0, y1, c, I), m.v(X(q), y0, Z(q), nx, 0, nz, 0, y0, c, I));
    }
    const top = ring.map((p) => m.v(X(p), y1, Z(p), 0, 1, 0, X(p), Z(p), c, I)), low = ring.map((p) => m.v(X(p), y0, Z(p), 0, soffit, 0, X(p), Z(p), c, I));
    for (const [i, j, k] of T.ShapeUtils.triangulateShape(ring.map((p) => new T.Vector2(p[0], p[1])), [])) {
      const w = (ring[j][0] - ring[i][0]) * (ring[k][1] - ring[i][1]) - (ring[k][0] - ring[i][0]) * (ring[j][1] - ring[i][1]);
      const [a, b] = w < 0 ? [j, k] : [k, j]; m.i.push(top[i], top[a], top[b], low[i], low[b], low[a]);
    }
  }

  /** Four-sided pitched roof. */
  _hip(m, t, x, z, w, d, y, h, color) {
    const c = [...color, 255], I = [GROUND.PAVER, 0, 0, 0], r = Math.max(0, Math.abs(w - d) / 2), K = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], R = w > d ? [[-r, 0], [r, 0]] : [[0, -r], [0, r]];
    const near = (p) => ((p[0] * R[1][0] + p[1] * R[1][1]) > 0 ? R[1] : R[0]);
    for (let i = 0; i < 4; i++) {
      const a = K[i], b = K[(i + 1) % 4], ra = near(a), rb = near(b), L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L, s = 0.6, v = (p, Y, u, q) => m.v(x + p[0] - t.x, Y, z + p[1] - t.z, nx * s, 0.8, nz * s, u, q, c, I);
      m.quad(v(a, y, 0, 0), v(ra, y + h, L / 2, 3), v(rb, y + h, L / 2, 3), v(b, y, L, 0));
    }
  }

  /** The clubhouse, pool, courts, play area, pavilions, roof caps and market canopies of Sector 76. */
  _features(t) {
    const m = new Mesh(), RED = [176, 74, 58], WHITE = [250, 247, 240];
    const index = this.world.index;
    for (const f of [...(index.sector76?.features || []), ...(index.features || [])]) {
      const { x, z, w, d } = f;
      if (x < t.x || x >= t.x + t.size || z < t.z || z >= t.z + t.size) continue;
      const g = this.world.groundAt(x, z), box = (X, Z, W, D, a, b, c, L) => this._prism(m, t, [[x + X - W / 2, z + Z - D / 2], [x + X + W / 2, z + Z - D / 2], [x + X + W / 2, z + Z + D / 2], [x + X - W / 2, z + Z + D / 2]], g + a, g + b, c, L);
      const posts = (W, D, h, c, step) => { for (let i = -W / 2; i <= W / 2 + 0.01; i += step) for (const s of [-1, 1]) box(i, (s * D) / 2, 0.1, 0.1, 0, h, c); for (let i = -D / 2 + step; i < D / 2 - 0.1; i += step) for (const s of [-1, 1]) box((s * W) / 2, i, 0.1, 0.1, 0, h, c); };
      const rail = (W, D, h, c) => { for (const s of [-1, 1]) { box(0, (s * D) / 2, W, 0.06, h - 0.07, h, c); box((s * W) / 2, 0, 0.06, D, h - 0.07, h, c); } };
      const line = (X, Z, W, D) => {                          // paint on the ground, in short pieces that follow it
        const n = Math.ceil(Math.max(W, D) / 4), along = W > D;
        for (let i = 0; i < n; i++) {
          const x0 = x + X - W / 2 + (along ? (W * i) / n : 0), z0 = z + Z - D / 2 + (along ? 0 : (D * i) / n), x1 = x0 + (along ? W / n : W), z1 = z0 + (along ? D : D / n);
          const v = (a, b) => m.v(a - t.x, this.world.groundAt(a, b) + 0.1, b - t.z, 0, 1, 0, a - t.x, b - t.z, [...WHITE, 255], [GROUND.CONCRETE, 0, 0, 0]);
          m.quad(v(x0, z0), v(x0, z1), v(x1, z1), v(x1, z0));
        }
      };
      // A square bar between two points given from the feature centre: x, height, z.
      const bar = (a, b, r, c) => this._bar(m, [x + a[0] - t.x, g + a[1], z + a[2] - t.z], [x + b[0] - t.x, g + b[1], z + b[2] - t.z], r, c);
      this._landmark(f, { m, t, x, z, w, d, g, box, bar, posts, rail });
      if (f.kind === "canopies") for (let k = 1; k <= f.floors; k++) this._prism(m, t, f.outline, g + k * 3.2 - 0.25, g + k * 3.2 + 0.1, WHITE, GROUND.CONCRETE, 1);   // underside lit like the sky side, or white slabs read brown
      if (f.kind === "cap") { box(0, 0, w - 1.5, d - 1.5, f.y, f.y + 2.8, [214, 200, 180]); this._hip(m, t, x, z, w, d, g + f.y + 2.8, 2.6, RED); }
      if (f.kind === "clubhouse") this._hip(m, t, x, z, w, d, g + 7, 4, RED);
      if (f.kind === "pavilion") { for (const a of [-1, 1]) for (const b of [-1, 1]) box((a * w) / 2.4, (b * d) / 2.4, 0.25, 0.25, 0, 2.8, WHITE); box(0, 0, w, d, 0, 0.2, [205, 195, 180], GROUND.PAVER); this._hip(m, t, x, z, w + 1.2, d + 1.2, g + 2.8, 1.7, RED); }
      if (f.kind === "pool") { box(0, 0, w + 6, d + 6, 0, 0.12, [225, 210, 185], GROUND.PAVER); box(0, 0, w + 0.6, d + 0.6, 0.12, 0.2, WHITE); box(0, 0, w, d, 0.12, 0.23, [66, 196, 208]); posts(w + 6, d + 6, 1.2, [90, 95, 98], 2); rail(w + 6, d + 6, 1.2, [90, 95, 98]); }
      if (f.kind === "court") {
        const W = w - 3, D = d - 3;
        for (const s of [-1, 1]) { line((s * W) / 2, 0, 0.14, D); line(0, (s * D) / 2, W, 0.14); line(0, s * (D / 2 - 5.5), 4.8, 0.14); for (const q of [-1, 1]) line(q * 2.4, s * (D / 2 - 2.75), 0.14, 5.5); box(0, s * (d / 2 - 0.5), 0.16, 0.16, 0, 3.4, [70, 75, 80]); box(0, s * (d / 2 - 0.9), 1.8, 0.08, 2.7, 3.8, WHITE); }
        line(0, 0, W, 0.14); posts(w, d, 3, [70, 88, 78], 3); rail(w, d, 3, [70, 88, 78]); rail(w, d, 1.5, [70, 88, 78]);
      }
      if (f.kind === "play") {
        posts(w, d, 1, [214, 170, 40], 2); rail(w, d, 1, [60, 120, 170]);
        for (const s of [-1, 1]) { box(-5 + s * 2, -2, 0.12, 0.12, 0, 2.4, [200, 60, 50]); box(-5 + s * 0.9, -2, 0.5, 0.25, 0.5, 0.56, [40, 90, 160]); for (const q of [-0.2, 0.2]) box(-5 + s * 0.9 + q, -2, 0.03, 0.03, 0.56, 2.35, [70, 70, 70]); }
        box(-5, -2, 4.1, 0.12, 2.35, 2.47, [200, 60, 50]);
        box(4, 1, 1.4, 1.4, 1.5, 1.6, [230, 180, 50]); for (const a of [-1, 1]) for (const b of [-1, 1]) box(4 + a * 0.65, 1 + b * 0.65, 0.1, 0.1, 0, 2.6, [40, 120, 90]);
        for (let i = 0; i < 6; i++) box(5 + i * 0.45, 1, 0.47, 0.7, 1.3 - i * 0.25, 1.4 - i * 0.25, [215, 70, 60]); for (let i = 0; i < 4; i++) box(3.1 - i * 0.3, 1, 0.3, 0.9, 1.2 - i * 0.35, 1.28 - i * 0.35, [90, 95, 98]);
      }
    }
    return m;
  }

  _bar(m, a, b, r, color) {
    const T = this.THREE, A = new T.Vector3(...a), D = new T.Vector3(...b).sub(A), L = D.length() || 1, k = [...color.slice(0, 3), 255], I = [GROUND.CONCRETE, color[3] || 0, 0, 0];
    D.divideScalar(L);
    const u = new T.Vector3(0, 1, 0).cross(D); if (u.lengthSq() < 1e-4) u.set(1, 0, 0); u.normalize();
    const w = D.clone().cross(u);
    for (const [p, q] of [[u, w], [w, u.clone().negate()], [u.clone().negate(), w.clone().negate()], [w.clone().negate(), u]]) {
      const v = (s, e, uu, vv) => { const o = A.clone().addScaledVector(D, e * L).addScaledVector(p, r).addScaledVector(q, s * r); return m.v(o.x, o.y, o.z, p.x, p.y, p.z, uu, vv, k, I); };
      m.quad(v(-1, 0, 0, 0), v(1, 0, r * 2, 0), v(1, 1, r * 2, L), v(-1, 1, 0, L));
    }
  }

  /** Decoration for the well-known places outside Sector 76. */
  _landmark(f, { m, t, x, z, w, d, g, box, bar }) {
    const ring = (r, n, X = 0, Z = 0) => Array.from({ length: n }, (_, k) => [x + X + Math.cos((k / n) * Math.PI * 2) * r, z + Z + Math.sin((k / n) * Math.PI * 2) * r]);
    const STEEL = [225, 228, 230], CARS = [[214, 60, 50], [240, 180, 40], [40, 130, 190], [60, 150, 90]];
    // Stacked discs make every round roof here: list of [radius, height].
    const turned = (steps, c, X = 0, Z = 0, n = 16) => {
      const k = [...c, 255], I = [GROUND.CONCRETE, 0, 0, 0];
      for (let i = 0; i + 1 < steps.length; i++) {
        const [r0, y0] = steps[i], [r1, y1] = steps[i + 1], l = Math.hypot(y1 - y0, r0 - r1) || 1, ny = (r0 - r1) / l, nr = (y1 - y0) / l;
        for (let j = 0; j < n; j++) {
          const v = (r, y, q) => { const a = (q / n) * Math.PI * 2; return m.v(x + X + Math.cos(a) * r - t.x, g + y, z + Z + Math.sin(a) * r - t.z, Math.cos(a) * nr, ny, Math.sin(a) * nr, (q * 6) / n, y, k, I); };
          m.quad(v(r0, y0, j), v(r1, y1, j), v(r1, y1, j + 1), v(r0, y0, j + 1));
        }
      }
    };
    const dome = (r, y, c, X, Z) => turned([...Array.from({ length: 7 }, (_, i) => [r * Math.cos((i / 6) * 1.45), y + r * 0.85 * Math.sin((i / 6) * 1.45)]), [r * 0.05, y + r * 1.15]], c, X, Z, r > 5 ? 24 : 10);
    if (f.kind === "xmas") {
      this._prism(m, t, ring(2.6, 12), g, g + 0.7, [170, 40, 40]); box(0, 0, 0.6, 0.6, 0.7, 2, [110, 80, 55]);
      for (let i = 0; i < 6; i++) turned([[3.4 - i * 0.52, 1.8 + i * 1.65], [0.5, 4.3 + i * 1.65]], i % 2 ? [44, 112, 60] : [36, 96, 52]);
      for (let i = 0; i < 60; i++) { const q = i / 60, a = i * 2.4, r = 3.3 * (1 - q) + 0.15; box(Math.cos(a) * r, Math.sin(a) * r, 0.24, 0.24, 1.9 + q * 9.6, 2.14 + q * 9.6, [...CARS[i % 4], 1]); }
      box(0, 0, 0.7, 0.7, 12.2, 12.9, [250, 210, 70, 1]);
    }
    if (f.kind === "stage") {
      box(0, 0, w, d, 0, 1, [60, 56, 66]); for (const s of [-1, 1]) for (const q of [-1, 1]) box((s * w) / 2, (q * d) / 2, 0.35, 0.35, 0, 6.5, STEEL);
      for (const q of [-1, 1]) { bar([-w / 2, 6.4, (q * d) / 2], [w / 2, 6.4, (q * d) / 2], 0.18, STEEL); bar([(q * w) / 2, 6.4, -d / 2], [(q * w) / 2, 6.4, d / 2], 0.18, STEEL); box(q * (w / 2 - 1.2), -d / 2 + 1, 1.4, 1.2, 1, 4.4, [36, 36, 42]); }
      box(0, d / 2 - 0.4, w - 1, 0.2, 1.2, 6, [150, 50, 135, 1]);
      for (let i = -3; i <= 3; i++) box(i * 1.8, -d / 2, 0.4, 0.4, 5.9, 6.2, [[255, 90, 90, 1], [90, 170, 255, 1]][i & 1]);
    }
    if (f.kind === "lights") {                                  // poles with strings of warm bulbs
      for (const s of [-1, 1]) for (let i = 0; i <= 4; i++) box((i / 4 - 0.5) * w, (s * d) / 2, 0.14, 0.14, 0, 5.2, [60, 58, 60]);
      for (let i = 0; i <= 4; i++) for (let j = 0; j < 14; j++) { const at = (q) => [(i / 4 - 0.5) * w, 5.2 - 1.1 * Math.sin(q * Math.PI), (q - 0.5) * d], p = at(j / 14), q = at((j + 1) / 14); bar(p, q, 0.02, [40, 38, 40]); box(p[0], p[2], 0.16, 0.16, p[1] - 0.2, p[1], [255, 206, 120, 1]); }
      for (const s of [-1, 1]) for (let j = 0; j < 24; j++) { const at = (q) => [(q - 0.5) * w, 5.2 - 0.6 * Math.abs(Math.sin(q * Math.PI * 4)), (s * d) / 2], p = at(j / 24), q = at((j + 1) / 24); bar(p, q, 0.02, [40, 38, 40]); box(p[0], p[2], 0.16, 0.16, p[1] - 0.2, p[1], [255, 206, 120, 1]); }
    }
    if (f.kind === "wheel") {
      const r = w / 2 - 2, y = r + 4, n = 20, at = (k, s) => { const a = (k / n) * Math.PI * 2; return [Math.cos(a) * r, y + Math.sin(a) * r, s * 1.4]; };
      for (let k = 0; k < n; k++) { for (const s of [-1, 1]) { bar(at(k, s), at(k + 1, s), 0.16, [...CARS[(k >> 1) % 4], 0.8]); if (k % 2 === 0) bar([0, y, s * 1.4], at(k, s), 0.08, STEEL); } const p = at(k, 0); box(p[0], 0, 1.7, 1.7, p[1] - 2.3, p[1] - 0.3, CARS[k % 4]); }
      for (const s of [-1, 1]) for (const q of [-1, 1]) bar([q * r * 0.45, 0, s * 3], [0, y, s * 1.8], 0.4, [240, 240, 238]);
      bar([0, y, -2.4], [0, y, 2.4], 0.7, [214, 60, 50]);
    }
    if (f.kind === "coaster") {
      const n = 72, at = (k) => { const a = (k / n) * Math.PI * 2; return [Math.cos(a) * (w / 2) * (1 - 0.18 * Math.sin(a * 3)), 7 + 5.5 * Math.sin(a * 2 + 1) + 3.5 * Math.sin(a * 5), Math.sin(a) * (d / 2)]; };
      for (let k = 0; k < n; k++) { const p = at(k), q = at(k + 1), l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1, ox = (-(q[2] - p[2]) / l) * 0.6, oz = ((q[0] - p[0]) / l) * 0.6; for (const s of [-1, 1]) bar([p[0] + ox * s, p[1], p[2] + oz * s], [q[0] + ox * s, q[1], q[2] + oz * s], 0.12, [214, 60, 50]); if (k % 3 === 0) bar([p[0], 0, p[2]], [p[0], p[1], p[2]], 0.18, STEEL); }
    }
    if (f.kind === "dome") {
      const S = [246, 214, 176];
      box(0, 0, w, w, 9, 11, S); turned([[14, 11], [14, 16]], S, 0, 0, 24); dome(14, 16, S);
      for (const X of [-1, 1]) for (const Z of [-1, 1]) { turned([[4, 11], [4, 13]], S, X * 16, Z * 16, 10); dome(4, 13, S, X * 16, Z * 16); }
      for (let i = -4; i <= 4; i++) for (const s of [-1, 1]) { box(i * 9, s * 66, 1.6, 1.6, 0, 9, S); dome(1.3, 9, S, i * 9, s * 66); }
    }
    if (f.kind === "spires") for (const [X, Z, r] of [[0, 0, 7], [-15, 6, 4.5], [15, 6, 4.5]]) turned([[r, 17], [r * 0.98, 21], [r * 0.8, 21 + r * 1.2], [r * 0.5, 21 + r * 2.3], [r * 0.2, 21 + r * 3], [0.05, 21 + r * 3.4]], [240, 226, 200], X, Z, 12);
    if (f.kind === "stadium") {
      const n = 40, a = (k) => (k / n) * Math.PI * 2, k = (c) => [...c, 255], I = [GROUND.CONCRETE, 0, 0, 0], v = (r, y, j, c) => m.v(x + Math.cos(a(j)) * r * (w / 200) - t.x, g + y, z + Math.sin(a(j)) * r * (d / 200) - t.z, -Math.cos(a(j)) * 0.6, 0.8, -Math.sin(a(j)) * 0.6, j * 3, r, k(c), I);
      for (let j = 0; j < n; j++) {
        if (j % 10 === 0) continue;                             // four ways in
        for (let q = 0; q < 5; q++) m.quad(v(80 + q * 4, 1 + q * 1.7, j, CARS[(q + (j >> 2)) % 4]), v(80 + q * 4, 1 + q * 1.7, j + 1, CARS[(q + (j >> 2)) % 4]), v(84 + q * 4, 1 + (q + 1) * 1.7, j + 1, CARS[(q + (j >> 2)) % 4]), v(84 + q * 4, 1 + (q + 1) * 1.7, j, CARS[(q + (j >> 2)) % 4]));
        const p = (r, J) => [x + Math.cos(a(J)) * r * (w / 200), z + Math.sin(a(J)) * r * (d / 200)];
        this._prism(m, t, [p(100, j), p(100, j + 1), p(101, j + 1), p(101, j)], g, g + 10.5, [214, 208, 196]);
      }
      for (const s of [-1, 1]) for (const q of [-1, 1]) { const X = s * 76, Z = q * 76; bar([X, 0, Z], [X, 42, Z], 0.7, STEEL); box(X, Z, 7, 7, 42, 47, [235, 238, 240]); }
    }
    if (f.kind === "terraces") for (const y of f.levels) {
      this._prism(m, t, f.outline, g + y - 0.3, g + y, [246, 240, 228], GROUND.CONCRETE, 1);
      f.outline.forEach((p, i) => { const q = f.outline[(i + 1) % f.outline.length], A = [p[0] - x, y + 1, p[1] - z], D = [q[0] - x, y + 1, q[1] - z], n = Math.ceil(Math.hypot(D[0] - A[0], D[2] - A[2]) / 4); bar(A, D, 0.05, [60, 58, 60]); for (let k = 0; k < n; k++) { const X = A[0] + ((D[0] - A[0]) * k) / n, Z = A[2] + ((D[2] - A[2]) * k) / n; box(X, Z, 0.07, 0.07, y, y + 1, [60, 58, 60]); if (k % 2) box(X, Z, 0.9, 0.9, y, y + 0.9, [70, 112, 58]); } });
    }
    if (f.kind === "arch") {
      const ux = Math.cos(f.heading), uz = -Math.sin(f.heading), nx = Math.sin(f.heading) * 0.25, nz = Math.cos(f.heading) * 0.25, r = w / 2, P = [[-r, 0], [-r, d - r], ...Array.from({ length: 9 }, (_, k) => [-Math.cos(((k + 1) / 10) * Math.PI) * r, d - r + Math.sin(((k + 1) / 10) * Math.PI) * r]), [r, d - r], [r, 0]].map(([a, y]) => [ux * a + nx, y, uz * a + nz]);
      for (let i = 0; i + 1 < P.length; i++) bar(P[i], P[i + 1], 0.55, [250, 246, 236]);
      for (let i = 0; i + 1 < P.length; i++) bar(P[i].map((v, k) => v + [nx, 0, nz][k] * 2.4), P[i + 1].map((v, k) => v + [nx, 0, nz][k] * 2.4), 0.12, [255, 190, 110, 1]);
      for (const a of [-r / 3, r / 3]) bar([ux * a + nx, 0, uz * a + nz], [ux * a + nx, d - 1, uz * a + nz], 0.16, [250, 246, 236]);
    }
    if (f.kind === "stall") {
      box(0, 0, 2, 1, 0.35, 1, [176, 48, 40]); box(0, 0, 2.1, 1.1, 1, 1.06, STEEL); for (const s of [-1, 1]) for (const q of [-1, 1]) { box(s * 0.95, q * 0.45, 0.05, 0.05, 1, 2.2, STEEL); box(s * 0.7, q * 0.5, 0.45, 0.08, 0, 0.45, [30, 30, 32]); }
      box(0, 0, 2.5, 1.7, 2.2, 2.28, [236, 180, 60]); this._prism(m, t, ring(0.32, 10, -0.5), g + 1.06, g + 1.5, STEEL); box(0, 0, 1.6, 0.08, 2.08, 2.16, [255, 244, 220, 1]); this._prism(m, t, ring(0.3, 10, 0.3), g + 1.06, g + 1.3, STEEL);
      for (const s of [-1, 1]) box(s * 1.7, 0.4, 0.32, 0.32, 0, 0.45, [40, 90, 160]);
    }
  }

  /** Name boards of the well-known places in a tile: one canvas, one mesh. */
  _signs(t, g) {
    const T = this.THREE, W = this.world, inside = (q) => q.x >= t.x && q.x < t.x + t.size && q.z >= t.z && q.z < t.z + t.size;
    const list = (W.index.signs || []).filter(inside);
    for (const f of W.index.features || []) if (f.kind === "stall" && f.text && inside(f)) list.push({ x: f.x + Math.sin(f.heading) * 0.9, z: f.z + Math.cos(f.heading) * 0.9, y: 2.5, w: 2.4, h: 0.5, heading: f.heading, text: f.text, sub: "", style: "shop" });
    if (!list.length) return;
    const H = 128, c = document.createElement("canvas"); c.width = 1024; c.height = H * list.length;
    const p = c.getContext("2d"), pos = [], nor = [], uv = [], idx = [], NEON = ["#ff4fa0", "#41e0ff", "#ffb733", "#8dff6a", "#c58bff"], BOARD = [["#a3202c", "#fff3d6"], ["#0e4f63", "#ffffff"], ["#e3a21a", "#231709"], ["#23633b", "#ffffff"], ["#4a2368", "#ffe2f1"]];
    p.textAlign = "center"; p.textBaseline = "middle";
    list.forEach((s, i) => {
      const neon = s.style === "neon", ink = NEON[i % 5], [bg, fg] = s.style === "shop" ? BOARD[i % 5] : neon ? ["#120d18", ink] : ["#1a2430", "#fff1d0"], wide = Math.min(1024, (H * s.w) / s.h), y = i * H, sq = 1024 / wide, font = '"Khand","Nirmala UI","Noto Sans Devanagari",sans-serif';
      p.save(); p.translate(0, y); p.beginPath(); p.rect(0, 0, 1024, H); p.clip(); p.fillStyle = bg; p.fillRect(0, 0, 1024, H); p.scale(sq, 1);
      if (neon) { p.strokeStyle = ink; p.lineWidth = 4; p.strokeRect(8, 8, wide - 16, H - 16); p.shadowColor = ink; p.shadowBlur = 18; }
      p.fillStyle = fg; p.font = `700 ${s.sub ? 66 : 82}px ${font}`; p.fillText(s.text, wide / 2, s.sub ? 48 : 68, wide - 44);
      if (s.sub) { p.font = `600 34px ${font}`; p.fillStyle = "#e8b75a"; p.fillText(s.sub, wide / 2, 101, wide - 60); }
      p.restore();
      const nx = Math.sin(s.heading), nz = Math.cos(s.heading), yy = W.groundAt(s.x, s.z) + s.y, o = pos.length / 3, v1 = 1 - (i + 0.01) / list.length, v0 = 1 - (i + 0.99) / list.length;
      for (const [a, b, u, v] of [[-1, -1, 0, v0], [1, -1, 1, v0], [1, 1, 1, v1], [-1, 1, 0, v1]]) { pos.push(s.x - t.x + (nz * a * s.w) / 2 + nx * 0.06, yy + (b * s.h) / 2, s.z - t.z - (nx * a * s.w) / 2 + nz * 0.06); nor.push(nx, 0, nz); uv.push(u, v); }
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    });
    const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 8;
    const geo = new T.BufferGeometry(); geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); geo.setAttribute("normal", new T.Float32BufferAttribute(nor, 3)); geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    const mat = new T.MeshStandardMaterial({ map, roughness: 0.55, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.15 }), e = new T.Mesh(geo, mat);
    e.position.set(t.x, 0, t.z);
    e.onBeforeRender = () => { mat.emissiveIntensity = 0.15 + this.uniforms.uNight.value * 1.1; };
    e.userData.own = true; e.userData.dispose = () => { map.dispose(); mat.dispose(); }; g.add(e);
  }

  /** Elevated metro: deck, side walls and single round piers every 28 m, one between paired tracks. */
  _metro(t) {
    const m = new Mesh(), c = [225, 222, 214, 255], I = [GROUND.CONCRETE, 0, 0, 0];
    for (const r of t.roads) {
      if (r.cls !== ROAD.METRO) continue;
      const L = this._drape(r.pts), hw = 2.6;
      let left = 14;
      for (let i = 0; i + 1 < L.length; i++) {
        const [x0, z0] = L[i], [x1, z1] = L[i + 1], l = Math.hypot(x1 - x0, z1 - z0);
        if (l < 0.1) continue;
        const dx = (x1 - x0) / l, dz = (z1 - z0) / l, ya = this.world.groundAt(x0, z0) + 9.5, yb = this.world.groundAt(x1, z1) + 9.5;
        const P = [[-hw, 2.7], [-hw, 1], [-1.6, 0], [1.6, 0], [hw, 1], [hw, 2.7], [hw - 0.3, 2.7], [hw - 0.3, 1.6], [-hw + 0.3, 1.6], [-hw + 0.3, 2.7]];
        for (let k = 0; k < P.length; k++) {
          const [a, h] = P[k], [b, j] = P[(k + 1) % P.length], q = Math.hypot(b - a, j - h) || 1, no = -(j - h) / q, ny = (b - a) / q, nx = -dz * -no, nz = dx * -no;
          const v = (x, z, y, s, e, u, w) => m.v(x - dz * s - t.x, y + e, z + dx * s - t.z, -nx, -ny, -nz, u, w, c, I);
          const A = v(x0, z0, ya, a, h, 0, 0), B = v(x1, z1, yb, a, h, l, 0), C = v(x1, z1, yb, b, j, l, q), D = v(x0, z0, ya, b, j, 0, q);
          m.quad(A, B, C, D);
        }
        for (; left < l; left += 28) {
          let px = x0 + dx * left, pz = z0 + dz * left;
          const mate = this._trackBeside(t, r, px, pz);
          if (mate && mate.first) continue;                     // the other track carries this pier
          if (mate) { px = (px + mate.x) / 2; pz = (pz + mate.z) / 2; }
          const y = this.world.groundAt(px, pz), ring = (s) => Array.from({ length: 10 }, (_, k) => [px + Math.cos(k * 0.6283) * s, pz + Math.sin(k * 0.6283) * s]);
          this._prism(m, t, ring(1.05), y, y + 8.6, [205, 202, 194]);
          const half = mate ? 4.6 : 2.4;
          this._prism(m, t, [[-0.9, -half], [0.9, -half], [0.9, half], [-0.9, half]].map(([a, b]) => [px + dx * a - dz * b, pz + dz * a + dx * b]), y + 8.4, y + 9.7, [205, 202, 194]);
        }
        left -= l;
      }
    }
    return m;
  }

  /** The nearest point on another elevated track within 9 m, and whether that track comes first. */
  _trackBeside(t, r, x, z) {
    let best = 81, out = null;
    t.roads.forEach((o, n) => {
      if (o === r || o.cls !== ROAD.METRO) return;
      for (let i = 0; i + 3 < o.pts.length; i += 2) {
        const ax = o.pts[i], az = o.pts[i + 1], dx = o.pts[i + 2] - ax, dz = o.pts[i + 3] - az, q = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), X = ax + dx * q, Z = az + dz * q, d = (X - x) ** 2 + (Z - z) ** 2;
        if (d < best && d > 0.5) { best = d; out = { x: X, z: Z, first: n < t.roads.indexOf(r) }; }
      }
    });
    return out;
  }

  /** Numbered society gates: an overhead beam with the gate number, and a raised barrier arm. */
  _gates(t, g) {
    const T = this.THREE, info = this.world.index.sector76;
    for (const q of info?.gates || []) {
      if (q.x < t.x || q.x >= t.x + t.size || q.z < t.z || q.z >= t.z + t.size) continue;
      const w = Math.max(q.width, 6) + 2.6, o = new T.Group();
      const c = document.createElement("canvas"); c.width = 1024; c.height = 128;
      const x = c.getContext("2d"); x.fillStyle = "#24508c"; x.fillRect(0, 0, 1024, 128); x.fillStyle = "#e6dcc8"; x.fillRect(0, 116, 1024, 5); x.fillStyle = "#f6f0e2"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = '700 66px "Nirmala UI","Noto Sans Devanagari",sans-serif'; x.fillText(`SILICON CITY   गेट ${q.number}   GATE ${q.number}`, 512, 60, 980);
      const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 8;
      const sign = new T.MeshStandardMaterial({ map, roughness: 0.6, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12 });
      const box = (a, b, d, X, Y, Z, m) => { const e = new T.Mesh(new T.BoxGeometry(a, b, d), m); e.position.set(X, Y, Z); e.castShadow = this.shadows; e.userData.own = true; o.add(e); return e; };
      const S = (this.solid ??= { cream: new T.MeshStandardMaterial({ color: 0xe2d6bf, roughness: 0.9 }), red: new T.MeshStandardMaterial({ color: 0xa8432f, roughness: 0.8 }), iron: new T.MeshStandardMaterial({ color: 0x2b2d30, roughness: 0.5, metalness: 0.4 }) });
      box(w - 1.4, 1, 0.3, 0, 5.1, 0.35, sign); box(w - 1.4, 1, 0.3, 0, 5.1, -0.35, sign).rotation.y = Math.PI; box(w + 0.6, 0.45, 1.3, 0, 5.85, 0, S.cream); box(w, 0.35, 1.1, 0, 4.45, 0, S.cream);
      for (const s of [-1, 1]) {
        box(0.9, 5.6, 0.9, s * (w / 2 - 0.05), 2.8, 0, S.cream);
        const leaf = w / 2 - 1; for (const h of [0.3, 2.3]) box(0.07, 0.07, leaf, s * (w / 2 - 0.55), h, 0.5 + leaf / 2, S.iron); for (let i = 0; i <= 6; i++) box(0.05, 2.1, 0.05, s * (w / 2 - 0.55), 1.25, 0.5 + (leaf * i) / 6, S.iron);
      }
      box(2.2, 2.6, 2.2, w / 2 + 1.9, 1.3, 1.6, S.cream); box(1.3, 0.9, 0.06, w / 2 + 1.9, 1.7, 2.72, S.iron);
      const cone = new T.Mesh(new T.ConeGeometry(2.1, 1.1, 4), S.red); cone.rotation.y = Math.PI / 4; cone.position.set(w / 2 + 1.9, 3.15, 1.6); cone.userData.own = true; cone.castShadow = this.shadows; o.add(cone);
      const arm = box(0.09, w * 0.55, 0.09, -w / 2 + 0.9, 1 + w * 0.27, 0.8, sign); arm.rotation.z = -0.12;
      for (const mat of Object.values(S)) this._merge(o, mat);
      o.userData.gate = q.number; o.userData.dispose = () => { map.dispose(); sign.dispose(); };
      o.position.set(q.x, this.world.groundAt(q.x, q.z), q.z); o.rotation.y = q.heading; g.add(o);
    }
  }

  /** Join a group's meshes that share a material into one draw call. */
  _merge(group, mat) {
    const T = this.THREE, parts = group.children.filter((e) => e.material === mat), out = { position: [], normal: [], uv: [] };
    for (const e of parts) {
      e.updateMatrix(); e.geometry.applyMatrix4(e.matrix);
      const flat = e.geometry.toNonIndexed(); for (const k in out) for (const v of flat.attributes[k].array) out[k].push(v);
      e.geometry.dispose(); flat.dispose(); e.removeFromParent();
    }
    const geo = new T.BufferGeometry(); for (const k in out) geo.setAttribute(k, new T.Float32BufferAttribute(out[k], k === "uv" ? 2 : 3));
    const e = new T.Mesh(geo, mat); e.castShadow = this.shadows; e.userData.own = true; group.add(e);
  }

  /** Elevated metro station: platform, canopy, glazed sides and name boards, over the track. */
  _stations(t, g) {
    const T = this.THREE;
    for (const q of this.world.index.stations || []) {
      if (q.x < t.x || q.x >= t.x + t.size || q.z < t.z || q.z >= t.z + t.size) continue;
      const STATION_PIER = Math.hypot(q.x, q.z) < 1500 ? PINK : GREY;
      const m = new Mesh(), o = new T.Group(), L = 130, W = 20;
      const box = (a, h, d, X, Y, Z, layer, c) => {
        const I = [layer, 0, 0, 0], k = [...c, 255];
        for (const [nx, ny, nz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
          const u = ny ? [1, 0, 0] : [nz, 0, -nx], v = ny ? [0, 0, -ny] : [0, 1, 0], hs = [a / 2, h / 2, d / 2];
          const lu = Math.abs(u[0]) * a + Math.abs(u[2]) * d, lv = Math.abs(v[1]) * h + Math.abs(v[2]) * d;
          const w = (s, r) => m.v(X + (nx + u[0] * s) * hs[0], Y + (ny + v[1] * r) * hs[1], Z + (nz + u[2] * s + v[2] * r) * hs[2], nx, ny, nz, (s * lu) / 2, (r * lv) / 2, k, I);
          m.quad(w(-1, -1), w(1, -1), w(1, 1), w(-1, 1));
        }
      };
      const C = GROUND.CONCRETE, WA = GROUND.WATER;
      for (const s of [-1, 1]) {
        box(5.5, 1.1, L, s * 7.2, 11, 0, C, [225, 222, 214]); box(0.25, 3, L - 8, s * 9.9, 13.4, 0, WA, [255, 255, 255]); box(0.3, 1.3, L - 6, s * 9.95, 11.6, 0, C, STATION_PIER);
        for (let i = -3; i <= 3; i++) { box(0.5, 6, 0.5, s * 9.6, 14.5, i * 20, C, [120, 135, 140]); box(1.2, 10.6, 1.2, s * 7.4, 5.2, i * 20, C, STATION_PIER); }
        box(3.2, 0.35, 16, s * 11.5, 5.4, 10, C, [200, 198, 190]);
      }
      box(W + 3, 0.5, L - 4, 0, 17.6, 0, C, [176, 180, 182]);
      const e = new T.Mesh(m.build(T), this.mats.structure); e.userData.own = true; e.castShadow = e.receiveShadow = this.shadows; o.add(e);
      const c = document.createElement("canvas"); c.width = 1024; c.height = 96;
      const x = c.getContext("2d"); x.fillStyle = "#1c6f86"; x.fillRect(0, 0, 1024, 96); x.fillStyle = "#fff"; x.font = "700 56px system-ui,sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(q.name, 512, 50, 980);
      const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 8;
      const mat = new T.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.2 }), geo = new T.PlaneGeometry(24, 2.2);
      for (const s of [-1, 1]) { const b = new T.Mesh(geo, mat); b.userData.own = true; b.position.set(s * 10.1, 16, 0); b.rotation.y = (s * Math.PI) / 2; o.add(b); }
      o.userData.dispose = () => { map.dispose(); mat.dispose(); };
      o.position.set(q.x, this.world.groundAt(q.x, q.z), q.z); o.rotation.y = q.heading; g.add(o);
    }
  }

  _props(t, g) {
    const T = this.THREE, W = this.world, trees = [], palms = [], lamps = [];
    const free = (x, z, r) => !W.collide(x, z, r).length;
    const kept = (W.index.sector76?.features || []).filter((f) => ["pool", "court", "play", "sand", "pavilion"].includes(f.kind));
    const empty = W.index.sector76?.clear || [];
    const clear = (x, z) => !empty.some((b) => x > b[0] && z > b[1] && x < b[2] && z < b[3]) && !kept.some((f) => Math.abs(x - f.x) < f.w / 2 + 3.5 && Math.abs(z - f.z) < f.d / 2 + 3.5);
    const offRoad = (x, z, m) => { const n = W.nearestRoad(x, z, 14); return !n || n.distance > n.width / 2 + m; };
    for (const r of t.roads) {
      if (r.cls > 6 || r.link) continue;
      let next = 7, k = 0;
      for (let i = 0; i + 3 < r.pts.length; i += 2) {
        const x = r.pts[i], z = r.pts[i + 1], ex = r.pts[i + 2] - x, ez = r.pts[i + 3] - z, l = Math.hypot(ex, ez), dx = ex / l, dz = ez / l;
        for (; next < l; next += 7, k++) {
          const side = k % 2 ? 1 : -1, px = x + dx * next, pz = z + dz * next;
          if (k % 5 === 0) { const o = r.width / 2 + 0.6, ax = px + dz * o * side, az = pz - dx * o * side; if (offRoad(ax, az, 0.2) && free(ax, az, 0.2) && clear(ax, az)) lamps.push([ax, az, Math.atan2(-dz * side, dx * side)]); }
          else if (hash(px, pz) > (r.cls <= 4 ? 0.35 : 0.72) && trees.length < 900) { const o = r.width / 2 + 1.5, ax = px + dz * o * side, az = pz - dx * o * side; if (offRoad(ax, az, 0.9) && free(ax, az, 0.9) && clear(ax, az)) (r.cls >= 5 && this._inSociety(ax, az) ? palms : trees).push([ax, az]); }
        }
        next -= l;
      }
    }
    for (const a of t.areas) {
      const every = { [AREA.PARK]: 130, [AREA.WOOD]: 60, [AREA.GRASS]: 700, [AREA.GARDEN]: 210 }[a.kind];
      if (!every) continue;
      for (let i = 0; i < a.tris.length; i += 6) {
        const [ax, az, bx, bz, cx, cz] = a.tris.subarray(i, i + 6), size = Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) / 2, want = size / every + hash(ax, az);
        for (let k = 1; k < want && trees.length < 1400; k++) { let u = hash(ax, bz, k), v = hash(bx, cz, k + 99); if (u + v > 1) { u = 1 - u; v = 1 - v; } const x = ax + (bx - ax) * u + (cx - ax) * v, z = az + (bz - az) * u + (cz - az) * v; if (offRoad(x, z, 1) && free(x, z, 1) && clear(x, z)) trees.push([x, z]); }
      }
    }
    for (const p of t.props) if (p.kind === PROP.LAMP) lamps.push([p.x, p.z, 0]);
    const M4 = new T.Matrix4(), Q = new T.Quaternion(), UP = new T.Vector3(0, 1, 0), pos = new T.Vector3(), sc = new T.Vector3(), col = new T.Color();
    const inst = (geo, mat, n, cast) => { const o = new T.InstancedMesh(geo, mat, n); o.castShadow = cast && this.shadows; g.add(o); return o; };
    for (const [list, mat] of [[trees, this.mats.tree], [palms, this.mats.palm]]) {
      if (!list.length) continue;
      const o = inst(this.shapes.tree, mat, list.length, true);
      list.forEach(([x, z], i) => { const r = hash(x, z, 5), s = 5.5 + r * 5; Q.setFromAxisAngle(UP, r * 6.28); o.setMatrixAt(i, M4.compose(pos.set(x, W.groundAt(x, z) - 0.1, z), Q, sc.set(s, s * (0.9 + 0.3 * hash(z, x)), s))); o.setColorAt(i, col.setHSL(0.18 + r * 0.06, 0.25, 0.72 + 0.2 * hash(z, x, 2))); });
      o.computeBoundingSphere();
    }
    if (lamps.length) {
      const a = inst(this.shapes.pole, this.mats.pole, lamps.length, true), b = inst(this.shapes.head, this.mats.lampHead, lamps.length, false);
      lamps.forEach(([x, z, h], i) => { M4.compose(pos.set(x, W.groundAt(x, z), z), Q.setFromAxisAngle(UP, h), sc.set(1, 1, 1)); a.setMatrixAt(i, M4); b.setMatrixAt(i, M4); });
      a.computeBoundingSphere(); b.computeBoundingSphere();
    }
  }
}
