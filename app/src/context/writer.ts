// Tiny direct-to-buffer mesh writer for the neighbourhood (pure three.js — also runs under node).
// Everything is written NON-indexed with position / normal / uv / color so that a whole ring of buildings becomes one
// draw call per material. Plan coordinates are metres with +x = plan East, +y = plan North; the writer converts to the
// viewer's world frame (X = x, Y = up, Z = −y) and adds the ground offset.
import * as THREE from 'three';

export type RGB = readonly [number, number, number];

const _c = new THREE.Color();
/** sRGB hex → linear RGB triple (vertex colours are linear). */
export function rgb(hex: string, mul = 1): RGB {
  _c.set(hex);
  return [_c.r * mul, _c.g * mul, _c.b * mul];
}
export const mulRGB = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
export const mixRGB = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function mulberry32(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export type Rnd = () => number;

/** Local frame of a facade: origin (ox, oy) in plan, unit tangent t (along the wall) and outward unit normal n. */
export interface Frame { ox: number; oy: number; tx: number; ty: number; nx: number; ny: number; L: number }
export function frameOf(ax: number, ay: number, bx: number, by: number): Frame {
  const L = Math.hypot(bx - ax, by - ay) || 1e-6;
  const tx = (bx - ax) / L, ty = (by - ay) / L;
  return { ox: ax, oy: ay, tx, ty, nx: ty, ny: -tx, L }; // outward normal of a CCW ring = right-hand side of a→b
}

export class GeoWriter {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  /** added to every height */
  constructor(public baseY = 0) {}

  get triangles() { return this.pos.length / 9; }

  /** Raw triangle in WORLD coordinates with explicit normal. */
  private v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, c: RGB) {
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.uv.push(u, v); this.col.push(c[0], c[1], c[2]);
  }

  /**
   * Quad from four PLAN points (x, y, h), counter-clockwise seen from the outside. If `uv` = [u0, v0, u1, v1] is given the
   * corners map to (u0,v0) (u1,v0) (u1,v1) (u0,v1); otherwise world-space box UVs in metres are generated.
   */
  quad(
    x0: number, y0: number, h0: number, x1: number, y1: number, h1: number,
    x2: number, y2: number, h2: number, x3: number, y3: number, h3: number,
    c: RGB, uv?: readonly [number, number, number, number], c2?: RGB,
  ) {
    const B = this.baseY;
    // world
    const ax = x0, ay = h0 + B, az = -y0, bx = x1, by = h1 + B, bz = -y1, cx = x2, cy = h2 + B, cz = -y2, dx = x3, dy = h3 + B, dz = -y3;
    // normal = (b − a) × (d − a)
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = dx - ax, e2y = dy - ay, e2z = dz - az;
    let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    let u0: number, v0: number, u1: number, v1: number, u2: number, v2: number, u3: number, v3: number;
    if (uv) { u0 = uv[0]; v0 = uv[1]; u1 = uv[2]; v1 = uv[1]; u2 = uv[2]; v2 = uv[3]; u3 = uv[0]; v3 = uv[3]; }
    else {
      const anx = Math.abs(nx), any = Math.abs(ny), anz = Math.abs(nz);
      if (any >= anx && any >= anz) { u0 = ax; v0 = -az; u1 = bx; v1 = -bz; u2 = cx; v2 = -cz; u3 = dx; v3 = -dz; }
      else if (anx >= anz) { const s = nx >= 0 ? -1 : 1; u0 = az * s; v0 = ay; u1 = bz * s; v1 = by; u2 = cz * s; v2 = cy; u3 = dz * s; v3 = dy; }
      else { const s = nz >= 0 ? 1 : -1; u0 = ax * s; v0 = ay; u1 = bx * s; v1 = by; u2 = cx * s; v2 = cy; u3 = dx * s; v3 = dy; }
    }
    const ct = c2 ?? c; // optional colour for the two "upper" corners (vertical gradients)
    this.v(ax, ay, az, nx, ny, nz, u0, v0, c); this.v(bx, by, bz, nx, ny, nz, u1, v1, c); this.v(cx, cy, cz, nx, ny, nz, u2, v2, ct);
    this.v(ax, ay, az, nx, ny, nz, u0, v0, c); this.v(cx, cy, cz, nx, ny, nz, u2, v2, ct); this.v(dx, dy, dz, nx, ny, nz, u3, v3, ct);
  }

  /** Triangle from plan points with a forced normal (plan nx, ny, up nh) — used for smooth-shaded shapes. */
  triN(
    x0: number, y0: number, h0: number, n0: readonly [number, number, number],
    x1: number, y1: number, h1: number, n1: readonly [number, number, number],
    x2: number, y2: number, h2: number, n2: readonly [number, number, number],
    c: RGB, uvs?: readonly [number, number, number, number, number, number], c1: RGB = c, c2: RGB = c,
  ) {
    const B = this.baseY;
    this.v(x0, h0 + B, -y0, n0[0], n0[2], -n0[1], uvs ? uvs[0] : x0, uvs ? uvs[1] : y0, c);
    this.v(x1, h1 + B, -y1, n1[0], n1[2], -n1[1], uvs ? uvs[2] : x1, uvs ? uvs[3] : y1, c1);
    this.v(x2, h2 + B, -y2, n2[0], n2[2], -n2[1], uvs ? uvs[4] : x2, uvs ? uvs[5] : y2, c2);
  }

  /** Vertical wall quad along plan segment a→b (visible from the right-hand side of a→b), heights h0…h1. */
  wall(ax: number, ay: number, bx: number, by: number, h0: number, h1: number, c: RGB, uv?: readonly [number, number, number, number], cTop?: RGB) {
    this.quad(ax, ay, h0, bx, by, h0, bx, by, h1, ax, ay, h1, c, uv, cTop);
  }

  /** Vertical quad in a facade frame: u0…u1 along the wall at outward offset w, heights h0…h1, facing outward. */
  fquad(F: Frame, u0: number, u1: number, w: number, h0: number, h1: number, c: RGB, uv?: readonly [number, number, number, number], cTop?: RGB) {
    const ax = F.ox + F.tx * u0 + F.nx * w, ay = F.oy + F.ty * u0 + F.ny * w, bx = F.ox + F.tx * u1 + F.nx * w, by = F.oy + F.ty * u1 + F.ny * w;
    this.quad(ax, ay, h0, bx, by, h0, bx, by, h1, ax, ay, h1, c, uv, cTop);
  }

  /**
   * Box in a facade frame: u0…u1 along, w0…w1 outward, h0…h1 up. `faces` bitmask: 1 front(+n) 2 back(−n) 4 left(u0) 8 right(u1)
   * 16 top 32 bottom (default: all but back).
   */
  fbox(F: Frame, u0: number, u1: number, w0: number, w1: number, h0: number, h1: number, c: RGB, faces = 61, cTop?: RGB) {
    const P = (u: number, w: number): [number, number] => [F.ox + F.tx * u + F.nx * w, F.oy + F.ty * u + F.ny * w];
    const a = P(u0, w0), b = P(u1, w0), d = P(u0, w1), e = P(u1, w1); // a,b at inner; d,e at outer
    if (faces & 1) this.quad(d[0], d[1], h0, e[0], e[1], h0, e[0], e[1], h1, d[0], d[1], h1, c, undefined, cTop);
    if (faces & 2) this.quad(b[0], b[1], h0, a[0], a[1], h0, a[0], a[1], h1, b[0], b[1], h1, c, undefined, cTop);
    if (faces & 4) this.quad(a[0], a[1], h0, d[0], d[1], h0, d[0], d[1], h1, a[0], a[1], h1, c, undefined, cTop);
    if (faces & 8) this.quad(e[0], e[1], h0, b[0], b[1], h0, b[0], b[1], h1, e[0], e[1], h1, c, undefined, cTop);
    if (faces & 16) this.quad(d[0], d[1], h1, e[0], e[1], h1, b[0], b[1], h1, a[0], a[1], h1, cTop ?? c);
    if (faces & 32) this.quad(a[0], a[1], h0, b[0], b[1], h0, e[0], e[1], h0, d[0], d[1], h0, c);
  }

  /** Oriented box: centre (cx, cy) in plan, base height h0, size (sx along `ang`, sy across, sh up), ang in radians (plan CCW). */
  box(cx: number, cy: number, h0: number, sx: number, sy: number, sh: number, ang: number, c: RGB, faces = 31, cTop?: RGB) {
    const tx = Math.cos(ang), ty = Math.sin(ang);
    const F: Frame = { ox: cx - (tx * sx) / 2 - (ty * sy) / 2, oy: cy - (ty * sx) / 2 + (tx * sy) / 2, tx, ty, nx: ty, ny: -tx, L: sx };
    // frame origin at the (−x, +y) corner; outward n = right-hand side → box spans w ∈ [0, sy]
    this.fbox(F, 0, sx, 0, sy, h0, h0 + sh, c, faces | 2, cTop);
  }

  /** Upright prism over a CCW plan polygon: side walls h0…h1 and (optionally) a triangulated cap at h1. */
  prism(p: readonly (readonly [number, number])[], h0: number, h1: number, c: RGB, cap: RGB | null = c, cTop?: RGB) {
    const n = p.length;
    for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; this.wall(a[0], a[1], b[0], b[1], h0, h1, c, undefined, cTop); }
    if (cap) this.cap(p, h1, cap);
  }

  /** Horizontal polygon (CCW in plan) at height h, facing up. */
  cap(p: readonly (readonly [number, number])[], h: number, c: RGB) {
    const n = p.length;
    if (n === 4) { this.quad(p[0][0], p[0][1], h, p[1][0], p[1][1], h, p[2][0], p[2][1], h, p[3][0], p[3][1], h, c); return; }
    const tris = THREE.ShapeUtils.triangulateShape(p.map((q) => new THREE.Vector2(q[0], q[1])), []);
    const up: [number, number, number] = [0, 0, 1];
    for (const t of tris) {
      const a = p[t[0]], b = p[t[1]], d = p[t[2]];
      this.triN(a[0], a[1], h, up, b[0], b[1], h, up, d[0], d[1], h, up, c);
    }
  }

  /** Vertical n-gon cylinder / tapered trunk with smooth normals; optional top cap. */
  cyl(cx: number, cy: number, h0: number, h1: number, r0: number, r1: number, seg: number, c: RGB, capTop: RGB | null = null, cTop: RGB = c) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const n0: [number, number, number] = [c0, s0, 0], n1: [number, number, number] = [c1, s1, 0];
      const u0 = (i / seg) * 2, u1 = ((i + 1) / seg) * 2;
      this.triN(cx + c0 * r0, cy + s0 * r0, h0, n0, cx + c1 * r0, cy + s1 * r0, h0, n1, cx + c1 * r1, cy + s1 * r1, h1, n1, c, [u0, h0, u1, h0, u1, h1], c, cTop);
      this.triN(cx + c0 * r0, cy + s0 * r0, h0, n0, cx + c1 * r1, cy + s1 * r1, h1, n1, cx + c0 * r1, cy + s0 * r1, h1, n0, c, [u0, h0, u1, h1, u0, h1], cTop, cTop);
      if (capTop) { const up: [number, number, number] = [0, 0, 1]; this.triN(cx, cy, h1, up, cx + c0 * r1, cy + s0 * r1, h1, up, cx + c1 * r1, cy + s1 * r1, h1, up, capTop); }
    }
  }

  build(): THREE.BufferGeometry | null {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 3));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    this.pos = []; this.nor = []; this.uv = []; this.col = [];
    return g;
  }
}

/** Inset (shrink) a CCW polygon by d using mitred corners (clamped). */
export function insetPoly(p: readonly (readonly [number, number])[], d: number): [number, number][] {
  const n = p.length, out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n];
    let e1x = b[0] - a[0], e1y = b[1] - a[1], e2x = c[0] - b[0], e2y = c[1] - b[1];
    const l1 = Math.hypot(e1x, e1y) || 1, l2 = Math.hypot(e2x, e2y) || 1; e1x /= l1; e1y /= l1; e2x /= l2; e2y /= l2;
    // inward normals of a CCW ring = left-hand side
    const n1x = -e1y, n1y = e1x, n2x = -e2y, n2y = e2x;
    let mx = n1x + n2x, my = n1y + n2y; const ml = Math.hypot(mx, my);
    if (ml < 1e-4) { out.push([b[0] + n1x * d, b[1] + n1y * d]); continue; }
    mx /= ml; my /= ml;
    const k = Math.min(2.2, 1 / Math.max(0.3, mx * n1x + my * n1y));
    out.push([b[0] + mx * d * k, b[1] + my * d * k]);
  }
  return out;
}

export function polyArea(p: readonly (readonly [number, number])[]) {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const q = p[i], r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; }
  return a / 2;
}
