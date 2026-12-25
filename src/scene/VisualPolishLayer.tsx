import { useEffect, useLayoutEffect } from 'react';
import { useLoader, useThree } from '@react-three/fiber';
import {
  Bloom,
  EffectComposer,
  N8AO,
  Noise,
  SMAA,
  ToneMapping,
  Vignette,
} from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import * as THREE from 'three';
import { useGameStore } from '../sim/store';
import { ASSET_PATHS } from './assetLoader';

/**
 * VisualPolishLayer — HDRI PMREM IBL (restrained environmentIntensity=0.28) + Post-Processing.
 * High/Medium run EffectComposer (N8AO + selective mipmapBloom + SMAA + vignette + subtle grain + ACES Filmic).
 * Low/Steam bypass EffectComposer and apply renderer-level ACES Filmic once (never double tone-mapped).
 */
export function VisualPolishLayer() {
  const { gl, scene } = useThree();
  const qualityTier = useGameStore((s) => s.qualityTier);
  const steamStripMode = useGameStore((s) => s.steamStripMode);
  const useComposer = !steamStripMode && (qualityTier === 'high' || qualityTier === 'medium');

  // Suspense-backed HDRI load so scene.environment is ready BEFORE Frame 1 shader compilation
  const hdrTex = useLoader(RGBELoader, ASSET_PATHS.hdri);

  useLayoutEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();
    hdrTex.mapping = THREE.EquirectangularReflectionMapping;
    const envRT = pmrem.fromEquirectangular(hdrTex);
    pmrem.dispose();

    scene.environment = envRT.texture;
    (scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity = 0.28;

    return () => {
      scene.environment = null;
      envRT.dispose();
    };
  }, [gl, scene, hdrTex]);

  // Prevent double tone mapping: composer applies ACES Filmic on High/Med; renderer applies it on Low/Steam
  useEffect(() => {
    gl.outputColorSpace = THREE.SRGBColorSpace;
    if (useComposer) {
      gl.toneMapping = THREE.NoToneMapping;
    } else {
      gl.info.autoReset = true;
      gl.toneMapping = THREE.ACESFilmicToneMapping;
      gl.toneMappingExposure = 1.04;
    }
  }, [gl, useComposer]);

  if (!useComposer) return null;

  return (
    <EffectComposer multisampling={0}>
      {qualityTier === 'high' ? (
        <N8AO
          aoRadius={0.38}
          intensity={0.95}
          distanceFalloff={0.8}
          aoSamples={4}
          denoiseSamples={2}
          halfRes
        />
      ) : (
        <></>
      )}
      <Bloom
        mipmapBlur
        luminanceThreshold={1.28}
        luminanceSmoothing={0.22}
        intensity={0.36}
      />
      <SMAA />
      <Vignette eskil={false} offset={0.3} darkness={0.34} />
      <Noise opacity={0.014} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
}
