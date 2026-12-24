// Every texture is painted on a canvas at start-up. No image files ship with the game.
import * as THREE from 'three';
import { rng } from '../core/math.js';

const DISPLAY = '"Khand", "Hind", "Noto Sans Devanagari", sans-serif';

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, { repeat = true, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
function speckle(g, w, h, R, n, dark, light, size = 1.5) {
  for (let i = 0; i < n; i++) {
    const a = R.next();
    g.fillStyle = a < 0.5 ? `rgba(0,0,0,${dark * R.next()})` : `rgba(255,255,255,${light * R.next()})`;
    const s = size * (0.4 + R.next());
    g.fillRect(R.next() * w, R.next() * h, s, s);
  }
}
function blotches(g, w, h, R, n, colour, alpha, rad) {
  for (let i = 0; i < n; i++) {
    const x = R.next() * w, y = R.next() * h, r = rad * (0.4 + R.next());
    for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      gr.addColorStop(0, `rgba(${colour},${alpha * (0.4 + R.next() * 0.6)})`); gr.addColorStop(1, `rgba(${colour},0)`);
      g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
}

function asphalt() {
  const R = rng(11), [c, g] = canvas(512, 512), [rc, rg] = canvas(512, 512);
  g.fillStyle = '#3b3c40'; g.fillRect(0, 0, 512, 512);
  blotches(g, 512, 512, R, 40, '20,20,24', 0.35, 110); blotches(g, 512, 512, R, 24, '95,92,88', 0.16, 90);
  speckle(g, 512, 512, R, 26000, 0.5, 0.22);
  g.strokeStyle = 'rgba(12,12,14,0.55)'; g.lineWidth = 1.2;
  for (let i = 0; i < 9; i++) { let x = R.next() * 512, y = R.next() * 512; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 9; k++) { x += R.range(-26, 26); y += R.range(-26, 26); g.lineTo(x, y); } g.stroke(); }
  // Roughness: mostly matte, with smooth damp patches that catch the sky and the lamps.
  rg.fillStyle = '#c8c8c8'; rg.fillRect(0, 0, 512, 512);
  blotches(rg, 512, 512, R, 22, '40,40,40', 0.85, 85); speckle(rg, 512, 512, R, 9000, 0.3, 0.3);
  return { map: tex(c), rough: tex(rc, { srgb: false }) };
}
function paving() {
  const R = rng(5), [c, g] = canvas(256, 256);
  g.fillStyle = '#8f8a82'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const red = (x + y) % 2 === 0; const v = R.range(-9, 9);
    g.fillStyle = red ? `rgb(${150 + v},${104 + v},${90 + v})` : `rgb(${152 + v},${148 + v},${140 + v})`;
    g.fillRect(x * 32 + 1, y * 32 + 1, 30, 30);
  }
  blotches(g, 256, 256, R, 14, '40,34,28', 0.3, 60); speckle(g, 256, 256, R, 5000, 0.35, 0.15);
  return tex(c);
}
function concrete(seed, base, n = 14000) {
  const R = rng(seed), [c, g] = canvas(256, 256);
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  blotches(g, 256, 256, R, 18, '30,28,26', 0.22, 70); blotches(g, 256, 256, R, 10, '255,250,240', 0.1, 60); speckle(g, 256, 256, R, n, 0.3, 0.2);
  return tex(c);
}
function grass() {
  const R = rng(9), [c, g] = canvas(256, 256);
  g.fillStyle = '#4a6a2c'; g.fillRect(0, 0, 256, 256);
  blotches(g, 256, 256, R, 26, '120,110,60', 0.3, 50); blotches(g, 256, 256, R, 20, '25,60,20', 0.4, 46);
  for (let i = 0; i < 9000; i++) { g.strokeStyle = `rgba(${R.int(40, 120)},${R.int(100, 170)},${R.int(30, 70)},0.5)`; const x = R.next() * 256, y = R.next() * 256; g.beginPath(); g.moveTo(x, y); g.lineTo(x + R.range(-2, 2), y - R.range(1, 4)); g.stroke(); }
  return tex(c);
}

