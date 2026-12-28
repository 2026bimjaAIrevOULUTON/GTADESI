// The outside of the walk-in tower as real geometry instead of a flat window picture: plastered walls, glazed windows
// with frames, sills and sun shades, balcony rails, AC units, drain pipes, floor bands and a roof with water tanks.
// Thousands of small parts, but only a handful of draw calls: every box is one instance of the same cube.
import * as THREE from 'three';
import { FH, LEVELS, HOME, HALF_W, HALF_D, BASE } from './tower.js';

const hash = (a, b, c = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };
const TRIM = 0xf2ede3, FRAME = 0x3b3632, BAND = 0xb7a892, AC = 0xdcd9d2, STEEL = 0x8a9096, PIPE = 0x9c7a62;

/** detail 1: walls, glass, sills and shades. detail 2 adds frames, AC units, pipes and roof clutter. */
export function buildFacade(tower, tex, uniforms, detail = 2) {
  const group = new THREE.Group(), boxes = [], panes = [], pipes = [];
  const wp = [], wn = [], wu = [], wi = [];
  const top = BASE + LEVELS * FH;
  const faces = [{ n: [0, 1], c: [0, HALF_D], half: HALF_W, front: true }, { n: [0, -1], c: [0, -HALF_D], half: HALF_W }, { n: [1, 0], c: [HALF_W, 0], half: HALF_D }, { n: [-1, 0], c: [-HALF_W, 0], half: HALF_D }];
  faces.forEach((F, fi) => {
    const [nx, nz] = F.n, tx = nz, tz = -nx;
    const P = (u, d) => [F.c[0] + tx * u + nx * d, F.c[1] + tz * u + nz * d];
    // A box given along the wall (u), up (y) and out from it (d).
    const box = (u, y, d, su, sy, sd, color) => { const [x, z] = P(u, d); boxes.push(x, y, z, nx ? sd : su, sy, nx ? su : sd, color); };
    for (let k = 0; k < LEVELS; k++) {
      const y0 = BASE + k * FH, y1 = y0 + FH;
      const spans = !F.front ? [[-F.half, F.half]] : k === 0 ? [[-HALF_W, -3], [3, HALF_W]] : k === HOME ? [[-HALF_W, 3]] : [[-HALF_W, HALF_W]];
      for (const [a, b] of spans) {
        const o = wp.length / 3, [ax, az] = P(a, 0.015), [bx, bz] = P(b, 0.015);
        wp.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az); for (let q = 0; q < 4; q++) wn.push(nx, 0, nz);
        wu.push(a / 3, y0 / 3, b / 3, y0 / 3, b / 3, y1 / 3, a / 3, y1 / 3); wi.push(o, o + 1, o + 2, o, o + 2, o + 3);
        if (detail >= 1) box((a + b) / 2, y0 - 0.02, 0.045, b - a + (F.front ? 0 : 0.1), 0.14, 0.09, BAND);
        const n = Math.max(1, Math.round((b - a) / 3)), w = (b - a) / n;
        for (let i = 0; i < n; i++) {
          const u = a + (i + 0.5) * w, r = hash(fi * 7.3 + u, k), balcony = F.front && k > 0 && Math.abs(Math.abs(u) - 6) < 2.7;
          const ww = balcony ? 1.9 : 1.7, wh = balcony ? 2.1 : 1.35, sill = balcony ? 0.05 : 0.95, cy = y0 + sill + wh / 2, [gx, gz] = P(u, 0.03);
          panes.push({ x: gx, y: cy, z: gz, w: ww, h: wh, nx, nz, lit: hash(u * 3.1 + fi, k * 1.7, 2), tone: hash(u, k, 5) });
          if (detail >= 1 && !balcony) { box(u, y0 + sill - 0.035, 0.1, ww + 0.26, 0.07, 0.2, TRIM); box(u, y0 + sill + wh + 0.13, 0.27, ww + 0.44, 0.07, 0.54, TRIM); }
          if (detail >= 2) {
            for (const s of [-1, 1]) box(u + s * ww / 2, cy, 0.05, 0.06, wh + 0.06, 0.07, FRAME);
            box(u, cy + wh / 2, 0.05, ww, 0.06, 0.07, FRAME); box(u, cy - wh / 2, 0.05, ww, 0.06, 0.07, FRAME); box(u, cy, 0.045, 0.045, wh, 0.05, FRAME);
            if (!balcony) box(u, cy + wh * 0.22, 0.045, ww, 0.04, 0.05, FRAME);
            if (!balcony && r < 0.3) {                                                         // AC outdoor unit on a bracket under the window
              const s = r < 0.15 ? 1 : -1;
              box(u + s * 0.4, y0 + 0.5, 0.21, 0.84, 0.56, 0.3, AC); box(u + s * 0.4, y0 + 0.2, 0.2, 0.92, 0.04, 0.36, STEEL); box(u + s * 0.28, y0 + 0.5, 0.365, 0.42, 0.42, 0.012, 0x2a2e31);
            }
          }
        }
      }
      // Rails and side walls round the balconies the tower data only gives a front panel to.
      if (F.front && k > 0 && detail >= 1) for (const bx of k === HOME ? [-6] : [-6, 6]) {
        box(bx, y0 + 1.085, 1.49, 5.6, 0.07, 0.16, TRIM);                                           // white handrail
        for (const s of [-1, 1]) { box(bx + s * 2.67, y0 + 0.525, 0.75, 0.06, 1.05, 1.5, 0xbfc5c8); box(bx + s * 2.69, y0 + 1.085, 0.75, 0.14, 0.07, 1.56, TRIM); }
        box(bx, y0 + 0.06, 1.52, 5.6, 0.12, 0.1, TRIM);                                             // kerb the balusters stand on
        if (detail >= 2) {                                                                          // white balusters across the front and down both sides
          for (let u = -2.66; u <= 2.67; u += 0.19) box(bx + u, y0 + 0.58, 1.53, 0.075, 0.94, 0.075, TRIM);
          for (const s of [-1, 1]) for (let d = 0.12; d < 1.5; d += 0.19) box(bx + s * 2.73, y0 + 0.58, d, 0.075, 0.94, 0.075, TRIM);
        }
        if (detail >= 2 && hash(bx, k, 9) < 0.45) box(bx + 1.6, y0 + 0.32, 1.05, 0.8, 0.56, 0.3, AC);
      }
    }
    if (detail >= 2) for (const u of [-F.half + 0.4, F.half - 0.4, ...(F.front ? [] : [0.2])]) { const [x, z] = P(u, 0.1); pipes.push(x, z); }
    // Tall fins that run the full height between the window bays, as on the real block.
    if (detail >= 1 && F.half > 10) for (const u of F.front ? [-14.7, -9.5, -3.1, 3.1, 9.5, 14.7] : [-12, -6, 0, 6, 12]) box(u, (top + BASE) / 2 + 0.6, 0.2, 0.28, top - BASE + 1.2, 0.4, tower.tint);
    box(0, top + 0.5, -0.1, F.half * 2 + 0.2, 1, 0.2, tower.tint);                                // roof parapet
    box(0, BASE + 0.22, 0.03, F.half * 2 + 0.06, 0.5, 0.06, 0x8e8478);                             // dark plinth where rain splashes
  });
  if (detail >= 2) {                                                                              // lift room and tank stands on the roof
    boxes.push(-2.8, top + 1.4, -2.2, 4.2, 2.8, 3.6, tower.tint, 4, top + 0.55, 4, 5.2, 0.12, 2.6, 0x6f6a63, -9, top + 0.55, 3.5, 2.6, 0.12, 2.6, 0x6f6a63);
  }

  // ---- walls ----
  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); wallGeo.setAttribute('normal', new THREE.Float32BufferAttribute(wn, 3)); wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wu, 2)); wallGeo.setIndex(wi);
  const wallMat = new THREE.MeshStandardMaterial(tex.photo?.plaster ? { color: tower.tint, map: tex.photo.plaster.map, normalMap: tex.photo.plaster.normalMap, roughnessMap: tex.photo.plaster.ormMap, roughness: 1 } : { color: tower.tint, map: tex.plaster, normalMap: tex.plasterRelief, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.94 });
  wallMat.onBeforeCompile = (sh) => {                                                             // rain streaks and grime that run down the whole height
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLp = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vLp;
      float th21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float tnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(th21(i), th21(i+vec2(1,0)), f.x), mix(th21(i+vec2(0,1)), th21(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float along = vLp.x + vLp.z, streak = tnoise(vec2(along * 2.3, vLp.y * 0.08)) * tnoise(vec2(along * 0.6, vLp.y * 0.3 + 3.0));
        float damp = smoothstep(0.0, 1.0, fract((vLp.y - ${BASE.toFixed(2)}) / ${FH.toFixed(1)}));        // darker just under each slab
        diffuseColor.rgb *= mix(1.0, 0.72, smoothstep(0.28, 0.75, streak) * 0.8) * mix(0.9, 1.03, tnoise(vec2(along, vLp.y) * 0.21)) * mix(1.0, 0.9, damp * damp * damp);`);
  };
  const walls = new THREE.Mesh(wallGeo, wallMat); walls.receiveShadow = true; walls.castShadow = false; group.add(walls);

  // ---- every box part: one cube, many instances ----
  const M = new THREE.Matrix4(), C = new THREE.Color(), nb = boxes.length / 7;
  const parts = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.82 }), nb);
  for (let i = 0; i < nb; i++) { const q = i * 7; M.makeScale(boxes[q + 3], boxes[q + 4], boxes[q + 5]).setPosition(boxes[q], boxes[q + 1], boxes[q + 2]); parts.setMatrixAt(i, M); parts.setColorAt(i, C.set(boxes[q + 6])); }
  parts.castShadow = parts.receiveShadow = true; parts.computeBoundingSphere(); group.add(parts);

  // ---- glass: reflects the sky by day, some rooms lit after dark ----
  const glassGeo = new THREE.PlaneGeometry(1, 1), glow = new Float32Array(panes.length * 3);
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1a2228, roughness: 0.06, metalness: 0.15, envMapIntensity: 1.6 });
  glassMat.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = uniforms.night;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aGlow; varying vec3 vGlow; varying vec2 vPane;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow; vPane = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight; varying vec3 vGlow; varying vec2 vPane;')
      // Lit rooms: brighter toward the ceiling light, with a curtain covering part of some windows.
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vGlow * uNight * (0.55 + 0.6 * vPane.y) * mix(1.0, 0.45, step(vPane.x, fract(vGlow.r * 7.0) * 0.6));');
  };
  const glass = new THREE.InstancedMesh(glassGeo, glassMat, panes.length), E = new THREE.Euler(), Qn = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3();
  panes.forEach((p, i) => {
    M.compose(V.set(p.x, p.y, p.z), Qn.setFromEuler(E.set(0, Math.atan2(p.nx, p.nz), 0)), S.set(p.w, p.h, 1)); glass.setMatrixAt(i, M);
    if (p.lit < 0.42) { const warm = p.tone < 0.8; glow[i * 3] = (warm ? 1.5 : 0.8) * (0.6 + p.tone * 0.5); glow[i * 3 + 1] = (warm ? 1.0 : 1.0) * (0.6 + p.tone * 0.5); glow[i * 3 + 2] = (warm ? 0.5 : 1.3) * (0.6 + p.tone * 0.5); }
  });
  glassGeo.setAttribute('aGlow', new THREE.InstancedBufferAttribute(glow, 3)); glass.computeBoundingSphere(); group.add(glass);

  // ---- drain pipes ----
  if (pipes.length) {
    const pm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.06, top - 0.1, 8), new THREE.MeshStandardMaterial({ color: PIPE, roughness: 0.6 }), pipes.length / 2);
    for (let i = 0; i < pipes.length / 2; i++) { M.makeTranslation(pipes[i * 2], top / 2 + 0.05, pipes[i * 2 + 1]); pm.setMatrixAt(i, M); }
    pm.castShadow = true; pm.computeBoundingSphere(); group.add(pm);
  }
  if (detail >= 2) {                                                                              // water tanks
    const tm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.85, 0.9, 1.7, 14), new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.55 }), 5);
    [[2.4, 4], [4.4, 4], [6.2, 4], [-9.6, 3.5], [-8.4, 3.5]].forEach(([x, z], i) => { M.makeTranslation(x, top + 0.61 + 0.85, z); tm.setMatrixAt(i, M); });
    tm.castShadow = true; tm.computeBoundingSphere(); group.add(tm);
  }
  return group;
}
