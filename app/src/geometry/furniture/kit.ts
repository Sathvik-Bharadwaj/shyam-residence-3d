// Furniture kit core. PURE geometry (no DOM / loaders) so it also runs under node (scripts/walk-test.ts).
//
// Every builder works in the item's LOCAL frame, in METRES:
//   x → along the item's width (w), y → along its depth, +y = BACK of the item (wall side), z → up, origin = footprint centre on the floor.
// The kit converts local (x, y, z) to three.js (x, z, −y), applies the item's rotation / position and feeds the material buckets.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { K } from '../../units';

export type PartSink = (matKey: string, g: THREE.BufferGeometry) => void;
/** Receives simple solid proxies (boxes, world metres) for walk-mode collision. */
export type CollideSink = (g: THREE.BufferGeometry) => void;

/** Furniture item as written in interior.ts (superset of types.Furniture; sizes in INCHES, plan coords). */
export interface Item {
  type: string;
  x: number; y: number; w: number; d: number;
  rot?: number;
  /** height in inches (meaning depends on the type; ceiling items: ceiling height above the floor) */
  h?: number;
  /** base offset above the floor finish in inches (e.g. things standing on a roof slab) */
  z?: number;
  variant?: string;
  /** main finish: a material key or a short name understood by the builder */
  color?: string;
  /** secondary finish */
  color2?: string;
  seed?: number;
  /** free-form options per type (see each builder) */
  [k: string]: unknown;
}

export type V3 = [number, number, number];
export interface Orient { rx?: number; ry?: number; rz?: number }
export type Wood = 'teak' | 'walnut' | 'oak';

export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Rounded-rectangle outline in the XZ plane (half sizes a × b, corner radius r, k segments per corner). */
export function roundedRectOutline(a: number, b: number, r: number, k: number): [number, number][] {
  r = Math.max(Math.min(r, a, b), 1e-5);
  const out: [number, number][] = [];
  const cs: [number, number][] = [[a - r, b - r], [-(a - r), b - r], [-(a - r), -(b - r)], [a - r, -(b - r)]];
  for (let c = 0; c < 4; c++) {
    for (let i = 0; i <= k; i++) {
      const t = (c + i / k) * (Math.PI / 2);
      out.push([cs[c][0] + r * Math.cos(t), cs[c][1] + r * Math.sin(t)]);
    }
  }
  return out;
}