/** One window bay on one floor, plus the matching glow mask. Walls stay near white so vertex colour sets the paint. */
function facade(style) {
  const R = rng(style.length * 31 + 3), S = 256, [c, g] = canvas(S, S), [ec, eg] = canvas(S, S);
  eg.fillStyle = '#000'; eg.fillRect(0, 0, S, S);
  if (style === 'glass') {
    const gr = g.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, '#5d7f93'); gr.addColorStop(1, '#3d596b');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    g.fillStyle = '#20282e'; g.fillRect(0, S - 30, S, 30);              // floor slab band
    g.fillStyle = '#b9c2c8'; g.fillRect(0, 0, 7, S); g.fillRect(S / 2 - 3, 0, 6, S - 30); g.fillRect(0, S - 34, S, 5);
    eg.fillStyle = '#fff'; eg.fillRect(9, 4, S / 2 - 14, S - 42); eg.fillStyle = '#ddd'; eg.fillRect(S / 2 + 5, 4, S / 2 - 8, S - 42);
  } else if (style === 'frame') {
    g.fillStyle = '#8c8880'; g.fillRect(0, 0, S, S); speckle(g, S, S, R, 5000, 0.35, 0.2);
    g.fillStyle = '#17181a'; g.fillRect(22, 26, S - 44, S - 60);
    g.fillStyle = '#6f6c66'; g.fillRect(22, S - 40, S - 44, 6);
    g.strokeStyle = '#3a6b3f'; g.lineWidth = 2; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(22 + i * 53, 26); g.lineTo(22 + i * 53, S - 34); g.stroke(); }
  } else {
    const old = style === 'old';
    g.fillStyle = '#f1ede6'; g.fillRect(0, 0, S, S);
    blotches(g, S, S, R, old ? 16 : 7, '90,78,62', old ? 0.2 : 0.1, 70); speckle(g, S, S, R, 6000, 0.14, 0.12);
    g.fillStyle = 'rgba(120,112,100,0.55)'; g.fillRect(0, S - 12, S, 12);          // slab line
    const wx = old ? 62 : 46, wy = 50, ww = S - wx * 2, wh = old ? 118 : 128;
    g.fillStyle = '#c9c3b8'; g.fillRect(wx - 9, wy - 9, ww + 18, wh + 18);         // surround
    const gl = g.createLinearGradient(0, wy, 0, wy + wh); gl.addColorStop(0, '#2c3a45'); gl.addColorStop(1, '#151c22');
    g.fillStyle = gl; g.fillRect(wx, wy, ww, wh);
    g.fillStyle = '#d8d3c8'; g.fillRect(wx + ww / 2 - 3, wy, 6, wh); g.fillRect(wx, wy + wh * 0.36, ww, 5);
    if (old) { g.strokeStyle = 'rgba(30,30,30,0.75)'; g.lineWidth = 2; for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(wx + (ww / 6) * i, wy); g.lineTo(wx + (ww / 6) * i, wy + wh); g.stroke(); } }
    g.fillStyle = '#b9b2a6'; g.fillRect(wx - 16, wy + wh + 8, ww + 32, 9);         // sill
    const st = g.createLinearGradient(0, wy + wh + 17, 0, S); st.addColorStop(0, 'rgba(60,52,40,0.4)'); st.addColorStop(1, 'rgba(60,52,40,0)');
    g.fillStyle = st; g.fillRect(wx - 10, wy + wh + 17, ww + 20, 60);              // rain streaks under the sill
    if (!old) { g.fillStyle = '#e9e6df'; g.fillRect(14, 150, 26, 16); g.fillStyle = '#9a968c'; g.fillRect(16, 153, 22, 3); } // AC unit
    else { g.strokeStyle = 'rgba(20,20,20,0.8)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 30); g.bezierCurveTo(80, 44, 170, 40, S, 30); g.stroke(); } // sagging cable
    eg.fillStyle = '#fff'; eg.fillRect(wx, wy, ww, wh); eg.fillStyle = '#000'; eg.fillRect(wx + ww / 2 - 3, wy, 6, wh);
    const cur = eg.createLinearGradient(wx, 0, wx + ww, 0); cur.addColorStop(0, 'rgba(0,0,0,0.55)'); cur.addColorStop(0.3, 'rgba(0,0,0,0)'); cur.addColorStop(1, 'rgba(0,0,0,0.3)');
    eg.fillStyle = cur; eg.fillRect(wx, wy, ww, wh);
  }
  return { map: tex(c), glow: tex(ec, { srgb: false }) };
}

function fitText(g, text, maxW, size, weight = 700) {
  do { g.font = `${weight} ${size}px ${DISPLAY}`; size -= 2; } while (g.measureText(text).width > maxW && size > 10);
}

