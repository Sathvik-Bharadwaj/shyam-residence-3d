// Tiling PBR texture sets served from app/public/textures/<name>/{color,normal,rough,ao}.jpg
// Every merged geometry carries world-space box UVs in METRES (geometry/uv.ts), so `size` = metres covered by one tile.
// Browser only (uses TextureLoader) — never import this from geometry/* or scripts/*.
import * as THREE from 'three';

const loader = new THREE.TextureLoader();
const cache = new Map<string, THREE.Texture>();
const BASE = `${import.meta.env.BASE_URL}textures/`;

export function tex(path: string, size = 1, srgb = false, sizeY = size): THREE.Texture {
  const key = `${path}|${size}|${sizeY}|${srgb}`;
  let t = cache.get(key);
  if (!t) {
    t = loader.load(BASE + path);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / size, 1 / sizeY);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    cache.set(key, t);
  }
  return t;
}

export interface PbrOpts { size?: number; sizeY?: number; normal?: boolean; rough?: boolean; ao?: boolean; ext?: string }

/** Maps for a MeshStandardMaterial: { map, normalMap?, roughnessMap?, aoMap? } from public/textures/<name>/ */
export function pbr(name: string, o: PbrOpts = {}): Partial<THREE.MeshStandardMaterialParameters> {
  const size = o.size ?? 1, sizeY = o.sizeY ?? size, ext = o.ext ?? 'jpg';
  const out: Partial<THREE.MeshStandardMaterialParameters> = { map: tex(`${name}/color.${ext}`, size, true, sizeY) };
  if (o.normal !== false) out.normalMap = tex(`${name}/normal.${ext}`, size, false, sizeY);
  if (o.rough !== false) out.roughnessMap = tex(`${name}/rough.${ext}`, size, false, sizeY);
  if (o.ao) out.aoMap = tex(`${name}/ao.${ext}`, size, false, sizeY);
  return out;
}
