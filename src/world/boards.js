// Signboards for the shops the map lists round Sector 76: one mesh, one texture. Every name on them is invented.
import * as THREE from 'three';
import { BOARDS } from './site.js';

const W = 5.2, H = 1.3, DISPLAY = '"Khand", "Hind", "Noto Sans Devanagari", sans-serif';

/** Finds the shopfront each mapped shop point belongs to: the first wall met going from the road toward it. */
export function placeBoards(world) {
  const out = [];
  for (const s of world.info.shops || []) {
    const road = world.map.nearestRoad(s.x, s.z, 90, 8); if (!road || !BOARDS[s.kind]) continue;
    let dx = s.x - road.x, dz = s.z - road.z; const l = Math.hypot(dx, dz); if (l < 0.5) continue; dx /= l; dz /= l;
    const y = world.map.groundAt(s.x, s.z), hit = world.map.raycast({ x: road.x, y: y + 2.5, z: road.z }, { x: dx, y: 0, z: dz }, l + 25);
    const d = hit === null ? l : hit - 0.12, edge = Math.min(d - 1.2, road.width / 2 + 1.2);
    out.push({ kind: s.kind, market: s.market, x: road.x + dx * d, z: road.z + dz * d, y: y + (hit === null ? 3.2 : 3.75), nx: -dx, nz: -dz, post: hit === null,
      stop: { x: road.x + dx * edge, z: road.z + dz * edge } });               // where a delivery pulls up
  }
  return out;
}

export function buildBoards(world) {
  const boards = placeBoards(world), cols = 2, rows = Math.ceil(boards.length / cols) || 1;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128 * rows;
  const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  const pos = [], uv = [], idx = [], nor = [];
  boards.forEach((b, i) => {
    const [main, sub, bg, fg] = BOARDS[b.kind], cx = (i % cols) * 512, cy = Math.floor(i / cols) * 128;
    g.fillStyle = bg; g.fillRect(cx, cy, 512, 128); g.strokeStyle = fg; g.globalAlpha = 0.5; g.lineWidth = 3; g.strokeRect(cx + 7, cy + 7, 498, 114); g.globalAlpha = 1;
    g.fillStyle = fg; g.font = `700 60px ${DISPLAY}`; g.fillText(main, cx + 256, cy + 50, 470); g.font = `500 26px ${DISPLAY}`; g.fillText(sub, cx + 256, cy + 100, 470);
    // Right-hand side as the reader sees it, standing in front of the board.
    const rx = b.nz, rz = -b.nx, u0 = cx / 1024, u1 = (cx + 512) / 1024, v1 = 1 - cy / c.height, v0 = 1 - (cy + 128) / c.height, o = pos.length / 3;
    for (const [sx, sy, u, v] of [[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]]) { pos.push(b.x + rx * sx * W / 2, b.y + sy * H / 2, b.z + rz * sx * W / 2); uv.push(u, v); nor.push(b.nx, 0, b.nz); }
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.1, roughness: 0.55, side: THREE.DoubleSide });
  const group = new THREE.Group(); group.name = 'boards';
  if (boards.length) group.add(new THREE.Mesh(geo, mat));
  // Free-standing boards get two legs.
  const leg = new THREE.MeshStandardMaterial({ color: 0x4a4f55, roughness: 0.7 });
  for (const b of boards) if (b.post) for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, b.y - H / 2, 0.12), leg); m.position.set(b.x + b.nz * s * (W / 2 - 0.3), (b.y - H / 2) / 2, b.z - b.nx * s * (W / 2 - 0.3)); group.add(m); }
  return { group, boards, update(night) { mat.emissiveIntensity = 0.1 + night * 1.1; } };
}
