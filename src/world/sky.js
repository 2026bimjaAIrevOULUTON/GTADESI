// Sky dome, sun and moon light, haze and the reflection map, all driven by the clock.
import * as THREE from 'three';
import { clamp, smooth, lerp } from '../core/math.js';
import { atNoidaHour, moonDirection, sunDirection } from '../live/astro.js';

const SKY_FRAG = `
  uniform vec3 uSun, uMoon, uZenith, uHorizon, uGlow; uniform vec3 uMoonAt, uHazeCol; uniform float uNight, uTime, uCloud, uHaze, uRain, uFlash;
  varying vec3 vDir;
  float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
  void main(){
    vec3 d = normalize(vDir);
    float up = clamp(d.y, -0.2, 1.0);
    vec3 col = mix(uHorizon, uZenith, pow(smoothstep(-0.05, 0.9, up), 0.55));
    float sd = max(dot(d, uSun), 0.0);
    col += uGlow * (pow(sd, 6.0) * 0.5 + pow(sd, 90.0) * 1.2) * smoothstep(-0.15, 0.1, uSun.y + 0.12);
    col += vec3(1.0, 0.92, 0.75) * smoothstep(0.9993, 0.9997, sd) * 14.0 * step(-0.02, uSun.y) * (1.0 - uHaze * 0.75);
    // The moon stands where it really is tonight, lit from the side the sun is on.
    float md = max(dot(d, uMoonAt), 0.0);
    vec3 off = (d - uMoonAt * md) / 0.0422; float lit = smoothstep(-0.08, 0.12, dot(off - uMoonAt * sqrt(max(0.0, 1.0 - dot(off, off))), uSun));
    float full = 0.5 - 0.5 * dot(uMoonAt, uSun);
    col += vec3(0.75, 0.82, 1.0) * (smoothstep(0.9989, 0.9993, md) * (0.06 + 3.5 * lit) + pow(md, 300.0) * 0.25 * full) * uNight * (1.0 - uHaze * 0.5);
    vec3 g = floor(d * 190.0); float s = hash(g);
    float tw = 0.7 + 0.3 * sin(uTime * 2.0 + s * 90.0);
    col += vec3(0.9, 0.95, 1.0) * step(0.9972, s) * tw * uNight * smoothstep(0.08 + uHaze * 0.3, 0.5 + uHaze * 0.4, d.y) * 1.3 * (1.0 - uHaze * 0.6);
    // Drifting cloud layer: lit by the sun by day, faint grey at night.
    vec2 cp = d.xz / (max(d.y, 0.0) + 0.18) * 0.9 + uTime * 0.004;
    float cl = noise2(cp) * 0.55 + noise2(cp * 2.3 + 4.0) * 0.3 + noise2(cp * 5.1) * 0.15;
    float edge = 0.8 - 0.8 * uCloud, cover = smoothstep(edge, edge + 0.26, cl) * smoothstep(0.03, 0.3, d.y) * mix(0.85, 0.97, uCloud);
    vec3 cloudCol = mix(uHorizon * 1.15 + uGlow * 0.25 * (0.4 + 0.6 * pow(sd, 3.0)), vec3(1.0), 0.35 * (1.0 - uNight)) * mix(1.0, 0.16, uNight);
    cloudCol *= (1.0 - 0.5 * uRain * (0.6 + 0.4 * cl)) * mix(1.0, 0.82 + 0.3 * cl, uCloud); cloudCol += uFlash * vec3(0.5, 0.55, 0.7) * cl;
    col = mix(col, cloudCol, cover);
    // Haze and fog swallow the sky from the horizon up.
    col = mix(col, uHazeCol, uHaze * (1.0 - 0.75 * smoothstep(0.0, 0.75, d.y)));
    // City glow hugging the horizon at night.
    col += vec3(0.16, 0.085, 0.05) * uNight * pow(1.0 - clamp(abs(d.y), 0.0, 1.0), 5.0);
    col = mix(col, uHorizon * 0.55, smoothstep(0.0, -0.25, d.y));
    gl_FragColor = vec4(col, 1.0);
  }`;

