// Runs one conversation from laalbahi.story.js. No graphics here, so it can be tested on its own.
export class Talk {
  /** on(act) hears every node and choice action, and may return the name of a node to go to instead. */
  constructor(nodes, { at = 'start', on = () => {}, vibe = () => {} } = {}) {
    this.nodes = nodes; this.on = on; this.vibe = vibe; this.over = false; this.pick = 0; this.detour = null; this.go(at);
  }
  go(id) {
    const node = id && this.nodes[id];
    if (!node) { this.over = true; return; }
    this.id = id; this.node = node; this.lines = Array.isArray(node.text) ? node.text : [node.text]; this.line = 0; this.pick = 0;
  }
  get text() { return this.lines[this.line]; }
  /** Choices are offered with the last line of a node. */
  get choices() { return this.line === this.lines.length - 1 ? this.node.choices || null : null; }
  move(d) { const c = this.choices; if (c) this.pick = (this.pick + d + c.length) % c.length; }
  /** Next line, or the picked choice. */
  next(pick = this.pick) {
    if (this.over) return;
    if (this.line < this.lines.length - 1) { this.line++; return; }
    const n = this.node; let to = n.to;
    if (n.choices) {
      const c = n.choices[pick]; if (!c) return;
      if (c.vibe !== undefined) this.vibe(c.vibe);
      to = (c.act && this.on(c.act)) || c.to;
    } else if (this.detour) { to = this.detour; this.detour = null; }       // the mood ran out: the reply still lands first
    else if (n.act) to = this.on(n.act) || to;
    this.go(to);
  }
}
