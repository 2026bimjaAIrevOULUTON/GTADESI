// "Jhilmil Ki Christmas": one warm, silly night at the club, open on 25 December and from the menu on any day.
// The story and its conversations are data in src/story/events.js. This file stages them with Laal Bahi's club, cast
// and talk panel, on progress of its own: no money, no story flags, only two keepsakes in the flat.
import * as THREE from 'three';
import { EVENTS, eventsOn } from '../story/events.js';
import { CAST, TALKS } from './laalbahi.story.js';
import { createCast } from '../entities/cast.js';
import { santa, santaBeard, dressUp } from '../entities/costume.js';
import { Place, buildPlace } from '../world/places.js';
import { clamp } from '../core/math.js';

const E = EVENTS.find((e) => e.id === 'christmas');
export const NAMES = { ...CAST, wife: { name: '{wife}', color: '#8fe0b0' }, inspector: { name: 'Inspector saab', color: '#d9b56a' } };
export const ORDER = ['suit', 'form', 'permit', 'snow', 'moth', 'parcel', 'inspector', 'gift'];
const HOUR = { suit: 20.5, form: 20.6, permit: 20.8, snow: 21.2, moth: 21.5, parcel: 21.6, inspector: 22, gift: 22.6 };
const fresh = () => ({ stage: 'suit', stamp: false, bucket: false, sign: false, clue: false, snow: 0, choice: null });

/** The parcels in the game's own language. The story file has the same facts in English. */
export const PARCELS = {
  heavy: { shake: 'Dhapp. Ya kainchi hai, ya bahut chhota hathauda.', listen: 'Lohe ki awaaz. Do dhaar. Kainchi hai.', no: 'Yeh Masterji ki kainchi hai. Khol di toh mera agla suit bhi haadsa hoga.' },
  soft: { shake: 'Kuch nahi. Ekdum naram.', listen: 'Oon. Kisi ne Shambhu ji ke liye nayi monkey cap buni hai.', no: 'Monkey cap se kisi ko khatra nahi. Sirf fashion ko.' },
  round: { shake: 'Gudup.', listen: 'Achaar. Nimbu ka. Aam ka nahi.', no: 'Titu ka achaar hai. Isko haath lagaya toh Titu mujhe lagayega.' },
  flat: { shake: 'Kharr kharr.', listen: 'Photo frame. Lovely ki photo hai. Lovely ke liye.', no: 'Lovely ne Lovely ko Lovely ki photo di hai. Khatarnak hai, par illegal nahi.' },
  light: { shake: 'Sookhi khankhanahat. Jaise moti hon.', listen: 'Size ke hisaab se bahut halka hai. Aur Moth ne saans rok li hai.' },
};
const COLORS = [0xb51224, 0xc2182c, 0xa81020, 0xbd1426, 0xb01628], BEATS = 8, GAP = 1.9, SLACK = 0.24;
const AT = [[-1.45, 4.3], [-0.95, 5.35], [0.1, 5.7], [1.05, 5.25], [1.45, 4.2]];         // parcels round the tree, in the club's frame
const TREE = [0, 4.2], DESK = [-5.35, -6.95];

/** The conversation for picking up one parcel. */
export function parcelTalk(p) {
  const L = PARCELS[p.id], picks = [{ text: 'Hilao', to: 'shake' }, { text: '{wife} ko sunao', to: 'listen' }, { text: 'Yahi hai.', act: `pick:${p.id}`, to: 'no' }, { text: 'Wapas rakh do' }];
  return {
    start: { who: 'player', text: `Tag pe likha hai: "${p.tag}".`, choices: picks },
    shake: { who: 'player', text: L.shake, choices: picks }, listen: { who: 'wife', mood: 'amused', text: L.listen, choices: picks },
    no: { who: 'player', text: L.no || 'Yahi hai.' },
  };
}

export class Christmas {
  /** m: the LaalBahi mission, which lends its cast places, talk panel, fades and camera shots. */
  constructor(m, saved) {
    this.m = m; this.g = m.g; this.s = { ...fresh(), ...(saved?.s || {}) }; this.on = false; this.seen = saved?.seen || 0; this.kept = saved?.kept || false;
    this.people = null; this.suit = null; this.beat = null; this.hush = null; this.cut = null; this.look = -1; this.t = 0; this.run = 0; this.dropped = null; this.tape = 0; this.level = 0; this.flash = 0;
    this.keep = this.buildKeepsakes(); this.keep.visible = this.kept;
    if (saved?.on) this.begin();
  }
  data() { return { on: this.on, seen: this.seen, kept: this.kept, s: this.s }; }
  /** True on 25 December until the night has been opened once that year. */
  due(now = new Date()) { return !this.on && this.seen !== now.getFullYear() && eventsOn(now).includes(E); }
  item() { return [this.on ? 'Christmas night: leave' : eventsOn().includes(E) ? `Tonight: ${E.title}` : `Play ${E.title}`, '']; }
  toggle() { if (this.on) this.stop(); else this.start(); }
  get busy() { return !!(this.beat || this.hush || this.cut); }
  get inside() { return ORDER.indexOf(this.s.stage) >= ORDER.indexOf('snow'); }

