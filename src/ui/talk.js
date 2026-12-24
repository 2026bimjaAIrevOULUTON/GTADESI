// The conversation panel: who is speaking, the line typed out, and the choices. Plain DOM like the rest of the display.
const el = (tag, cls) => { const e = document.createElement(tag); e.className = cls; return e; };
const MARIGOLD = '<svg viewBox="-12 -12 24 24" aria-hidden="true"><g>' + Array.from({ length: 10 }, (_, i) => `<ellipse cx="0" cy="-7" rx="3.4" ry="4.6" transform="rotate(${i * 36})"/>`).join('') + '</g><circle r="5"/></svg>';

export class TalkPanel {
  constructor(fill, onLetter = () => {}) {
    this.fill = fill; this.onLetter = onLetter; this.root = document.getElementById('talk');
    this.who = el('div', 'who'); this.line = el('p', 'line'); this.list = el('div', 'choices'); this.meter = el('div', 'meter'); this.more = el('div', 'more');
    this.root.append(this.meter, this.who, this.line, this.list, this.more); this.key = null; this.text = ''; this.shown = 0;
  }
  get typing() { return this.shown < this.text.length; }
  finish() { this.shown = this.text.length; }
  /** Call each frame while a Talk is running. cast gives names and colours; vibe is null or { value, max, pass }. */
  update(dt, talk, cast, vibe, pad) {
    const key = talk.id + ':' + talk.line;
    if (key !== this.key) { this.key = key; this.text = this.fill(talk.text); this.shown = 0; this.listKey = null; const c = cast[talk.node.who]; this.who.textContent = this.fill(c.name); this.root.style.setProperty('--who', c.color); }
    const before = Math.floor(this.shown); this.shown = Math.min(this.text.length, this.shown + dt * 46);
    if (Math.floor(this.shown / 3) !== Math.floor(before / 3)) this.onLetter(talk.node.who);
    this.line.textContent = this.text.slice(0, Math.floor(this.shown));
    const ch = this.typing ? null : talk.choices, lk = ch ? `${key}:${talk.pick}` : '';
    if (lk !== this.listKey) { this.listKey = lk; this.list.replaceChildren(...(ch || []).map((c, i) => { const b = el('div', 'choice' + (i === talk.pick ? ' sel' : '')); const n = el('b', ''); n.textContent = i + 1; const s = el('span', ''); s.textContent = this.fill(c.text); b.append(n, s); return b; })); }
    const hint = this.typing ? '' : ch ? (pad ? '✕ bolo' : 'Enter bolo · W S chuno') : pad ? '✕ aage' : 'Enter aage'; if (this.more.textContent !== hint) this.more.textContent = hint;
    const mk = vibe ? `${vibe.value}/${vibe.max}` : ''; if (mk !== this.meterKey) { this.meterKey = mk; this.meter.innerHTML = vibe ? `<span>Manjari ka mood</span>${Array.from({ length: vibe.max }, (_, i) => `<i class="${i < vibe.value ? 'on' : ''}${i === vibe.pass - 1 ? ' pass' : ''}">${MARIGOLD}</i>`).join('')}` : ''; }
    this.root.classList.add('on');
  }
  hide() { this.root.classList.remove('on'); this.key = null; }
}

/** The eye that fills while somebody is noticing you, and a fade to black with a caption. */
export class StealthHud {
  constructor() { this.root = document.getElementById('watch'); this.fadeEl = document.getElementById('fade'); this.root.innerHTML = '<svg viewBox="0 0 64 36" aria-hidden="true"><path d="M2 18C12 5 22 2 32 2s20 3 30 16C52 31 42 34 32 34S12 31 2 18Z"/><circle cx="32" cy="18" r="9"/></svg><div><i></i></div><span></span>'; this.bar = this.root.querySelector('i'); this.note = this.root.querySelector('span'); }
  update(on, level, note) { this.root.classList.toggle('on', on); this.root.classList.toggle('hot', level > 0.55); this.bar.style.width = `${Math.round(level * 100)}%`; if (this.note.textContent !== note) this.note.textContent = note; }
  fade(on, text = '') { this.fadeEl.classList.toggle('on', on); if (on) this.fadeEl.textContent = text; }
}
