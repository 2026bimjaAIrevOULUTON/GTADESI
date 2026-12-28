// Final picture: glow from bright lights, then a film-like grade with optional looks.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

export const LOOKS = ['Natural', 'Monsoon noir', 'Heat camera'];

const Grade = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uLook: { value: 0 }, uSpeed: { value: 0 }, uNight: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uLook, uSpeed, uNight; varying vec2 vUv;
    float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    // Colour ramp for the heat-camera look. Stops adapted from the ironbow palette in
    // gods-eye-view (MIT, Copyright (c) 2026 Bilawal Sidhu), src/styles/thermal.js.
    vec3 ironbow(float t){
      t = clamp(t, 0.0, 1.0) * 6.0;
      vec3 c0 = vec3(0.0), c1 = vec3(0.13, 0.0, 0.30), c2 = vec3(0.49, 0.0, 0.45), c3 = vec3(0.86, 0.10, 0.18), c4 = vec3(1.0, 0.55, 0.0), c5 = vec3(1.0, 0.91, 0.32), c6 = vec3(1.0);
      if (t < 1.0) return mix(c0, c1, t); if (t < 2.0) return mix(c1, c2, t - 1.0); if (t < 3.0) return mix(c2, c3, t - 2.0);
      if (t < 4.0) return mix(c3, c4, t - 3.0); if (t < 5.0) return mix(c4, c5, t - 4.0); return mix(c5, c6, t - 5.0);
    }
    void main(){
      vec2 c = vUv - 0.5; float r2 = dot(c, c);
      // A touch of colour fringing toward the corners, more at speed.
      float ab = (0.0012 + uSpeed * 0.004) * r2 * 4.0;
      vec3 col = vec3(texture2D(tDiffuse, vUv + c * ab).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - c * ab).b);
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      // Split tone: teal in the shadows, warm highlights.
      col = mix(col, col * vec3(0.93, 1.0, 1.07), (1.0 - smoothstep(0.0, 0.45, l)) * 0.6);
      col = mix(col, col * vec3(1.06, 1.0, 0.92), smoothstep(0.45, 1.0, l) * 0.6);
      col = mix(vec3(l), col, 1.1);
      col = (col - 0.5) * 1.06 + 0.5;
      if (uLook > 0.5 && uLook < 1.5) { col = mix(vec3(l), col, 0.12); col = pow(max(col, 0.0), vec3(1.12)) * vec3(0.94, 1.0, 1.06); }
      if (uLook > 1.5) { col = ironbow(pow(l, 0.8) * 1.05); float line = 0.94 + 0.06 * sin(vUv.y * 900.0); col *= line; }
      col *= 1.0 - smoothstep(0.18, 0.75, r2) * 0.55;
      col += (hash(gl_FragCoord.xy + fract(uTime) * 91.7) - 0.5) * (0.022 + uNight * 0.02);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

// Ambient occlusion: darkens creases and contact points, worked out from the depth of the picture alone.
const AO_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const AO_FRAG = `
  uniform sampler2D tDepth; uniform mat4 uProj, uInvProj; uniform vec2 uTexel; uniform float uRadius, uSamples;
  varying vec2 vUv;
  vec3 viewPos(vec2 uv){ float d = texture2D(tDepth, uv).x; vec4 p = uInvProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
  float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  void main(){
    // This pass is drawn at half size, so its pixels sit on the seams between depth pixels. Step onto one exactly, or the reading flips between neighbours and draws stripes.
    vec2 c = (floor(vUv / uTexel) + 0.5) * uTexel;
    float d = texture2D(tDepth, c).x;
    if (d >= 0.99999) { gl_FragColor = vec4(1.0); return; }
    vec3 p = viewPos(c);
    // Surface direction from the nearer neighbour on each axis, so edges do not smear.
    vec3 px = viewPos(c + vec2(uTexel.x, 0.0)) - p, mx = p - viewPos(c - vec2(uTexel.x, 0.0));
    vec3 py = viewPos(c + vec2(0.0, uTexel.y)) - p, my = p - viewPos(c - vec2(0.0, uTexel.y));
    vec3 n = normalize(cross(abs(px.z) < abs(mx.z) ? px : mx, abs(py.z) < abs(my.z) ? py : my));
    // Surfaces seen nearly edge-on have too little depth detail to judge: ease the effect off there instead of drawing stripes.
    float facing = max(dot(n, normalize(-p)), 0.0);
    float dist = -p.z, fade = (1.0 - smoothstep(60.0, 140.0, dist)) * smoothstep(0.06, 0.32, facing);
    if (fade <= 0.0) { gl_FragColor = vec4(1.0); return; }
    // Radius in metres, turned into screen distance; capped so near surfaces do not sample half the screen.
    float rad = min(uRadius * uProj[1][1] * 0.5 / dist, 0.12), ang = ign(gl_FragCoord.xy) * 6.2831853, occ = 0.0;
    for (float i = 0.0; i < 16.0; i++) {
      if (i >= uSamples) break;
      float t = (i + 0.5) / uSamples, a = ang + i * 2.39996323;
      vec2 uv = c + vec2(cos(a), sin(a) * uProj[1][1] / uProj[0][0]) * rad * sqrt(t);
      vec3 v = viewPos(uv) - p; float l2 = dot(v, v);
      occ += max(0.0, dot(n, v) - 0.004 * dist - 0.012 - 0.05 * (1.0 - facing) * sqrt(l2)) / (l2 + 0.0008) * smoothstep(uRadius * uRadius * 1.6, uRadius * uRadius * 0.3, l2);
    }
    float ao = clamp(1.0 - occ / uSamples * 0.55 * uRadius * 2.4, 0.0, 1.0);
    gl_FragColor = vec4(mix(1.0, ao, fade));
  }`;