  // ---------- opening and closing the night ----------
  start() {
    const { g, m } = this; if (g.player.vehicle) g.player.exit(g.scene); m.leaveInterior(); this.s = fresh(); if (eventsOn().includes(E)) this.seen = new Date().getFullYear(); this.begin();
    m.through(E.title, () => { m.stand(g.places.back, 0.4, 5.6, Math.PI); g.hud.toast('25 December. Raghu club ke peeche khada hai, aur uske haath mein ek laal suit hai.'); }); g.save();
  }
  begin() {
    const { g, m } = this; this.on = true; m.event = this; this.home = { people: m.people, talks: m.talks, names: m.names };
    if (!this.people) this.build();
    for (const n of Object.values(m.people)) n.c.root.visible = false; for (const q of m.guards) q.body.root.visible = q.cone.visible = false;
    m.people = this.people; m.names = NAMES; this.levelTo(this.s.snow); this.level = this.s.snow; m.setDoor(false);
    for (const b of Object.values(m.bunches)) b.removeFromParent(); m.inHand.visible = false; m.watch.update(false, 0, '');
    this.deco.forEach((d) => { d.visible = true; }); this.solid.forEach((b) => { b.y0 = 0; b.y1 = b.tall; }); this.stage(this.s.stage, false);
  }
  stop() {
    if (!this.on) return; const { g, m } = this; m.leaveInterior(); this.close(); g.save();
  }
  close() {
    const { g, m } = this; this.on = false; m.event = null; this.beat = this.hush = this.cut = null; document.body.classList.remove('scene'); m.shot = null; m.watch.update(false, 0, ''); m.watch.root.classList.remove('beat');
    for (const n of Object.values(this.people)) n.c.root.visible = false; Object.assign(m, this.home); this.deco.forEach((d) => { d.visible = false; }); this.solid.forEach((b) => { b.y0 = b.y1 = -1; });
    this.unsuit(); this.pickUpBeard(); g.audio.quiet = false; g.places.club.power = 1; m.crowd.forEach((n) => { n.c.dance = n.beat ?? n.c.dance; }); this.door.visible = false; m.dress();
  }
  unsuit() { this.suit?.off(); this.suit = null; }
  /** Moves everybody to where this part of the night needs them. */
  stage(stage, save = true) {
    const { g } = this, P = g.places, s = this.s; s.stage = stage; const n = ORDER.indexOf(stage), club = this.inside;
    if (n > 0 && !this.suit) this.suit = santa(g.player.person); if (this.suit) this.suit.foam.visible = n >= ORDER.indexOf('moth');
    const out = {
      ravi: [P.back, 1.35, 2.2, -0.15], wife: [P.back, 2.7, 2.7, -0.6], titu: [P.back, -1.05, 1.25, 0], lovely: [P.back, -2.5, 3, 0.4],
      masterji: [P.tailor, 0, -0.55, 0], chhaya: [P.flowers, 1.95, 0.35, 0], shambhu: [P.flowers, -2.9, 1.2, 0.2], manjari: [P.inn, 0.1, -1.05, 0],
    }, inn = {
      ravi: [P.club, -2.4, -5.1, 0], wife: [P.club, ...DESK, 0], lovely: [P.club, -7.9, -1, -1.2], titu: [P.club, 7.6, 3.6, -0.6], masterji: [P.club, -2.9, 6.5, 0.6 + Math.PI], shambhu: [P.club, 2.9, 6.5, -0.6 + Math.PI], manjari: [P.club, 6.7, 1.9, -1.1], chhaya: [P.club, -4.6, 5.6, 1.9],
      moth: s.choice === 'moth' && stage !== 'inspector' ? null : [P.club, 2.9, 4.6, -1.5], inspector: n >= ORDER.indexOf('inspector') ? [P.club, -8.7, 1.4, -1.9] : null,
    };
    if (stage === 'permit') out.ravi = out.wife = null;
    for (const [id, who] of Object.entries(this.people)) this.put(who, (club ? inn : out)[id]);
    if (stage === 'inspector' || stage === 'gift') { this.put(this.people.lovely, [P.club, -7.3, -1.9, -1.9]); if (s.choice === 'moth') this.put(this.people.moth, null); }
    this.parcels.forEach((p, i) => { p.visible = !(E.parcels[i].wrong && s.choice); }); this.crown.visible = s.choice === 'moth';
    if (save) g.save();
  }
  put(who, spot) {
    who.here = !!spot; if (!spot) { who.c.root.visible = false; who.y = 1e4; return; }
    const [place, lx, lz, turn] = spot, [x, z] = place.toWorld(lx, lz), y = place.indoor ? place.y : this.g.world.groundAt(x, z);
    Object.assign(who, { x, y, z, h: place.heading + turn, place: place.indoor ? place : null }); who.c.root.position.set(x, y, z); who.c.root.rotation.y = who.h;
  }

