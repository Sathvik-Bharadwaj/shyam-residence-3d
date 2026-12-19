// Materials for exterior facade dressing. Keys are prefixed 'fac:' and registered into the shared registry (materials.ts).
// Browser only. For tiling PBR textures use pbr()/tex() from './textures' (files under app/public/textures/fac-<name>/).
import * as THREE from 'three';
import { registerMaterials } from './materials';
import { pbr, tex } from './textures';

type Opts = THREE.MeshStandardMaterialParameters;
const std = (color: string, o: Opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...o });

/** Fine painted-plaster grain shared by all plastered facade pieces (normal map only, colour stays flat paint). */
const plaster = (strength = 0.5): Opts => ({ normalMap: tex('fac-plaster/normal.jpg', 1.5), normalScale: new THREE.Vector2(strength, strength) });

registerMaterials({
  // charcoal-grey painted plaster: portal frame, window box frames, canopy fascia, slab-edge band
  'fac:charcoal': std('#505154', { ...plaster(0.6), roughness: 0.9 }),
  // lighter grey spandrel panel inside the tall south window frame
  'fac:charcoalMid': std('#77787b', { ...plaster(0.6), roughness: 0.9 }),
  // crisp white trims: reveal lines on the portal pier, downlight bezels
  'fac:white': std('#f6f5f1', { roughness: 0.7 }),
  // white vertical battens ("fluted" cladding)
  'fac:flute': std('#f5f4f0', { ...plaster(0.3), roughness: 0.8 }),
  // groove shading of the fluted cladding (cheeks of the battens / board behind them)
  'fac:fluteSide': std('#c9c8c4', { roughness: 0.9 }),
  'fac:fluteBack': std('#8d8c89', { roughness: 0.9 }),
  // polished white marble with grey veining on the portico / balcony back walls (one tile = 3 m so veins do not visibly repeat)
  'fac:marble': std('#ffffff', { ...pbr('fac-marble', { size: 3, normal: false, rough: false }), roughness: 0.2, envMapIntensity: 0.9 }),
  // wall-light bodies, drain recess
  'fac:fixture': std('#161718', { roughness: 0.5, metalness: 0.6 }),
  // warm (≈2800 K) LED lens of sconces and recessed downlights; > 1 so the bloom pass picks it up gently
  'fac:glow': new THREE.MeshStandardMaterial({ color: '#fff1dc', emissive: '#ffd7a1', emissiveIntensity: 2.4, roughness: 0.4 }),
  // precast coping on parapets, head-room roof edge, skylight kerb
  'fac:coping': std('#dcdad3', { ...plaster(0.5), roughness: 0.88 }),
  // uPVC rainwater pipes
  'fac:pipe': std('#e7e6e1', { roughness: 0.55 }),
  // stainless floor-drain grates
  'fac:steel': std('#b9bcbf', { roughness: 0.35, metalness: 0.9 }),
});
