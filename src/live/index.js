// The live world: one object that decides the weather, the sky traffic and how busy the roads are, and draws the parts in the sky.
// Real reports are used when the feed has them. Otherwise everything is simulated, so the game is the same game offline.
import * as THREE from 'three';
import { clamp, damp, rng } from '../core/math.js';
import { Feed } from './feed.js';
import { atNoidaHour, lookAt, makeOrbit, noidaDay, noidaHour, sunVector } from './astro.js';
import { PRESETS, describe, effects, simulate } from './weather.js';
import { flights, landsWest, trafficDensity } from './city.js';

const HOUR = 3600000, FAR = 1380, MAX_AIR = 40, MAX_SAT = 220;
export const WEATHER = ['auto', 'clear', 'haze', 'fog', 'rain'];

/** Invented satellites for when no real orbits are to hand: low, bright, on common tilts. */
function madeUpOrbits(epoch) {
  const R = rng(76), out = [];
  for (let k = 0; k < 90; k++) out.push(makeOrbit({ name: `Satellite ${k + 1}`, epoch, n: R.range(13.6, 15.5), e: 0.001, i: R.pick([51.6, 53, 65, 74, 82, 97.6, 98.2]), node: R.range(0, 360), peri: 0, m: R.range(0, 360) }));
  return out;
}

/** A plain airliner, 38 m long, nose toward +z. */
function airliner() {
  const tri = (list) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(list.flat(), 3)); return g; };
  const body = new THREE.CylinderGeometry(1.9, 1.9, 30, 6, 1).rotateX(Math.PI / 2).toNonIndexed(), nose = new THREE.ConeGeometry(1.9, 5, 6).rotateX(Math.PI / 2).translate(0, 0, 17.5).toNonIndexed(), tail = new THREE.ConeGeometry(1.9, 7, 6).rotateX(-Math.PI / 2).translate(0, 0.6, -18.5).toNonIndexed();
  const flat = (s) => [[s * 1.5, -0.6, 5], [s * 17, 0.9, -5], [s * 17, 0.9, -7], [s * 1.5, -0.6, 5], [s * 17, 0.9, -7], [s * 1.5, -0.6, -2.5], [s * 0.8, 1, -15], [s * 6.5, 1.3, -19.5], [s * 6.5, 1.3, -21], [s * 0.8, 1, -15], [s * 6.5, 1.3, -21], [s * 0.8, 1, -19.5]];
  const wings = tri([...flat(1), ...flat(-1), [0, 1.5, -13], [0, 7.5, -20], [0, 7.5, -22], [0, 1.5, -13], [0, 7.5, -22], [0, 1.5, -20]]);
  return tri([body, nose, tail, wings].map((g) => Array.from(g.attributes.position.array)));
}