  // ---------- what the words set off ----------
  say(name, at = 'start') { this.m.talks = { ...TALKS, ...E.talks, parcel: this.look >= 0 ? parcelTalk(E.parcels[this.look]) : null }; this.m.say(name, at); }
  act(a) {
    const { g, m, s } = this, [verb, arg] = a.split(':'), good = (t) => g.hud.toast(t, 'good');
    const errand = (k) => { s[k] = true; g.audio.chime(true); if (s.stamp && s.bucket && s.sign) { m.after = () => { this.stage('snow'); good('Form poora ho gaya. Ab snow chahiye. Club ke andar jao.'); }; } else g.save(); };
    switch (verb) {
      case 'suit': m.after = () => m.through('Paanch minute baad', () => { this.stage('form'); g.audio.chime(true); g.hud.toast('Suit do size bada hai. Dadhi elastic pe hai.'); }); break;
      case 'form': m.after = () => { this.stage('permit'); g.hud.toast('Santa bhaag nahi sakta. Dadhi gir jayegi.'); }; break;
      case 'stamp': case 'bucket': case 'sign': errand(verb); break;
      case 'snow': m.after = () => this.startBeat(); break;
      case 'parcel': if (arg) break; m.after = () => { this.stage('parcel'); g.hud.toast(E.parcels.length + ' parcel. Ek galat. Tag padho, hilao, ya {wife} ko sunao.'.replace('{wife}', g.theme.names.wife)); }; break;
      case 'clueChhaya': s.clue = true; good('Suraag: ek parcel ki gaanth galat hai. Tag dhyaan se padho.'); g.save(); break;
      case 'pick': if (!E.parcels.find((p) => p.id === arg).wrong) { g.audio.chime(false); return null; } m.after = () => this.say('found'); return 'stop';
      case 'passed': m.after = () => { this.stage('gift'); good('Permission mil gayi. Ab apni wali ka gift.'); }; break;
      case 'silence': m.after = () => this.startHush(); return 'stop';
      case 'done': m.after = () => { this.say('raviEnd'); m.after = () => this.goHome(); }; break;
    }
    if (a === 'parcel:drain' || a === 'parcel:moth') { s.choice = arg; m.after = () => { this.stage('inspector'); g.audio.door(); g.hud.toast(arg === 'drain' ? 'Naali ne sab nigal liya. Aur darwaze pe koi khada hai.' : 'Moth cake se pehle nikal gaya. Aur darwaze pe koi khada hai.'); }; }
    return null;
  }

  // ---------- what the player can do ----------
  action() {
    const { g, m, s } = this, p = g.player, P = g.places, list = [], here = m.where, st = s.stage;
    const add = (x, z, r, label, run) => { const d = Math.hypot(x - p.x, z - p.z); if (d < r) list.push({ d, label, run }); }, local = (place, lx, lz, r, label, run) => add(...place.toWorld(lx, lz), r, label, run);
    const chat = (id, name, talk = id, r = 2.4) => { const n = this.people[id]; if (n.here && Math.abs(n.y - p.y) < 2) add(n.x, n.z, r, `Baat karo: ${name}`, () => this.say(talk)); };
    if (this.dropped) { add(this.dropped.position.x, this.dropped.position.z, 1.9, 'Dadhi uthao', () => { this.pickUpBeard(); g.audio.tick(); g.hud.toast('Izzat wapas.'); }); return list[0] || null; }
    if (!here) {
      if (p.y > 3) return null;
      if (st === 'suit') chat('ravi', 'Raghu'); if (st === 'form') chat('lovely', 'Lovely');
      if (st === 'permit') { if (!s.stamp) chat('masterji', 'Masterji', 'masterji', 2.6); if (!s.bucket) chat('shambhu', 'Shambhu ji'); if (!s.sign) local(P.shop, 0, 1.3, 1.8, 'Mallika Boutique mein jao', () => m.enterShop()); }
      if (this.inside) local(P.back, 0, 1.6, 2, 'Party mein jao', () => m.through('Club Jhilmil', () => m.stand(P.club, -12, 7.4, Math.PI)));
    } else if (here === P.inn) { if (!s.sign) chat('manjari', 'Mallika', 'manjari', 2.7); local(P.inn, 0, 3.2, 1.3, 'Baahar jao', () => m.exitTo('shop')); }
    else if (here === P.club) {
      if (st === 'snow') chat('wife', g.theme.names.wife, 'sukritiDesk', 2.6); if (st === 'moth') chat('moth', 'Moth'); if (st === 'gift') chat('wife', g.theme.names.wife, 'gift', 2.6);
      if (st === 'inspector') chat('inspector', 'Inspector', 'inspector', 2.6); if (st === 'parcel' && !s.clue) chat('chhaya', 'Chhaya didi', 'chhaya', 2);
      if (st === 'parcel') AT.forEach(([x, z], i) => local(P.club, x, z, 1.5, 'Parcel uthao', () => this.lift(i)));
      local(P.club, -12, 8.2, 1.4, 'Baahar niklo', () => m.through('', () => m.stand(P.back, 0.6, 2.4)));
    }
    return list.sort((a, b) => a.d - b.d)[0] || null;
  }
  lift(i) { const { g } = this, p = g.player, [x, z] = g.places.club.toWorld(...AT[i]); this.look = i; p.h = Math.atan2(x - p.x, z - p.z); p.speed = 0; p.sync(); this.say('parcel'); }

  goal() {
    const { g, m, s } = this, P = g.places, st = s.stage, here = m.where, spot = (id) => ({ x: this.people[id].x, z: this.people[id].z }), at = (p, lz = 1.6) => { const [x, z] = p.toWorld(0, lz); return { x, z }; };
    if (this.cut) return { text: '', targets: [] };
    if (this.dropped) return { text: 'Dadhi gir gayi. Wapas uthao', targets: [{ x: this.dropped.position.x, z: this.dropped.position.z }] };
    if (st === 'suit') return { text: 'Club Jhilmil ke peeche Raghu se milo', targets: [spot('ravi')] };
    if (st === 'form') return { text: 'Lovely se milo', targets: [spot('lovely')] };
    if (st === 'permit') {
      if (here === P.inn) return { text: s.sign ? 'Baahar jao' : 'Mallika se signature lo', targets: [] };
      const t = []; if (!s.sign) t.push(at(P.shop)); if (!s.stamp) t.push(spot('masterji')); if (!s.bucket) t.push(spot('shambhu'));
      t.sort((a, b) => Math.hypot(a.x - g.player.x, a.z - g.player.z) - Math.hypot(b.x - g.player.x, b.z - g.player.z));
      return { text: `Permit: Masterji ka stamp, Shambhu ji ki balti, Mallika ka signature · ${3 - t.length}/3`, targets: t };
    }
    if (here !== P.club) return { text: 'Club Jhilmil ke andar jao', targets: [at(P.back)] };
    return { text: { snow: `Sound desk pe ${g.theme.names.wife} se milo`, moth: 'Moth ka chehra safed hai. Tree ke paas usse baat karo', parcel: s.clue ? 'Tree ke neeche galat parcel dhoondo' : 'Galat parcel dhoondo. Chhaya didi ne parcel lapete the', inspector: 'Inspector ko andar bulao. Muskurao', gift: `${g.theme.names.wife} ko uska gift do` }[st], targets: [] };
  }

