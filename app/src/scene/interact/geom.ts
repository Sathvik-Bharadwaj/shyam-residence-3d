// Small pure geometry helpers shared by the stair / door / lift builders (no DOM, no React — also runs under node).
import * as THREE from 'three';
import { K } from '../../units';

/** Hexahedron from 8 corners: p[0..3] = one ring, p[4..7] = the ring "above" it (p[i+4] over p[i]).
 *  Winding is fixed automatically so every face looks outwards. Non-indexed, position only. */
export function hexa(p: THREE.Vector3[]): THREE.BufferGeometry {
  const faces = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  const c = new THREE.Vector3();
  for (const v of p) c.add(v);
  c.multiplyScalar(1 / 8);
  const out: number[] = [];
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3(), fc = new THREE.Vector3();
  for (const f of faces) {
    let [a, b, cc, d] = f;
    e1.subVectors(p[b], p[a]); e2.subVectors(p[cc], p[a]); n.crossVectors(e1, e2);
    if (n.lengthSq() < 1e-14) { e1.subVectors(p[cc], p[a]); e2.subVectors(p[d], p[a]); n.crossVectors(e1, e2); }
    if (n.lengthSq() < 1e-14) continue; // degenerate face (wedge)
    fc.copy(p[a]).add(p[b]).add(p[cc]).add(p[d]).multiplyScalar(0.25).sub(c);
    if (n.dot(fc) < 0) { const t = b; b = d; d = t; }
    for (const i of [a, b, cc, a, cc, d]) out.push(p[i].x, p[i].y, p[i].z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  return g;
}

/** Axis-aligned box in a LOCAL frame, all values in inches: size (sx, sy, sz) centred at (cx, cy, cz). Local x/y/z = three x/y/z. */
export function lbox(sx: number, sy: number, sz: number, cx: number, cy: number, cz: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(Math.max(sx, 0.01) * K, Math.max(sy, 0.01) * K, Math.max(sz, 0.01) * K);
  g.translate(cx * K, cy * K, cz * K);
  return g;
}

/** Cylinder in a local frame (inches), axis along local `axis`. */
export function lcyl(r: number, len: number, cx: number, cy: number, cz: number, axis: 'x' | 'y' | 'z' = 'y', seg = 12): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r * K, r * K, len * K, seg);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  else if (axis === 'z') g.rotateX(Math.PI / 2);
  g.translate(cx * K, cy * K, cz * K);
  return g;
}

/** Merge geometries into one position-only, non-indexed geometry (for collision meshes). Returns null when empty. */
export function mergePositions(list: (THREE.BufferGeometry | null | undefined)[]): THREE.BufferGeometry | null {
  let n = 0;
  const parts: THREE.BufferGeometry[] = [];
  for (const g of list) {
    if (!g) continue;
    const p = g.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!p || !p.count) continue;
    parts.push(g);
    n += g.index ? g.index.count : p.count;
  }
  if (!n) return null;
  const arr = new Float32Array(n * 3);
  let o = 0;
  for (const g of parts) {
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const idx = g.index;
    const cnt = idx ? idx.count : p.count;
    for (let i = 0; i < cnt; i++) {
      const j = idx ? idx.getX(i) : i;
      arr[o++] = p.getX(j); arr[o++] = p.getY(j); arr[o++] = p.getZ(j);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  return out;
}
