// Shared geometry helpers (pure: no DOM, no React — also runs under node for scripts/walk-test.ts).
// Plan (x, y, z) inches → three (X = x, Y = z, Z = −y) × 0.0254 metres.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Poly, Pt, Wall } from '../types';
import { K } from '../units';
import { applyBoxUV } from './uv';

export type MatKey = string;
export interface AABB { min: [number, number, number]; max: [number, number, number] }

// ---------------------------------------------------------------- helpers
export const DEFAULT_SLAB = 5;
export const DEFAULT_ROOF = 5;
export const DEFAULT_LOW_WALL = 36;
export const FINISH_OFFSET = 0.25; // inches above slab top for room finish surfaces

export const w3 = (x: number, y: number, z: number) => new THREE.Vector3(x * K, z * K, -y * K);

export function normalize(g: THREE.BufferGeometry): THREE.BufferGeometry {
  let out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  for (const name of Object.keys(out.attributes)) {
    if (name !== 'position' && name !== 'normal') out.deleteAttribute(name);
  }
  if (!out.attributes.normal) out.computeVertexNormals();
  return out;
}

export class Buckets {
  private map = new Map<string, THREE.BufferGeometry[]>();
  add(key: MatKey, g: THREE.BufferGeometry) {
    const arr = this.map.get(key) ?? [];
    arr.push(normalize(g));
    this.map.set(key, arr);
  }
  merge(): Record<MatKey, THREE.BufferGeometry> {
    const out: Record<MatKey, THREE.BufferGeometry> = {};
    for (const [k, arr] of this.map) {
      if (!arr.length) continue;
      const m = arr.length === 1 ? arr[0] : mergeGeometries(arr, false);
      if (m) {
        applyBoxUV(m);
        m.computeBoundingSphere();
        m.computeBoundingBox();
        out[k] = m;
      }
      if (arr.length > 1) arr.forEach((g) => g.dispose());
    }
    return out;
  }
}

/** Box of world-metre size (sx, sy, sz) transformed by matrix m (box centred at origin before m). */
export function box(sx: number, sy: number, sz: number, m: THREE.Matrix4) {
  const g = new THREE.BoxGeometry(Math.max(sx, 1e-4), Math.max(sy, 1e-4), Math.max(sz, 1e-4));
  g.applyMatrix4(m);
  return g;
}

/** Extrude a plan polygon (inches) from z0 to z1 (inches). */
export function extrudePoly(poly: Poly, z0: number, z1: number, holes: Poly[] = []): THREE.BufferGeometry {
  const shape = new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x * K, y * K)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x * K, y * K))));
  const depth = Math.max((z1 - z0) * K, 1e-4);
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1, curveSegments: 1 });
  g.rotateX(-Math.PI / 2); // (x, y, z) → (x, z, −y)
  g.translate(0, z0 * K, 0);
  return g;
}

/** Flat polygon at height z (inches), facing up. */
export function flatPoly(poly: Poly, z: number, holes: Poly[] = []): THREE.BufferGeometry {
  const shape = new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x * K, y * K)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x * K, y * K))));
  const g = new THREE.ShapeGeometry(shape, 1);
  g.rotateX(-Math.PI / 2);
  g.translate(0, z * K, 0);
  return g;
}

export function aabbFromBox(sx: number, sy: number, sz: number, m: THREE.Matrix4): AABB {
  const b = new THREE.Box3(new THREE.Vector3(-sx / 2, -sy / 2, -sz / 2), new THREE.Vector3(sx / 2, sy / 2, sz / 2));
  b.applyMatrix4(m);
  return { min: b.min.toArray() as AABB['min'], max: b.max.toArray() as AABB['max'] };
}

export function isAxisAligned(theta: number) {
  const r = ((theta % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
  return r < 1e-3 || Math.PI / 2 - r < 1e-3;
}

/** Wall-local frame: u along a→b, v = left normal, z up. Returns world matrix for a local point/rotation. */
export class WallFrame {
  readonly L: number;
  readonly theta: number;
  readonly base: THREE.Matrix4;
  constructor(readonly wall: Wall, readonly elev: number) {
    const dx = wall.b[0] - wall.a[0];
    const dy = wall.b[1] - wall.a[1];
    this.L = Math.hypot(dx, dy);
    this.theta = Math.atan2(dy, dx);
    this.base = new THREE.Matrix4()
      .makeRotationY(this.theta)
      .setPosition(w3(wall.a[0], wall.a[1], elev));
  }
  /** Matrix for an object whose centre is at local (u, v, z) inches, rotated `ang` about vertical (local). */
  at(u: number, v: number, z: number, ang = 0) {
    const local = new THREE.Matrix4().makeRotationY(ang).setPosition(u * K, z * K, -v * K);
    return this.base.clone().multiply(local);
  }
  dir(): Pt { return [Math.cos(this.theta), Math.sin(this.theta)]; }
}

export function distPointSeg(p: Pt, a: Pt, b: Pt) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

