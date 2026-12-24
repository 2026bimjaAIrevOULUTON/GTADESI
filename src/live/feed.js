// Fetches the small files that .github/workflows/live-feed.yml publishes. Never throws and never blocks the game:
// with no internet, or a feed that is off or broken, it returns what was saved last, or nothing.
const KEY = 'gtadesi.live.v1';

export class Feed {
  constructor(base, { fetcher = globalThis.fetch?.bind(globalThis), storage, now = Date.now } = {}) {
    this.base = base; this.fetcher = fetcher; this.now = now;
    try { this.storage = storage === undefined ? globalThis.localStorage : storage; } catch { this.storage = null; }
    try { this.saved = JSON.parse(this.storage?.getItem(KEY)) || {}; } catch { this.saved = {}; }
    this.next = {};
  }
  /** The named file if a copy no older than maxAge (ms) is to hand. Its age is counted from its own `at` time. */
  get(name, maxAge) { const d = this.saved[name]; return d && typeof d.at === 'number' && Math.abs(this.now() - d.at) < maxAge ? d : null; }
  /** Asks for a newer copy, at most once per `every` ms, waiting longer after each failure. */
  async refresh(name, every) {
    const n = (this.next[name] ??= { at: 0, fails: 0 });
    if (!this.base || !this.fetcher || this.now() < n.at || globalThis.navigator?.onLine === false) return false;
    n.at = this.now() + every;
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 8000);
    try {
      const r = await this.fetcher(`${this.base}${name}.json`, { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!r.ok) throw new Error(String(r.status));
      const d = await r.json(); if (typeof d?.at !== 'number') throw new Error('not a feed file');
      this.saved[name] = d; n.fails = 0;
      try { this.storage?.setItem(KEY, JSON.stringify(this.saved)); } catch { /* full or private: keep it in memory */ }
      return true;
    } catch { n.at = this.now() + every * Math.min(8, 2 ** n.fails++); return false; } finally { clearTimeout(timer); }
  }
}
