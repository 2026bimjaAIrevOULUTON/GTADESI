// Turns the plain glTF materials of a character into skin, hair, eye and cloth shading.
// Works with any three.js scene: lights, shadows and environment maps all keep working.
import * as THREE from 'three';

const SKIN_PARS = /* glsl */`
uniform float uScatter;
uniform vec3 uScatterTint;
uniform float uPore;
`;

// Light wraps further round the form in red than in blue, which is what blood under skin does.
const SKIN_DIFFUSE = /* glsl */`
void RE_Direct_Skin( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  float ndl = dot( geometryNormal, directLight.direction );
  float dotNL = saturate( ndl );
  vec3 wrap = uScatterTint * uScatter;
  vec3 soft = saturate( ( ndl + wrap ) / ( ( 1.0 + wrap ) * ( 1.0 + wrap ) ) );
  vec3 irr = dotNL * directLight.color;
  // two specular lobes: broad skin sheen plus a tighter oily one
  PhysicalMaterial oil = material;
  oil.roughness = max( material.roughness * 0.6, 0.2 );
  vec3 s1 = BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );
  vec3 s2 = BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, oil );
  reflectedLight.directSpecular += irr * mix( s1, s2, 0.3 );
  reflectedLight.directDiffuse += soft * directLight.color * BRDF_Lambert( material.diffuseColor );
}
`;

export function skinMaterial(src, { scatter = 0.34, tint = [1.0, 0.5, 0.36] } = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    name: src.name, map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap, aoMap: src.aoMap,
    roughness: 1, metalness: 0, ior: 1.4, specularIntensity: 0.75,
    sheen: 0.18, sheenRoughness: 0.45, sheenColor: new THREE.Color(1.0, 0.72, 0.6),
  });
  m.normalScale.set(0.75, 0.75);
  if (m.map) m.map.anisotropy = 8;
  m.onBeforeCompile = (s) => {
    s.uniforms.uScatter = { value: scatter };
    s.uniforms.uScatterTint = { value: new THREE.Vector3(...tint) };
    s.uniforms.uPore = { value: 1 };
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${SKIN_PARS}`)
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${SKIN_DIFFUSE}\n#undef RE_Direct\n#define RE_Direct RE_Direct_Skin\n`)
      // painted hair roots and stubble are matte in the roughness map: no sheen or highlight there, or they glow grey at a glancing angle
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        float gdMatte = 1.0 - smoothstep( 0.72, 0.9, roughnessFactor );
        material.sheenColor *= gdMatte; material.specularColor *= gdMatte; material.specularF90 *= gdMatte;`);
  };
  m.customProgramCacheKey = () => 'gd-skin';
  return m;
}

// Strand highlights run across the hair (Kajiya-Kay), shifted per strand by the texture.
const HAIR_DIRECT = /* glsl */`
void RE_Direct_Hair( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 T = normalize( vStrand );
  float shift = ( vStrandShift - 0.5 ) * 0.35;
  vec3 H = normalize( directLight.direction + geometryViewDir );
  float ndl = dot( geometryNormal, directLight.direction );
  float wrap = saturate( ( ndl + 0.25 ) / 1.25 );
  float th1 = dot( normalize( T + geometryNormal * ( shift - 0.06 ) ), H );
  float th2 = dot( normalize( T + geometryNormal * ( shift + 0.16 ) ), H );
  float s1 = pow( sqrt( max( 0.0, 1.0 - th1 * th1 ) ), 110.0 );
  float s2 = pow( sqrt( max( 0.0, 1.0 - th2 * th2 ) ), 26.0 );
  float tl = dot( T, directLight.direction );
  float diff = mix( wrap, sqrt( max( 0.0, 1.0 - tl * tl ) ) * wrap, 0.6 );
  reflectedLight.directDiffuse += directLight.color * diff * material.diffuseColor * RECIPROCAL_PI;
  reflectedLight.directSpecular += directLight.color * wrap * ( s1 * vec3( 0.03 ) + s2 * uHairGlow * 0.10 );
}
`;

export function hairMaterial(src, { glow = [0.42, 0.22, 0.13], alphaTest = 0.42 } = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    name: src.name, map: src.map, color: src.color, roughness: 0.62, metalness: 0,
    side: THREE.DoubleSide, vertexColors: src.vertexColors, alphaTest, alphaToCoverage: true, specularIntensity: 0.12, envMapIntensity: 0.2,
  });
  if (m.map) m.map.anisotropy = 8;
  m.onBeforeCompile = (s) => {
    s.uniforms.uHairGlow = { value: new THREE.Vector3(...glow) };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vStrand; varying float vStrandShift; attribute vec3 strand;')
      .replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
        vec3 st = strand;
        #ifdef USE_SKINNING
          st = ( skinMatrix * vec4( st, 0.0 ) ).xyz;
        #endif
        vStrand = ( modelViewMatrix * vec4( st, 0.0 ) ).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vStrand; float vStrandShift = 0.5; uniform vec3 uHairGlow;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n vStrandShift = texture2D( map, vMapUv ).g * 2.2;')
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${HAIR_DIRECT}\n#undef RE_Direct\n#define RE_Direct RE_Direct_Hair\n`);
    s.vertexShader = s.vertexShader.replace('varying float vStrandShift;', '');
  };
  m.customProgramCacheKey = () => 'gd-hair';
  return m;
}

export function clothMaterial(src, o = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    name: src.name, map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap, color: src.color,
    roughness: src.roughness, metalness: src.metalness, side: src.side, vertexColors: src.vertexColors,
    sheen: o.sheen ?? 0.35, sheenRoughness: o.sheenRoughness ?? 0.6, sheenColor: new THREE.Color(o.sheenColor ?? 0x777777),
    specularIntensity: o.spec ?? 0.45,
  });
  if (src.normalScale) m.normalScale.copy(src.normalScale);
  for (const t of [m.map, m.normalMap]) if (t) t.anisotropy = 8;
  return m;
}

export function upgrade(src) {
  const n = src.name;
  if (n.startsWith('skin')) return skinMaterial(src);
  if (n.startsWith('hair')) return hairMaterial(src, src.userData);
  if (n.startsWith('cloth')) return clothMaterial(src, src.userData);
  if (n === 'eye') {
    const m = new THREE.MeshPhysicalMaterial({ name: n, map: src.map, roughness: 0.5, specularIntensity: 0.2 });
    if (m.map) m.map.anisotropy = 8;
    return m;
  }
  if (n === 'cornea') {
    // Adds only the wet highlight; the base stays invisible.
    return new THREE.MeshPhysicalMaterial({ name: n, color: 0x000000, roughness: 0.04, ior: 1.376, transparent: true, opacity: 0.999, blending: THREE.AdditiveBlending, depthWrite: false, envMapIntensity: 0.55 });
  }
  if (n === 'lashes') { src.depthWrite = false; src.side = THREE.DoubleSide; }
  return src;
}
