import * as THREE from 'three';

/** Facade material: windows light up at random after dark, and walls pick up large-scale grime. */
export function facadeMaterial(t, uniforms, { rough = 0.85, metal = 0, lit = 0.55, warm = 1, env = 0.4 } = {}) {
  const m = new THREE.MeshStandardMaterial({ map: t.map, emissiveMap: t.glow, emissive: 0xffffff, vertexColors: true, roughness: rough, metalness: metal, envMapIntensity: env });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = uniforms.night; sh.uniforms.uLit = { value: lit }; sh.uniforms.uWarm = { value: warm };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSeed; varying float vSeed; varying vec3 vWp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeed = aSeed; vWp = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uNight, uLit, uWarm; varying float vSeed; varying vec3 vWp;
      float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float grime = vnoise(vec2(vWp.x + vWp.z, vWp.y) * 0.11) * 0.6 + vnoise(vec2(vWp.x - vWp.z, vWp.y * 2.0) * 0.37) * 0.4;
        diffuseColor.rgb *= mix(0.72, 1.06, grime);`)
      .replace('#include <emissivemap_fragment>', `
        // Whole numbers only: the hash turns the tiniest rounding difference into noise.
        float sd = floor(vSeed * 997.0 + 0.5);
        vec2 cell = floor(vMapUv + 0.0001) + vec2(sd, floor(sd * 0.37));
        float r = h21(cell), r2 = h21(cell + 7.0);
        float on = step(r, uLit * uNight * (0.55 + 0.45 * h21(vec2(sd, 3.0))));
        vec3 tintW = mix(vec3(1.0, 0.72, 0.38), vec3(0.72, 0.86, 1.0), step(uWarm, r2));
        tintW = mix(tintW, vec3(0.45, 0.6, 1.0), step(0.93, r2));
        totalEmissiveRadiance = texture2D(emissiveMap, vEmissiveMapUv).rgb * tintW * on * (0.45 + 0.75 * r2);`);
  };
  return m;
}
