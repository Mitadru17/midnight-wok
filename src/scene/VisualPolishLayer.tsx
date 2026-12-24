import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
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
 * VisualPolishLayer — Layer 3 (HDRI PMREM IBL) + Layer 6 (Restrained Post-Processing).
 * High/Medium run EffectComposer (N8AO + selective mipmapBloom + SMAA + vignette + subtle grain + ACES Filmic).
 * Low/Steam bypass EffectComposer entirely and apply renderer-level ACES Filmic once (never double tone-mapped).
 */
export function VisualPolishLayer() {
  const { gl, scene } = useThree();
  const qualityTier = useGameStore((s) => s.qualityTier);
  const steamStripMode = useGameStore((s) => s.steamStripMode);
  const useComposer = !steamStripMode && (qualityTier === 'high' || qualityTier === 'medium');

  // HDRI PMREM Image-Based Lighting
  useEffect(() => {
    let disposed = false;
    let envRT: THREE.WebGLRenderTarget | null = null;
    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();

    const loader = new RGBELoader();
    loader.load(ASSET_PATHS.hdri, (hdrTex) => {
      if (disposed) {
        hdrTex.dispose();
        return;
      }
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;
      envRT = pmrem.fromEquirectangular(hdrTex);
      scene.environment = envRT.texture;
      (scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity = 0.36;
      hdrTex.dispose();
    });

    return () => {
      disposed = true;
      if (envRT) envRT.dispose();
      pmrem.dispose();
      scene.environment = null;
    };
  }, [gl, scene]);

  // Prevent double tone mapping: composer applies ACES Filmic on High/Med; renderer applies it on Low/Steam
  useEffect(() => {
    gl.outputColorSpace = THREE.SRGBColorSpace;
    if (useComposer) {
      gl.toneMapping = THREE.NoToneMapping;
    } else {
      gl.toneMapping = THREE.ACESFilmicToneMapping;
      gl.toneMappingExposure = 1.06;
    }
  }, [gl, useComposer]);

  if (!useComposer) return null;

  return (
    <EffectComposer multisampling={0}>
      <N8AO
        aoRadius={0.45}
        intensity={1.05}
        distanceFalloff={0.8}
        aoSamples={8}
        denoiseSamples={4}
        halfRes={qualityTier === 'medium'}
      />
      <Bloom
        mipmapBlur
        luminanceThreshold={1.18}
        luminanceSmoothing={0.24}
        intensity={0.48}
      />
      <SMAA />
      <Vignette eskil={false} offset={0.28} darkness={0.36} />
      <Noise opacity={0.018} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
}