const KEYS = [ // sun height, zenith, horizon, sun colour, sun strength, ambient
  [-0.35, 0x050814, 0x141a30, 0x6f86c8, 0.0, 0.3],
  [-0.06, 0x14204a, 0x7a4a52, 0xff7a3a, 0.0, 0.5],
  [0.03, 0x2b4a86, 0xf08a4a, 0xff8a45, 1.2, 0.8],
  [0.2, 0x3f79c4, 0xd9c7a8, 0xffd9a8, 1.9, 1.0],
  [0.7, 0x3277cf, 0xc3d2de, 0xfff3e0, 2.3, 1.1],
];
const cA = new THREE.Color(), cB = new THREE.Color();
function sample(h, idx, out) {
  let i = 0; while (i < KEYS.length - 2 && h > KEYS[i + 1][0]) i++;
  const a = KEYS[i], b = KEYS[i + 1], t = clamp((h - a[0]) / (b[0] - a[0]), 0, 1);
  if (out) return out.copy(cA.set(a[idx])).lerp(cB.set(b[idx]), t);
  return lerp(a[idx], b[idx], t);
}

export class Sky {
  constructor(scene, renderer) {
    this.scene = scene; this.renderer = renderer;
    this.u = { uSun: { value: new THREE.Vector3(0, 1, 0) }, uMoon: { value: new THREE.Vector3(0, -1, 0) }, uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uNight: { value: 0 }, uTime: { value: 0 }, uMoonAt: { value: new THREE.Vector3(0, -1, 0) }, uHazeCol: { value: new THREE.Color() }, uCloud: { value: 0.35 }, uHaze: { value: 0 }, uRain: { value: 0 }, uFlash: { value: 0 } };
    // What the weather is doing, 0 to 1 each. Set by src/live; these values are the plain default sky.
    this.weather = { cloud: 0.35, haze: 0, fog: 0, rain: 0, dust: 0, flash: 0 }; this.envSeen = 0.35;
    const mat = new THREE.ShaderMaterial({ uniforms: this.u, side: THREE.BackSide, depthWrite: false, fog: false, fragmentShader: SKY_FRAG, vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }' });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat); this.dome.frustumCulled = false; this.dome.renderOrder = -10;
    scene.add(this.dome);
    this.envScene = new THREE.Scene(); this.envDome = new THREE.Mesh(this.dome.geometry, mat); this.envDome.frustumCulled = false; this.envScene.add(this.envDome);
    this.pmrem = new THREE.PMREMGenerator(renderer); this.envAt = -99;

    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = true;
    const sh = this.sun.shadow; sh.mapSize.set(2048, 2048); sh.bias = -0.0004; sh.normalBias = 0.05;
    Object.assign(sh.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 10, far: 420 });
    scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1); scene.add(this.hemi);
    scene.fog = new THREE.FogExp2(0x888888, 0.0045);
    this.night = 0; this.hour = 12;
  }
  setShadowSize(px) { const sh = this.sun.shadow; if (sh.mapSize.x !== px) { sh.mapSize.set(px, px); sh.map?.dispose(); sh.map = null; } this.sun.castShadow = px > 0; }

  update(hour, time, focus) {
    this.hour = hour;
    // The sun and moon stand where they do over Noida at this hour of today's date.
    const u = this.u, ms = atNoidaHour(Date.now(), hour), W = this.weather;
    sunDirection(ms, u.uSun.value); moonDirection(ms, u.uMoonAt.value);
    // Moonlight keeps a usable height even when the moon is down, so nights stay readable.
    u.uMoon.value.set(u.uMoonAt.value.x, Math.max(0.35, u.uMoonAt.value.y), u.uMoonAt.value.z).normalize();
    const h = u.uSun.value.y, night = (this.night = 1 - smooth(-0.14, 0.1, h));
    sample(h, 1, u.uZenith.value); sample(h, 2, u.uHorizon.value); sample(h, 3, u.uGlow.value);
    // Under a full or raining sky the colour drains out of the light.
    const grey = clamp(smooth(0.6, 1, W.cloud) * 0.45 + W.rain * 0.45, 0, 0.85);
    for (const c of [u.uZenith.value, u.uHorizon.value, u.uGlow.value]) { const l = c.r * 0.3 + c.g * 0.55 + c.b * 0.15; c.lerp(cA.setRGB(l * 0.74, l * 0.8, l * 0.88), grey); }
    u.uNight.value = night; u.uTime.value = time;

    const day = h > -0.02, dir = day ? u.uSun.value : u.uMoon.value;
    this.sun.color.copy(day ? u.uGlow.value : cA.set(0x8fa6e0));
    this.sun.intensity = (day ? sample(h, 4) * smooth(-0.02, 0.06, h) : 0.3 * smooth(0.02, -0.12, h)) * (1 - 0.85 * smooth(0.5, 1, W.cloud)) * (1 - 0.35 * W.haze) * (1 - 0.8 * W.fog);
    // Snap the shadow box to whole texels so shadows do not shimmer as the player moves.
    const step = 150 / Math.max(512, this.sun.shadow.mapSize.x) * 4, fx = Math.round(focus.x / step) * step, fz = Math.round(focus.z / step) * step;
    this.sun.target.position.set(fx, 0, fz); this.sun.position.set(fx + dir.x * 200, dir.y * 200, fz + dir.z * 200);
    this.hemi.color.copy(u.uZenith.value).lerp(cA.set(0xffffff), 0.35); this.hemi.groundColor.copy(u.uHorizon.value).multiplyScalar(0.5).lerp(cB.set(0x6a4a2a), night * 0.5);
    this.hemi.intensity = sample(h, 5) * (1 - 0.3 * W.rain * (1 - night)) + W.flash * 2.5;
    this.scene.fog.color.copy(u.uHorizon.value).lerp(u.uZenith.value, 0.25).lerp(cA.set(0x1a1620), night * 0.4);
    // Winter smog is grey-brown, summer dust is yellow, fog is near white; all of them go dark with the light.
    const murk = Math.max(W.haze * 0.75, W.fog, W.rain * 0.7), light = clamp(u.uHorizon.value.r * 0.35 + u.uHorizon.value.g * 0.45 + u.uHorizon.value.b * 0.2, 0.02, 1);
    u.uHazeCol.value.set(0xd0bfa4).lerp(cA.set(0xd8a860), W.dust * 0.6).lerp(cA.set(0xd5d9dc), W.fog).lerp(cA.set(0x8b949c), W.rain * 0.9).multiplyScalar(light * 1.25).lerp(u.uHorizon.value, 0.35).lerp(cA.set(0x2a2320), night * 0.35);
    this.scene.fog.color.lerp(u.uHazeCol.value, murk * 0.85);
    this.scene.fog.density = lerp(0.0021, 0.003, night) + W.haze * 0.0011 + W.rain * 0.0012 + W.fog * W.fog * 0.0115;
    u.uCloud.value = W.cloud; u.uHaze.value = murk; u.uRain.value = W.rain; u.uFlash.value = W.flash;
    this.dome.position.copy(focus);

    const seen = W.cloud + murk + W.rain;
    if ((Math.abs(hour - this.envAt) > 0.12 || Math.abs(seen - this.envSeen) > 0.12) && time - (this.envTime || -9) > 1.5) {
      this.envAt = hour; this.envSeen = seen; this.envTime = time;
      const rt = this.pmrem.fromScene(this.envScene, 0, 0.1, 10);
      this.scene.environment = rt.texture; this.envRT?.dispose(); this.envRT = rt;
    }
    this.scene.environmentIntensity = lerp(0.55, 0.9, night);
  }
}
