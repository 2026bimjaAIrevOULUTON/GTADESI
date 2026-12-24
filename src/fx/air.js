// Things that hang in the air: the soft glow that street lamps throw into the haze at night, and dust drifting past the camera.
import * as THREE from 'three';

function soft(size, stops) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, a] of stops) gr.addColorStop(at, `rgba(255,255,255,${a})`); g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

export function createAir(scene, { halos = 40, motes = 260 } = {}) {
  // ---- lamp halos ----
  const hp = new Float32Array(halos * 3), hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.BufferAttribute(hp, 3)); hg.setDrawRange(0, 0);
  const hm = new THREE.PointsMaterial({ map: soft(128, [[0, 0.5], [0.12, 0.22], [0.4, 0.06], [1, 0]]), color: new THREE.Color(1.5, 0.95, 0.5), size: 9, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0 });
  const halo = new THREE.Points(hg, hm); halo.frustumCulled = false; halo.renderOrder = 5; scene.add(halo);

  // ---- dust: a box of specks that follows the camera and wraps round it ----
  const BOX = 28, mp = new Float32Array(motes * 3), seed = new Float32Array(motes * 3);
  for (let i = 0; i < motes * 3; i++) seed[i] = Math.random() * BOX;
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
  const mm = new THREE.PointsMaterial({ map: soft(32, [[0, 1], [0.5, 0.5], [1, 0]]), color: 0xfff1d8, size: 0.035, sizeAttenuation: true, transparent: true, depthWrite: false, opacity: 0.5 });
  const dust = new THREE.Points(mg, mm); dust.frustumCulled = false; dust.renderOrder = 6; if (motes) scene.add(dust);
  const wrap = (v) => ((v % BOX) + BOX) % BOX;

  return {
    /** points: world positions of the lit lamp heads near the player (THREE.Vector3). */
    setLamps(points) { const n = Math.min(points.length, halos); for (let i = 0; i < n; i++) { hp[i * 3] = points[i].x; hp[i * 3 + 1] = points[i].y - 0.15; hp[i * 3 + 2] = points[i].z; } hg.setDrawRange(0, n); hg.attributes.position.needsUpdate = true; },
    update(time, night, camera, indoors) {
      hm.opacity = night * 0.85;  halo.visible = night > 0.05;
      dust.visible = motes > 0 && !indoors;
      if (!dust.visible) return;
      const c = camera.position;
      for (let i = 0; i < motes; i++) {
        const q = i * 3;
        mp[q] = c.x - BOX / 2 + wrap(seed[q] + time * 0.22 - c.x); mp[q + 1] = c.y - BOX / 2 + wrap(seed[q + 1] + Math.sin(time * 0.3 + i) * 0.4 - c.y); mp[q + 2] = c.z - BOX / 2 + wrap(seed[q + 2] + time * 0.1 - c.z);
      }
      mg.attributes.position.needsUpdate = true;
      mm.opacity = 0.42 * (1 - night * 0.75);
    },
  };
}
