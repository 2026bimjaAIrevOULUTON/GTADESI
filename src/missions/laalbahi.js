// "Laal Bahi" (The Red Ledger): win over Mallika with the right flowers and an honest tongue, then use her key to
// lift the ledger from Club Jhilmil. The words are in laalbahi.story.js, the places in places.js.
import * as THREE from 'three';
import { TALKS, CAST, FLOWERS, VIBE, BARKS } from './laalbahi.story.js';
import { SPOTS, CLUB } from './places.js';
import { Talk } from './talk.js';
import { Guard, SIGHT } from './guard.js';
import { createCast, eyeLevel, hold } from '../entities/cast.js';
import { buildPlace } from '../world/places.js';
import { TalkPanel, StealthHud } from '../ui/talk.js';
import { clamp } from '../core/math.js';
import { Christmas } from './christmas.js';

const PITCH = { player: 175, ravi: 230, shambhu: 135, masterji: 160, chhaya: 300, manjari: 285, titu: 110, lovely: 190, moth: 165, wife: 270, inspector: 118 };
const DARK = 14, DARK_AGAIN = 20;
const fresh = () => ({ stage: 'meet', gate: false, tailor: false, flower: null, given: false, tries: 0, catches: 0, ending: null });

export class LaalBahi {
  /** g: { scene, world, places, tex, theme, player, hud, audio, input, state, packs, sky(), save() } */
  constructor(g, saved) {
    this.g = g; this.on = saved?.on ?? true; this.s = { ...fresh(), ...(saved?.s || {}) };
    if (this.s.stage === 'inside' || this.s.stage === 'escape') this.s.stage = 'club';       // a break-in starts over from the door
    this.talk = null; this.vibe = null; this.trans = null; this.shot = null; this.dark = 0; this.cool = 0; this.alarm = 0; this.spotted = 0; this.t = 0; this.later = [];
    const names = g.theme.names; this.fill = (t) => t.replace(/\{(\w+)\}/g, (m, k) => names[k] ?? m);
    this.panel = new TalkPanel(this.fill, (who) => g.audio.voice(PITCH[who] || 200)); this.watch = new StealthHud();

    const P = g.places; this.views = {};
    for (const [k, p] of Object.entries(P)) { this.views[k] = buildPlace(p, g.tex); g.scene.add(this.views[k].group); }
    this.people = {};
    const put = (id, x, z, h, place = null, dy = 0) => { const c = createCast(id, g.packs), y = (place ? place.y : g.world.groundAt(x, z)) + dy; c.root.position.set(x, y, z); c.root.rotation.y = h; g.scene.add(c.root); return { id, c, x, y, z, h, place }; };
    const at = (id, place, lx, lz, turn, floor = null, dy = 0) => { const [x, z] = place.toWorld(lx, lz); return put(id, x, z, place.heading + turn, floor, dy); };
    for (const id of ['ravi', 'shambhu', 'moth']) this.people[id] = put(id, SPOTS[id].x, SPOTS[id].z, SPOTS[id].h);
    this.people.masterji = at('masterji', P.tailor, 0, -0.55, 0);
    this.people.chhaya = at('chhaya', P.flowers, 1.95, 0.35, 0);
    this.people.titu = at('titu', P.back, -1.05, 1.25, 0);
    this.people.manjari = at('manjari', P.inn, 0.1, -1.05, 0, P.inn);
    this.people.moth.c.root.visible = false;

    // The club crowd, the guards and what they can see.
    this.crowd = []; const F = CLUB.floor;
    for (let i = 0; i < 9; i++) this.crowd.push(at(i, P.club, F.x0 + 1 + (i % 3) * 3.3 + Math.sin(i * 5) * 0.6, F.z0 + 1 + Math.floor(i / 3) * 2.2 + Math.cos(i * 3) * 0.4, i * 2.1, P.club));
    this.crowd.push(at(11, P.club, 0, -7.95, 0, P.club, 0.5));
    this.guards = [new Guard(CLUB.hall), new Guard(CLUB.office), new Guard(CLUB.lovely, { kind: 'lovely', speed: 1.1 })];
    this.guards.forEach((q, i) => {
      q.body = createCast(q.kind, g.packs); g.scene.add(q.body.root);
      const geo = new THREE.CircleGeometry(1, 28, Math.PI / 2 - SIGHT.half, SIGHT.half * 2).rotateX(-Math.PI / 2).rotateY(Math.PI);
      q.cone = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); q.cone.renderOrder = 3 + i; g.scene.add(q.cone);
    });
    // A soft light for whoever is speaking: conversations must read at any hour.
    this.key = new THREE.PointLight(0xffe2c4, 0, 9, 1.6); g.scene.add(this.key);
    // Office door and the ledger.
    this.doorBox = P.club.grid.add(CLUB.door[0], CLUB.door[1], 1.3, 0.16, 2.3, 0); this.doorOpen = false; this.swing = 0;
    this.door = new THREE.Group(); const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.3, 0.07).translate(0.65, 1.15, 0), new THREE.MeshStandardMaterial({ color: 0x5a3a22, map: g.tex.wood, roughness: 0.6 })); this.door.add(leaf);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8).translate(1.16, 1.05, 0.07), new THREE.MeshStandardMaterial({ color: 0xc9a13b, metalness: 0.8, roughness: 0.3 })); this.door.add(knob);
    this.door.position.set(CLUB.door[0] - 0.65, 0, CLUB.door[1]); this.views.club.group.add(this.door);
    this.book = new THREE.Group(); const red = new THREE.MeshStandardMaterial({ color: 0xb3122b, emissive: 0x7a0a18, emissiveIntensity: 0.7, roughness: 0.6 });
    this.book.add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.42), red)); const pages = new THREE.Mesh(new THREE.BoxGeometry(0.285, 0.036, 0.43), new THREE.MeshStandardMaterial({ color: 0xf0e6cc })); pages.position.x = 0.012; this.book.add(pages);
    this.book.position.set(9.6, 0.81, -7); this.views.club.group.add(this.book);
    this.inHand = this.book.clone(); this.inHand.rotation.set(1.3, 0, 0.2); hold(g.player.person, 'L', this.inHand, 0.02, -0.36, 0.05);

    this.bunches = Object.fromEntries(Object.entries(FLOWERS).map(([k, f]) => [k, bouquet(f.color, k)]));
    this.vase = bouquet(FLOWERS.genda.color, 'genda'); this.vase.scale.setScalar(1.3); this.vase.position.set(0.9, 1.05, -1.8); this.views.inn.group.add(this.vase);
    this.dress();
    // A dated night borrows the cast, the club and the talk panel. While one runs, `event` is set and this mission waits untouched.
    this.talks = TALKS; this.names = CAST; this.event = null; this.night = new Christmas(this, saved?.christmas);
  }

  data() { return { on: this.on, s: this.s, christmas: this.night.data() }; }
  /** True while the mission owns the objective and the beam. */
  get active() { return !!this.event || (this.on && this.s.stage !== 'done'); }
  /** True while the player must stand still: talking, or passing through a door. */
  get busy() { return !!(this.talk || this.trans || this.event?.busy); }
  get where() { const p = this.g.player; return this.g.world.interiorAt(p.x, p.z, p.y); }
  toggle() {
    if (this.event) { this.event.stop(); if (this.active) return; }          // back to where the ledger was left
    if (this.s.stage === 'done') { this.s = fresh(); this.on = true; } else this.on = !this.on;
    this.leaveInterior(); this.dress(); this.g.save();
  }
  storyItem() { return this.s.stage === 'done' ? ['Play Laal Bahi again', ''] : ['Story: Laal Bahi', this.on ? 'On' : 'Off']; }
  /** Puts the player back on the street if they are inside one of the mission's rooms. */
  leaveInterior() {
    const at = this.where; if (at) this.stand(at === this.g.places.inn ? this.g.places.shop : this.g.places.back, 0, 2);
    this.talk = null; this.vibe = null; this.trans = null; this.shot = null; this.watch.fade(false); this.panel.hide();
    if (this.s.stage === 'inside' || this.s.stage === 'escape') this.s.stage = 'club';
  }

  /** Shows whatever the current stage says should be on show. */
  dress() {
    const { s } = this;
    for (const [k, b] of Object.entries(this.bunches)) { b.removeFromParent(); if (s.flower === k) { b.rotation.set(1.15, 0, 0); hold(this.g.player.person, 'R', b, 0, -0.3, 0.03); } }
    this.vase.visible = s.given; const has = s.stage === 'escape' || s.stage === 'deliver';
    this.book.visible = !has && s.stage !== 'done'; this.inHand.visible = has;
    this.people.moth.c.root.visible = s.stage === 'deliver';
  }
  setStage(stage) { this.s.stage = stage; this.dress(); this.g.save(); }

  // ---------- talking ----------
  say(name, at) {
    const { g } = this, p = g.player, node = this.talks[name][at] || this.talks[name].start;
    this.talk = new Talk(this.talks[name], { at, on: (a) => this.act(a), vibe: (v) => this.feel(v) });
    const n = this.person(node.who);
    if (n) {
      // Step to a comfortable distance and face each other.
      const d = Math.hypot(p.x - n.x, p.z - n.z) || 1, want = clamp(d, 1.5, 2.1), x = n.x + ((p.x - n.x) / d) * want, z = n.z + ((p.z - n.z) / d) * want;
      if (!g.world.collide(x, z, 0.32, p.y + 1.7, p.y).length) p.place(x, z, p.h, p.y);
      p.h = Math.atan2(n.x - p.x, n.z - p.z); n.c.root.rotation.y = Math.atan2(p.x - n.x, p.z - n.z); p.speed = 0; p.sync();
    }
    document.body.classList.add('talking');
  }
  /** The speaker, if they are here in person. Otherwise it is a call, or the player thinking. */
  person(who) { const n = this.people[who], p = this.g.player; return n && Math.hypot(n.x - p.x, n.z - p.z) < 5 && Math.abs(n.y - p.y) < 2 ? n : null; }
  feel(v) {
    if (this.vibe === null) return; const { audio, input } = this.g;
    this.vibe = clamp(this.vibe + v, 0, VIBE.max);
    if (v > 0) { audio.chime(true); input.rumble(0.3, 0.2, 90); } else if (v < 0) { audio.chime(false); input.rumble(0.8, 0.4, 200); }
    if (this.vibe <= 0) this.talk.detour = 'cringe';
  }
  endTalk() {
    this.talk = null; this.vibe = null; this.shot = null; this.panel.hide(); document.body.classList.remove('talking');
    for (const n of Object.values(this.people)) { n.c.talking = false; n.c.pose = 'rest'; n.c.mood = 'neutral'; n.c.root.rotation.y = n.h; }
    this.g.player.person.talking = false; const f = this.after; this.after = null; f?.();
  }

  /** Things the words set off. May return the name of the node to go to. */
  act(a) {
    if (this.event) return this.event.act(a);
    const { g, s } = this, [verb, arg] = a.split(':');
    switch (verb) {
      case 'accept': g.state.cash += 500; g.audio.chime(true); this.setStage('ask'); break;
      case 'clueGate': s.gate = true; g.hud.toast('Suraag: gulab nahi, mogra nahi.', 'good'); g.save(); break;
      case 'clueTailor': s.tailor = true; g.hud.toast('Suraag: peela, narangi, mandir, shaadi, truck. Aur unka naam lena.', 'good'); g.save(); break;
      case 'buy': {
        const f = FLOWERS[arg];
        if (g.state.cash >= f.price) g.state.cash -= f.price; else { g.state.cash = 0; g.hud.toast('Paise kam the. Chhaya didi ne udhaar likh liya.'); }
        s.flower = arg; this.dress(); g.audio.tick(); g.save(); break;
      }
      case 'take': s.given = true; s.flower = null; this.dress(); g.save(); break;
      case 'sneeze': g.audio.sneeze(); g.input.rumble(1, 1, 260); break;
      case 'reject': s.flower = null; s.tries++; this.dress(); this.after = () => this.exitTo('shop', 'Baahar. Phoolon ke saath.'); break;
      case 'leave': this.after = () => this.exitTo('shop'); break;
      case 'judge': return this.vibe >= VIBE.pass ? 'deal' : 'fail';
      case 'fail': s.tries++; g.save(); this.after = () => this.exitTo('shop', 'Thodi der baad.'); break;
      case 'key': this.setStage('club'); g.audio.chime(true); this.after = () => g.hud.toast('Office ki chaabi mil gayi. Club Jhilmil, peeche ka darwaza.', 'good'); break;
      case 'enter': this.after = () => this.enterClub(); break;
      case 'gotBahi': break;
      case 'done': this.finish(arg); break;
    }
    return null;
  }
  finish(ending) {
    const { g, s } = this, kept = ending === 'kept'; s.ending = ending; g.state.cash += kept ? 2500 : 6000; this.setStage('done');
    this.after = () => { g.audio.chime(true); g.input.rumble(0.5, 0.8, 300); g.hud.toast(kept ? 'Laal Bahi poori: zubaan nibhayi. ₹2,500, aur Raghu ko uska paisa.' : 'Laal Bahi poori: bahi bech di. ₹6,000. Raghu ka hisaab ab bhi khaali.', kept ? 'good' : ''); };
  }

  // ---------- doors ----------
  stand(place, lx, lz, turn = 0) {
    const { player, state, world } = this.g, [x, z] = place.toWorld(lx, lz), h = place.heading + turn;
    player.place(x, z, h, place.indoor ? place.y : world.groundAt(x, z)); state.camYaw = h; state.camPitch = state.first ? 0 : place.indoor ? 0.3 : 0.16; state.camDist = 0;
  }
  /** Fade out, do something, fade in. */
  through(text, fn) { this.trans = { t: 0, fn, hold: text ? 0.95 : 0.4 }; this.watch.fade(true, text); this.g.audio.door(); }
  exitTo(front, text = '') { this.through(text, () => this.stand(this.g.places[front], 0, 2)); }
  enterShop() {
    this.through('', () => { this.stand(this.g.places.inn, 0, 2.5, Math.PI); });
  }
  enterClub() {
    this.through('Club Jhilmil', () => {
      for (const q of this.guards) q.reset(); this.alarm = 0; this.dark = 0; this.cool = 0; this.setDoor(false); this.setStage('inside'); this.stand(this.g.places.club, ...CLUB.entry, Math.PI);
      this.g.hud.toast('Peeli roshni se bacho. Dance floor pe chalo, bheed mein koi nahi dekhta.');
    });
  }
  setDoor(open) { this.doorOpen = open; this.doorBox.y1 = open ? -1 : 2.3; this.doorBox.y0 = open ? -1 : 0; }
  caught(q) {
    const { g, s } = this; s.catches++; g.audio.crash(6); g.input.rumble(1, 1, 350);
    this.through(q.kind === 'lovely' ? 'Lovely ne pakad liya' : 'Pakde gaye', () => { this.setStage('club'); this.stand(g.places.back, -1.0, 2.9, Math.PI); this.dark = 0; this.pending = q.kind === 'lovely' ? 'caughtLovely' : 'caughtGuard'; });
  }
  lightsOut() {
    const { g } = this; this.dark = DARK; this.cool = DARK + DARK_AGAIN; g.audio.crash(3); g.hud.toast(BARKS.dark[this.s.catches % BARKS.dark.length]);
    this.guards[1].distract(CLUB.toBoard, DARK - 6);
  }
  takeBahi() { this.setStage('escape'); this.guards[2].reset(); this.alarm = 0; this.g.audio.chime(true); this.say('bahi', 'start'); this.after = () => this.g.hud.toast(BARKS.lovely[this.s.catches % 2]); }

  // ---------- what the player can do here ----------
  /** The nearest thing to do, or null: { label, run }. */
  action() {
    const { g, s } = this, { player: p, places: P } = g; if (this.busy || p.vehicle) return null;
    const kept = this.night.keepsake(); if (kept || this.event) return kept || this.event.action(); if (!this.on) return null;
    const list = [], add = (x, z, r, label, run) => { const d = Math.hypot(x - p.x, z - p.z); if (d < r) list.push({ d, label, run }); };
    const local = (place, [lx, lz], r, label, run) => { const [x, z] = place.toWorld(lx, lz); add(x, z, r, label, run); };
    const chat = (id, name, talk, at, r = 2.4) => { const n = this.people[id]; add(n.x, n.z, r, `Baat karo: ${name}`, () => this.say(talk, at)); };
    const here = this.where, st = s.stage;
    if (!here) {
      if (p.y > 3) return null;                                                      // up in the tower
      chat('ravi', 'Raghu', st === 'meet' ? 'ravi' : st === 'done' ? (s.ending === 'kept' ? 'raviPaid' : 'raviUnpaid') : 'raviLater', 'start');
      if (st !== 'meet' && st !== 'done') { chat('shambhu', 'Shambhu ji', s.gate ? 'shambhuLater' : 'shambhu', 'start'); chat('masterji', 'Masterji', s.tailor ? 'masterjiLater' : 'masterji', 'start', 2.6); }
      if (st === 'ask' && !s.given) add(...P.flowers.toWorld(0.7, 1.4), 2.3, 'Phool kharido', () => this.say('chhaya', 'start'));
      if (st !== 'meet') local(P.shop, [0, 1.3], 1.8, 'Mallika Boutique mein jao', () => this.enterShop());
      if (st === 'club') chat('titu', 'Titu', s.catches ? 'tituLater' : 'titu', 'start');
      if (st === 'deliver') chat('moth', 'Moth', 'sell', 'start');
    } else if (here === P.inn) {
      const n = this.people.manjari; add(n.x, n.z, 2.7, 'Baat karo: Mallika', () => this.meetMallika());
      local(P.inn, [0, 3.2], 1.3, 'Baahar jao', () => this.exitTo('shop'));
    } else if (here === P.club) {
      if (st === 'inside') {
        if (this.cool <= 0) local(P.club, CLUB.board, 1.5, 'Light board: andhera karo', () => this.lightsOut());
        if (!this.doorOpen) local(P.club, [CLUB.door[0], CLUB.door[1] + 0.5], 1.4, 'Mallika ki chaabi lagao', () => { this.setDoor(true); g.audio.door(); });
        local(P.club, CLUB.desk, 1.5, 'Laal bahi uthao', () => this.takeBahi());
      }
      local(P.club, CLUB.exit, 1.4, 'Baahar niklo', () => this.leaveClub());
    }
    return list.sort((a, b) => a.d - b.d)[0] || null;
  }
  leaveClub() {
    if (this.s.stage === 'escape') this.through('', () => { this.stand(this.g.places.back, 0.6, 2.2); this.setStage('deliver'); this.pending = 'mothCall'; });
    else this.through('', () => { this.stand(this.g.places.back, 0.6, 2.2); this.setStage('club'); });
  }
  meetMallika() {
    const { s } = this, st = s.stage;
    if (st === 'done') return this.say(s.ending === 'kept' ? 'manjariKept' : 'manjariSold', 'start');
    if (st === 'deliver') return this.say('deliver', 'start');
    if (st === 'club') return this.say('manjariWait', 'start');
    if (s.given || s.flower === 'genda') { this.vibe = VIBE.start; this.say('genda', s.given ? 'again' : 'start'); return; }
    this.say(s.flower || 'empty', 'start');
  }

  // ---------- each step ----------
  update(dt, hit) {
    const { g, s } = this, P = g.places; this.t += dt; this.night.tick(dt);
    if (this.trans) { const T = this.trans; T.t += dt; if (T.fn && T.t > 0.32) { T.fn(); T.fn = null; } if (!T.fn && T.t > 0.32 + T.hold) { this.trans = null; this.watch.fade(false); } }
    else if (this.pending) { const k = this.pending; this.pending = null; this.say(k, 'start'); }
    else if (this.talk) this.stepTalk(dt, hit);
    if (this.event) { this.event.update(dt, hit); return; }
    this.cool -= dt; this.dark -= dt;
    const here = this.where, inClub = here === P.club;
    if (inClub && !this.busy) this.sneak(dt);
    this.swing += ((this.doorOpen ? 1.75 : 0) - this.swing) * Math.min(1, dt * 6); this.door.rotation.y = this.swing;
    P.club.power = this.dark > 0 ? 0.05 : 1;
    this.watch.update(inClub && !this.busy, this.alarm, this.dark > 0 ? `Andhera: ${Math.ceil(this.dark)} sec` : this.hidden ? 'Bheed mein ghule hue' : '');
    this.key.intensity = this.shot && this.talk ? (here === P.inn ? 1.2 : 1.5 + 3 * g.sky().night) : 0;
    this.animate(dt, here);
  }
  stepTalk(dt, hit) {
    const { g, talk } = this;
    if (hit.up) { talk.move(-1); g.audio.tick(); } if (hit.down) { talk.move(1); g.audio.tick(); }
    const n = hit.number, quick = n && !this.panel.typing && talk.choices && n <= talk.choices.length;
    if (quick) talk.next(n - 1);
    else if (hit.ok || hit.use || hit.click) { if (this.panel.key && this.panel.typing) this.panel.finish(); else talk.next(); }
    if (talk.over) { this.endTalk(); return; }
    const node = talk.node, me = g.player.person, who = this.person(node.who);
    for (const q of Object.values(this.people)) { q.c.talking = q === who && this.panel.typing; if (q === who) { q.c.mood = node.mood || 'neutral'; q.c.pose = node.pose || 'rest'; q.c.lookAt(g.player.x, g.player.z); } }
    me.talking = node.who === 'player' && this.panel.typing; me.mood = 'amused';
    this.panel.update(dt, talk, this.names, this.vibe === null ? null : { value: this.vibe, max: VIBE.max, pass: VIBE.pass }, g.input.usingPad);
    this.frameShot(who);
  }
  /** A head-and-shoulders shot of whoever is speaking, from beside the other person. */
  frameShot(who) {
    const p = this.g.player, other = who || null, tall = eyeLevel(who ? who.c : p.person) - 0.06;
    const S = who || { x: p.x, y: p.y, z: p.z }, h = who ? Math.atan2(p.x - who.x, p.z - who.z) : p.h, far = other ? 1.32 : 1.6, side = 0.42;
    const c = Math.cos(h), n = Math.sin(h);
    this.shot = { x: S.x + n * far + c * side, y: S.y + tall + 0.06, z: S.z + c * far - n * side, tx: S.x - c * 0.05, ty: S.y + tall - 0.12, tz: S.z + n * 0.05, fov: 40 };
    this.key.position.set(S.x + n * 1.5 - c * 0.9, S.y + tall + 0.55, S.z + c * 1.5 + n * 0.9);
  }

  sneak(dt) {
    const { g, s } = this, club = g.places.club, p = g.player, [x, z] = club.toLocal(p.x, p.z), F = CLUB.floor;
    this.hidden = p.speed < 4 && x > F.x0 && x < F.x1 && z > F.z0 && z < F.z1;
    let rate = 0, by = null;
    for (const q of this.guards) {
      if (q.kind === 'lovely' && s.stage !== 'escape') continue;
      q.update(dt); let n = q.notice(club, x, z, this.dark > 0) * (this.hidden ? 0.22 : 1);
      if (p.speed > 4 && Math.hypot(q.x - x, q.z - z) < 4) n = Math.max(n, 0.3);           // running feet
      if (n > rate) { rate = n; by = q; }
    }
    if (rate > 0) { if (this.alarm < 0.08 && this.spotted <= 0) { g.audio.chime(false); this.spotted = 4; g.hud.toast(BARKS.spot[Math.floor(this.t) % 2]); } this.alarm += rate * Math.max(0.75, 1.5 - s.catches * 0.2) * dt; } else this.alarm = Math.max(0, this.alarm - 0.3 * dt);
    this.spotted -= dt;
    if (this.alarm >= 1) { this.alarm = 0; this.caught(by); }
  }

  animate(dt, here) {
    const { g } = this, P = g.places, p = g.player, night = g.sky().night, inn = here === P.inn, club = here === P.club;
    this.views.inn.group.visible = inn; this.views.club.group.visible = club;
    for (const [k, v] of Object.entries(this.views)) if (!P[k].indoor || P[k] === here) v.update(night);
    this.views.club.mats.glow.color.setScalar(P.club.power * (0.85 + 0.25 * Math.sin(this.t * 6.6)));
    for (const n of Object.values(this.people)) {
      const near = n.place ? n.place === here : !here && Math.hypot(n.x - p.x, n.z - p.z) < 90; n.c.root.visible = near && (n.id !== 'moth' || this.s.stage === 'deliver');
      if (!n.c.root.visible) continue;
      if (!this.talk) { const close = Math.hypot(n.x - p.x, n.z - p.z) < 5; n.c.lookAt(close ? p.x : null, p.z); if (n.id === 'manjari') { n.c.pose = 'hip'; n.c.mood = 'amused'; } }
      n.c.animate(dt, 0, 'ground');
    }
    for (const n of this.crowd) { n.c.root.visible = club; if (club) n.c.animate(dt, 0, 'ground'); }
    for (const q of this.guards) {
      const show = club && (q.kind !== 'lovely' || this.s.stage === 'escape'); q.body.root.visible = q.cone.visible = show; if (!show) continue;
      const [x, z] = P.club.toWorld(q.x, q.z); q.body.root.position.set(x, P.club.y, z); q.body.root.rotation.y = P.club.heading + q.h; q.body.animate(dt, this.busy ? 0 : q.speed, 'ground');
      const range = SIGHT.range * (this.dark > 0 ? 0.4 : 1); q.cone.position.set(x, P.club.y + 0.06, z); q.cone.rotation.y = P.club.heading + q.h; q.cone.scale.set(range, 1, range);
      q.cone.material.color.set(q.seeing > 0 ? 0xff3b2a : q.lure ? 0x19d3c5 : 0xffd34d); q.cone.material.opacity = q.seeing > 0 ? 0.32 : 0.17;
    }
  }

  // ---------- objective ----------
  /** { text, targets: [{x, z}] } for the objective line, the beam and the map. */
  goal() {
    if (this.event) return this.event.goal();
    const { g, s } = this, P = g.places, here = this.where, person = (id) => ({ x: this.people[id].x, z: this.people[id].z });
    const door = (p, lz = 1.4) => { const [x, z] = p.toWorld(0, lz); return { x, z }; };
    if (here === P.inn) return { text: s.stage === 'ask' && !s.given && !s.flower ? 'Mallika ke liye pehle phool lao' : 'Mallika se baat karo', targets: [] };
    if (here === P.club) return { text: s.stage === 'escape' ? 'Bahi leke chupke se baahar niklo' : this.doorOpen ? 'Office mein laal bahi uthao' : this.dark > 0 ? 'Guard board pe gaya. Office ki taraf chalo' : 'Light board se andhera karo, phir office', targets: [] };
    if (s.stage === 'meet') return { text: 'Raghu se milo, Gate 3 ki chai stall pe', targets: [person('ravi')] };
    if (s.stage === 'ask') {
      if (s.given) return { text: 'Mallika ko phir se manao', targets: [door(P.shop)] };
      if (s.flower) return { text: `Mallika ko ${FLOWERS[s.flower].name} do`, targets: [door(P.shop)] };
      const t = []; if (!s.gate) t.push(person('shambhu')); if (!s.tailor) t.push(person('masterji'));
      return t.length ? { text: `Pata karo Mallika ko kaunsa phool pasand hai · ${2 - t.length}/2`, targets: [...t, door(P.flowers)] } : { text: 'Sahi phool kharido', targets: [door(P.flowers)] };
    }
    if (s.stage === 'club') return { text: 'Club Jhilmil ke peeche Titu se milo', targets: [door(P.back, 2)] };
    return { text: 'Bahi Mallika ko do, ya Moth ko becho', targets: [door(P.shop), person('moth')] };
  }
}

