// Materials of the operable parts (rolling shutters, lift cabin fittings) and the white balustrades.
// Browser-side only (registered into the shared material table); keys are prefixed `op:`.
import * as THREE from 'three';
import { registerMaterials } from '../../materials';

registerMaterials({
  // galvanised, slightly weathered rolling-shutter steel
  'op:shutter': new THREE.MeshStandardMaterial({ color: '#b3b7ba', roughness: 0.42, metalness: 0.85 }),
  // white powder-coated steel (portico / balcony / stair balustrades, per the elevation renders)
  'op:railWhite': new THREE.MeshStandardMaterial({ color: '#f1f1ee', roughness: 0.38, metalness: 0.25 }),
  // lift cabin: ceiling light panel, floor display, call buttons
  'op:light': new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff4e0', emissiveIntensity: 1.6, roughness: 0.6 }),
  'op:display': new THREE.MeshStandardMaterial({ color: '#0b0f12', emissive: '#ff7a1a', emissiveIntensity: 0.55, roughness: 0.4 }),
  'op:button': new THREE.MeshStandardMaterial({ color: '#d9dcde', emissive: '#9fd0ff', emissiveIntensity: 0.25, roughness: 0.3, metalness: 0.6 }),
});

export const OP_NO_SHADOW = new Set(['op:light', 'op:display', 'op:button']);
