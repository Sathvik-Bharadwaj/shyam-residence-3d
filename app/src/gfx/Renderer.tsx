// Frame driver (GFX layer): owns the render call. High / Medium tiers go through an HDR post chain (MSAA → ambient
// occlusion → restrained bloom → tone mapping); Low renders straight to the canvas. Also runs the Auto quality governor.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { BloomEffect, EffectComposer, EffectPass, RenderPass, SMAAEffect, SMAAPreset, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { setTextureAnisotropy } from '../materials';
import { strongGpu, TIERS, useGfx, type Tier } from './store';
import { loading } from './loading';

const ORDER: Tier[] = ['low', 'medium', 'high'];
const BLOOM = { day: { threshold: 3.2, intensity: 0.35 }, evening: { threshold: 0.75, intensity: 0.55 }, night: { threshold: 0.6, intensity: 0.6 } };

export const gfxStats = { fps: 60, calls: 0, triangles: 0 };

export function Renderer() {
  const { gl, scene, camera, size, setDpr } = useThree();
  const tier = useGfx((s) => s.tier);
  const time = useGfx((s) => s.time);
  const T = TIERS[tier];

  // ---- device pixel ratio + texture filtering per tier
  useEffect(() => {
    setDpr(Math.min(window.devicePixelRatio || 1, T.dpr));
    setTextureAnisotropy(Math.min(T.aniso, gl.capabilities.getMaxAnisotropy()));
  }, [T, gl, setDpr]);

  // ---- renderer state shared by both paths
  useEffect(() => {
    gl.toneMapping = THREE.NeutralToneMapping;
    gl.outputColorSpace = THREE.SRGBColorSpace;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
    gl.shadowMap.autoUpdate = true;
    gl.info.autoReset = false;
  }, [gl]);

  // ---- post chain (built once; tiers only flip switches, so changing quality never recompiles scene shaders)
  const chain = useMemo(() => {
    const composer = new EffectComposer(gl, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
    const render = new RenderPass(scene, camera);
    const ao = new N8AOPostPass(scene, camera, 16, 16);
    ao.configuration.aoRadius = 0.85;
    ao.configuration.distanceFalloff = 1.0;
    ao.configuration.intensity = 2.3;
    ao.configuration.color = new THREE.Color(0, 0, 0);
    ao.configuration.transparencyAware = false;
    ao.configuration.gammaCorrection = false;
    ao.configuration.halfRes = true;
    const bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 3.2, luminanceSmoothing: 0.25, intensity: 0.35, radius: 0.72, levels: 6 });
    const tone = new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL });
    const vignette = new VignetteEffect({ offset: 0.32, darkness: 0.28 });
    const withBloom = new EffectPass(camera, bloom, tone, vignette);
    const noBloom = new EffectPass(camera, tone, vignette);
    withBloom.dithering = true; noBloom.dithering = true;
    // tiers without MSAA get SMAA on the tone-mapped image instead (≈1 ms; MSAA on the HDR buffer costs several)
    const smaa = new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.HIGH }));
    composer.addPass(render); composer.addPass(ao); composer.addPass(withBloom); composer.addPass(noBloom); composer.addPass(smaa);
    return { composer, render, ao, bloom, tone, withBloom, noBloom, smaa };
  }, [gl, scene, camera]);
  useEffect(() => () => chain.composer.dispose(), [chain]);
  useEffect(() => {
    // debug / measurement handle (scripts read frame statistics from it)
    (window as unknown as { __gfx: unknown }).__gfx = { chain, stats: () => ({ ...gfxStats, tier: useGfx.getState().tier, dpr: gl.getPixelRatio() }), gfx: useGfx };
  }, [chain, gl]);

  useEffect(() => {
    const { composer, ao, withBloom, noBloom, smaa } = chain;
    const useSmaa = T.msaa === 0;
    composer.multisampling = Math.min(T.msaa, gl.capabilities.maxSamples);
    ao.enabled = T.ao !== 'off';
    if (T.ao !== 'off') ao.setQualityMode(T.ao === 'high' ? 'High' : T.ao === 'medium' ? 'Medium' : 'Low');
    ao.configuration.halfRes = T.aoHalf;
    withBloom.enabled = T.bloom; noBloom.enabled = !T.bloom;
    withBloom.renderToScreen = T.bloom && !useSmaa; noBloom.renderToScreen = !T.bloom && !useSmaa;
    smaa.enabled = useSmaa; smaa.renderToScreen = useSmaa;
  }, [chain, T, gl]);

  useEffect(() => {
    const b = BLOOM[time];
    chain.bloom.luminanceMaterial.threshold = b.threshold;
    chain.bloom.intensity = b.intensity;
  }, [chain, time]);

  const dpr = useThree((s) => s.viewport.dpr);
  useEffect(() => { chain.composer.setSize(size.width, size.height); }, [chain, size, dpr]);

  // ---- Auto quality: step down when the frame rate sags, cautiously step back up when there is clear headroom
  const acc = useRef({ t: 0, n: 0, hold: 5, failed: new Set<Tier>(strongGpu ? [] : ['high']), good: 0, bad: 0 });
  useEffect(() => { acc.current.hold = 2.5; acc.current.t = 0; acc.current.n = 0; }, [tier]);

  useFrame((_, dt) => {
    gl.info.reset();
    if (T.post) chain.composer.render(dt);
    else gl.render(scene, camera);
    gfxStats.calls = gl.info.render.calls; gfxStats.triangles = gl.info.render.triangles;
    loading.tick();

    const a = acc.current;
    if (!loading.done || document.hidden || dt > 0.5) return;
    if (a.hold > 0) { a.hold -= dt; return; }
    a.t += dt; a.n++;
    if (a.t < 1.5) return;
    const fps = a.n / a.t; a.t = 0; a.n = 0;
    gfxStats.fps = fps;
    const g = useGfx.getState();
    if (g.quality !== 'auto') return;
    const i = ORDER.indexOf(g.tier);
    // below ~50 fps for two windows in a row (or one really bad window) → one tier down, and don't come back to it
    a.bad = fps < 50 ? a.bad + 1 : 0;
    if (i > 0 && (a.bad >= 2 || fps < 34)) { a.failed.add(g.tier); a.good = 0; a.bad = 0; g.set({ tier: ORDER[i - 1] }); return; }
    if (fps > 57 && i < ORDER.length - 1 && !a.failed.has(ORDER[i + 1])) { if (++a.good >= 6) { a.good = 0; g.set({ tier: ORDER[i + 1] }); } } else a.good = 0;
  }, 1);

  return null;
}