/** Loft closed rings (all with the same point count, each ring = list of [x, y, z]) into a smooth-shaded solid with pole caps. */
export function loftRings(rings: V3[][], bottom: V3 | null, top: V3 | null): THREE.BufferGeometry {
  const n = rings[0].length;
  const pos: number[] = [];
  for (const r of rings) for (const p of r) pos.push(p[0], p[1], p[2]);
  const idx: number[] = [];
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < n; j++) {
      const a = i * n + j, b = i * n + ((j + 1) % n), c = (i + 1) * n + ((j + 1) % n), d = (i + 1) * n + j;
      idx.push(a, d, b, b, d, c);
    }
  }
  if (bottom) {
    const p0 = pos.length / 3; pos.push(...bottom);
    for (let j = 0; j < n; j++) idx.push(p0, j, (j + 1) % n);
  }
  if (top) {
    const p1 = pos.length / 3; pos.push(...top);
    const o = (rings.length - 1) * n;
    for (let j = 0; j < n; j++) idx.push(p1, o + ((j + 1) % n), o + j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export interface CushionOpts { rc?: number; re?: number; crown?: number; crownB?: number; k?: number; m?: number }
/** Soft cushion: rounded-rectangle plan (sx × sy), thickness sz (along Y, centred), rolled edge radius re, crowned top. */
export function cushionGeo(sx: number, sy: number, sz: number, o: CushionOpts = {}): THREE.BufferGeometry {
  const a = sx / 2, b = sy / 2, h = sz / 2;
  const re = Math.min(o.re ?? h, h, a * 0.95, b * 0.95);
  const rc = Math.min(o.rc ?? Math.max(re * 1.3, 0.03), a, b);
  const k = o.k ?? 3, m = o.m ?? 3;
  const crown = o.crown ?? 0, crownB = o.crownB ?? 0;
  const lim = Math.min(a, b);
  const rings: V3[][] = [];
  const ring = (d: number, y: number) => rings.push(roundedRectOutline(a - d, b - d, Math.max(rc - d, 0.002), k).map(([x, z]) => [x, y, z] as V3));
  if (crownB > 0) ring(re + 0.6 * (lim - re) * 0.98, -h - crownB * 0.84);
  for (let i = 0; i <= m; i++) { const f = -Math.PI / 2 + (i / m) * (Math.PI / 2); ring(re * (1 - Math.cos(f)), -(h - re) + re * Math.sin(f)); }
  const straight = h - re > 1e-4;
  for (let i = straight ? 0 : 1; i <= m; i++) { const f = (i / m) * (Math.PI / 2); ring(re * (1 - Math.cos(f)), h - re + re * Math.sin(f)); }
  if (crown > 0) for (const t of [0.35, 0.7]) ring(re + t * (lim - re) * 0.98, h + crown * (1 - (1 - t) * (1 - t)));
  return loftRings(rings, [0, -h - crownB, 0], [0, h + crown, 0]);
}

/** Tapered blade / leaf strip. pts = spine points (local three coords), widths per point, `fold` lifts the edges (V section). */
export function bladeGeo(spine: THREE.Vector3[], widths: number[], side: THREE.Vector3, fold = 0): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const up = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const s = new THREE.Vector3();
  for (let i = 0; i < spine.length; i++) {
    const p = spine[i];
    tan.subVectors(spine[Math.min(i + 1, spine.length - 1)], spine[Math.max(i - 1, 0)]).normalize();
    s.copy(side).addScaledVector(tan, -side.dot(tan)).normalize();
    up.crossVectors(s, tan).normalize();
    const w = widths[i] / 2;
    pos.push(p.x - s.x * w + up.x * fold * w, p.y - s.y * w + up.y * fold * w, p.z - s.z * w + up.z * fold * w);
    pos.push(p.x, p.y, p.z);
    pos.push(p.x + s.x * w + up.x * fold * w, p.y + s.y * w + up.y * fold * w, p.z + s.z * w + up.z * fold * w);
  }
  for (let i = 0; i < spine.length - 1; i++) {
    const a = i * 3, b = a + 3;
    idx.push(a, a + 1, b + 1, a, b + 1, b, a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _Y = new THREE.Vector3(0, 1, 0);

export class Kit {
  /** footprint width / depth in metres */
  readonly W: number;
  readonly D: number;
  readonly rng: () => number;
  private readonly base: THREE.Matrix4;
  private readonly quarter: number;

  constructor(readonly item: Item, private readonly elevIn: number, private readonly sink: PartSink, private readonly col?: CollideSink) {
    const rot = ((item.rot ?? 0) * Math.PI) / 180;
    this.base = new THREE.Matrix4().makeRotationY(rot).setPosition(item.x * K, (elevIn + (item.z ?? 0)) * K, -item.y * K);
    this.W = item.w * K;
    this.D = item.d * K;
    this.quarter = ((Math.round((item.rot ?? 0) / 90) % 4) + 4) % 4;
    this.rng = mulberry((item.seed ?? 0) * 7919 + Math.round(item.x * 13 + item.y * 31 + item.w * 7 + item.d * 3) + item.type.length * 101);
  }

  /** kit for another item (plan inches) feeding the same buckets — lets one builder emit a companion piece */
  sub(item: Item) { return new Kit(item, this.elevIn, this.sink, this.col); }

  // ---------------------------------------------------------------- material helpers
  /** wood with VERTICAL grain on upright faces (doors, legs, side panels) */
  woodV(t: Wood) { return `furn:${t}:v`; }
  /** wood with HORIZONTAL grain on upright faces (drawer fronts, rails) */
  woodH(t: Wood) { return `furn:${t}`; }
  /** wood for horizontal surfaces, grain running along the item's local x ('x') or y ('y') axis */
  woodTop(t: Wood, along: 'x' | 'y' = 'x') {
    const worldX = (this.quarter % 2 === 0) === (along === 'x');
    return worldX ? `furn:${t}` : `furn:${t}:v`;
  }
  rand(a: number, b: number) { return a + (b - a) * this.rng(); }
  pick<T>(arr: T[]): T { return arr[Math.floor(this.rng() * arr.length) % arr.length]; }

  // ---------------------------------------------------------------- placement
  /** g is in the kit's canonical three frame (X = local x, Y = local z (up), Z = −local y), centred where the caller wants the pivot. */
  add(mat: string, g: THREE.BufferGeometry) {
    g.applyMatrix4(this.base);
    this.sink(mat, g);
  }
  /** local-frame matrix: translate to (x, y, z), yaw rz about vertical, tilt rx about local x (top leans to the BACK), roll ry about local y. */
  mat(x: number, y: number, z: number, o?: Orient): THREE.Matrix4 {
    if (o && (o.rx || o.ry || o.rz)) {
      _e.set(-(o.rx ?? 0), o.rz ?? 0, -(o.ry ?? 0), 'YXZ');
      _q.setFromEuler(_e);
    } else _q.identity();
    return _m.compose(new THREE.Vector3(x, z, -y), _q, new THREE.Vector3(1, 1, 1));
  }
  place(mat: string, g: THREE.BufferGeometry, x: number, y: number, z: number, o?: Orient) {
    g.applyMatrix4(this.mat(x, y, z, o));
    this.add(mat, g);
  }

  // ---------------------------------------------------------------- primitives (sizes: sx along x, sy along y, sz up)
  box(mat: string, x: number, y: number, z0: number, sx: number, sy: number, sz: number, o?: Orient) {
    this.place(mat, new THREE.BoxGeometry(Math.max(sx, 1e-4), Math.max(sz, 1e-4), Math.max(sy, 1e-4)), x, y, z0 + sz / 2, o);
  }
  /** box with rounded edges (r) — seg 1 = soft chamfer (108 tris), 2–3 = properly round */
  rbox(mat: string, x: number, y: number, z0: number, sx: number, sy: number, sz: number, r = 0.006, seg = 1, o?: Orient) {
    const rr = Math.min(r, sx / 2 - 1e-4, sy / 2 - 1e-4, sz / 2 - 1e-4);
    if (rr < 0.0015) return this.box(mat, x, y, z0, sx, sy, sz, o);
    this.place(mat, new RoundedBoxGeometry(sx, sz, sy, seg, rr), x, y, z0 + sz / 2, o);
  }
  /** vertical cylinder / cone frustum standing on z0 */
  cyl(mat: string, x: number, y: number, z0: number, r: number, h: number, seg = 16, rTop?: number, o?: Orient) {
    this.place(mat, new THREE.CylinderGeometry(rTop ?? r, r, h, seg), x, y, z0 + h / 2, o);
  }
  /** cylinder between two local points */
  rod(mat: string, a: V3, b: V3, r: number, seg = 8, r2?: number) {
    const A = new THREE.Vector3(a[0], a[2], -a[1]), B = new THREE.Vector3(b[0], b[2], -b[1]);
    const d = new THREE.Vector3().subVectors(B, A);
    const len = d.length();
    if (len < 1e-5) return;
    const g = new THREE.CylinderGeometry(r2 ?? r, r, len, seg);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_Y, d.normalize()));
    g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
    this.add(mat, g);
  }
  /** smooth tube through local points */
  tube(mat: string, pts: V3[], r: number, radial = 6, tubular?: number, closed = false) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[2], -p[1])), closed, 'catmullrom', 0.5);
    this.add(mat, new THREE.TubeGeometry(curve, tubular ?? Math.max(4, pts.length * 4), r, radial, closed));
  }
  /** surface of revolution about the vertical through (x, y); profile = [radius, height above z0][] from bottom to top */
  lathe(mat: string, x: number, y: number, z0: number, profile: [number, number][], seg = 20, o?: Orient) {
    const g = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(Math.max(r, 1e-5), h)), seg);
    this.place(mat, g, x, y, z0, o);
  }
  sphere(mat: string, x: number, y: number, z: number, r: number, scale: V3 = [1, 1, 1], seg = 14, o?: Orient) {
    const g = new THREE.SphereGeometry(r, seg, Math.max(6, Math.round(seg * 0.7)));
    g.scale(scale[0], scale[2], scale[1]);
    this.place(mat, g, x, y, z, o);
  }
  /** soft cushion lying flat: plan sx × sy, thickness sz, bottom at z0 (before orientation; pivot = cushion centre) */
  cushion(mat: string, x: number, y: number, z0: number, sx: number, sy: number, sz: number, c: CushionOpts = {}, o?: Orient) {
    this.place(mat, cushionGeo(sx, sy, sz, c), x, y, z0 + sz / 2, o);
  }
  /** flat plate from a 2D outline in local (x, y) extruded up by t */
  plate(mat: string, outline: [number, number][], z0: number, t: number) {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 1 });
    g.rotateX(-Math.PI / 2);
    g.translate(0, z0, 0);
    this.add(mat, g);
  }

  // ---------------------------------------------------------------- collision
  /** solid proxy box (local frame) the walker cannot pass through */
  solid(x: number, y: number, z0: number, sx: number, sy: number, sz: number) {
    if (!this.col || sx <= 0.02 || sy <= 0.02 || sz <= 0.02) return;
    const g = new THREE.BoxGeometry(sx, sz, sy).toNonIndexed();
    g.applyMatrix4(this.mat(x, y, z0 + sz / 2));
    g.applyMatrix4(this.base);
    this.col(g);
  }
  /** proxy for the whole footprint shrunk by `inset` on every side, height h */
  solidFoot(h: number, inset = 0.05, z0 = 0) {
    this.solid(0, 0, z0, this.W - 2 * inset, this.D - 2 * inset, h);
  }
}

export const IN = K;
export const num = (v: unknown, d: number): number => (typeof v === 'number' && isFinite(v) ? v : d);
export const str = (v: unknown, d: string): string => (typeof v === 'string' && v ? v : d);
export const flag = (v: unknown, d = false): boolean => (typeof v === 'boolean' ? v : d);

/** short colour names → material keys */
const ALIASES: Record<string, string> = {
  ivory: 'furn:boucleIvory', boucle: 'furn:boucleIvory', beige: 'furn:linenBeige', grey: 'furn:linenGrey', gray: 'furn:linenGrey',
  charcoal: 'furn:fabricCharcoal', sage: 'furn:fabricSage', rust: 'furn:fabricRust', mustard: 'furn:fabricMustard', teal: 'furn:fabricTeal',
  navy: 'furn:fabricNavy', white: 'furn:linenWhite', tan: 'furn:leatherTan', black: 'furn:leatherBlack', blush: 'furn:fabricBlush',
};
export const fab = (v: unknown, d: string): string => {
  const s = str(v, d);
  return s.startsWith('furn:') ? s : ALIASES[s] ?? d;
};
export const wood = (v: unknown, d: Wood): Wood => (v === 'teak' || v === 'walnut' || v === 'oak' ? v : d);
