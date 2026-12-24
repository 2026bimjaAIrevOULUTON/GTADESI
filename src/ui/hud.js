// On-screen display and menus, built from plain DOM so it is easy to restyle.
import { EDGE, N, PITCH, ROAD, BLOCK, roadAt, blockCentre, METRO } from '../world/layout.js';

const $ = (sel) => document.querySelector(sel);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const GLYPH = { use: ['△', 'F'], jump: ['□', 'Space'], run: ['✕', 'Shift'], handbrake: ['✕', 'Space'], horn: ['○', 'H'], radio: ['R1', 'R'], camera: ['Create', 'C'], pause: ['Options', 'Esc'], time: ['D-pad ↑', 'T'], look: ['D-pad →', 'V'], gas: ['R2', 'W'], brake: ['L2', 'S'], back: ['R3', 'B'] };

export class Hud {
  constructor(theme, world) {
    this.theme = theme; this.pad = false;
    const root = (this.root = $('#hud'));
    root.innerHTML = `
      <div class="place"><div class="district"></div><div class="street"></div><div class="meta"><span class="clock"></span><span class="cash"></span></div></div>
      <div class="map"><canvas width="336" height="336"></canvas><i>N</i></div>
      <div class="task"></div>
      <div class="toasts"></div>
      <div class="prompts"></div>
      <div class="drive"><div class="kmh"><b>0</b><span>km/h</span></div><div class="bar"><i></i></div><div class="car"></div><div class="radio"></div></div>`;
    this.q = (s) => root.querySelector(s);
    this.mapCtx = this.q('.map canvas').getContext('2d');
    this.base = this.drawBase(world.layout);
    this.last = {};
  }
  set(sel, text) { if (this.last[sel] !== text) { this.last[sel] = text; this.q(sel).textContent = text; } }

