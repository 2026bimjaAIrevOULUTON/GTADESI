// "Upar Se" (from above): the city seen from the sky. The whole region from the small overview file, and real plots,
// roads and roofs where the map is loaded. Drag or stick to move, wheel or triggers to zoom.
import { clamp } from '../core/math.js';
import overview from './overview.data.js';
import { roadLoad } from './city.js';
import { AIRPORT } from './city.js';

const INK = '#10151a', LOAD = ['#3fb8a6', '#c9b35a', '#f0953a', '#e2503c'];
const LAND = ['#1c3226', '#1b2b22', '#1a3324', '#262a1d', '#17303f', '#20262c', '#332f27', '#223b2b', '#1f3a29'];
const loadColor = (v) => LOAD[v < 0.4 ? 0 : v < 0.62 ? 1 : v < 0.8 ? 2 : 3];
const MIN = 0.35, MAX = 75;

export class Overhead {
  constructor(theme, world, live, onClose) {
    Object.assign(this, { theme, world, live, onClose }); this.open = false; this.v = { x: 0, z: 0, s: 6 }; this.stale = true;
    const el = (this.el = document.getElementById('city'));
    el.innerHTML = `<canvas class="base"></canvas><canvas class="over"></canvas>
      <header><b>${theme.overhead.native}</b><h2>${theme.overhead.title}</h2><p class="where"></p></header>
      <aside><canvas class="dial" width="300" height="300"></canvas><p class="sky"></p><div class="now"><strong></strong><span></span></div><dl></dl><p class="from"></p></aside>
      <div class="key"><span><i style="background:${LOAD[0]}"></i>Free</span><span><i style="background:${LOAD[1]}"></i>Busy</span><span><i style="background:${LOAD[2]}"></i>Slow</span><span><i style="background:${LOAD[3]}"></i>Jammed</span><em>Traffic is simulated from the hour of day</em></div>
      <div class="bar2"><span class="scale"><i></i><b></b></span><span class="how"></span></div><p class="credit2"></p>`;
    this.$ = (s) => el.querySelector(s); this.base = this.$('.base'); this.over = this.$('.over'); this.dial = this.$('.dial');
    let drag = null;
    el.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => { if (!drag) return; this.v.x -= (e.clientX - drag[0]) * this.v.s; this.v.z -= (e.clientY - drag[1]) * this.v.s; drag = [e.clientX, e.clientY]; this.stale = true; });
    el.addEventListener('pointerup', () => { drag = null; }); el.addEventListener('pointercancel', () => { drag = null; });
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(clamp(e.deltaY, -120, 120) * 0.0022), e.clientX - innerWidth / 2, e.clientY - innerHeight / 2); }, { passive: false });
    addEventListener('resize', () => { this.stale = true; }); world.map.onTile(() => { this.stale = true; });
    // Unpack the overview once: line points in metres, and water as a small picture.
    this.roads = overview.roads.map((g) => g.map((q) => { const p = new Float64Array(q.length); let x = 0, z = 0, x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < q.length; i += 2) { x += q[i]; z += q[i + 1]; const px = (p[i] = x * overview.step), pz = (p[i + 1] = z * overview.step); x0 = Math.min(x0, px); x1 = Math.max(x1, px); z0 = Math.min(z0, pz); z1 = Math.max(z1, pz); } return { p, box: [x0, z0, x1, z1] }; }));
    const w = overview.water, c = (this.water = document.createElement('canvas')); c.width = w.nx; c.height = w.nz; const g = c.getContext('2d'), d = g.createImageData(w.nx, w.nz); let at = 0, on = false;
    for (const run of w.runs) { if (on) for (let i = at; i < at + run; i++) d.data.set([28, 62, 82, 255], i * 4); at += run; on = !on; } g.putImageData(d, 0, 0);
  }

  show(player, blips) { this.player = player; this.blips = blips; this.v = { x: player.x, z: player.z, s: this.lastScale || 2.2 }; this.open = true; this.stale = true; this.side = 0; this.el.classList.add('open'); }
  hide() { if (!this.open) return; this.lastScale = this.v.s; this.open = false; this.el.classList.remove('open'); }
  zoom(k, px = 0, py = 0) { const v = this.v, s = clamp(v.s * k, MIN, MAX); v.x += px * (v.s - s); v.z += py * (v.s - s); v.s = s; this.stale = true; }

  /** Controller and keyboard. */
  input(a, hit, dt, pad, keys) {
    if (hit.city || hit.back || hit.pause) { this.onClose(); return; }
    const step = 620 * this.v.s * dt;
    if (a.moveX || a.moveY) { this.v.x += a.moveX * step; this.v.z -= a.moveY * step; this.stale = true; }
    const z = pad ? a.brake - a.throttle : (keys.has('KeyQ') || keys.has('Minus') ? 1 : 0) - (keys.has('KeyE') || keys.has('Equal') ? 1 : 0); if (z) this.zoom(Math.exp(z * dt * 1.8));
    if (hit.camera) { this.v = { x: this.player.x, z: this.player.z, s: this.v.s > 20 ? 2.2 : 45 }; this.stale = true; }
  }

  size(c) { const r = Math.min(devicePixelRatio || 1, 2), w = Math.round(innerWidth * r), h = Math.round(innerHeight * r); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const g = c.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); return g; }

  drawBase() {
    const g = this.size(this.base), W = innerWidth, H = innerHeight, { s } = this.v, bounds = this.world.map.index.bounds;
    this.v.x = clamp(this.v.x, bounds[0], bounds[2]); this.v.z = clamp(this.v.z, bounds[1], bounds[3]);
    const { x, z } = this.v, X = (v) => (v - x) / s + W / 2, Z = (v) => (v - z) / s + H / 2, x0 = x - (W / 2) * s, x1 = x + (W / 2) * s, z0 = z - (H / 2) * s, z1 = z + (H / 2) * s;
    g.fillStyle = INK; g.fillRect(0, 0, W, H); g.fillStyle = '#171e24'; g.fillRect(X(bounds[0]), Z(bounds[1]), (bounds[2] - bounds[0]) / s, (bounds[3] - bounds[1]) / s);
    const w = overview.water; g.imageSmoothingEnabled = true; g.drawImage(this.water, X(w.x), Z(w.z), (w.nx * w.cell) / s, (w.nz * w.cell) / s);
    const near = s < 7, tiles = near ? [...this.world.map.tiles.values()].filter((t) => t.x < x1 && t.x + t.size > x0 && t.z < z1 && t.z + t.size > z0) : [];
    const path = (p) => { g.moveTo(X(p[0]), Z(p[1])); for (let i = 2; i < p.length; i += 2) g.lineTo(X(p[i]), Z(p[i + 1])); };
    g.globalAlpha = clamp((7 - s) / 2, 0, 1);
    for (const t of tiles) {
      g.fillStyle = '#1a2127'; g.fillRect(X(t.x) - 0.5, Z(t.z) - 0.5, t.size / s + 1, t.size / s + 1);
    }
    for (const t of tiles) for (const a of t.areas) { g.fillStyle = LAND[a.kind] || '#1b2b22'; g.beginPath(); for (let i = 0; i < a.tris.length; i += 6) { g.moveTo(X(a.tris[i]), Z(a.tris[i + 1])); g.lineTo(X(a.tris[i + 2]), Z(a.tris[i + 3])); g.lineTo(X(a.tris[i + 4]), Z(a.tris[i + 5])); g.closePath(); } g.fill(); }
    g.lineCap = g.lineJoin = 'round'; const density = this.live.density;
    for (const t of tiles) for (const r of t.roads) { if (r.cls >= 20 || (r.cls <= 3 && s > 2.5)) continue; g.strokeStyle = r.cls <= 5 ? loadColor(roadLoad(r.cls, r.pts[0], r.pts[1], density)) : r.cls === 11 ? '#2a333b' : '#3a454f'; g.lineWidth = Math.max(0.7, (r.width / s) * (r.cls <= 5 ? 0.55 : 1)); g.beginPath(); path(r.pts); g.stroke(); }
    if (s < 4.5) {
      // Shadows fall away from the real sun; at night roofs glow a little instead.
      const sun = this.live.sky.u.uSun.value, night = this.live.sky.night, k = clamp(1 / Math.max(sun.y, 0.25), 0, 3) * (sun.y > 0 ? 1 : 0), sx = -sun.x * k, sz = -sun.z * k;
      if (k) { g.fillStyle = 'rgba(4,7,10,.42)'; for (const t of tiles) for (const b of t.buildings) { if (b.h < 5) continue; const ox = (sx * b.h) / s, oz = (sz * b.h) / s; g.beginPath(); for (let i = 0, n = b.pts.length; i < n; i += 2) { const j = (i + 2) % n, ax = X(b.pts[i]), az = Z(b.pts[i + 1]), bx = X(b.pts[j]), bz = Z(b.pts[j + 1]); g.moveTo(ax, az); g.lineTo(bx, bz); g.lineTo(bx + ox, bz + oz); g.lineTo(ax + ox, az + oz); g.closePath(); } g.fill('nonzero'); } }
      for (const t of tiles) for (const b of t.buildings) { const v = clamp(b.h / 75, 0, 1), lit = night * (0.25 + v * 0.75); g.fillStyle = b.kind === 8 ? '#4a4d4c' : `rgb(${Math.round(74 + v * 70 + lit * 60)},${Math.round(80 + v * 62 + lit * 30)},${Math.round(86 + v * 48 - lit * 20)})`; g.beginPath(); path(b.pts); g.closePath(); g.fill(); }
      const T = this.world.tower; g.fillStyle = this.css('--saffron'); g.beginPath(); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([u, v], i) => { const [wx, wz] = T.toWorld(u * T.halfW, v * T.halfD); g[i ? 'lineTo' : 'moveTo'](X(wx), Z(wz)); }); g.closePath(); g.fill();
    }
    g.globalAlpha = 1;
    // The region's main roads, coloured by how busy they are. Each piece is a few hundred metres, so jams come and go along a road.
    const wide = [2.6, 2.4, 1.9, 1.2];
    for (let c = 3; c >= 0; c--) {
      if (c === 3 && s > 34) continue;
      if (c <= 3 && s <= 2.5) break;
      for (const { p, box } of this.roads[c]) {
        if (box[0] > x1 || box[2] < x0 || box[1] > z1 || box[3] < z0) continue;
        g.lineWidth = Math.max(0.6, wide[c] * clamp(16 / s, 0.55, 1.8)); g.globalAlpha = c === 3 ? 0.55 : 0.92;
        let i = 0; while (i + 3 < p.length) { const col = loadColor(roadLoad(c, p[i], p[i + 1], density)); g.strokeStyle = col; g.beginPath(); g.moveTo(X(p[i]), Z(p[i + 1])); do { i += 2; g.lineTo(X(p[i]), Z(p[i + 1])); } while (i + 3 < p.length && loadColor(roadLoad(c, p[i], p[i + 1], density)) === col); g.stroke(); }
      }
    }
    g.globalAlpha = 0.8; g.strokeStyle = '#7f8fd6'; g.lineWidth = 1.4; g.setLineDash([5, 4]); g.beginPath(); for (const { p } of this.roads[4]) path(p); g.stroke();
    if (s < 40) { g.globalAlpha = 0.5; g.strokeStyle = '#6a6f74'; g.lineWidth = 1; g.setLineDash([1.5, 3]); g.beginPath(); for (const { p } of this.roads[5]) path(p); g.stroke(); } g.setLineDash([]); g.globalAlpha = 1;
    this.labels(g, X, Z, s, W, H); this.stale = false;
    const pick = [50, 100, 200, 500, 1000, 2000, 5000, 10000].find((m) => m / s > 70) || 10000; this.$('.scale i').style.width = `${pick / s}px`; this.$('.scale b').textContent = pick >= 1000 ? `${pick / 1000} km` : `${pick} m`;
    this.$('.where').textContent = s > 14 ? 'Delhi, Noida and Gurgaon' : s < 4 ? this.world.map.streetName(x, z) || this.world.district(x, z) : this.world.district(x, z);
  }
  css(name) { return (this.vars ??= {})[name] ??= getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

  labels(g, X, Z, s, W, H) {
    const used = [[0, 0, 330, 150], [W - 300, 0, W, 520]], put = (text, x, y, font, color, dot) => {
      if (x < -50 || y < -20 || x > W + 50 || y > H + 20) return; g.font = font; const w = g.measureText(text).width, b = [x - 5, y - 10, x + w + 14, y + 10];
      if (used.some((u) => b[0] < u[2] && b[2] > u[0] && b[1] < u[3] && b[3] > u[1])) return; used.push(b);
      if (dot) { g.fillStyle = INK; g.strokeStyle = dot; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 3.4, 0, 7); g.fill(); g.stroke(); }
      g.textBaseline = 'middle'; g.lineWidth = 3.5; g.strokeStyle = 'rgba(12,16,20,.9)'; g.lineJoin = 'round'; g.strokeText(text, x + 9, y + 1); g.fillStyle = color; g.fillText(text, x + 9, y + 1);
    };
    const ix = this.world.map.index;
    for (const q of this.world.info.gates) if (s < 2.6) put(`Gate ${q.number}`, X(q.x), Z(q.z), '600 13px Khand, sans-serif', '#ffd894', '#ffa51f');
    for (const [name, [px, pz]] of Object.entries(ix.places || {})) if (s > 5) put(name, X(px), Z(pz), '700 19px Khand, sans-serif', '#f3efe6', '#f3efe6');
    if (s > 5) put('Delhi airport', X(AIRPORT.x), Z(AIRPORT.z), '700 16px Khand, sans-serif', '#cfe0ec', '#cfe0ec');
    if (s < 16) for (const q of ix.stations || []) put(q.name, X(q.x), Z(q.z), '500 13px Khand, sans-serif', '#aeb9ee', '#7f8fd6');
  }

  drawOver(time) {
    const g = this.size(this.over), W = innerWidth, H = innerHeight, { x, z, s } = this.v, X = (v) => (v - x) / s + W / 2, Z = (v) => (v - z) / s + H / 2; g.clearRect(0, 0, W, H);
    for (const f of this.live.air) {
      const px = X(f.x), pz = Z(f.z); if (px < -40 || pz < -40 || px > W + 40 || pz > H + 40) continue;
      const hx = Math.sin(f.h), hz = Math.cos(f.h), tail = f.kind === 'high' ? 46 : 28, gr = g.createLinearGradient(px, pz, px - hx * tail, pz - hz * tail); gr.addColorStop(0, 'rgba(207,224,236,.7)'); gr.addColorStop(1, 'rgba(207,224,236,0)');
      g.strokeStyle = gr; g.lineWidth = 1.6; g.beginPath(); g.moveTo(px, pz); g.lineTo(px - hx * tail, pz - hz * tail); g.stroke();
      g.save(); g.translate(px, pz); g.rotate(Math.atan2(hx, -hz)); g.fillStyle = f.kind === 'high' ? '#9fb4c2' : '#f3f7fa'; g.beginPath(); g.moveTo(0, -8); g.lineTo(1.5, -2); g.lineTo(8, 2.5); g.lineTo(8, 4); g.lineTo(1.4, 2); g.lineTo(1, 6); g.lineTo(3.4, 8); g.lineTo(-3.4, 8); g.lineTo(-1, 6); g.lineTo(-1.4, 2); g.lineTo(-8, 4); g.lineTo(-8, 2.5); g.lineTo(-1.5, -2); g.closePath(); g.fill(); g.restore();
      if (s < 45) { g.font = '500 12px Khand, sans-serif'; g.fillStyle = 'rgba(207,224,236,.8)'; g.fillText(`${Math.round(f.y / 100) * 100} m`, px + 12, pz + 4); }
    }
    for (const b of this.blips) { const px = clamp(X(b.x), 16, W - 16), pz = clamp(Z(b.z), 16, H - 16); g.fillStyle = b.color; g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.arc(px, pz, 7, 0, 7); g.fill(); g.stroke(); }
    const p = this.player, px = X(p.x), pz = Z(p.z), r = 12 + (time * 14) % 22; g.strokeStyle = `rgba(255,165,31,${0.7 * (1 - (r - 12) / 22)})`; g.lineWidth = 2; g.beginPath(); g.arc(px, pz, r, 0, 7); g.stroke();
    g.save(); g.translate(px, pz); g.rotate(-p.h + Math.PI); g.fillStyle = this.css('--saffron'); g.strokeStyle = INK; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, -12); g.lineTo(8, 9); g.lineTo(0, 4); g.lineTo(-8, 9); g.closePath(); g.stroke(); g.fill(); g.restore();
  }

  /** The sky as a round chart: centre is straight up, the rim is the horizon, north at the top. */
  drawDial() {
    const c = this.dial, g = c.getContext('2d'), L = this.live, R = 128, sky = L.sky; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 300, 300); g.translate(150, 150);
    const at = (d) => { const l = Math.hypot(d.x, d.z) || 1, r = (Math.acos(clamp(d.y, -1, 1)) / (Math.PI / 2)) * R; return [(d.x / l) * r, (d.z / l) * r]; }, hex = (k) => `#${k.getHexString()}`;
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, R); gr.addColorStop(0, hex(sky.u.uZenith.value)); gr.addColorStop(1, hex(sky.u.uHorizon.value)); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 1.5; for (const r of [R / 3, (R * 2) / 3]) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); } g.strokeStyle = 'rgba(243,239,230,.65)'; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, R, 0, 7); g.stroke();
    g.fillStyle = '#f3efe6'; g.font = '700 21px Khand, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', 0, -R - 11); g.fillText('S', 0, R + 13); g.fillText('E', R + 12, 1); g.fillText('W', -R - 13, 1);
    const spot = (d, r, col) => { if (d.y < 0) return; const [x, y] = at(d); g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
    spot(sky.u.uMoonAt.value, 8, '#dfe6f5'); spot(sky.u.uSun.value, 11, '#ffc54a');
    for (const q of L.up) { spot(q, /^ISS/.test(q.name) ? 5 : 2.6, '#fff'); }
    g.fillStyle = '#cfe0ec'; for (const f of L.air) { const p = this.player, d = { x: f.x - p.x, y: f.y - p.y, z: f.z - p.z }, l = Math.hypot(d.x, d.y, d.z); d.x /= l; d.y /= l; d.z /= l; if (d.y < 0.03) continue; const [x, y] = at(d); g.fillRect(x - 3, y - 3, 6, 6); }
    const n = L.up.length, a = L.air.length, iss = L.up.some((q) => /^ISS/.test(q.name)); this.set('.sky', `${a} aircraft around Delhi${n ? `, ${n} satellites in view${iss ? ', including the space station' : ''}` : ''}`);
  }
  set(q, text) { const e = this.$(q); if (e.textContent !== text) e.textContent = text; }

  drawSide(pad) {
    const L = this.live, w = L.wx, dirs = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'], vis = w.visibilityM;
    this.set('.now strong', w.tempC === null ? '–' : `${Math.round(w.tempC)}°`); this.set('.now span', L.text);
    const rows = [['Can see', vis === null ? '–' : vis >= 9600 ? '10 km or more' : vis >= 1000 ? `${(vis / 1000).toFixed(1)} km` : `${Math.round(vis / 10) * 10} m`], ['Wind', w.windKph < 2 ? 'Calm' : `${Math.round(w.windKph)} km/h${w.windDeg === null ? '' : ` from ${dirs[Math.round(w.windDeg / 45) % 8]}`}`], ['Humidity', w.humidity === null ? '–' : `${w.humidity}%`], ['Roads', `${Math.round(L.density * 100)}% busy`]];
    const html = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join(''); if (html !== this.rows) { this.rows = html; this.$('dl').innerHTML = html; }
    const hhmm = (ms) => new Date(ms).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' });
    this.set('.from', { live: `Real report from Delhi airport, ${hhmm(w.at)}`, simulated: 'Simulated weather for the season', chosen: this.live.forced ? 'Weather set by the story' : 'Weather chosen in Settings', story: 'Weather set by the story' }[L.source]); this.$('.from').classList.toggle('real', L.source === 'live');
    this.set('.how', pad ? 'Left stick move · R2, L2 zoom · Create whole region · ○ close' : 'Drag or W A S D move · Wheel or Q, E zoom · C whole region · M close');
    this.set('.credit2', [`Map data ${this.theme.credit}`, ...L.credits].join(' · '));
  }

  draw(dt, time, pad) {
    if (!this.open) return; this.side -= dt; if (this.side <= 0) { this.side = 0.5; if (this.dens !== this.live.density) { this.dens = this.live.density; this.stale = true; } this.drawSide(pad); this.drawDial(); }
    if (this.stale) this.drawBase(); this.drawOver(time);
  }
}