  // ---------- the snow: hit the board as the bar fills ----------
  startBeat() { this.beat = { n: 0, t: -0.8, hits: 0, note: 'Bar bharte hi dabao' }; this.g.player.h = this.g.places.club.heading + 0.7; this.g.player.sync(); }
  stepBeat(dt, hit) {
    const { g, m } = this, B = this.beat, press = hit.ok || hit.use || hit.click; B.t += dt;
    const next = (ok, note) => {
      B.n++; B.t -= GAP; B.note = note; if (ok) { B.hits++; this.flash = 1; g.audio.crash(2); g.audio.chime(true); g.input.rumble(0.7, 0.9, 140); this.levelTo(0.25 + (0.75 * B.hits) / BEATS); } else g.audio.tick();
      if (B.n >= BEATS) { this.s.snow = 0.25 + (0.75 * B.hits) / BEATS; this.levelTo(this.s.snow); const h = B.hits; this.beat = null; m.shot = null; m.watch.root.classList.remove('beat'); m.watch.update(false, 0, ''); this.stage('moth'); g.hud.toast(h >= 6 ? 'Poora Jhilmil safed! Raghu ro raha hai. Khushi se.' : h >= 3 ? 'Snow gir rahi hai. Foam hai, par dil se.' : 'Thodi si snow. Thodi si izzat. Chalega.', 'good'); }
    };
    if (B.t >= 0.2) { if (press) { if (Math.abs(B.t - GAP) <= SLACK) next(true, 'Drop!'); else { B.t = GAP; next(false, 'Jaldi thi!'); } } else if (B.t > GAP + SLACK) next(false, 'Late!'); }
    if (!this.beat) return;
    m.watch.root.classList.add('beat'); m.watch.update(true, clamp(B.t / GAP, 0, 1), `${g.input.usingPad ? '✕' : 'E'} · ${B.note} · ${B.hits}/${BEATS}`); this.shoot(-6.6, 2.9, -6.6, 1.2, 0.9, 1.6, 62);
  }
  levelTo(v) { this.want = v; }

  // ---------- one minute of silence ----------
  startHush() {
    const { g, m } = this; this.hush = { t: 0 }; g.audio.quiet = true; this.phones.visible = true; m.crowd.forEach((n) => { n.beat ??= n.c.dance; n.c.dance = 0; });
    const [x, z] = g.places.club.toWorld(DESK[0] + 0.85, DESK[1] + 0.45); g.player.place(x, z, g.places.club.heading - 0.5, g.places.club.y);
  }
  stepHush(dt, hit) {
    const { g, m } = this, H = this.hush; H.t += dt; const k = clamp(H.t / 22, 0, 1), e = k * k * (3 - 2 * k);
    if (Math.random() < dt * 5) g.audio.fizz(); this.shoot(-4.5 + e * 1.2, 1.75 + e * 0.6, -4.7 + e * 1.9, -4.95, 1.25, -6.7, 46);
    if (H.t > 22 || (H.t > 4 && (hit.ok || hit.use))) { this.hush = null; m.shot = null; g.audio.quiet = false; m.crowd.forEach((n) => { n.c.dance = n.beat; }); this.say('gift', 'after'); }
  }
  /** A camera shot given in the club's own frame. */
  shoot(x, y, z, tx, ty, tz, fov) { const C = this.g.places.club, [a, b] = C.toWorld(x, z), [c, d] = C.toWorld(tx, tz); this.m.shot = { x: a, y: C.y + y, z: b, tx: c, ty: C.y + ty, tz: d, fov }; }

