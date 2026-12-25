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
float mwFbm2(vec2 p) {
  return 0.65 * mwNoise(p) + 0.35 * mwNoise(p * 2.07);
}
`;

export interface WetRoadShaderHandle {
  uTime: { value: number };
}

/**
 * Custom GLSL world-space wet-asphalt puddle & analytical vertical-streak reflection shader.
 * Replaces planar MeshReflectorMaterial permanently so the alley road always renders as
 * rich, dark rain-slicked Tokyo asphalt — never blown out to white.
 */
export function applyWetAlleyRoadShader(mat: THREE.MeshStandardMaterial): WetRoadShaderHandle {
  const uTime = { value: 0 };
  mat.customProgramCacheKey = () => 'mw-wet-alley-road-v2';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMwWorldPos;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvMwWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uTime;
        varying vec3 vMwWorldPos;
        ${NOISE_GLSL}

        float mwRainRipple(vec2 wp, float t) {
          vec2 cell = floor(wp * 0.92);
          vec2 local = fract(wp * 0.92) - 0.5;
          float rnd = mwHash(cell);
          vec2 center = (vec2(rnd, fract(rnd * 17.31)) - 0.5) * 0.52;
          float phase = fract(t * 0.62 + rnd * 3.7);
          float dist = length(local - center);
          float ring = smoothstep(0.032, 0.0, abs(dist - phase * 0.36));
          float fade = (1.0 - phase) * (1.0 - phase);
          return ring * fade * step(0.32, rnd);
        }

        // Restrained elongated neon/lantern wet-asphalt reflection streak (reuses precomputed breakup noise)
        vec3 mwStreak(vec2 p, vec2 src, vec3 col, float wx, float wz, float breakTex) {
          float dx = (p.x - src.x) / wx;
          float dz = (p.y - src.y) / wz;
          float smear = exp(-dx * dx * 1.4 - dz * dz * 0.55);
          return col * smear * breakTex;
        }
        `,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        float mwMacro = mwFbm2(vMwWorldPos.xz * 0.42);
        float mwMicro = mwNoise(vMwWorldPos.xz * 3.1);
        float mwPuddle = smoothstep(0.42, 0.68, mwMacro);
        // Darken wet asphalt inside puddles + subtle macro breakup (kills tiling)
        diffuseColor.rgb *= mix(0.84, 1.12, mwNoise(vMwWorldPos.xz * 0.22));
        diffuseColor.rgb *= mix(1.0, 0.54, mwPuddle);
        diffuseColor.rgb *= mix(0.94, 1.06, mwMicro);
        `,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        #include <roughnessmap_fragment>
        // Damp asphalt (0.58-0.78) smoothly dropping to mirror-slick puddles (0.08)
        roughnessFactor = mix(clamp(roughnessFactor * 0.94, 0.58, 0.78), 0.08, mwPuddle);
        `,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
        #include <emissivemap_fragment>
        vec2 mwWp = vMwWorldPos.xz;

        // Animated concentric raindrop ripples strictly inside puddles (single cell evaluation)
        float mwRip = mwRainRipple(mwWp, uTime) * mwPuddle;

        // Grazing Fresnel sky sheen
        vec3 mwViewDir = normalize(cameraPosition - vMwWorldPos);
        float mwFresnel = pow(1.0 - clamp(mwViewDir.y, 0.0, 1.0), 2.8);
        vec3 mwSkySheen = vec3(0.08, 0.14, 0.26) * mwFresnel * mix(0.28, 0.95, mwPuddle);

        // Asphalt micro-breakup computed once outside all 9 analytical streak calls
        float mwBreakTex = mix(0.58, 1.16, mwNoise(vec2(mwWp.x * 11.5 + mwRip * 2.0, mwWp.y * 1.85)));

        // Analytical vertical-streak wet reflections of alley lanterns & lightboxes
        vec3 mwRefl = vec3(0.0);
        // Warm amber stall corridor lantern pools
        mwRefl += mwStreak(mwWp, vec2(-1.65, -9.2), vec3(0.42, 0.21, 0.07), 1.35, 3.8, mwBreakTex);
        mwRefl += mwStreak(mwWp, vec2( 1.65, -5.6), vec3(0.32, 0.16, 0.06), 1.25, 3.4, mwBreakTex);
        mwRefl += mwStreak(mwWp, vec2(-1.65,  1.8), vec3(0.30, 0.15, 0.06), 1.20, 3.2, mwBreakTex);
        mwRefl += mwStreak(mwWp, vec2( 1.55,  6.2), vec3(0.24, 0.14, 0.06), 1.25, 3.2, mwBreakTex);
        // Back alley ramen sign wash
        mwRefl += mwStreak(mwWp, vec2( 0.0, -13.2), vec3(0.44, 0.20, 0.08), 2.2, 4.6, mwBreakTex);
        // Crimson yakitori streak (left)
        mwRefl += mwStreak(mwWp, vec2(-2.25, -7.2), vec3(0.42, 0.09, 0.09), 0.92, 3.3, mwBreakTex);
        // Cyan dumpling streak (right)
        mwRefl += mwStreak(mwWp, vec2( 2.25, -4.4), vec3(0.09, 0.29, 0.44), 0.95, 3.4, mwBreakTex);
        // Violet spice streak (left)
        mwRefl += mwStreak(mwWp, vec2(-2.25,  0.5), vec3(0.27, 0.12, 0.40), 0.90, 3.1, mwBreakTex);
        // Emerald boba streak (right)
        mwRefl += mwStreak(mwWp, vec2( 2.25,  3.8), vec3(0.07, 0.30, 0.19), 0.92, 3.0, mwBreakTex);

        // Concentrate sheen in puddles and shallow grazing angles
        float mwAngleBoost = mix(0.48, 1.08, mwFresnel);
        mwRefl *= mix(0.28, 1.0, mwPuddle) * mwAngleBoost;

        // Crisp restrained ripple glint catching cool sky + warm lanterns
        vec3 mwRipCol = mix(vec3(0.22, 0.36, 0.58), vec3(0.55, 0.34, 0.16), smoothstep(-10.0, -2.0, -abs(mwWp.x))) * mwRip * 0.28;

        // Strictly clamped so wet asphalt NEVER blows out to white under ACES/Bloom
        totalEmissiveRadiance += clamp(mwSkySheen + mwRefl + mwRipCol, vec3(0.0), vec3(0.48));
        `,
      );
  };
  mat.needsUpdate = true;
  return { uTime };
}

/**
 * Custom GLSL volumetric FBM fire ribbon ShaderMaterial for crossed wok flame planes.
 * Produces turbulent flickering blue-gas base -> cream-gold core -> amber-orange tongues
 * with smooth feathered transparency on all borders (zero hard edges or cone silhouettes).
 */
export function createWokFlameMaterial(seed = 0): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
      uSeed: { value: seed },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uSeed;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        float sway = uv.y * uv.y;
        p.x += sin(uTime * 7.2 + uv.y * 5.0 + uSeed) * 0.038 * sway;
        p.z += cos(uTime * 5.6 + uv.y * 4.2 + uSeed * 1.7) * 0.028 * sway;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform float uSeed;
      varying vec2 vUv;
      ${NOISE_GLSL}

      void main() {
        vec2 uv = vUv;
        float x = (uv.x - 0.5) * 2.0;
        float y = uv.y;

        // Upward-scrolling multi-octave turbulence
        vec2 nUv1 = vec2(x * 1.65 + uSeed * 0.7, y * 2.2 - uTime * 3.85);
        vec2 nUv2 = vec2(x * 3.1 - uSeed * 1.1, y * 3.8 - uTime * 6.2);
        float turb = mwFbm2(nUv1) * 0.68 + mwNoise(nUv2) * 0.32;

        // Domain-warped horizontal offset for natural licking flame tongues
        float warp = (turb - 0.5) * (0.28 + y * 0.62);
        float wx = abs(x + warp);

        // Tapered teardrop flame silhouette wider at bottom-mid, razor-thin wisps at top
        float width = mix(0.68, 0.06, pow(clamp(y, 0.0, 1.0), 0.78));
        float body = 1.0 - smoothstep(width * 0.18, width, wx);

        // Vertical fade: soft base entry, flickering uneven flame tip erosion
        float baseFade = smoothstep(0.0, 0.13, y);
        float tipErode = 1.0 - smoothstep(0.42 + turb * 0.44, 0.96, y);
        float sideKill = 1.0 - smoothstep(0.72, 0.98, abs(x));

        float flame = clamp(body * baseFade * tipErode * sideKill, 0.0, 1.0);
        // Carve fiery interior holes near top for realistic wispy licks
        float lick = smoothstep(0.18, 0.76, flame * (0.72 + turb * 0.75) * (0.78 + uIntensity * 0.25));
        float alpha = lick * smoothstep(0.0, 0.1, 1.0 - y);

        if (alpha < 0.015) discard;

        // Physical flame color ramp: blue-cyan gas base -> amber sheath -> incandescent cream core
        float core = smoothstep(0.55, 0.96, body * (1.0 - y * 0.78) * (0.78 + turb * 0.45));
        vec3 outerCol = vec3(1.18, 0.28, 0.04);
        vec3 midCol = vec3(1.38, 0.64, 0.11);
        vec3 coreCol = vec3(1.62, 1.34, 0.76);
        vec3 gasBlue = vec3(0.16, 0.62, 1.15);

        vec3 col = mix(outerCol, midCol, smoothstep(0.15, 0.62, lick));
        col = mix(col, coreCol, core * 0.88);
        float blueMask = (1.0 - smoothstep(0.04, 0.24, y)) * smoothstep(0.25, 0.75, body);
        col = mix(col, gasBlue, blueMask * 0.72);

        col *= clamp(0.72 + uIntensity * 0.32, 0.55, 1.65);
        gl_FragColor = vec4(col, alpha * clamp(0.68 + uIntensity * 0.22, 0.5, 0.95));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

/**
 * Brick wall macro breakup + lower curb rain dampness/grime gradient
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
        float mwWallVar = mwFbm2(vec2(vMwWorldPos.z * 0.35, vMwWorldPos.y * 0.45));
        float mwCurbGrime = 1.0 - smoothstep(0.0, 1.6, vMwWorldPos.y);
        float mwStreak = smoothstep(0.55, 0.85, mwNoise(vec2(vMwWorldPos.z * 1.4, vMwWorldPos.y * 0.18)));
        diffuseColor.rgb *= mix(0.80, 1.18, mwWallVar);
        diffuseColor.rgb *= mix(1.0, 0.60, mwCurbGrime * 0.72);
        diffuseColor.rgb *= mix(1.0, 0.80, mwStreak * 0.38);
        `,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        #include <roughnessmap_fragment>
        float mwDampLow = 1.0 - smoothstep(0.0, 1.5, vMwWorldPos.y);
        roughnessFactor = mix(clamp(roughnessFactor, 0.74, 0.94), 0.38, mwDampLow * 0.52);
        `,
      );
  };
  mat.needsUpdate = true;
}

/**
 * Approximated Subsurface Scattering (wrap-lighting translucency)
 * for glowing paper lanterns, cloth noren curtains, and wet rain tarps.
 */
export function applySubsurfaceTranslucencyShader(
  mat: THREE.MeshStandardMaterial,
  tintHex = '#ff9842',
  strength = 0.24,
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
        float mwBackWrap = pow(clamp(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 1.6);
        totalEmissiveRadiance += uSssColor * mwBackWrap * uSssStrength;
        `,
      );
  };
  mat.needsUpdate = true;
}

/**
 * Subtle Fresnel Rim Lighting matched to cool night sky / warm lantern key
 * to trace silhouettes and separate characters and hero stall frames from dark alley backgrounds.
 */
export function applyFresnelRimShader(
  mat: THREE.MeshStandardMaterial,
  rimColorHex = '#7ba8ff',
  strength = 0.18,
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
