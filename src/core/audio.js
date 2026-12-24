// All sound is synthesised here, so the game ships no audio files.
import { clamp } from './math.js';

const SCALE = [0, 1, 4, 5, 7, 8, 11]; // a raga-Bhairav-like scale for the radio tune
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

export class Audio {
  constructor() { this.ctx = null; this.volume = 0.8; this.radioOn = false; this.station = 0; this.quiet = false; }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());
    this.master = c.createGain(); this.master.gain.value = this.volume;
    const comp = c.createDynamicsCompressor(); this.master.connect(comp); comp.connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // Engine: two detuned saws through a low-pass that opens with revs.
    this.eng = { g: c.createGain(), f: c.createBiquadFilter(), o1: c.createOscillator(), o2: c.createOscillator() };
    this.eng.o1.type = 'sawtooth'; this.eng.o2.type = 'square'; this.eng.f.type = 'lowpass'; this.eng.g.gain.value = 0;
    this.eng.o1.connect(this.eng.f); this.eng.o2.connect(this.eng.f); this.eng.f.connect(this.eng.g); this.eng.g.connect(this.master);
    this.eng.o1.start(); this.eng.o2.start();

    this.skid = this.loop(900, 'bandpass', 1.2); this.wind = this.loop(500, 'lowpass', 0.7);
    this.city = this.loop(260, 'lowpass', 0.5); this.city.g.gain.value = 0.05;

    this.rain = this.loop(2600, 'highpass', 0.3);

    this.hornG = c.createGain(); this.hornG.gain.value = 0; this.hornG.connect(this.master);
    for (const f of [415, 523]) { const o = c.createOscillator(); o.type = 'square'; o.frequency.value = f; const lp = c.createBiquadFilter(); lp.frequency.value = 2200; o.connect(lp); lp.connect(this.hornG); o.start(); }

    this.radioG = c.createGain(); this.radioG.gain.value = 0; this.radioG.connect(this.master);
    this.beat = 0; this.nextBeat = c.currentTime + 0.1; this.phrase = [0, 2, 4, 2, 5, 4, 2, 1];
    this.nextAmbient = c.currentTime + 4;
  }

  loop(freq, type, q) {
    const c = this.ctx, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this.noise; src.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
    src.connect(f); f.connect(g); g.connect(this.master); src.start();
    return { f, g };
  }

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }
  suspend(on) { if (this.ctx) on ? this.ctx.suspend() : this.ctx.resume(); }

  /** A short burst of filtered noise or tone: thumps, steps, clicks. */
  blip({ freq = 200, dur = 0.12, gain = 0.3, type = 'noise', slide = 1, q = 1, out }) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime, g = c.createGain();
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    g.connect(out || this.master);
    if (type === 'noise') {
      const s = c.createBufferSource(), f = c.createBiquadFilter();
      s.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
      s.connect(f); f.connect(g); s.start(t, Math.random()); s.stop(t + dur);
    } else {
      const o = c.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
      o.connect(g); o.start(t); o.stop(t + dur);
    }
  }
  step(run) { this.blip({ freq: 320 + Math.random() * 200, dur: 0.06, gain: run ? 0.1 : 0.06, q: 0.8 }); }
  crash(force) { const g = clamp(force / 14, 0.08, 0.8); this.blip({ freq: 140, dur: 0.3, gain: g, q: 0.5 }); this.blip({ freq: 90, dur: 0.22, gain: g, type: 'sine', slide: 0.4 }); this.blip({ freq: 2400, dur: 0.12, gain: g * 0.35, q: 2 }); }
  door() { this.blip({ freq: 180, dur: 0.1, gain: 0.3, q: 1.5 }); this.blip({ freq: 70, dur: 0.12, gain: 0.3, type: 'sine', slide: 0.6 }); }
  chime(up = true) { const n = up ? [72, 76, 79] : [67, 64]; n.forEach((m, i) => setTimeout(() => this.blip({ freq: mtof(m), dur: 0.35, gain: 0.14, type: 'triangle' }), i * 90)); }
  /** One syllable of a talking voice: each speaker has their own pitch. */
  voice(pitch) { this.blip({ freq: pitch * (0.92 + Math.random() * 0.2), dur: 0.055, gain: 0.05, type: 'triangle', slide: 0.86 }); }
  sneeze() { this.blip({ freq: 520, dur: 0.18, gain: 0.12, type: 'triangle', slide: 1.7 }); setTimeout(() => { this.blip({ freq: 2600, dur: 0.32, gain: 0.5, q: 0.6 }); this.blip({ freq: 640, dur: 0.25, gain: 0.2, type: 'sawtooth', slide: 0.4 }); }, 190); }
  /** Foam settling: the only sound left when everything else is off. */
  fizz() { this.blip({ freq: 5200 + Math.random() * 2600, dur: 0.09, gain: 0.012 + Math.random() * 0.014, q: 3 }); }
  tick() { this.blip({ freq: 1500, dur: 0.03, gain: 0.07, type: 'square' }); }

  toggleRadio() { this.radioOn = !this.radioOn; if (this.radioOn) this.station = (this.station + 1) % 2; this.blip({ freq: 3000, dur: 0.08, gain: 0.05, q: 4 }); return this.radioOn; }

  /** Called every frame with what the player is doing. */
  update(s) {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    const t = c.currentTime, set = (p, v, k = 0.06) => p.setTargetAtTime(v, t, k);
    if (s.driving) {
      const rev = clamp(0.12 + s.rev, 0, 1.2);
      set(this.eng.o1.frequency, 38 + rev * 105); set(this.eng.o2.frequency, 19.2 + rev * 52.5);
      set(this.eng.f.frequency, 240 + rev * 1500 + s.throttle * 500); set(this.eng.g.gain, 0.05 + s.throttle * 0.05 + rev * 0.03);
    } else set(this.eng.g.gain, 0, 0.15);
    set(this.skid.g.gain, s.driving ? clamp(s.slip, 0, 1) * 0.16 : 0); set(this.skid.f.frequency, 800 + s.speed * 12);
    set(this.wind.g.gain, s.driving ? clamp(s.speed / 40, 0, 1) * 0.1 : 0);
    set(this.rain.g.gain, (s.rain || 0) * (s.indoors ? 0.02 : 0.07), 0.4);
    set(this.hornG.gain, s.horn ? 0.1 : 0, 0.012);
    set(this.city.g.gain, this.quiet ? 0.002 : 0.03 + 0.025 * (1 - s.night), 0.4);
    const music = this.quiet ? 0 : this.radioOn && s.driving ? 0.5 : s.club || 0; // the club plays the second station
    set(this.radioG.gain, music, 0.2);

    // Far-off horns, so the district sounds lived in.
    if (t > this.nextAmbient && !this.quiet) {
      this.nextAmbient = t + 3 + Math.random() * 9;
      const f = 330 + Math.random() * 260, n = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) setTimeout(() => this.blip({ freq: f, dur: 0.14 + Math.random() * 0.25, gain: 0.012 + Math.random() * 0.012, type: 'square' }), i * 230);
    }
    // Radio: an original generative loop, scheduled a little ahead of time.
    if (s.club) this.station = 1;
    const playing = this.radioOn || s.club > 0;
    while (playing && this.nextBeat < t + 0.2) { this.playBeat(this.beat++, this.nextBeat); this.nextBeat += (this.station ? 0.19 : 0.25); }
    if (!playing) this.nextBeat = t + 0.1;
  }

  playBeat(i, t) {
    const c = this.ctx, out = this.radioG, s = i % 16, root = this.station ? 50 : 45;
    const tone = (m, dur, gain, type, cut = 2500) => {
      const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
      o.type = type; o.frequency.setValueAtTime(mtof(m), t); f.type = 'lowpass'; f.frequency.value = cut;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
      o.connect(f); f.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
    };
    const drum = (f0, f1, dur, gain) => {
      const o = c.createOscillator(), g = c.createGain(); o.type = 'sine';
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
    };
    const hat = (gain) => {
      const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      src.buffer = this.noise; f.type = 'highpass'; f.frequency.value = 7000;
      g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.05);
      src.connect(f); f.connect(g); g.connect(out); src.start(t, Math.random()); src.stop(t + 0.07);
    };
    if (s % 8 === 0 || s === 11) drum(150, 42, 0.32, 0.5);            // low drum
    if ([3, 6, 10, 13, 14].includes(s)) drum(420, 300, 0.09, 0.2);   // tabla-like high tap
    if (s === 4 || s === 12) drum(260, 120, 0.14, 0.28);
    if (s % 2 === 0) hat(s % 4 === 2 ? 0.07 : 0.035);
    if (s % 4 === 0) tone(root - 12 + [0, 0, 5, 7][Math.floor(i / 16) % 4], 0.5, 0.2, 'triangle', 600);
    if (s === 0 && Math.floor(i / 16) % 2 === 0) {                   // nudge the tune along
      const k = Math.floor(Math.random() * 8); this.phrase[k] = clamp(this.phrase[k] + (Math.random() < 0.5 ? -1 : 1), 0, 9);
    }
    if (s % 2 === 0 && (s !== 14 || i % 32 > 16)) {
      const deg = this.phrase[(s / 2) % 8], m = root + 12 + SCALE[deg % 7] + 12 * Math.floor(deg / 7);
      tone(m, this.station ? 0.22 : 0.4, 0.085, this.station ? 'sawtooth' : 'triangle', this.station ? 1800 : 3000);
    }
    if (s === 0) for (const d of [0, 2, 4]) tone(root + SCALE[d] + [0, 0, 5, 7][Math.floor(i / 16) % 4] % 5, 1.6, 0.035, 'sawtooth', 900);
  }
}