const MIX_FRAG = `
  uniform sampler2D tColor, tAO, tDepth; uniform vec2 uTexel; uniform float uStrength; varying vec2 vUv;
  void main(){
    vec4 c = texture2D(tColor, vUv);
    // Soften the grain, but only across pixels at a similar depth.
    float d0 = texture2D(tDepth, vUv).x, sum = 0.0, w = 0.0;
    for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) {
      vec2 uv = vUv + vec2(float(x), float(y)) * uTexel; float k = 1.0 / (1.0 + abs(texture2D(tDepth, uv).x - d0) * 6000.0);
      sum += texture2D(tAO, uv).x * k; w += k;
    }
    // People mark themselves with a half alpha (see rig.js): only a light touch there, so faces do not go blotchy.
    float ao = mix(1.0, sum / w, uStrength * (c.a < 0.75 ? 0.2 : 1.0));
    // Bright and glowing things keep their light.
    float l = max(c.r, max(c.g, c.b));
    gl_FragColor = vec4(c.rgb * mix(ao, 1.0, smoothstep(1.2, 3.0, l)), 1.0);
  }`;

/** Renders the scene, then lays ambient occlusion over it. Takes the place of the plain render pass. */
class ScenePass extends Pass {
  constructor(scene, camera, size, samples, ao) {
    super();
    this.scene = scene; this.camera = camera; this.ao = ao; this.needsSwap = false;
    if (!ao) return;
    this.rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples });
    this.rt.depthTexture = new THREE.DepthTexture(size.x, size.y); this.rt.depthTexture.type = THREE.UnsignedIntType;
    this.aoRT = new THREE.WebGLRenderTarget(size.x >> 1, size.y >> 1, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthBuffer: false });
    const mat = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: AO_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
    this.aoMat = mat(AO_FRAG, { tDepth: { value: this.rt.depthTexture }, uProj: { value: new THREE.Matrix4() }, uInvProj: { value: new THREE.Matrix4() }, uTexel: { value: new THREE.Vector2() }, uRadius: { value: 0.55 }, uSamples: { value: ao.samples } });
    this.mixMat = mat(MIX_FRAG, { tColor: { value: this.rt.texture }, tAO: { value: this.aoRT.texture }, tDepth: { value: this.rt.depthTexture }, uTexel: { value: new THREE.Vector2() }, uStrength: { value: ao.strength } });
    this.quad = new FullScreenQuad(this.aoMat);
  }
  setSize(w, h) { if (!this.ao) return; this.rt.setSize(w, h); this.aoRT.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1)); }
  render(renderer, writeBuffer, readBuffer) {
    if (!this.ao) { renderer.setRenderTarget(this.renderToScreen ? null : readBuffer); renderer.clear(); renderer.render(this.scene, this.camera); return; }
    renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(this.scene, this.camera);
    const u = this.aoMat.uniforms; u.uProj.value.copy(this.camera.projectionMatrix); u.uInvProj.value.copy(this.camera.projectionMatrixInverse); u.uTexel.value.set(1 / this.rt.width, 1 / this.rt.height);
    this.quad.material = this.aoMat; renderer.setRenderTarget(this.aoRT); this.quad.render(renderer);
    this.mixMat.uniforms.uTexel.value.set(1 / this.aoRT.width, 1 / this.aoRT.height);
    this.quad.material = this.mixMat; renderer.setRenderTarget(this.renderToScreen ? null : readBuffer); this.quad.render(renderer);
  }
  dispose() { this.rt?.dispose(); this.aoRT?.dispose(); this.aoMat?.dispose(); this.mixMat?.dispose(); this.quad?.dispose(); }
}

/** ao: null for none, or { samples, strength }. samples: anti-aliasing samples for the scene. */
export function createPost(renderer, scene, camera, samples = 0, ao = null) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: ao ? 0 : samples });
  const composer = new EffectComposer(renderer, target);
  const scenePass = new ScenePass(scene, camera, size, samples, ao); composer.addPass(scenePass);
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.3, 0.55, 1.9); composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(Grade); composer.addPass(grade);
  return {
    composer, bloom, grade, scenePass, look: 0,
    resize(w, h, ratio) { composer.setPixelRatio(ratio); composer.setSize(w, h); },
    render(time, night, speed) { const u = grade.uniforms; u.uTime.value = time; u.uNight.value = night; u.uSpeed.value = speed; u.uLook.value = this.look; bloom.strength = 0.16 + night * 0.26; composer.render(); },
  };
}