  drawBase(L) {
    const S = 2, size = (EDGE + 6) * 2 * S, c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'), P = (v) => (v + EDGE + 6) * S;
    g.fillStyle = '#1b2026'; g.fillRect(0, 0, size, size);
    g.fillStyle = '#39424c'; for (let i = 0; i <= N; i++) { g.fillRect(P(roadAt(i) - ROAD), 0, ROAD * 2 * S, size); g.fillRect(0, P(roadAt(i) - ROAD), size, ROAD * 2 * S); }
    const tint = { S: '#27402c', T: '#2b3138', O: '#28323d', M: '#33302b', P: '#234a2f', F: '#2c2c30', C: '#3a3327' };
    for (const b of L.blocks) { g.fillStyle = tint[b.type]; g.fillRect(P(b.cx - BLOCK), P(b.cz - BLOCK), BLOCK * 2 * S, BLOCK * 2 * S); }
    for (const b of L.buildings) { g.fillStyle = b.style === 'glass' ? '#55687a' : b.style === 'resi' ? '#6a6f76' : '#7a6f60'; g.fillRect(P(b.x - b.w / 2), P(b.z - b.d / 2), b.w * S, b.d * S); }
    for (const b of L.footprints) { g.fillStyle = '#c9a56a'; g.fillRect(P(b.x - b.w / 2), P(b.z - b.d / 2), b.w * S, b.d * S); }
    g.strokeStyle = '#19a39a'; g.lineWidth = 3; g.setLineDash([10, 6]); g.beginPath(); g.moveTo(0, P(roadAt(METRO))); g.lineTo(size, P(roadAt(METRO))); g.stroke();
    return { c, S, P };
  }
  drawMap(player, blips) {
    const g = this.mapCtx, W = 336, { c, S, P } = this.base, zoom = 0.62;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#12161a'; g.fillRect(0, 0, W, W);
    g.translate(W / 2, W / 2); g.scale(zoom, zoom); g.translate(-P(player.x), -P(player.z)); g.drawImage(c, 0, 0);
    for (const b of blips) {
      let x = P(b.x), z = P(b.z); const dx = x - P(player.x), dz = z - P(player.z), lim = (W / 2 - 14) / zoom, m = Math.max(Math.abs(dx), Math.abs(dz));
      if (m > lim) { x = P(player.x) + (dx / m) * lim; z = P(player.z) + (dz / m) * lim; }
      g.fillStyle = b.color; g.strokeStyle = '#0b0d10'; g.lineWidth = 3; g.beginPath(); g.arc(x, z, 9, 0, 7); g.fill(); g.stroke();
    }
    g.translate(P(player.x), P(player.z)); g.rotate(-player.h + Math.PI);
    g.fillStyle = '#fff'; g.strokeStyle = '#0b0d10'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -15); g.lineTo(10, 11); g.lineTo(0, 5); g.lineTo(-10, 11); g.closePath(); g.fill(); g.stroke();
  }

  update(s) {
    this.set('.district', this.theme.district); this.set('.street', s.street);
    const hh = Math.floor(s.hour), mm = Math.floor((s.hour % 1) * 60);
    this.set('.clock', `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`);
    this.set('.cash', `${this.theme.currency}${s.cash.toLocaleString('en-IN')}`);
    this.q('.drive').classList.toggle('on', s.driving);
    if (s.driving) { this.set('.kmh b', String(Math.round(s.kmh))); this.q('.bar i').style.width = Math.min(100, s.rev * 100) + '%'; this.set('.car', s.car); this.set('.radio', s.radio ? `♪ ${s.radio}` : 'Radio off'); }
    this.set('.task', s.task || ''); this.q('.task').classList.toggle('on', !!s.task);
    const key = s.prompts.map((p) => p.join()).join('|') + this.pad;
    if (key !== this.promptKey) { this.promptKey = key; this.q('.prompts').innerHTML = s.prompts.map(([a, label]) => `<div><kbd class="${this.pad ? 'pad' : ''}">${GLYPH[a][this.pad ? 0 : 1]}</kbd>${label}</div>`).join(''); }
    this.drawMap(s.player, s.blips);
  }
  toast(text, kind = '') {
    const t = el('div', 'toast ' + kind, text); this.q('.toasts').append(t);
    setTimeout(() => t.classList.add('out'), 3600); setTimeout(() => t.remove(), 4300);
  }
  setPad(on) { this.pad = on; document.body.classList.toggle('pad', on); }
}