/** 4x4 sheet of shopfronts: a lit signboard above a shutter or a lit shop window. */
function shops(theme) {
  const R = rng(77), N = 4, S = 256, [c, g] = canvas(S * N, S * N), [ec, eg] = canvas(S * N, S * N);
  eg.fillStyle = '#000'; eg.fillRect(0, 0, S * N, S * N);
  theme.signs.forEach(([main, sub, bg, fg], i) => {
    const x = (i % N) * S, y = Math.floor(i / N) * S, open = i % 3 !== 2;
    g.save(); g.translate(x, y); eg.save(); eg.translate(x, y);
    g.fillStyle = '#2a2622'; g.fillRect(0, 0, S, S);
    if (open) {
      const gl = g.createLinearGradient(0, 84, 0, S); gl.addColorStop(0, '#ffe2a8'); gl.addColorStop(1, '#b8793a');
      g.fillStyle = gl; g.fillRect(10, 84, S - 20, S - 96);
      for (let r = 0; r < 3; r++) { g.fillStyle = 'rgba(60,30,10,0.75)'; g.fillRect(10, 118 + r * 38, S - 20, 5); for (let k = 0; k < 12; k++) { g.fillStyle = `hsl(${R.int(0, 360)},${R.int(50, 85)}%,${R.int(35, 65)}%)`; const w = R.int(8, 16), h = R.int(12, 28); g.fillRect(16 + k * 19 + R.int(0, 3), 118 + r * 38 - h, w, h); } }
      g.fillStyle = '#1b1713'; g.fillRect(S / 2 - 4, 84, 8, S - 96); g.fillRect(0, S - 14, S, 14);
      eg.fillStyle = '#b9a27c'; eg.fillRect(10, 84, S - 20, S - 98);
    } else {
      g.fillStyle = '#8e9296'; g.fillRect(10, 84, S - 20, S - 92);
      for (let k = 0; k < 20; k++) { g.fillStyle = k % 2 ? 'rgba(0,0,0,0.26)' : 'rgba(255,255,255,0.1)'; g.fillRect(10, 84 + k * 8.2, S - 20, 3); }
      g.fillStyle = 'rgba(70,40,20,0.3)'; g.fillRect(10, S - 50, S - 20, 42);
    }
    g.fillStyle = bg; g.fillRect(3, 6, S - 6, 70); g.strokeStyle = fg; g.globalAlpha = 0.5; g.lineWidth = 2; g.strokeRect(8, 11, S - 16, 60); g.globalAlpha = 1;
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    fitText(g, main, S - 30, 40); g.fillText(main, S / 2, 36);
    fitText(g, sub, S - 40, 17, 700); g.fillText(sub, S / 2, 61);
    eg.drawImage(c, x + 3, y + 6, S - 6, 70, 3, 6, S - 6, 70);
    g.restore(); eg.restore();
  });
  return { map: tex(c, { repeat: false }), glow: tex(ec, { repeat: false }) };
}

function billboards(theme) {
  const S = 512, H = 256, [c, g] = canvas(S * 2, H * 2);
  theme.billboards.forEach(([head, line, c1, c2, fg], i) => {
    const x = (i % 2) * S, y = Math.floor(i / 2) * H;
    g.save(); g.translate(x, y);
    const gr = g.createLinearGradient(0, 0, S, H); gr.addColorStop(0, c1); gr.addColorStop(1, c2); g.fillStyle = gr; g.fillRect(0, 0, S, H);
    g.globalAlpha = 0.16; g.fillStyle = '#fff'; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(S * 0.84, H * 0.3, 40 + k * 44, 0, 7); g.fill(); } g.globalAlpha = 1;
    g.fillStyle = fg; g.textBaseline = 'middle'; g.textAlign = 'left';
    fitText(g, head, S - 70, 104); g.fillText(head, 34, H * 0.42);
    fitText(g, line, S - 90, 40, 700); g.fillText(line, 38, H * 0.76);
    g.restore();
  });
  return tex(c, { repeat: false });
}

function glowDisc() {
  const [c, g] = canvas(128, 128), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return tex(c, { repeat: false });
}
function beam() {
  const [c, g] = canvas(64, 128), gr = g.createLinearGradient(0, 128, 0, 0);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr;
  g.beginPath(); g.moveTo(22, 128); g.lineTo(42, 128); g.lineTo(64, 0); g.lineTo(0, 0); g.fill();
  const t = tex(c, { repeat: false }); return t;
}

export async function makeTextures(theme) {
  try { await Promise.all(['700 40px Khand', '500 20px Khand', '400 16px Hind', '600 16px Hind'].map((f) => document.fonts.load(f, 'चाय Aa ₹'))); } catch { /* fall back to system fonts */ }
  const road = asphalt();
  return {
    road: road.map, roadRough: road.rough, paving: paving(), grass: grass(),
    concrete: concrete(3, '#8d8a85'), roof: concrete(21, '#6d6a66'), plain: concrete(8, '#e6e2da', 4000),
    resi: facade('resi'), old: facade('old'), glass: facade('glass'), frame: facade('frame'),
    shops: shops(theme), billboards: billboards(theme), glow: glowDisc(), beam: beam(),
  };
}
