// On-screen display and menus, built from plain DOM so it is easy to restyle.

const $ = (sel) => document.querySelector(sel);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const GLYPH = { use: ['△', 'E'], jump: ['□', 'Space'], run: ['✕', 'Shift'], handbrake: ['✕', 'Space'], horn: ['○', 'H'], radio: ['R1', 'R'], camera: ['Create', 'C'], pause: ['Options', 'Esc'], city: ['D-pad ↓', 'M'], time: ['D-pad ↑', 'T'], view: ['L1', 'V'], look: ['D-pad →', 'L'], gas: ['R2', 'W'], brake: ['L2', 'S'], back: ['R3', 'B'] };

export class Hud {
  constructor(theme, world) {
    this.theme = theme; this.pad = false;
    const root = (this.root = $('#hud'));
    root.innerHTML = `
      <div class="place"><div class="district"></div><div class="street"></div><div class="meta"><span class="clock"></span><span class="cash"></span></div></div>
      <div class="map"><canvas width="336" height="336"></canvas><i>N</i></div>
      <div class="task"></div>
      <div class="toasts"></div>
      <div class="offer"><kbd></kbd><span></span></div>
      <div class="prompts"></div>
      <div class="drive"><div class="kmh"><b>0</b><span>km/h</span></div><div class="bar"><i></i></div><div class="car"></div><div class="radio"></div></div>`;
    this.q = (s) => root.querySelector(s);
    this.mapCtx = this.q('.map canvas').getContext('2d');
    this.world = world; this.base = null; this.stale = true;
    world.map.onTile(() => { this.stale = true; });
    this.last = {};
  }
  set(sel, text) { if (this.last[sel] !== text) { this.last[sel] = text; this.q(sel).textContent = text; } }

