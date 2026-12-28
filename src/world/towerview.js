// Draws the walk-in tower described by tower.js. A few merged meshes, with the lift, its doors and the fans animated.
import * as THREE from 'three';
import { placeProp } from './props.js';
import { MeshBuilder } from './meshbuilder.js';
import { facadeMaterial } from './facade.js';
import { buildFacade } from './towerdetail.js';
import { FH, LEVELS, HOME, HALF_W, HALF_D, BASE } from './tower.js';

export function buildTower(tower, tex, uniforms, detail = 2) {
  const group = new THREE.Group(); group.position.set(tower.x, 0, tower.z); group.rotation.y = tower.heading;
  const B = { paint: new MeshBuilder(), tile: new MeshBuilder(), wood: new MeshBuilder(), cloth: new MeshBuilder(), glow: new MeshBuilder() };
  for (const b of tower.boxes) {
    if (b.mat === 'none' || (b.prop && tex.props?.[b.prop])) continue;                             // a prop model takes this box's place
    const mb = b.glow ? B.glow : B[b.mat];
    mb.box(b.x, b.y, b.z, b.sx, b.sy, b.sz, { color: b.color }, { bottom: b.bottom, tile: b.mat === 'tile' ? 0.6 : b.mat === 'wood' ? 1.2 : 3 });
  }
  const add = (mb, mat, cast = true) => { if (mb.empty) return null; const m = new THREE.Mesh(mb.build(), mat); m.castShadow = cast; m.receiveShadow = true; group.add(m); return m; };
  const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  for (const p of tower.props) if (tex.props?.[p.name]) group.add(placeProp(tex.props[p.name], p.x, p.y, p.z, p.ry, p.scale));
  const P = tex.photo || {};                                                                     // photo textures, when the textures folder is there
  add(B.paint, std({ roughness: 0.93, map: P.interior?.map ?? null, normalMap: P.interior?.normalMap ?? null, normalScale: new THREE.Vector2(0.6, 0.6) }));
  add(B.tile, std(P.tile ? { map: P.tile.map, normalMap: P.tile.normalMap, normalScale: new THREE.Vector2(0.8, 0.8), roughnessMap: P.tile.ormMap, roughness: 1, envMapIntensity: 0.8 } : { map: tex.tiles, normalMap: tex.tilesRelief, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.3, envMapIntensity: 0.6 }), false);
  add(B.wood, std(P.wood ? { map: P.wood.map, normalMap: P.wood.normalMap, roughnessMap: P.wood.ormMap, roughness: 1 } : { map: tex.wood, normalMap: tex.woodRelief, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.55 }));
  add(B.cloth, std({ roughness: 1 }));
  const glowMat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xffe9c4, emissiveIntensity: 1 });
  add(B.glow, glowMat, false);

  // Outside. From Medium quality up it is built as real windows, frames, rails and pipes; on Low it is one window picture.
  if (detail > 0) group.add(buildFacade(tower, tex, uniforms, detail));
  else {
    const fac = new MeshBuilder(), seed = 0.37, o = 0.015, bays = (w) => Math.round(w / 3);
    for (let k = 0; k < LEVELS; k++) {
      const y0 = BASE + k * FH, y1 = y0 + FH, opt = (w) => ({ uv: [0, k, bays(w), k + 1], color: tower.tint, seed });
      fac.wall(0, -HALF_D - o, 0, -1, HALF_W * 2, y0, y1, opt(HALF_W * 2));
      fac.wall(HALF_W + o, 0, 1, 0, HALF_D * 2, y0, y1, opt(HALF_D * 2)); fac.wall(-HALF_W - o, 0, -1, 0, HALF_D * 2, y0, y1, opt(HALF_D * 2));
      const front = k === 0 ? [[-HALF_W, -3], [3, HALF_W]] : k === HOME ? [[-HALF_W, 3]] : [[-HALF_W, HALF_W]];
      for (const [a, b] of front) fac.wall((a + b) / 2, HALF_D + o, 0, 1, b - a, y0, y1, opt(b - a));
    }
    add(fac, facadeMaterial(tex.resi, uniforms, { lit: 0.6, warm: 0.8 }), false);
  }

  // Signs, doors, pictures.
  const lab = new MeshBuilder();
  for (const l of tower.labels) {
    if (l.kind === 'liftdoor') continue;
    const uv = tex.tower.at[l.kind === 'floor' ? 'floor' + l.n : l.kind];
    lab.wall(l.x + l.nx * 0.012, l.z + l.nz * 0.012, l.nx, l.nz, l.w, l.y - l.h / 2, l.y + l.h / 2, { uv });
  }
  const labMat = new THREE.MeshStandardMaterial({ map: tex.tower.map, emissiveMap: tex.tower.map, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 0.6 });
  add(lab, labMat, false);

  const glassMat = new THREE.MeshStandardMaterial({ color: 0x9fc4d6, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.6, side: THREE.DoubleSide, depthWrite: false });
  for (const q of tower.glass) { const m = new THREE.Mesh(new THREE.PlaneGeometry(q.w, q.h), glassMat); m.position.set(q.x, q.y, q.z); m.rotation.y = Math.atan2(q.nx, q.nz); group.add(m); }

  // Stairs: one small box per step, drawn in a single call.
  const stepGeo = new THREE.BoxGeometry(1.2, 1, 0.312).translate(0, 0.5, 0), n = 9, rise = FH / 2 / n, run = 2.8 / n;
  const stepMesh = new THREE.InstancedMesh(stepGeo, new THREE.MeshStandardMaterial({ color: 0xbdb7ab, map: tex.concrete, roughness: 0.85 }), tower.steps.length * n);
  const m4 = new THREE.Matrix4(); let si = 0;
  for (const s of tower.steps) for (let i = 0; i < n; i++) { m4.makeScale(1, (i + 1) * rise, 1).setPosition(s.x, s.y, s.z0 + s.dir * (i + 0.5) * run); stepMesh.setMatrixAt(si++, m4); }
  stepMesh.receiveShadow = true; stepMesh.computeBoundingSphere(); group.add(stepMesh);

  // Lift car and the landing doors.
  const L = tower.LIFT, car = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: 0xaab1b6, roughness: 0.3, metalness: 0.85 });
  const cw = L.x1 - L.x0 - 0.2, cd = L.z1 - L.z0 - 0.15, cx = (L.x0 + L.x1) / 2, cz = (L.z0 + L.z1) / 2;
  const part = (sx, sy, sz, px, py, pz, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat); m.position.set(px, py, pz); car.add(m); return m; };
  part(cw, 0.06, cd, cx, -0.03, cz, new THREE.MeshStandardMaterial({ color: 0x3a3f44, roughness: 0.6 }));
  part(0.04, 2.3, cd, L.x0 + 0.12, 1.15, cz, steel); part(0.04, 2.3, cd, L.x1 - 0.12, 1.15, cz, steel); part(cw, 2.3, 0.04, cx, 1.15, L.z0 + 0.1, steel);
  part(cw, 0.05, cd, cx, 2.32, cz, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2d8, emissiveIntensity: 1.6 }));
  part(cw - 0.2, 0.05, 0.05, cx, 0.95, L.z0 + 0.18, new THREE.MeshStandardMaterial({ color: 0x5a6066, metalness: 0.8, roughness: 0.3 }));
  group.add(car);
  const doorUv = tex.tower.at.liftdoor, doorGeo = new THREE.PlaneGeometry(1, 2.1);
  { const uv = doorGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, doorUv[0] + uv.getX(i) * (doorUv[2] - doorUv[0]), doorUv[1] + uv.getY(i) * (doorUv[3] - doorUv[1])); }
  const doors = new THREE.InstancedMesh(doorGeo, new THREE.MeshStandardMaterial({ map: tex.tower.map, roughness: 0.35, metalness: 0.7 }), LEVELS);
  const dw = L.door1 - L.door0, dx = (L.door0 + L.door1) / 2;
  const setDoor = (k, open) => { const w = dw * (1 - open * 0.92); m4.makeScale(w, 1, 1).setPosition(L.door0 + w / 2, BASE + k * FH + 1.05, -0.985); doors.setMatrixAt(k, m4); };
  for (let k = 0; k < LEVELS; k++) setDoor(k, 0);
  doors.computeBoundingSphere(); group.add(doors);

  // Doors of the flat: each leaf turns on a pivot at its hinge.
  const leafMat = std({ map: tex.wood, roughness: 0.55 }), knobMat = new THREE.MeshStandardMaterial({ color: 0xc9a13b, metalness: 0.8, roughness: 0.3 }), knobGeo = new THREE.SphereGeometry(0.04, 12, 8);
  const leaves = tower.doors.map((d) => {
    const pivot = new THREE.Group(), leaf = new MeshBuilder(), shut = Math.atan2(-d.along[1], d.along[0]), wide = Math.atan2(-d.into[1], d.into[0]);
    leaf.box(d.w / 2, 0.01, 0, d.w - 0.02, 2.07, 0.05, { color: 0x7a5232 }, { bottom: true, tile: 1.2 });
    for (const s of [-1, 1]) for (const [y0, h] of [[0.2, 0.7], [1.15, 0.75]]) leaf.box(d.w / 2, y0, s * 0.027, d.w * 0.62, h, 0.012, { color: 0x5f3d24 }, { tile: 1.2 });
    const m = new THREE.Mesh(leaf.build(), leafMat); m.castShadow = m.receiveShadow = true; pivot.add(m);
    for (const s of [-1, 1]) { const k = new THREE.Mesh(knobGeo, knobMat); k.position.set(d.w - 0.1, 1.02, s * 0.06); pivot.add(k); }
    pivot.position.set(d.at[0], d.y, d.at[1]); group.add(pivot);
    return { d, pivot, shut, turn: Math.atan2(Math.sin(wide - shut), Math.cos(wide - shut)) };
  });

  const fanGeo = new THREE.BoxGeometry(1.25, 0.02, 0.14).translate(0.62, 0, 0), fanMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.5 });
  const fans = tower.fans.map((f) => { const g = new THREE.Group(); g.position.set(f.x, f.y, f.z); for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(fanGeo, fanMat); b.rotation.y = (i * Math.PI * 2) / 3; g.add(b); } const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6), fanMat); rod.position.y = 0.15; const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12), fanMat); g.add(rod, hub); group.add(g); return g; });

  let lastFloor = -1;
  return {
    group,
    update(dt, night) {
      const lift = tower.lift; car.position.y = lift.y;
      if (lastFloor !== lift.floor && lastFloor >= 0) setDoor(lastFloor, 0);
      setDoor(lift.floor, lift.moving && lift.door <= 0 ? 0 : lift.door); lastFloor = lift.floor; doors.instanceMatrix.needsUpdate = true;
      for (const l of leaves) { const t = l.d.swing, e = t * t * (3 - 2 * t); l.pivot.rotation.y = l.shut + l.turn * e; }
      for (const f of fans) f.rotation.y += dt * 9;
      glowMat.emissiveIntensity = 0.5 + night * 1.6; labMat.emissiveIntensity = 0.18 + night * 0.35;
    },
  };
}