  // ---------- home ----------
  goHome() {
    const { g, m } = this, T = g.world.tower;
    m.through('Ghar. Raat ke ek baje.', () => {
      this.unsuit(); this.phones.visible = false; const [x, z] = T.toWorld(5.6, 3.4); g.player.place(x, z, T.heading + Math.PI / 2, T.home.y); g.state.camYaw = T.heading + Math.PI / 2; g.state.camPitch = 0.1; g.state.hour = 1; this.cut = { t: 0 }; this.door.visible = this.keep.visible = true;
    });
  }
  stepCut(dt) {
    const { g, m } = this, K = this.cut, T = g.world.tower, y = T.home.y; if (!m.trans) K.t += dt;
    const shut = clamp((K.t - 0.7) / 1.6, 0, 1), swing = shut === 1 ? Math.sin((K.t - 2.3) * 6.5) * 0.55 * Math.exp(-(K.t - 2.3) * 0.8) : -0.12 * shut;
    this.leaf.rotation.y = (1 - shut * shut) * 0.8; this.hung.rotation.x = swing; if (shut === 1 && !K.shut) { K.shut = true; g.audio.door(); }
    const [x, z] = T.toWorld(6.2, 4.5), [a, b] = T.toWorld(8.95, 2.7); m.shot = { x, y: y + 1.5, z, tx: a, ty: y + 1.1, tz: b, fov: 40 };
    if (K.t > 6.6 && !K.out) { K.out = true; m.through('Merry Christmas', () => this.finish()); }
  }
  finish() {
    const { g } = this; this.kept = true; this.keep.visible = true; this.close(); g.state.camDist = 0; g.save();
    setTimeout(() => g.hud.toast('Ghar mein do nayi cheezein hain: peetal ka haathi, aur table pe ek cassette.', 'good'), 1200);
  }
  /** The cassette in the flat, any day after the party. */
  keepsake() {
    if (!this.kept || this.tape > 0) return null; const { player: p, world } = this.g, T = world.tower; if (Math.abs(p.y - T.home.y) > 0.6 || !T.contains(p.x, p.z)) return null;
    const near = (lx, lz) => { const [x, z] = T.toWorld(lx, lz); return Math.hypot(x - p.x, z - p.z); };
    if (near(5.2, 6.4) < 1.5) return { label: 'Cassette chalao: "Ek minute, 25 December"', run: () => { this.tape = 60; this.g.audio.tick(); this.g.audio.quiet = true; this.g.hud.toast('...'); } };
    if (near(8.7, 3.5) < 1) return { label: 'Haathi dekho', run: () => { this.g.audio.tick(); this.g.hud.toast('Tag: "Ab har darwaza khula rahega."'); } };
    return null;
  }
  tick(dt) { if (this.tape <= 0) return; this.tape -= dt; if (Math.random() < dt * 4) this.g.audio.fizz(); if (this.tape <= 0) { this.g.audio.quiet = false; this.g.hud.toast('Noida ka sabse shaant minute. Khatam.'); } }

  // ---------- each step ----------
  update(dt, hit) {
    const { g, m, s } = this, P = g.places, p = g.player, here = m.where, club = here === P.club, st = s.stage; this.t += dt; if (!this.cut) g.state.hour = HOUR[st];
    if (!m.talk) { if (this.look >= 0 && !m.trans) { this.look = -1; } }
    if (this.beat) this.stepBeat(dt, hit); else if (this.hush) this.stepHush(dt, hit); else if (this.cut) this.stepCut(dt); if (!this.on) return;
    document.body.classList.toggle('scene', !!(this.cut || this.hush));                     // nothing on screen but the moment
    this.runCheck(dt, here); this.flash = Math.max(0, this.flash - dt * 1.8); this.level += (this.want - this.level) * Math.min(1, dt * 1.5);
    P.club.power = this.hush ? 0.55 : 1 + this.flash * 0.9;
    // The parcel in Santa's hands: raise it where the camera can read it.
    const lifted = m.talk && m.talk.nodes.no && this.look >= 0; p.person.pose = lifted ? 'take' : 'rest';
    this.parcels.forEach((q, i) => {
      const [x, z] = AT[i]; if (!lifted || i !== this.look) { q.position.set(x, 0, z); q.rotation.set(0, i * 1.3, 0); return; }
      const [lx, lz] = P.club.toLocal(p.x + Math.sin(p.h) * 0.52, p.z + Math.cos(p.h) * 0.52), k = m.talk.id === 'shake' && m.panel.typing ? Math.sin(this.t * 34) * 0.05 : 0; q.position.set(lx + k, 1.12 + k * 0.6, lz); q.rotation.set(0.25, p.h - P.club.heading, k * 2);
    });
    if (lifted) { const c = Math.cos(p.h), n = Math.sin(p.h); m.shot = { x: p.x - n * 0.75 - c * 0.55, y: p.y + 1.85, z: p.z - c * 0.75 + n * 0.55, tx: p.x + n * 0.6, ty: p.y + 1.15, tz: p.z + c * 0.6, fov: 48 }; }
    m.key.intensity = m.shot && m.talk ? (lifted ? 0.9 : here === P.inn ? 1.2 : here ? 2.6 : 1.5 + 3 * g.sky().night) : 0; if (lifted) m.key.position.set(p.x + Math.sin(p.h) * 1.4, p.y + 2.3, p.z + Math.cos(p.h) * 1.4);
    if (this.hush) { const [x, z] = P.club.toWorld(-4.6, -5.4); m.key.position.set(x, P.club.y + 2.4, z); m.key.intensity = 2.4; }
    this.animate(dt, here, club);
  }
  /** Santa may not run. Ask the elastic. */
  runCheck(dt, here) {
    const p = this.g.player; if (this.s.stage !== 'permit' || !this.suit || this.dropped || p.vehicle || here) { this.run = 0; return; }
    this.run = p.speed > 4 ? this.run + dt : Math.max(0, this.run - dt); if (this.run < 1.2) return;
    this.run = 0; this.suit.beard.visible = false; const b = (this.dropped = santaBeard()); b.scale.setScalar(1.25); b.rotation.x = -1.2; b.position.set(p.x, p.y + 0.12, p.z); this.g.scene.add(b); this.g.audio.sneeze(); this.g.hud.toast('Dadhi gir gayi! Ek bachcha dekh raha hai.');
  }
  pickUpBeard() { this.dropped?.removeFromParent(); this.dropped = null; if (this.suit) this.suit.beard.visible = true; }
  animate(dt, here, club) {
    const { g, m } = this, P = g.places, p = g.player, night = g.sky().night;
    m.views.inn.group.visible = here === P.inn; m.views.club.group.visible = club; for (const [k, v] of Object.entries(m.views)) if (!P[k].indoor || P[k] === here) v.update(night);
    m.views.club.mats.glow.color.setScalar(this.hush ? 0.45 : 0.85 + 0.25 * Math.sin(m.t * 6.6) + this.flash);
    for (const n of Object.values(this.people)) {
      n.c.root.visible = n.here && (n.place ? n.place === here : !here && Math.hypot(n.x - p.x, n.z - p.z) < 90); if (!n.c.root.visible) continue;
      if (!m.talk) { const close = Math.hypot(n.x - p.x, n.z - p.z) < 5; n.c.lookAt(close ? p.x : null, p.z); if (n.id === 'manjari') { n.c.pose = 'hip'; n.c.mood = 'amused'; } if (n.id === 'wife') n.c.mood = this.hush ? 'surprised' : 'amused'; }
      n.c.animate(dt, 0, 'ground');
    }
    m.crowd.forEach((n, i) => { n.c.root.visible = club && i < 9;                    // tonight the desk is hers, so the DJ has the night off
      if (n.c.root.visible) n.c.animate(dt, 0, 'ground'); });
    if (this.extras.lovely?.bow) this.extras.lovely.bow.flash.color.setHex(Math.sin(this.t * 7) > 0 ? 0xff3a55 : 0x3affa0);
    for (const d of this.deco) d.visible = d === this.inner ? club : !here && (d !== this.bucket || !this.s.bucket); this.outsideView.update(night);
    if (!club) return;
    this.bulbs.material.color.setScalar(this.hush ? 0.9 : 0.75 + 0.35 * Math.sin(this.t * 3));
    // Falling foam: the number of flakes follows how well the drops were hit.
    const a = this.flakes.geometry.attributes.position, n = Math.floor(a.count * this.level); this.flakes.geometry.setDrawRange(0, n);
    for (let i = 0; i < n; i++) { let y = a.getY(i) - dt * (0.42 + (i % 7) * 0.06); if (y < 0.03) y += 4.2; a.setXYZ(i, a.getX(i) + Math.sin(this.t * 0.9 + i) * dt * 0.12, y, a.getZ(i)); } a.needsUpdate = true;
    this.drift.scale.set(1, Math.max(0.01, this.level), 1); this.drift.visible = this.level > 0.05;
  }

