// World-space box-projected UVs (1 UV unit = 1 metre). Applied automatically to every merged bucket geometry
// (see Buckets.merge in core.ts), so any material can carry tiling PBR textures: set texture.repeat = 1 / tileSizeMetres.
import * as THREE from 'three';

/** geometry must be NON-indexed with a position attribute (world metres). Adds/overwrites `uv`. */
export function applyBoxUV(g: THREE.BufferGeometry, scale = 1): THREE.BufferGeometry {
  const pos = g.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!pos || g.index) return g;
  const n = pos.count;
  const uv = new Float32Array(n * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (let i = 0; i + 2 < n; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    e1.subVectors(b, a); e2.subVectors(c, a); e1.cross(e2);
    const ax = Math.abs(e1.x), ay = Math.abs(e1.y), az = Math.abs(e1.z);
    for (let k = 0; k < 3; k++) {
      const x = pos.getX(i + k), y = pos.getY(i + k), z = pos.getZ(i + k);
      let u: number, v: number;
      if (ay >= ax && ay >= az) { u = x; v = -z; }          // floors / ceilings / table tops
      else if (ax >= az) { u = -z * Math.sign(e1.x || 1); v = y; } // faces looking ±X
      else { u = x * Math.sign(e1.z || 1); v = y; }          // faces looking ±Z
      uv[(i + k) * 2] = u * scale;
      uv[(i + k) * 2 + 1] = v * scale;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
