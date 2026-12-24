// Final picture: glow from bright lights, then a film-like grade with optional looks.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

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

export function createPost(renderer, scene, camera, samples = 0) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.3, 0.55, 1.9); composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(Grade); composer.addPass(grade);
  return {
    composer, bloom, grade, look: 0,
    resize(w, h, ratio) { composer.setPixelRatio(ratio); composer.setSize(w, h); },
    render(time, night, speed) { const u = grade.uniforms; u.uTime.value = time; u.uNight.value = night; u.uSpeed.value = speed; u.uLook.value = this.look; bloom.strength = 0.16 + night * 0.26; composer.render(); },
  };
}