  // ---------- building it, once ----------
  build() {
    const { g, m } = this, P = g.places, C = P.club, club = m.views.club.group;
    const wear = { ravi: { horns: true }, wife: { coat: true, tinsel: true }, lovely: { shawl: { color: 0xc98a3a, spots: true }, bow: true }, manjari: { shawl: { color: 0xa3142a } }, moth: { crown: true }, titu: { hat: true }, shambhu: {}, masterji: {}, chhaya: { shawl: { color: 0x7a3a5a } }, inspector: {} };
    const change = { lovely: { top: 0xa3142a, legs: 0xa3142a }, manjari: { sari: 0x121218, blouse: 0x0c0c10, top: 0x121218, sleeve: 0x121218, kurta: true }, moth: { top: 0xb8c0c8 } };
    this.people = {}; this.extras = {};
    for (const [id, things] of Object.entries(wear)) { const c = createCast(id, g.packs, change[id]); this.extras[id] = c.torso ? dressUp(c, things) : {}; g.scene.add(c.root); this.people[id] = { id, c, x: 0, y: 0, z: 0, h: 0, place: null, here: false }; }
    this.phones = dressUp(this.people.wife.c, { phones: true }).phones; this.phones.visible = false;

    // Drawn with the same boxes and boards as the other places, but only while the night is on.
    const inside = new Place({ name: 'Christmas', x: C.x, z: C.z, y: C.y, heading: C.heading, hw: C.hw, hd: C.hd, indoor: true }), GL = { mat: 'glow', solid: false }, bulbs = [0xff4a3a, 0xffd34d, 0x4ad0ff, 0x6aff8a, 0xff7ac0];
    inside.label(0, 3.75, 8.86, 0, -1, 7.4, 0.95, '#7a0f1c', [['MERRY CHRISTMAS', 120, '#ffe9b0'], ['Snow · Santa · Samosa', 66, '#ffffff']]).label(-7.6, 2.5, -8.86, 0, 1, 2.6, 0.8, '#0f3a2a', [['SNOW MACHINE', 104, '#ffffff'], ['Foam hai. Khaana mana hai.', 60, '#ffe9b0']]);
    inside.box(0, 0, 6.95, 2.8, 0.72, 0.62, 0xb51224, { mat: 'cloth' }).box(0, 0.72, 6.95, 2.9, 0.03, 0.7, 0xf6f3ec, { mat: 'cloth' });                      // dinner, sitting down
    for (let i = 0; i < 5; i++) { inside.box(-1.1 + i * 0.55, 0.75, 6.92, 0.3, 0.02, 0.3, 0xdfe5ea, { solid: false }); for (let k = 0; k < 3; k++) inside.box(-1.18 + i * 0.55 + k * 0.08, 0.77, 6.9 + (k % 2) * 0.07, 0.07, 0.07, 0.07, 0xc98a3a, { solid: false }); }
    inside.box(5.1, 0, -5.5, 0.9, 0.9, 0.7, 0x2f6f8f).box(5.1, 0.9, -5.4, 0.36, 0.36, 0.7, 0xb8bec2, { solid: false }).box(5.1, 0.55, -5.14, 0.5, 0.12, 0.02, 0xffffff, GL);     // the foam machine
    inside.box(DESK[0], 0, DESK[1] + 0.62, 1.1, 0.86, 0.4, 0x1c1826).box(DESK[0], 0.86, DESK[1] + 0.62, 1, 0.04, 0.34, 0x4fd6ff, GL);                                             // the sound desk
    for (const [x0, x1, z0, z1] of [[-13, 13, 8.7, 8.7], [-6.8, 13, -3.6, 8.6], [-6.8, 5.8, 8.6, -3.6]]) for (let i = 0; i <= 26; i++) { const u = i / 26; inside.box(x0 + (x1 - x0) * u, 3.35 - Math.sin(((u * 3) % 1) * Math.PI) * 0.4, z0 + (z1 - z0) * u, 0.07, 0.09, 0.07, bulbs[i % 5], GL); }
    const view = buildPlace(inside, g.tex); view.update(1); view.group.position.set(0, 0, 0); view.group.rotation.y = 0;
    const grid = C.grid, solid = (x, z, sx, sz, h) => { const b = grid.add(x, z, sx, sz, h, 0); b.tall = h; b.y0 = b.y1 = -1; return b; };
    this.solid = [solid(...TREE, 1.1, 1.1, 2.6), solid(0, 6.95, 2.8, 0.62, 0.75), solid(5.1, -5.5, 0.9, 0.7, 1.2), solid(DESK[0], DESK[1] + 0.62, 1.1, 0.4, 0.9)];

    const tree = new THREE.Group(), leaf = new THREE.MeshStandardMaterial({ color: 0x1c5a34, roughness: 0.9, flatShading: true }); tree.position.set(TREE[0], 0, TREE[1]);
    const add = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); tree.add(o); return o; };
    add(new THREE.CylinderGeometry(0.11, 0.14, 0.5, 10), new THREE.MeshStandardMaterial({ color: 0x5a3a22 }), 0, 0.25, 0); [[0.98, 1.1, 0.9], [0.76, 1, 1.55], [0.52, 0.9, 2.15]].forEach(([r, h, y]) => add(new THREE.ConeGeometry(r, h, 14), leaf, 0, y, 0));
    add(new THREE.OctahedronGeometry(0.15).scale(1, 1.35, 0.5), new THREE.MeshBasicMaterial({ color: 0xffe27a }), 0, 2.72, 0);
    const M = new THREE.Matrix4(), col = new THREE.Color(); this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.036, 8, 6), new THREE.MeshBasicMaterial(), 78);
    for (let i = 0; i < 78; i++) { const u = i / 78, y = 0.5 + u * 1.95, seg = y < 1.25 ? [0.98, 1.1, 0.9] : y < 1.85 ? [0.76, 1, 1.55] : [0.52, 0.9, 2.15], r = seg[0] * (0.5 - (y - seg[2]) / seg[1]) + 0.02, a = i * 1.15; this.bulbs.setMatrixAt(i, M.makeTranslation(Math.sin(a) * r, y, Math.cos(a) * r)); this.bulbs.setColorAt(i, col.setHex(bulbs[i % 5])); } tree.add(this.bulbs);
    this.parcels = E.parcels.map((q, i) => { const o = parcel(COLORS[i], q.wrong ? 0x2f8a4a : 0xf0c860, q.id === 'round' ? [0.26, 0.32, 0.26] : q.id === 'flat' ? [0.42, 0.1, 0.34] : [0.32, 0.22, 0.26]); o.position.set(AT[i][0], 0, AT[i][1]); return o; });
    this.crown = dressCrown(); this.crown.position.set(2.9, 0.14, 4.6);

    // Foam: flakes in the air, and a thin drift on the floor.
    const N = 900, pos = new Float32Array(N * 3); for (let i = 0; i < N; i++) { pos[i * 3] = -6.4 + Math.random() * 12.6; pos[i * 3 + 1] = Math.random() * 4.2; pos[i * 3 + 2] = -5.6 + Math.random() * 11.6; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); this.flakes = new THREE.Points(geo, new THREE.PointsMaterial({ map: dot(), size: 0.075, transparent: true, depthWrite: false, color: 0xffffff, opacity: 0.95 })); this.flakes.frustumCulled = false;
    this.drift = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.3, 1), new THREE.MeshStandardMaterial({ color: 0xf4f7ff, roughness: 1, emissive: 0x8890a8, emissiveIntensity: 0.25 }), 150);
    for (let i = 0; i < 150; i++) { const side = i % 4, u = Math.random() * 2 - 1, out = Math.random() * 0.9, x = side < 2 ? u * 5 : (side === 2 ? 1 : -1) * (4.6 + out * 0.6), z = side < 2 ? (side ? 2.7 + out * 0.5 : -4.6 - out * 0.7) : u * 3.6 - 1, k = 0.5 + Math.random() * 0.9; this.drift.setMatrixAt(i, M.makeScale(k, k * 0.26, k).setPosition(x, 0, z)); }

    const all = (this.inner = new THREE.Group()); all.add(view.group, tree, ...this.parcels, this.crown, this.flakes, this.drift); club.add(all);
    // The back door, dressed up.
    const B = P.back, out = new Place({ name: 'Christmas door', x: B.x, z: B.z, y: B.y, heading: B.heading, hw: B.hw, hd: B.hd });
    out.label(0, 4.25, 0.5, 0, 1, 4.6, 0.72, '#7a0f1c', [['CHRISTMAS PARTY', 116, '#ffe9b0'], ['Aaj raat · Asli snow (foam)', 66, '#ffffff']]).box(0, 3.86, 0.44, 4.7, 0.8, 0.05, 0x4a0a12, { solid: false });
    for (let i = 0; i <= 22; i++) { const u = i / 22; out.box(-3 + u * 6, 2.58 - Math.sin(((u * 3) % 1) * Math.PI) * 0.22, 0.78, 0.07, 0.09, 0.07, bulbs[i % 5], GL); }
    this.outsideView = buildPlace(out, g.tex); this.outside = this.outsideView.group; g.scene.add(this.outside);
    const F = P.flowers, bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.12, 0.3, 18), new THREE.MeshStandardMaterial({ color: 0xc0162c, roughness: 0.5 })); { const [x, z] = F.toWorld(-3.45, 1.35); this.bucket = new THREE.Group(); this.bucket.add(bucket); bucket.position.set(x, g.world.groundAt(x, z) + 0.15, z); g.scene.add(this.bucket); }
    this.deco = [all, this.outside, this.bucket]; this.buildDoor();
  }
  /** The bedroom door for the last shot, with the beard on its handle. */
  buildDoor() {
    const T = this.g.world.tower, [x, z] = T.toWorld(8.9, 3.2); this.door = new THREE.Group(); this.door.position.set(x, T.home.y, z); this.door.rotation.y = T.heading; this.leaf = new THREE.Group(); this.door.add(this.leaf);
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a36, map: this.g.tex.wood, roughness: 0.6 }), brass = new THREE.MeshStandardMaterial({ color: 0xd9a93a, metalness: 0.8, roughness: 0.3 });
    this.leaf.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.1, 0.92).translate(0, 1.05, -0.46), wood)); const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.11, 4, 8).rotateX(Math.PI / 2).translate(-0.075, 1.05, -0.8), brass); this.leaf.add(bar, new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.06, 10).rotateZ(Math.PI / 2).translate(-0.05, 1.05, -0.85), brass));
    this.hung = new THREE.Group(); this.hung.position.set(-0.085, 1.05, -0.8); const b = santaBeard(), loop = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.003, 6, 24).scale(1, 1.3, 1), new THREE.MeshStandardMaterial({ color: 0x222222 })); b.rotation.y = -Math.PI / 2; b.position.set(0.05, -0.13, 0); loop.rotation.y = Math.PI / 2; loop.position.y = -0.09; this.hung.add(b, loop); this.leaf.add(this.hung);
    this.door.visible = false; this.g.scene.add(this.door);
  }
  buildKeepsakes() {
    const { g } = this, T = g.world.tower, k = new THREE.Group(), brass = new THREE.MeshStandardMaterial({ color: 0xd9a93a, metalness: 0.85, roughness: 0.3 }), put = (o, lx, y, lz) => { const [x, z] = T.toWorld(lx, lz); o.position.set(x, T.home.y + y, z); o.rotation.y = T.heading; k.add(o); };
    const e = new THREE.Group(), ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12).scale(sx, sy, sz), brass); o.position.set(x, y, z); e.add(o); };
    ball(0.1, 0, 0.16, 0, 0.85, 0.85, 1.15); ball(0.065, 0, 0.21, 0.12); for (const s of [1, -1]) { ball(0.055, s * 0.065, 0.21, 0.1, 0.35, 1, 0.8); for (const z of [0.06, -0.06]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.12, 10), brass); l.position.set(s * 0.048, 0.06, z); e.add(l); } }
    e.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0.2, 0.17], [0, 0.13, 0.21], [0, 0.07, 0.22], [0, 0.05, 0.26]].map((q) => new THREE.Vector3(...q))), 12, 0.018, 8), brass)); put(e, 8.72, 0, 3.55); e.rotation.y = T.heading - Math.PI / 2;
    const tape = new THREE.Group(); tape.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.025, 0.125), new THREE.MeshStandardMaterial({ color: 0x22242a, roughness: 0.4 }))); const lab = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.003, 0.05), new THREE.MeshStandardMaterial({ color: 0xf0e6cc })); lab.position.set(0, 0.014, 0.025); tape.add(lab); for (const s of [1, -1]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.004, 14), new THREE.MeshStandardMaterial({ color: 0xdddddd })); r.position.set(s * 0.04, 0.014, -0.02); tape.add(r); }
    put(tape, 5.2, 0.415, 6.4); g.scene.add(k); return k;
  }
}

