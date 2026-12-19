import * as THREE from 'three';

type Opts = THREE.MeshStandardMaterialParameters;
const std = (color: string, o: Opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...o });

export const materials: Record<string, THREE.Material> = {
  // structure
  wallExt: std('#d9d8d3', { roughness: 0.9 }),
  wallInt: std('#f4f1ea', { roughness: 0.92 }),
  parapet: std('#d4d2cc', { roughness: 0.9 }),
  column: std('#cfcbc3'),
  slab: std('#e4e1da', { roughness: 0.9 }),
  roof: std('#cdc8be', { roughness: 0.95 }),
  stair: std('#d6cfc1', { roughness: 0.6 }),
  lift: std('#3d4246', { roughness: 0.6, metalness: 0.3 }),
  frame: std('#3e4347', { roughness: 0.45, metalness: 0.6 }),
  sillStone: std('#8c8478', { roughness: 0.5 }),
  door: std('#9a6a3f', { roughness: 0.6 }),
  doorMain: std('#6b4226', { roughness: 0.5 }),
  liftDoor: std('#b9bec2', { roughness: 0.3, metalness: 0.85 }),
  gate: std('#2b2f33', { roughness: 0.5, metalness: 0.6 }),
  rail: std('#2f3438', { roughness: 0.4, metalness: 0.7 }),
  railGlass: new THREE.MeshStandardMaterial({ color: '#bcd6df', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.22, depthWrite: false }),
  glass: new THREE.MeshPhysicalMaterial({ color: '#a8c9d6', roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.32, depthWrite: false, reflectivity: 0.6, side: THREE.DoubleSide }),
  frosted: new THREE.MeshStandardMaterial({ color: '#e3ebee', roughness: 0.5, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide }),
  // floor finishes
  'floor:tile': std('#ebe6dc', { roughness: 0.35 }),
  'floor:wood': std('#b88a5c', { roughness: 0.55 }),
  'floor:parking': std('#a3a29d', { roughness: 0.95 }),
  'floor:stone': std('#cfc6b6', { roughness: 0.6 }),
  'floor:terrace': std('#c7b39a', { roughness: 0.9 }),
  'floor:grass': std('#7fa35a', { roughness: 1 }),
  'floor:deck': std('#9c6e48', { roughness: 0.7 }),
  'floor:bath': std('#dfe7ea', { roughness: 0.3 }),
  // furniture
  wood: std('#a87a52', { roughness: 0.6 }),
  woodDark: std('#5e4330', { roughness: 0.6 }),
  woodLight: std('#cdb08a', { roughness: 0.6 }),
  fabric: std('#7f8c8d', { roughness: 1 }),
  fabricWhite: std('#f1efe9', { roughness: 1 }),
  fabricAccent: std('#5a7d9a', { roughness: 1 }),
  cabinet: std('#e8e4dc', { roughness: 0.5 }),
  granite: std('#2e2e30', { roughness: 0.25, metalness: 0.1 }),
  appliance: std('#d9dcde', { roughness: 0.3, metalness: 0.4 }),
  metal: std('#b8bcc0', { roughness: 0.25, metalness: 0.9 }),
  metalDark: std('#202326', { roughness: 0.3, metalness: 0.3 }),
  ceramic: std('#fbfbfa', { roughness: 0.15 }),
  pot: std('#a5643f', { roughness: 0.8 }),
  leaf: std('#4f7d3b', { roughness: 0.9, flatShading: true }),
  trunk: std('#6b4c35', { roughness: 1 }),
  carBody: std('#9aa7b4', { roughness: 0.3, metalness: 0.6 }),
  carGlass: std('#26323a', { roughness: 0.1, metalness: 0.5 }),
  tyre: std('#1b1b1b', { roughness: 0.9 }),
  // site
  grass: std('#a9bb8c', { roughness: 1 }),
  plot: std('#d6cfbf', { roughness: 1 }),
  setback: std('#c9c2b0', { roughness: 1 }),
  road: std('#5b5d60', { roughness: 0.95 }),
};

/** Other modules (furniture, facade, context …) register their own materials here, with a key prefix. */
export function registerMaterials(rec: Record<string, THREE.Material>) {
  Object.assign(materials, rec);
}

export const fallbackMat = std('#cccccc');
export const getMat = (k: string) => materials[k] ?? fallbackMat;

export const highlightMat = new THREE.MeshStandardMaterial({ color: '#ffd36b', emissive: '#a86b00', emissiveIntensity: 0.35, roughness: 0.6 });

const XRAY_KEYS = ['wallExt', 'wallInt', 'parapet', 'column', 'frame', 'door', 'doorMain', 'sillStone'];
export function setXray(on: boolean) {
  for (const k of XRAY_KEYS) {
    const m = materials[k] as THREE.MeshStandardMaterial;
    m.transparent = on;
    m.opacity = on ? 0.18 : 1;
    m.depthWrite = !on;
    m.needsUpdate = true;
  }
}

/** materials that should not cast shadows */
export const NO_SHADOW = new Set(['glass', 'frosted', 'railGlass']);
