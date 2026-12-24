import * as THREE from 'three';

const NOISE_GLSL = /* glsl */ `
float mwHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float mwNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mwHash(i);
  float b = mwHash(i + vec2(1.0, 0.0));
  float c = mwHash(i + vec2(0.0, 1.0));
  float d = mwHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float mwFbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    v += amp * mwNoise(p);
    p *= 2.03;
    amp *= 0.5;
  }
  return v;
}
`;

/**
 * Layer 2 — Multi-octave procedural noise breakup + wet rain-puddle roughness modulation
 * for large asphalt road planes (kills texture tiling and gives mirror-slick puddle contrast).
 */
export function applyAsphaltBreakupShader(mat: THREE.MeshStandardMaterial) {
  mat.customProgramCacheKey = () => 'mw-asphalt-breakup-v1';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMwWorldPos;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvMwWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vMwWorldPos;\n${NOISE_GLSL}`)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        float mwMacro = mwFbm(vMwWorldPos.xz * 0.24);
        float mwMicro = mwNoise(vMwWorldPos.xz * 2.8);
        float mwPuddle = smoothstep(0.46, 0.62, mwMacro);
        // Subtle damp darkening in puddles + organic macro color breakup
        diffuseColor.rgb *= mix(0.84, 1.12, mwFbm(vMwWorldPos.xz * 0.14));
        diffuseColor.rgb *= mix(1.0, 0.68, mwPuddle);
        diffuseColor.rgb *= mix(0.95, 1.05, mwMicro);
        `,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        #include <roughnessmap_fragment>
        float mwRoughMacro = mwFbm(vMwWorldPos.xz * 0.24);
        float mwPuddleMask = smoothstep(0.46, 0.62, mwRoughMacro);
        // Damp porous asphalt (0.66-0.84) vs rain-soaked puddle mirror zones (0.09-0.16)
        roughnessFactor = mix(clamp(roughnessFactor * 0.92, 0.62, 0.86), 0.11, mwPuddleMask);
        `,
      );
  };
  mat.needsUpdate = true;
}

/**
 * Layer 2 — Brick wall macro breakup + lower curb rain dampness/grime gradient
 * so flanking night-market shopfronts don't read as uniform tiled boxes.
 */
export function applyWallBreakupShader(mat: THREE.MeshStandardMaterial) {
  mat.customProgramCacheKey = () => 'mw-wall-breakup-v1';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMwWorldPos;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvMwWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vMwWorldPos;\n${NOISE_GLSL}`)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        float mwWallVar = mwFbm(vec2(vMwWorldPos.z * 0.35, vMwWorldPos.y * 0.45));
        float mwCurbGrime = 1.0 - smoothstep(0.0, 1.6, vMwWorldPos.y);
        float mwStreak = smoothstep(0.55, 0.85, mwNoise(vec2(vMwWorldPos.z * 1.4, vMwWorldPos.y * 0.18)));
        diffuseColor.rgb *= mix(0.80, 1.18, mwWallVar);
        diffuseColor.rgb *= mix(1.0, 0.62, mwCurbGrime * 0.72);
        diffuseColor.rgb *= mix(1.0, 0.82, mwStreak * 0.35);
        `,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        #include <roughnessmap_fragment>
        float mwDampLow = 1.0 - smoothstep(0.0, 1.5, vMwWorldPos.y);
        roughnessFactor = mix(clamp(roughnessFactor, 0.72, 0.94), 0.36, mwDampLow * 0.55);
        `,
      );
  };
  mat.needsUpdate = true;
}

/**
 * Layer 5 — Approximated Subsurface Scattering (wrap-lighting translucency)
 * for glowing paper lanterns, cloth noren curtains, and wet rain tarps.
 */
export function applySubsurfaceTranslucencyShader(
  mat: THREE.MeshStandardMaterial,
  tintHex = '#ff9842',
  strength = 0.28,
) {
  const tint = new THREE.Color(tintHex);
  mat.customProgramCacheKey = () => `mw-sss-${tintHex}-${strength}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSssColor = { value: tint };
    shader.uniforms.uSssStrength = { value: strength };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uSssColor;\nuniform float uSssStrength;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
        #include <emissivemap_fragment>
        // Gentle wrap-light bleed from grazing/back view angle simulating translucent rice paper/cloth
        float mwBackWrap = pow(clamp(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 1.6);
        totalEmissiveRadiance += uSssColor * mwBackWrap * uSssStrength;
        `,
      );
  };
  mat.needsUpdate = true;
}

/**
 * Layer 5 — Subtle Fresnel Rim Lighting matched to cool night sky / warm lantern key
 * to trace silhouettes and separate characters and hero stall frames from dark alley backgrounds.
 */
export function applyFresnelRimShader(
  mat: THREE.MeshStandardMaterial,
  rimColorHex = '#7ba8ff',
  strength = 0.24,
) {
  const rim = new THREE.Color(rimColorHex);
  mat.customProgramCacheKey = () => `mw-fresnel-${rimColorHex}-${strength}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: rim };
    shader.uniforms.uRimStrength = { value: strength };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uRimColor;\nuniform float uRimStrength;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
        #include <emissivemap_fragment>
        float mwFresnel = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
        totalEmissiveRadiance += uRimColor * mwFresnel * uRimStrength;
        `,
      );
  };
  mat.needsUpdate = true;
}