export class Live {
  constructor(scene, { sky, traffic, settings, base, fetcher, storage, now = Date.now }) {
    Object.assign(this, { sky, traffic, settings, now });
    this.feed = new Feed(base, { fetcher, storage, now });
    this.air = []; this.sats = []; this.up = []; this.fx = null; this.wx = null; this.source = 'simulated'; this.tick = 0; this.flash = 0; this.forced = null; this.today = null; this.held = false;
    this.skyMs = now(); this.orbits = null; this.sample = {};

    // Aircraft: drawn on a sphere just inside the view limit, a little larger than life so they read as aircraft.
    this.planes = new THREE.InstancedMesh(airliner(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false }), MAX_AIR);
    this.planes.setColorAt(0, new THREE.Color()); this.planes.count = 0;
    this.lamps = this.points(MAX_AIR * 3, 3.2); this.dots = this.points(MAX_SAT, 2.2);
    // Rain: streaks that wrap round the camera, moved entirely on the graphics card.
    const n = 7000, pos = new Float32Array(n * 6), end = new Float32Array(n * 2), R = rng(9);
    for (let i = 0; i < n; i++) { const p = [R.next(), R.next(), R.next()]; pos.set(p, i * 6); pos.set(p, i * 6 + 3); end[2 * i + 1] = 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('end', new THREE.BufferAttribute(end, 1));
    this.rainU = { uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uWind: { value: new THREE.Vector2() }, uAmount: { value: 0 }, uLight: { value: new THREE.Color() } };
    this.rain = new THREE.LineSegments(g, new THREE.ShaderMaterial({ uniforms: this.rainU, transparent: true, depthWrite: false,
      vertexShader: `attribute float end; uniform vec3 uCam; uniform float uTime, uAmount; uniform vec2 uWind; varying float vA;
        void main(){ vec3 box = vec3(30., 20., 30.), v = vec3(uWind.x, -19., uWind.y); vec3 p = mod(position * box + v * uTime * (.85 + .3 * fract(position.x * 71.)) - uCam, box) - box * .5;
          vA = (1. - end) * step(fract(position.z * 53.7 + position.x * 17.), uAmount) * smoothstep(15., 8., length(p.xz)); p += uCam - v * end * .034; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: 'uniform vec3 uLight; varying float vA; void main(){ if (vA < .01) discard; gl_FragColor = vec4(uLight, vA * .5); }' }));
    for (const o of [this.planes, this.rain]) { o.frustumCulled = false; scene.add(o); }
    scene.add(this.lamps, this.dots); this.rain.visible = false; this.obj = new THREE.Object3D(); this.obj.rotation.order = 'YXZ'; this.col = new THREE.Color();
  }
  points(n, size) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setDrawRange(0, 0);
    const p = new THREE.Points(g, new THREE.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    p.frustumCulled = false; return p;
  }

  /** The hour the clock should show when it follows the real time in Noida, or null for the story clock. */
  get clock() { return this.settings.clock && !this.held ? noidaHour(this.now()) : null; }
  /** A story scene that sets its own hour calls holdClock(true), and holdClock(false) when it ends, so the real clock does not pull the hour back. */
  holdClock(on) { this.held = !!on; }
  /** Weather for the whole day from a story beat, or null. A scene's force() and the player's own choice in Settings both win over it. */
  suggest(kind) { if (kind !== this.today) { this.today = kind; this.tick = 0; } }
  /** The approved story beats file { at, list }, or null offline or with the live setting off. Unchecked: read it through beatsFor(). */
  get beats() { return this.settings.live ? this.feed.get('beats', 30 * 24 * HOUR) : null; }
  /** Holds one kind of weather for a scene ('rain', 'fog', 'haze', 'clear'), or null to let go. */
  force(kind) { this.forced = kind; this.tick = 0; }

  /** Reads the feed and settles on the weather. Runs every few seconds. */
  decide(hour) {
    const now = this.now(), chosen = WEATHER[this.settings.weather || 0], kind = this.forced || (chosen !== 'auto' ? chosen : this.today), on = this.settings.live;
    if (on) { this.feed.refresh('weather', 20 * 60000); this.feed.refresh('satellites', 12 * HOUR); this.feed.refresh('beats', HOUR); }
    const real = on && this.feed.get('weather', 4 * HOUR);
    this.source = PRESETS[kind] ? (this.forced || chosen !== 'auto' ? 'chosen' : 'story') : real ? 'live' : 'simulated';
    this.wx = PRESETS[kind] || real || simulate(atNoidaHour(now, hour));
    this.want = effects(this.wx); this.text = describe(this.wx);
    const s = on && this.feed.get('satellites', 14 * 24 * HOUR), key = s ? s.at : 'made up';
    if (key !== this.orbitKey) { this.orbitKey = key; this.realOrbits = !!s; this.orbits = s ? s.list.slice(0, MAX_SAT).map(makeOrbit) : madeUpOrbits(Math.floor(now / 86400000) * 86400000); }
    this.density = trafficDensity(hour, noidaDay(now).weekday, this.want.rain); this.traffic.density = this.density;
  }

  /** Once a frame. indoors: no rain here. */
  update(dt, hour, time, camera, indoors = false) {
    this.tick -= dt; if (this.tick <= 0) { this.tick = 3; this.decide(hour); }
    if (!this.fx) this.fx = { ...this.want }; else for (const k in this.want) this.fx[k] += (this.want[k] - this.fx[k]) * damp(k === 'windDeg' ? 0.2 : 0.35, dt);
    const fx = this.fx, night = this.sky.night;
    // Lightning: a rare double flicker, only in storms.
    if (fx.storm > 0.4 && Math.random() < dt * 0.07) this.flash = 1;
    this.flash = Math.max(0, this.flash - dt * 3.2);
    this.sky.weather = { ...fx, flash: this.flash > 0.6 || (this.flash > 0.2 && this.flash < 0.4) ? this.flash : 0 };
    const w = (fx.windDeg * Math.PI) / 180, ws = fx.wind * 9;
    this.rain.visible = fx.rain > 0.03 && !indoors;
    if (this.rain.visible) { const u = this.rainU; u.uCam.value.copy(camera.position); u.uTime.value = time % 1000; u.uWind.value.set(-Math.sin(w) * ws, Math.cos(w) * ws); u.uAmount.value = fx.rain; u.uLight.value.setRGB(0.62, 0.68, 0.76).multiplyScalar(0.9 - night * 0.55); }
    this.drawAircraft(camera.position, time, night); this.drawSatellites(dt, hour, camera.position, night);
  }

  drawAircraft(cam, time, night) {
    const list = flights(this.now() / 1000, landsWest(this.wx.windDeg, this.wx.windKph), this.air), fx = this.fx, haze = this.sky.scene.fog.color, o = this.obj;
    const P = this.lamps.geometry.attributes.position, C = this.lamps.geometry.attributes.color, reach = 26000 * (1 - fx.haze * 0.5) * (1 - fx.fog) * (1 - fx.cloud * 0.35) + 600; let n = 0, m = 0;
    for (const f of list) {
      const dx = f.x - cam.x, dy = f.y - cam.y, dz = f.z - cam.z, d = Math.hypot(dx, dy, dz), see = Math.exp(-((d / reach) ** 2)) * (f.kind === 'high' ? 1 - fx.cloud : 1);
      if (see < 0.04 || dy < 60 || n >= MAX_AIR) continue;
      const k = FAR / d; o.position.set(cam.x + dx * k, cam.y + dy * k, cam.z + dz * k); o.scale.setScalar(k * Math.max(1.8, d * 0.0004)); o.rotation.set(f.kind === 'departure' ? -0.12 : f.kind === 'arrival' ? -0.04 : 0, f.h, 0); o.updateMatrix();
      this.planes.setMatrixAt(n, o.matrix); this.planes.setColorAt(n, this.col.setRGB(0.3, 0.33, 0.38).multiplyScalar(1 - night * 0.93).lerp(haze, (1 - see) * 0.7)); n++;
      const blink = (time * 1.05 + f.x * 0.0001 + n * 0.37) % 1 < 0.09 ? 3 : 0, a = see * (0.15 + night), side = 17 * o.scale.x, c = Math.cos(f.h), s = Math.sin(f.h), beam = f.kind === 'arrival' && f.y < 1900 ? 1.6 : 0;
      for (const [ox, oz, r, g, b] of [[side * c, -side * s, 1.4, 0.05, 0.05], [-side * c, side * s, 0.05, 1.1, 0.25], [0, 0, blink + beam, blink + beam * 0.95, blink + beam * 0.8]]) { P.setXYZ(m, o.position.x + ox, o.position.y, o.position.z + oz); C.setXYZ(m++, r * a, g * a, b * a); }
    }
    this.planes.count = n; this.planes.instanceMatrix.needsUpdate = this.planes.instanceColor.needsUpdate = P.needsUpdate = C.needsUpdate = true; this.lamps.geometry.setDrawRange(0, m);
  }

  drawSatellites(dt, hour, cam, night) {
    // Satellites cross the sky at their real pace even though the story clock runs fast. The two are lined up again each day, unseen.
    if (this.clock != null) this.skyMs = this.now(); else if (night < 0.4) this.skyMs = atNoidaHour(this.now(), hour); else this.skyMs += dt * 1000;
    const g = this.dots.geometry, clear = clamp((night - 0.5) * 2, 0, 1) * (1 - this.fx.cloud * 0.9) * (1 - this.fx.fog) * (1 - this.fx.haze * 0.55);
    this.dots.visible = clear > 0.03; if (!this.dots.visible) { this.up.length = 0; return; }
    const sun = sunVector(this.skyMs), P = g.attributes.position, C = g.attributes.color, s = this.sample; let n = 0; this.up.length = 0;
    for (const o of this.orbits) {
      lookAt(o, this.skyMs, sun, s); if (s.y < 0.12 || !s.lit) continue;
      const b = clear * clamp(1500 / s.range, 0.3, 1.8) * clamp((s.y - 0.1) * 4, 0, 1) * (/^ISS/.test(o.name) ? 2 : 1);
      P.setXYZ(n, cam.x + s.x * FAR, cam.y + s.y * FAR, cam.z + s.z * FAR); C.setXYZ(n++, b, b * 0.97, b * 0.88); this.up.push({ name: o.name, x: s.x, y: s.y, z: s.z });
    }
    P.needsUpdate = C.needsUpdate = true; g.setDrawRange(0, n);
  }

  /** Credits for whatever real data is in use right now. */
  get credits() {
    const out = [];
    if (this.source === 'live') out.push('Weather report: NOAA/NWS Aviation Weather Center'); if (this.settings.live && this.realOrbits) out.push('Satellite orbits: CelesTrak (celestrak.org)');
    return out;
  }
}