function parcel(paper, ribbon, [w, h, d]) {
  const g = new THREE.Group(), p = new THREE.MeshStandardMaterial({ color: paper, roughness: 0.45 }), r = new THREE.MeshStandardMaterial({ color: ribbon, roughness: 0.35 }), add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  add(new THREE.BoxGeometry(w, h, d), p, 0, h / 2, 0); add(new THREE.BoxGeometry(w + 0.008, h + 0.008, 0.035), r, 0, h / 2, 0); add(new THREE.BoxGeometry(0.035, h + 0.008, d + 0.008), r, 0, h / 2, 0);
  for (const s of [1, -1]) { const b = add(new THREE.TorusGeometry(0.036, 0.011, 8, 16), r, s * 0.036, h + 0.022, 0); b.rotation.set(1.1, 0, s * 0.35); } add(new THREE.BoxGeometry(0.09, 0.003, 0.05), new THREE.MeshStandardMaterial({ color: 0xf6f0de }), w * 0.28, h + 0.006, d * 0.28); return g;
}
function dressCrown() { const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0xf0c23c, side: THREE.DoubleSide }), c = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.106, 0.05, 20, 1, true), m); g.add(c); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283, k = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.06, 3), m); k.position.set(Math.sin(a) * 0.106, 0.05, Math.cos(a) * 0.106); g.add(k); } g.rotation.z = 0.3; return g; }
function dot() { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 2, 16, 16, 15); r.addColorStop(0, '#fff'); r.addColorStop(0.6, 'rgba(255,255,255,.85)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); }