/** Title and pause menus. Works with mouse, keyboard and controller. */
export class Menu {
  constructor(theme, settings, on) {
    this.theme = theme; this.s = settings; this.on = on; this.rootEl = $('#menu'); this.index = 0; this.page = 'title'; this.open = true;
    this.rootEl.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) { this.index = +b.dataset.i; this.activate(1); } });
    this.rootEl.addEventListener('mousemove', (e) => { const b = e.target.closest('[data-i]'); if (b && +b.dataset.i !== this.index) { this.index = +b.dataset.i; this.paint(); } });
    this.show('title');
  }
  items() {
    const s = this.s, onoff = (v) => (v ? 'On' : 'Off');
    if (this.page === 'settings') return [
      ['Graphics', ['Low', 'Medium', 'High'][s.quality], (d) => { s.quality = (s.quality + d + 3) % 3; this.on.settings('quality'); }],
      ['Sound volume', Math.round(s.volume * 100) + '%', (d) => { s.volume = Math.max(0, Math.min(1, +(s.volume + d * 0.1).toFixed(1))); this.on.settings(); }],
      ['Controller vibration', onoff(s.vibration), () => { s.vibration = !s.vibration; this.on.settings(); if (s.vibration) this.on.rumble(); }],
      ['Camera speed', s.sensitivity.toFixed(1) + '×', (d) => { s.sensitivity = Math.max(0.4, Math.min(2, +(s.sensitivity + d * 0.2).toFixed(1))); this.on.settings(); }],
      ['Flip camera up and down', onoff(s.invertY), () => { s.invertY = !s.invertY; this.on.settings(); }],
      ['Back', '', () => this.show(this.from)],
    ];
    if (this.page === 'controls') return [['Back', '', () => this.show(this.from)]];
    if (this.page === 'pause') return [['Resume', '', () => this.on.resume()], ['Settings', '', () => this.show('settings')], ['Controls', '', () => this.show('controls')], ['Back to start point', '', () => this.on.reset()]];
    return [['Play', '', () => this.on.play()], ['Settings', '', () => this.show('settings')], ['Controls', '', () => this.show('controls')]];
  }
  show(page) {
    if (page === 'settings' || page === 'controls') { if (this.page === 'title' || this.page === 'pause') this.from = this.page; }
    this.page = page; this.index = 0; this.open = true; this.rootEl.className = 'open ' + page; this.paint();
  }
  hide() { this.open = false; this.rootEl.className = ''; }
  paint() {
    const t = this.theme, items = this.items(), title = this.page === 'title';
    const controls = `<div class="controls"><table>
      <tr><th></th><th>PlayStation controller</th><th>Keyboard and mouse</th></tr>
      <tr><td>Move, steer</td><td>Left stick</td><td>W A S D</td></tr><tr><td>Look around</td><td>Right stick</td><td>Mouse</td></tr>
      <tr><td>Run</td><td>Hold ✕</td><td>Shift</td></tr><tr><td>Jump</td><td>□</td><td>Space</td></tr>
      <tr><td>Get in or out</td><td>△</td><td>F</td></tr><tr><td>Accelerate, brake and reverse</td><td>R2, L2</td><td>W, S</td></tr>
      <tr><td>Handbrake</td><td>✕</td><td>Space</td></tr><tr><td>Horn</td><td>○</td><td>H</td></tr>
      <tr><td>Radio</td><td>R1</td><td>R</td></tr><tr><td>Look behind</td><td>Press right stick</td><td>B</td></tr>
      <tr><td>Camera distance</td><td>Create</td><td>C</td></tr><tr><td>Skip time ahead</td><td>D-pad up</td><td>T</td></tr>
      <tr><td>Change the look</td><td>D-pad right</td><td>V</td></tr><tr><td>Pause</td><td>Options</td><td>Esc</td></tr></table></div>`;
    this.rootEl.innerHTML = `<div class="panel">
      ${title ? `<div class="native">${t.titleNative}</div><h1>${t.title}</h1><p class="tag">${t.tagline}</p>` : `<h2>${{ pause: 'Paused', settings: 'Settings', controls: 'Controls' }[this.page]}</h2>`}
      ${this.page === 'controls' ? controls : ''}
      <div class="items">${items.map(([label, value], i) => `<button data-i="${i}" class="${i === this.index ? 'sel' : ''}"><span>${label}</span>${value ? `<em>‹ ${value} ›</em>` : ''}</button>`).join('')}</div>
      <p class="padline">${this.padName ? `Controller connected: ${this.padName}` : 'To use a controller, pair it with this computer, then press any button on it.'}</p></div>`;
  }
  setPadName(name) { this.padName = name; if (this.open) this.paint(); }
  activate(dir) { const it = this.items()[this.index]; if (!it) return; it[2](dir); if (this.open) this.paint(); this.on.tick(); }
  /** Drive the menu from the action state. */
  input(hit) {
    const n = this.items().length;
    if (hit.down) { this.index = (this.index + 1) % n; this.paint(); this.on.tick(); }
    if (hit.up) { this.index = (this.index + n - 1) % n; this.paint(); this.on.tick(); }
    if (hit.ok) this.activate(1);
    else if (hit.right && this.items()[this.index][1]) this.activate(1);
    else if (hit.left && this.items()[this.index][1]) this.activate(-1);
    else if (hit.back) { if (this.page === 'settings' || this.page === 'controls') this.show(this.from); else if (this.page === 'pause') this.on.resume(); }
  }
}