/** A small bunch to carry: a paper cone and a dome of flower heads. */
function bouquet(color, kind) {
  const g = new THREE.Group(), paper = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.24, 14, 1, true).rotateX(Math.PI), new THREE.MeshStandardMaterial({ color: kind === 'genda' ? 0xe8dcc0 : 0xf4e9f0, roughness: 0.8, side: THREE.DoubleSide })); g.add(paper);
  const n = 16, head = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(kind === 'mogra' ? 0.016 : 0.027, 1), new THREE.MeshStandardMaterial({ color, roughness: 0.75, flatShading: true }), n), m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) { const a = i * 2.4, r = Math.sqrt(i / n) * 0.078; head.setMatrixAt(i, m.makeTranslation(Math.cos(a) * r, 0.135 + Math.sqrt(Math.max(0, 0.0075 - r * r)) * 0.55, Math.sin(a) * r)); }
  const leaf = new THREE.InstancedMesh(new THREE.ConeGeometry(0.02, 0.075, 4), new THREE.MeshStandardMaterial({ color: 0x2f6b2f, roughness: 0.8 }), 8);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; leaf.setMatrixAt(i, m.makeRotationZ(-Math.cos(a) * 0.7).setPosition(Math.cos(a) * 0.082, 0.125, Math.sin(a) * 0.082)); }
  g.add(head, leaf); return g;
}