  /** Paints the map round x,z from the loaded tiles. Redrawn only when the player has moved on or new tiles arrive. */
  drawBase(x, z) {
    const S = 1.5, half = 230, size = half * 2 * S, base = this.base || { c: document.createElement('canvas') };
    const c = base.c; c.width = c.height = size;
    const g = c.getContext('2d'), X = (v) => (v - x + half) * S, Z = (v) => (v - z + half) * S, W = this.world;
    g.fillStyle = '#20262b'; g.fillRect(0, 0, size, size);
    const tiles = [...W.map.tiles.values()].filter((t) => t.x < x + half && t.x + t.size > x - half && t.z < z + half && t.z + t.size > z - half);
    const land = ['#27402c', '#2a3a2c', '#24402a', '#3a3a28', '#1f3c52', '#2c3036', '#4a4334', '#2f4a36', '#2b4630'];
    for (const t of tiles) for (const a of t.areas) {
      g.fillStyle = land[a.kind] || '#2a3a2c'; g.beginPath();
      for (let i = 0; i < a.tris.length; i += 6) { g.moveTo(X(a.tris[i]), Z(a.tris[i + 1])); g.lineTo(X(a.tris[i + 2]), Z(a.tris[i + 3])); g.lineTo(X(a.tris[i + 4]), Z(a.tris[i + 5])); g.closePath(); }
      g.fill();
    }
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const pass of [0, 1]) for (const t of tiles) for (const r of t.roads) {
      const metro = r.cls >= 20, path = r.cls === 11; if ((pass === 1) !== metro) continue;
      g.strokeStyle = metro ? '#19a39a' : path ? '#343b42' : r.cls <= 4 ? '#56616d' : '#434c56'; g.lineWidth = metro ? 3 : Math.max(1.5, r.width * S); g.setLineDash(metro ? [10, 6] : []);
      g.beginPath(); for (let i = 0; i < r.pts.length; i += 2) g[i ? 'lineTo' : 'moveTo'](X(r.pts[i]), Z(r.pts[i + 1])); g.stroke();
    }
    g.setLineDash([]);
    for (const t of tiles) for (const b of t.buildings) {
      g.fillStyle = b.kind === 8 ? '#59544a' : b.shop || b.kind === 3 ? '#8a7350' : b.kind === 1 || b.kind === 9 ? '#6f757c' : b.kind === 2 ? '#55687a' : '#665f56';
      g.beginPath(); for (let i = 0; i < b.pts.length; i += 2) g[i ? 'lineTo' : 'moveTo'](X(b.pts[i]), Z(b.pts[i + 1])); g.closePath(); g.fill();
    }
    const T = W.tower, hw = T.halfW, hd = T.halfD; g.fillStyle = '#e0b56c'; g.beginPath();
    [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].forEach(([lx, lz], i) => { const [wx, wz] = T.toWorld(lx, lz); g[i ? 'lineTo' : 'moveTo'](X(wx), Z(wz)); }); g.closePath(); g.fill();
    g.font = '700 17px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const q of W.info.gates) { g.fillStyle = '#f2c14e'; g.beginPath(); g.arc(X(q.x), Z(q.z), 9, 0, 7); g.fill(); g.fillStyle = '#14181c'; g.fillText(String(q.number), X(q.x), Z(q.z) + 1); }
    this.stale = false;
    return (this.base = { c, S, x, z, P: (v, o) => (v - o + half) * S });
  }
  drawMap(player, blips, heading = player.h) {
    let B = this.base;
    if (!B || Math.hypot(player.x - B.x, player.z - B.z) > 70 || (this.stale && (this.wait = (this.wait || 0) + 1) > 20)) { B = this.drawBase(player.x, player.z); this.wait = 0; }
    const g = this.mapCtx, W = 336, { c, S } = B, zoom = 0.9, px = B.P(player.x, B.x), pz = B.P(player.z, B.z);
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#12161a'; g.fillRect(0, 0, W, W);
    g.translate(W / 2, W / 2); g.scale(zoom, zoom); g.translate(-px, -pz); g.drawImage(c, 0, 0);
    for (const b of blips) {
      let x = B.P(b.x, B.x), z = B.P(b.z, B.z); const dx = x - px, dz = z - pz, lim = (W / 2 - 14) / zoom, m = Math.max(Math.abs(dx), Math.abs(dz));
      if (m > lim) { x = px + (dx / m) * lim; z = pz + (dz / m) * lim; }
      g.fillStyle = b.color; g.strokeStyle = '#0b0d10'; g.lineWidth = 3; g.beginPath(); g.arc(x, z, 9, 0, 7); g.fill(); g.stroke();
    }
    g.translate(px, pz); g.rotate(-heading + Math.PI);
    g.fillStyle = '#fff'; g.strokeStyle = '#0b0d10'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -15); g.lineTo(10, 11); g.lineTo(0, 5); g.lineTo(-10, 11); g.closePath(); g.fill(); g.stroke();
  }

  update(s) {
    this.set('.district', s.district); this.set('.street', s.street);
    const hh = Math.floor(s.hour), mm = Math.floor((s.hour % 1) * 60);
    this.set('.clock', `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`);
    this.set('.cash', `${this.theme.currency}${s.cash.toLocaleString('en-IN')}`);
    this.q('.drive').classList.toggle('on', s.driving);
    if (s.driving) { this.set('.kmh b', String(Math.round(s.kmh))); this.q('.bar i').style.width = Math.min(100, s.rev * 100) + '%'; this.set('.car', s.car); this.set('.radio', s.radio ? `♪ ${s.radio}` : 'Radio off'); }
    this.set('.task', s.task || ''); this.q('.task').classList.toggle('on', !!s.task);
    const key = s.prompts.map((p) => p.join()).join('|') + this.pad;
    if (key !== this.promptKey) { this.promptKey = key; this.q('.prompts').innerHTML = s.prompts.map(([a, label]) => `<div><kbd class="${this.pad ? 'pad' : ''}">${GLYPH[a][this.pad ? 0 : 1]}</kbd>${label}</div>`).join(''); }
    this.q('.offer').classList.toggle('on', !!s.offer);
    if (s.offer) { this.set('.offer span', s.offer); this.set('.offer kbd', GLYPH.use[this.pad ? 0 : 1]); this.q('.offer kbd').classList.toggle('pad', this.pad); }
    this.drawMap(s.player, s.blips, s.heading);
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
      ['Camera view', s.view === 'first' ? 'First person' : 'Third person', () => { s.view = s.view === 'first' ? 'third' : 'first'; this.on.settings('view'); }],
      ['Graphics', ['Low', 'Medium', 'High', 'Ultra'][s.quality] || 'High', (d) => { s.quality = (s.quality + d + 4) % 4; this.on.settings('quality'); }],
      ['Sound volume', Math.round(s.volume * 100) + '%', (d) => { s.volume = Math.max(0, Math.min(1, +(s.volume + d * 0.1).toFixed(1))); this.on.settings(); }],
      ['Controller vibration', onoff(s.vibration), () => { s.vibration = !s.vibration; this.on.settings(); if (s.vibration) this.on.rumble(); }],
      ['Camera speed', s.sensitivity.toFixed(1) + '×', (d) => { s.sensitivity = Math.max(0.4, Math.min(2, +(s.sensitivity + d * 0.2).toFixed(1))); this.on.settings(); }],
      ['Flip camera up and down', onoff(s.invertY), () => { s.invertY = !s.invertY; this.on.settings(); }],
      ['Weather', ['Automatic', 'Clear', 'Haze', 'Fog', 'Rain'][s.weather], (d) => { s.weather = (s.weather + d + 5) % 5; this.on.settings('live'); }],
      ['Real weather from the internet', onoff(s.live), () => { s.live = !s.live; this.on.settings('live'); }],
      ['Clock', s.clock ? 'Real Noida time' : 'Story', () => { s.clock = !s.clock; this.on.settings('live'); }],
      ['Back', '', () => this.show(this.from)],
    ];
    if (this.page === 'controls') return [['Back', '', () => this.show(this.from)]];
    if (this.page === 'pause') return [['Resume', '', () => this.on.resume()], ['Settings', '', () => this.show('settings')], ['Controls', '', () => this.show('controls')], ...(this.on.story ? [[...this.on.storyItem(), () => this.on.story()]] : []), ...this.night(), ['Back to start point', '', () => this.on.reset()]];
    return [['Play', '', () => this.on.play()], ...this.night(), ['Settings', '', () => this.show('settings')], ['Controls', '', () => this.show('controls')]];
  }
  /** The dated night, when the game has one. It can be played on any day. */
  night() { return this.on.eventItem ? [[...this.on.eventItem(), () => this.on.event()]] : []; }
  show(page) {
    if (page === 'settings' || page === 'controls') { if (this.page === 'title' || this.page === 'pause') this.from = this.page; }
    this.page = page; this.index = 0; this.open = true; this.rootEl.className = 'open ' + page; this.paint();
  }
  hide() { this.open = false; this.rootEl.className = ''; }
  paint() {
    const t = this.theme, items = this.items(), title = this.page === 'title';
    const controls = `<div class="keys"><table>
      <tr><th></th><th>PlayStation controller</th><th>Keyboard and mouse</th></tr>
      <tr><td>Move, steer</td><td>Left stick</td><td>W A S D</td></tr><tr><td>Look around</td><td>Right stick</td><td>Mouse</td></tr>
      <tr><td>Run</td><td>Hold ✕</td><td>Shift</td></tr><tr><td>Jump</td><td>□</td><td>Space</td></tr>
      <tr><td>Open or close a door, get in or out</td><td>△</td><td>E</td></tr><tr><td>Accelerate, brake and reverse</td><td>R2, L2</td><td>W, S</td></tr>
      <tr><td>Handbrake</td><td>✕</td><td>Space</td></tr><tr><td>Horn</td><td>○</td><td>H</td></tr>
      <tr><td>Radio</td><td>R1</td><td>R</td></tr><tr><td>Look behind</td><td>Press right stick</td><td>B</td></tr>
      <tr><td>First or third person</td><td>L1</td><td>V</td></tr><tr><td>Camera distance</td><td>Create</td><td>C</td></tr><tr><td>Skip time ahead</td><td>D-pad up</td><td>T</td></tr>
      <tr><td>Change the look</td><td>D-pad right</td><td>L</td></tr><tr><td>Talk, choose a reply</td><td>△, then D-pad and ✕</td><td>E, then W S and Enter, or 1 to 4</td></tr><tr><td>City from above</td><td>D-pad down</td><td>M</td></tr><tr><td>Pause</td><td>Options</td><td>Esc</td></tr></table></div>`;
    this.rootEl.innerHTML = `<div class="panel">
      ${title ? `<div class="native">${t.titleNative}</div><h1>${t.title}</h1><p class="tag">${t.tagline}</p>` : `<h2>${{ pause: 'Paused', settings: 'Settings', controls: 'Controls' }[this.page]}</h2>`}
      ${this.page === 'controls' ? controls : ''}
      <div class="items">${items.map(([label, value], i) => `<button data-i="${i}" class="${i === this.index ? 'sel' : ''}"><span>${label}</span>${value ? `<em>‹ ${value} ›</em>` : ''}</button>`).join('')}</div>
      <p class="credit">${this.page === 'pause' && t.perf ? `${t.perf}. ` : ''}${t.credit ? `Map data ${t.credit}` : ''}${this.credits?.().map((c) => ` · ${c}`).join('') || ''}</p>
      <p class="padline">${this.padName ? `Controller connected: ${this.padName}` : 'To use a controller, pair it with this computer, then press any button on it.'}</p></div>`;
  }
  setPadName(name) { this.padName = name; if (this.open) this.paint(); }
  activate(dir) { const it = this.items()[this.index]; if (!it) return; it[2](dir); if (this.open) this.paint(); this.on.tick(); }
  /** Drive the menu from the action state. */
  input(hit) {
    if (this.page === 'controls' && (hit.down || hit.up)) { this.rootEl.querySelector('.keys').scrollTop += hit.down ? 90 : -90; return; }   // the list can be taller than the window
    const n = this.items().length;
    if (hit.down) { this.index = (this.index + 1) % n; this.paint(); this.on.tick(); }
    if (hit.up) { this.index = (this.index + n - 1) % n; this.paint(); this.on.tick(); }
    if (hit.ok) this.activate(1);
    else if (hit.right && this.items()[this.index][1]) this.activate(1);
    else if (hit.left && this.items()[this.index][1]) this.activate(-1);
    else if (hit.back) { if (this.page === 'settings' || this.page === 'controls') this.show(this.from); else if (this.page === 'pause') this.on.resume(); }
  }
}
