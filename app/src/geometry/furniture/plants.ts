// Plants: pots, real leaf shapes (blades with a mid-rib fold, built from merged strips), planter boxes, small trees.
// All foliage of one plant is accumulated into ONE geometry per leaf material (see Batch) to keep the build fast.
import * as THREE from 'three';
import { Kit, num, str } from './kit';

type V = THREE.Vector3;
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = v3(0, 1, 0);

/** Accumulates leaf blades (kit canonical frame: Y up) into one indexed geometry. */
class Batch {
  pos: number[] = [];
  idx: number[] = [];
  private s = v3(); private t = v3(); private u = v3();
  /** strip along `spine` with the given full widths; `fold` lifts both edges (V section), `side` = approximate blade-plane direction */
  blade(spine: V[], widths: number[], side: V, fold = 0.2) {
    const base = this.pos.length / 3;
    const n = spine.length;
    for (let i = 0; i < n; i++) {
      const p = spine[i];
      this.t.subVectors(spine[Math.min(i + 1, n - 1)], spine[Math.max(i - 1, 0)]).normalize();
      this.s.copy(side).addScaledVector(this.t, -side.dot(this.t));
      if (this.s.lengthSq() < 1e-8) this.s.set(1, 0, 0);
      this.s.normalize();
      this.u.crossVectors(this.s, this.t).normalize();
      const w = widths[i] / 2, f = fold * w;
      this.pos.push(p.x - this.s.x * w + this.u.x * f, p.y - this.s.y * w + this.u.y * f, p.z - this.s.z * w + this.u.z * f);
      this.pos.push(p.x, p.y, p.z);
      this.pos.push(p.x + this.s.x * w + this.u.x * f, p.y + this.s.y * w + this.u.y * f, p.z + this.s.z * w + this.u.z * f);
    }
    for (let i = 0; i < n - 1; i++) {
      const a = base + i * 3, b = a + 3;
      this.idx.push(a, a + 1, b + 1, a, b + 1, b, a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
    }
  }
  /** flat fan (centre + outline) — for broad leaves */
  fan(centre: V, outline: V[]) {
    const base = this.pos.length / 3;
    this.pos.push(centre.x, centre.y, centre.z);
    for (const p of outline) this.pos.push(p.x, p.y, p.z);
    for (let i = 0; i < outline.length - 1; i++) this.idx.push(base, base + 1 + i, base + 2 + i);
  }
  /** quad strip between two polylines of equal length */
  strip(a: V[], b: V[]) {
    const base = this.pos.length / 3, n = a.length;
    for (let i = 0; i < n; i++) { this.pos.push(a[i].x, a[i].y, a[i].z, b[i].x, b[i].y, b[i].z); }
    for (let i = 0; i < n - 1; i++) { const q = base + i * 2; this.idx.push(q, q + 1, q + 3, q, q + 3, q + 2); }
  }
  get empty() { return this.idx.length === 0; }
  geo(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

/** Per-plant accumulator: leaf batches by material + stems, flushed through the kit at a local position. */
class Foliage {
  private batches = new Map<string, Batch>();
  /** local position of the plant base (for parts that are placed immediately: stems, inner mass) */
  ox = 0; oy = 0; oz = 0;
  constructor(readonly k: Kit) {}
  b(mat: string) { let x = this.batches.get(mat); if (!x) { x = new Batch(); this.batches.set(mat, x); } return x; }
  flush(x: number, y: number, z: number) {
    for (const [m, b] of this.batches) if (!b.empty) this.k.place(m, b.geo(), x, y, z);
    this.batches.clear();
  }
}

const LEAVES = ['furn:leaf', 'furn:leafDark', 'furn:leafLight'];
const LEAF_W = [0.14, 0.82, 1, 0.66, 0.03];
/** one ovate leaf (8 triangles): base p, axis d, with a mid-rib fold and a gentle droop towards the tip */
function leaf5(b: Batch, p: V, d: V, side: V, len: number, wid: number, droop = 0.2, fold = 0.25) {
  const sp: V[] = [], w: number[] = [];
  for (let q = 0; q < 5; q++) { const u = q / 4; sp.push(v3().copy(p).addScaledVector(d, len * u).addScaledVector(UP, -len * droop * u * u)); w.push(wid * LEAF_W[q]); }
  b.blade(sp, w, side, fold);
}

// ---------------------------------------------------------------- pots
export type PotStyle = 'terracotta' | 'white' | 'charcoal' | 'concrete' | 'brass' | 'ceramicBlue';
const POT_MAT: Record<string, string> = { terracotta: 'furn:terracotta', white: 'furn:potWhite', charcoal: 'furn:potCharcoal', concrete: 'furn:concrete', brass: 'furn:brass', ceramicBlue: 'furn:potBlue' };

/** Pot standing at (x, y, z0). Returns soil level height (absolute z). */
export function pot(k: Kit, x: number, y: number, z0: number, r: number, h: number, style: string = 'terracotta', shape: 'taper' | 'cyl' | 'bowl' | 'tall' = 'taper'): number {
  const m = POT_MAT[style] ?? 'furn:terracotta';
  const rb = shape === 'cyl' ? r * 0.96 : shape === 'bowl' ? r * 0.55 : shape === 'tall' ? r * 0.7 : r * 0.68;
  const t = Math.max(0.008, r * 0.07);
  const prof: [number, number][] = shape === 'bowl'
    ? [[0.001, 0], [rb, 0], [r * 0.88, h * 0.35], [r, h * 0.8], [r, h], [r - t, h], [r - t, h - 0.03], [0.001, h - 0.03]]
    : [[0.001, 0], [rb, 0], [rb + 0.004, 0.006], [r * 0.97, h - 0.035], [r, h - 0.03], [r, h], [r - t, h], [r - t * 1.1, h - 0.035], [0.001, h - 0.035]];
  k.lathe(m, x, y, z0, prof, 22);
  k.cyl('furn:soil', x, y, z0 + h - 0.05, r - t * 1.05, 0.02, 14);
  return z0 + h - 0.03;
}

// ---------------------------------------------------------------- species (origin = soil level)
/** Sansevieria: upright sword leaves. */
function snake(f: Foliage, H: number, R: number) {
  const k = f.k, n = Math.round(k.rand(8, 13));
  for (let i = 0; i < n; i++) {
    const a = k.rand(0, Math.PI * 2), r0 = k.rand(0, R * 0.35), h = H * k.rand(0.55, 1), lean = k.rand(0.02, 0.2), tw = k.rand(-0.5, 0.5);
    const dir = v3(Math.cos(a), 0, Math.sin(a));
    const side0 = v3(-Math.sin(a + tw), 0, Math.cos(a + tw));
    const spine: V[] = [], w: number[] = [];
    const wmax = k.rand(0.045, 0.07);
    for (let j = 0; j <= 5; j++) {
      const t = j / 5;
      spine.push(v3(dir.x * (r0 + lean * h * t * t), h * t, dir.z * (r0 + lean * h * t * t)));
      w.push(wmax * (t < 0.15 ? 0.55 + 3 * t : t < 0.7 ? 1 : Math.max(0.02, (1 - t) / 0.3)));
    }
    f.b(i % 3 === 0 ? 'furn:leaf' : 'furn:leafDark').blade(spine, w, side0, 0.3);
  }
}

/** Palm-type frond plant (areca / bamboo palm / fern depending on parameters). */
function palm(f: Foliage, H: number, R: number, o: { fronds?: number; droop?: number; leaflet?: number; stem?: boolean; mats?: string[] } = {}) {
  const k = f.k, n = o.fronds ?? Math.round(k.rand(9, 13));
  const mats = o.mats ?? ['furn:leaf', 'furn:leafLight'];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + k.rand(-0.3, 0.3);
    const reach = R * k.rand(0.55, 1), hh = H * k.rand(0.6, 1), droop = (o.droop ?? 0.3) * k.rand(0.7, 1.3);
    const dir = v3(Math.cos(a), 0, Math.sin(a));
    const side = v3(-dir.z, 0, dir.x);
    const P = (t: number) => v3(dir.x * reach * Math.pow(t, 1.7), hh * (t - droop * Math.pow(t, 3)), dir.z * reach * Math.pow(t, 1.7));
    // rachis
    const rs: V[] = [], rw: number[] = [];
    for (let j = 0; j <= 7; j++) { rs.push(P(j / 7)); rw.push(0.011 * (1 - (0.8 * j) / 7)); }
    f.b('furn:stemGreen').blade(rs, rw, side, 0.9);
    const m = f.b(mats[i % mats.length]);
    const pairs = Math.round(11 + reach * 6);
    const L = (o.leaflet ?? 0.3) * Math.max(reach, hh * 0.5);
    for (let j = 0; j < pairs; j++) {
      const t = 0.3 + (0.7 * (j + 0.5)) / pairs;
      const p = P(t), tan = P(Math.min(1, t + 0.02)).sub(P(t - 0.02)).normalize();
      const len = L * (0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, (t - 0.3) / 0.7 + 0.12))) * k.rand(0.85, 1.1);
      for (const s of [-1, 1]) {
        const d = v3().copy(side).multiplyScalar(s * 0.8).addScaledVector(tan, 0.55).addScaledVector(UP, 0.12).normalize();
        const mid = v3().copy(p).addScaledVector(d, len * 0.5);
        const tip = v3().copy(p).addScaledVector(d, len).addScaledVector(UP, -len * 0.28);
        m.blade([p, mid, tip], [0.006, 0.024, 0.002], tan, 0.35);
      }
    }
  }
}

/** Ficus elastica / fiddle-leaf: stems with big oval leaves. */
function rubber(f: Foliage, H: number, R: number, o: { stems?: number; leaf?: number; mat?: string } = {}) {
  const k = f.k, stems = o.stems ?? (R > 0.3 ? 3 : 2);
  for (let s = 0; s < stems; s++) {
    const a0 = k.rand(0, 6.28), lean = k.rand(0.03, 0.12) * (stems > 1 ? 1 : 0.4), hh = H * k.rand(0.7, 1);
    const base = v3(Math.cos(a0) * 0.03 * s, 0, Math.sin(a0) * 0.03 * s);
    const P = (t: number) => v3(base.x + Math.cos(a0) * lean * hh * t * t, hh * t, base.z + Math.sin(a0) * lean * hh * t * t);
    const pts: [number, number, number][] = [];
    for (let j = 0; j <= 5; j++) { const p = P(j / 5); pts.push([p.x, -p.z, p.y]); }
    stemTube(f.k, pts, 0.009, 'furn:bark', [f.ox, f.oy, f.oz]);
    const nl = Math.round(hh / 0.075);
    let ang = k.rand(0, 6.28);
    for (let j = 0; j < nl; j++) {
      const t = 0.22 + (0.78 * j) / nl;
      ang += 2.4 + k.rand(-0.3, 0.3);
      const p = P(t);
      const len = (o.leaf ?? 0.24) * k.rand(0.75, 1.1) * (0.7 + 0.3 * Math.sin(Math.PI * t)), wid = len * 0.52;
      const out = v3(Math.cos(ang), 0, Math.sin(ang));
      const el = k.rand(0.35, 0.9); // elevation of the leaf axis
      const d = v3(out.x * Math.cos(el), Math.sin(el), out.z * Math.cos(el));
      const side = v3(-out.z, 0, out.x);
      const spine: V[] = [], w: number[] = [];
      for (let q = 0; q <= 4; q++) {
        const u = q / 4;
        spine.push(v3().copy(p).addScaledVector(d, 0.04 + len * u).addScaledVector(UP, -len * 0.35 * u * u));
        w.push(wid * [0.12, 0.85, 1, 0.72, 0.03][q]);
      }
      f.b(o.mat ?? (j % 4 === 0 ? 'furn:leaf' : 'furn:leafGloss')).blade(spine, w, side, 0.16);
      f.b('furn:stemGreen').blade([p, v3().copy(p).addScaledVector(d, 0.05)], [0.006, 0.005], side, 0.8);
    }
  }
}

/** Monstera deliciosa: arching petioles with big split heart leaves. */
function monstera(f: Foliage, H: number, R: number) {
  const k = f.k, n = Math.round(k.rand(7, 10));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + k.rand(-0.35, 0.35), reach = R * k.rand(0.45, 1), hh = H * k.rand(0.45, 1);
    const dir = v3(Math.cos(a), 0, Math.sin(a)), side = v3(-dir.z, 0, dir.x);
    const P = (t: number) => v3(dir.x * reach * t * t, hh * (t * 1.15 - 0.15 * t * t), dir.z * reach * t * t);
    const ps: V[] = [], pw: number[] = [];
    for (let j = 0; j <= 5; j++) { ps.push(P(j / 5)); pw.push(0.012 - 0.004 * (j / 5)); }
    f.b('furn:stemGreen').blade(ps, pw, side, 0.9);
    // leaf blade: two halves folded along the mid-rib, heart-shaped base, deep splits between the lateral veins, drooping tip
    const L = k.rand(0.24, 0.36) * (0.6 + R), tilt = k.rand(0.2, 0.7);
    const ax = v3(dir.x * Math.cos(tilt), -Math.sin(tilt), dir.z * Math.cos(tilt));
    const nrm = v3().crossVectors(side, ax).normalize();
    const c0 = P(1);
    const b = f.b(i % 3 === 0 ? 'furn:leaf' : 'furn:leafGloss');
    const M = 27, cuts = 4;
    for (const sgn of [-1, 1]) {
      const mid: V[] = [], edge: V[] = [];
      for (let j = 0; j <= M; j++) {
        const t = j / M;
        const shape = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 0.75);
        const ph = (t * (cuts + 0.5) + (sgn > 0 ? 0.25 : 0)) % 1;
        const notch = t > 0.16 && t < 0.9 ? Math.pow(Math.max(0, 1 - Math.abs(ph - 0.5) * 4.5), 1.4) : 0;
        const w = L * 0.5 * shape * (1 - 0.7 * notch);
        const m = v3().copy(c0).addScaledVector(ax, (t - 0.14) * L).addScaledVector(nrm, -L * 0.2 * t * t);
        mid.push(m);
        edge.push(v3().copy(m).addScaledVector(side, sgn * w).addScaledVector(nrm, 0.2 * w).addScaledVector(ax, -0.3 * w * (1 - t)));
      }
      b.strip(mid, edge);
    }
  }
}

/** Dense leafy shrub (dome of small leaves over a dark inner mass). */
function bush(f: Foliage, H: number, R: number, o: { n?: number; leaf?: number; mats?: string[]; flowers?: string; ratio?: number } = {}) {
  const k = f.k, n = o.n ?? Math.round(110 + 380 * R * H);
  const mats = o.mats ?? LEAVES;
  // a few woody stems fanning out from the base carry the foliage (no solid inner mass: the dome is filled with leaves instead)
  const stems = f.b('furn:bark');
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.283 + k.rand(-0.4, 0.4), rr = R * k.rand(0.35, 0.7), hh = H * k.rand(0.55, 0.85);
    const dir = v3(Math.cos(a), 0, Math.sin(a));
    stems.blade([v3(dir.x * 0.015, 0, dir.z * 0.015), v3(dir.x * rr * 0.45, hh * 0.5, dir.z * rr * 0.45), v3(dir.x * rr, hh, dir.z * rr)], [0.012, 0.009, 0.004], v3(-dir.z, 0, dir.x), 0.9);
  }
  for (let i = 0; i < n; i++) {
    const a = k.rand(0, 6.283), el = Math.asin(k.rand(-0.12, 1));
    const d = v3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el));
    const rr = i % 3 === 0 ? k.rand(0.15, 0.6) : k.rand(0.6, 1);
    const p = v3(d.x * R * rr, H * 0.45 + d.y * H * 0.52 * rr, d.z * R * rr);
    const len = (o.leaf ?? 0.075) * k.rand(0.7, 1.25);
    const ld = v3().copy(d).addScaledVector(v3(k.rand(-1, 1), k.rand(-0.3, 0.8), k.rand(-1, 1)), 0.7).normalize();
    const side = v3().crossVectors(ld, UP).addScaledVector(d, k.rand(-0.4, 0.4));
    const isFlower = o.flowers && k.rng() < (o.ratio ?? 0.2) && d.y > -0.05;
    const m = isFlower ? o.flowers! : mats[i % mats.length];
    leaf5(f.b(m), p, ld, side, len, len * (isFlower ? 0.62 : 0.46), 0.2, 0.3);
  }
}

/** Ornamental grass clump. */
function grass(f: Foliage, H: number, R: number, o: { n?: number; mats?: string[] } = {}) {
  const k = f.k, n = o.n ?? 46, mats = o.mats ?? ['furn:leafLight', 'furn:leaf', 'furn:leafGrass'];
  for (let i = 0; i < n; i++) {
    const a = k.rand(0, 6.283), reach = R * k.rand(0.25, 1), hh = H * k.rand(0.55, 1), r0 = k.rand(0, R * 0.15);
    const dir = v3(Math.cos(a), 0, Math.sin(a)), side = v3(-dir.z, 0, dir.x);
    const spine: V[] = [], w: number[] = [];
    for (let j = 0; j <= 4; j++) {
      const t = j / 4;
      spine.push(v3(dir.x * (r0 + reach * t * t), hh * (t - 0.32 * t * t * t), dir.z * (r0 + reach * t * t)));
      w.push(0.012 * (1 - 0.85 * t));
    }
    f.b(mats[i % mats.length]).blade(spine, w, side, 0.35);
  }
}

function stemTube(k: Kit, ptsLocal: [number, number, number][], r: number, mat: string, at: [number, number, number] = [0, 0, 0]) {
  const curve = new THREE.CatmullRomCurve3(ptsLocal.map((p) => v3(p[0], p[2], -p[1])));
  const g = new THREE.TubeGeometry(curve, Math.max(4, ptsLocal.length * 2), r, 5, false);
  k.place(mat, g, at[0], at[1], at[2]);
}

/** Small ornamental tree: curved trunk, a few boughs, leaf clusters. Returns nothing; origin = soil level. */
function tree(f: Foliage, H: number, R: number, at: [number, number, number], o: { mats?: string[]; leaf?: number; trunk?: number; clear?: number; multi?: number } = {}) {
  const k = f.k;
  const mats = o.mats ?? LEAVES;
  const trunks = o.multi ?? 1;
  const clear = o.clear ?? 0.45;
  for (let s = 0; s < trunks; s++) {
    const a0 = k.rand(0, 6.283), lean = trunks > 1 ? k.rand(0.08, 0.2) : k.rand(0, 0.06);
    const tr = (o.trunk ?? 0.028) * (trunks > 1 ? 0.7 : 1);
    const hh = H * (trunks > 1 ? k.rand(0.8, 1) : 1);
    const T = (t: number) => v3(Math.cos(a0) * (lean * hh * t + 0.03 * Math.sin(t * 5 + s)) + (trunks > 1 ? Math.cos(a0) * 0.05 : 0), hh * 0.8 * t, Math.sin(a0) * (lean * hh * t + 0.03 * Math.cos(t * 4 + s)) + (trunks > 1 ? Math.sin(a0) * 0.05 : 0));
    const tp: [number, number, number][] = [];
    for (let j = 0; j <= 6; j++) { const p = T(j / 6); tp.push([p.x, -p.z, p.y]); }
    const curve = new THREE.CatmullRomCurve3(tp.map((p) => v3(p[0], p[2], -p[1])));
    const tg = new THREE.TubeGeometry(curve, 10, tr, 6, false);
    // taper the trunk towards the top
    const pos = tg.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i), tt = Math.min(1, y / (hh * 0.8));
      const c = T(tt);
      pos.setXYZ(i, c.x + (pos.getX(i) - c.x) * (1 - 0.55 * tt), y, c.z + (pos.getZ(i) - c.z) * (1 - 0.55 * tt));
    }
    k.place('furn:bark', tg, at[0], at[1], at[2]);
    const boughs = Math.round(k.rand(4, 6));
    for (let b = 0; b < boughs; b++) {
      const t0 = clear + (1 - clear) * (b / boughs) * 0.95, p0 = T(t0);
      const a = a0 + (b / boughs) * 6.283 * 1.3 + k.rand(-0.4, 0.4);
      const bl = R * k.rand(0.55, 1) * (0.6 + 0.4 * (1 - t0)), rise = hh * k.rand(0.12, 0.28);
      const p1 = v3(p0.x + Math.cos(a) * bl * 0.5, p0.y + rise * 0.7, p0.z + Math.sin(a) * bl * 0.5);
      const p2 = v3(p0.x + Math.cos(a) * bl, p0.y + rise, p0.z + Math.sin(a) * bl);
      stemTube(k, [[p0.x, -p0.z, p0.y], [p1.x, -p1.z, p1.y], [p2.x, -p2.z, p2.y]], tr * 0.35, 'furn:bark', at);
      // leaf clusters along the bough and at its end
      for (const [c, cr] of [[p2, 0.3], [p1, 0.24]] as [V, number][]) {
        const nl = Math.round(30 + 40 * R);
        for (let i = 0; i < nl; i++) {
          const d = v3(k.rand(-1, 1), k.rand(-0.5, 1), k.rand(-1, 1)).normalize();
          const rr = cr * (0.6 + R * 0.6) * k.rand(0.35, 1);
          const p = v3(c.x + d.x * rr, c.y + d.y * rr * 0.8, c.z + d.z * rr);
          const len = (o.leaf ?? 0.09) * k.rand(0.7, 1.2);
          const ld = v3().copy(d).addScaledVector(v3(k.rand(-1, 1), k.rand(-0.9, 0.3), k.rand(-1, 1)), 0.8).normalize();
          const side = v3().crossVectors(ld, UP).addScaledVector(d, k.rand(-0.3, 0.3));
          leaf5(f.b(mats[i % mats.length]), p, ld, side, len, len * 0.42, 0.25, 0.25);
        }
      }
    }
    // crown at the top
    const c = T(1);
    for (let i = 0; i < 40; i++) {
      const d = v3(k.rand(-1, 1), k.rand(-0.2, 1), k.rand(-1, 1)).normalize();
      const rr = 0.3 * (0.6 + R * 0.6) * k.rand(0.3, 1);
      const p = v3(c.x + d.x * rr, c.y + d.y * rr, c.z + d.z * rr);
      const len = (o.leaf ?? 0.09) * k.rand(0.7, 1.2);
      const ld = v3().copy(d).addScaledVector(v3(k.rand(-1, 1), k.rand(-0.9, 0.3), k.rand(-1, 1)), 0.8).normalize();
      leaf5(f.b(mats[i % mats.length]), p, ld, v3().crossVectors(ld, UP), len, len * 0.42, 0.25, 0.25);
    }
  }
}

export type Species = 'areca' | 'snake' | 'rubber' | 'fiddle' | 'monstera' | 'fern' | 'bush' | 'grass' | 'ficus' | 'bamboo' | 'bougainvillea' | 'croton' | 'tulsi';

/** Grow one plant with its base (soil level) at local (x, y, z). H = plant height above soil, R = spread radius (metres). */
export function grow(k: Kit, species: string, x: number, y: number, z: number, H: number, R: number) {
  const f = new Foliage(k);
  f.ox = x; f.oy = y; f.oz = z;
  switch (species) {
    case 'snake': snake(f, H, R); break;
    case 'areca': palm(f, H, R, { droop: 0.32 }); break;
    case 'bamboo': palm(f, H, R * 0.8, { droop: 0.22, fronds: 14, leaflet: 0.26 }); break;
    case 'fern': palm(f, H, R, { droop: 0.55, fronds: 16, leaflet: 0.2, mats: ['furn:leafLight', 'furn:leaf'] }); break;
    case 'rubber': rubber(f, H, R); break;
    case 'fiddle': rubber(f, H, R, { stems: 1, leaf: 0.3, mat: 'furn:leaf' }); break;
    case 'monstera': monstera(f, H, R); break;
    case 'grass': grass(f, H, R); break;
    case 'croton': bush(f, H, R, { leaf: 0.13, mats: ['furn:leafDark', 'furn:leafCroton', 'furn:leaf', 'furn:leafDark'], n: Math.round(70 + 260 * R * H) }); break;
    case 'bougainvillea': bush(f, H, R, { flowers: 'furn:flowerPink', ratio: 0.38, leaf: 0.06 }); break;
    case 'tulsi': bush(f, H, R, { leaf: 0.045, mats: ['furn:leafLight', 'furn:leaf'], n: 150 }); break;
    case 'ficus': tree(f, H, R, [x, y, z], { leaf: 0.075, trunk: 0.02, clear: 0.4 }); break;
    case 'bush':
    default: bush(f, H, R); break;
  }
  f.flush(x, y, z);
}

const DEFAULT_H: Record<string, number> = { areca: 1.5, snake: 0.75, rubber: 1.35, fiddle: 1.5, monstera: 0.85, fern: 0.5, bush: 0.6, grass: 0.7, ficus: 1.8, bamboo: 1.7, bougainvillea: 0.8, croton: 0.8, tulsi: 0.45 };
const SPECIES_CYCLE = ['areca', 'snake', 'rubber', 'monstera', 'fiddle', 'croton'];

/** Potted plant. w/d = pot diameter (inches), h = overall height (inches), variant = species, pot = style, shape = pot shape. */
export function plant(k: Kit) {
  const it = k.item;
  const species = str(it.variant, SPECIES_CYCLE[Math.floor(k.rng() * SPECIES_CYCLE.length)]);
  const r = Math.min(k.W, k.D) / 2;
  const total = it.h ? num(it.h, 40) * 0.0254 : (DEFAULT_H[species] ?? 1) * (0.75 + r * 1.2);
  const shape = (str(it.shape, species === 'snake' || species === 'fiddle' || species === 'rubber' ? 'cyl' : 'taper')) as 'taper' | 'cyl' | 'bowl' | 'tall';
  const potH = num(it.potH, 0) * 0.0254 || Math.min(Math.max(r * (shape === 'cyl' ? 1.7 : 1.5), 0.16), total * 0.42);
  const style = str(it.pot, ['terracotta', 'white', 'charcoal', 'concrete'][Math.floor(k.rng() * 4)]);
  if (it.stand) { // slim metal plant stand
    const sh = 0.22;
    for (let i = 0; i < 4; i++) { const a = (i + 0.5) * (Math.PI / 2); k.rod('furn:black', [Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85, 0], [Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8, sh + potH * 0.5], 0.008, 6); }
    k.cyl('furn:black', 0, 0, sh - 0.01, r * 0.8, 0.01, 16);
    const soil = pot(k, 0, 0, sh, r, potH, style, shape);
    grow(k, species, 0, 0, soil, total - potH - sh, Math.max(r * 1.6, 0.25) * num(it.spread, 1));
  } else {
    k.cyl('furn:potSaucer', 0, 0, 0, r * 0.8, 0.012, 18);
    const soil = pot(k, 0, 0, 0.01, r, potH, style, shape);
    grow(k, species, 0, 0, soil, total - potH, Math.max(r * 1.7, 0.25) * num(it.spread, 1));
  }
  const tall = total > 1;
  k.solid(0, 0, 0, r * 1.5, r * 1.5, tall ? Math.min(total, 1.5) : potH + 0.2);
}

/** Rectangular planter box (W long × D deep, h high) with a row of plants. plants: species list cycled along the length. */
export function planter(k: Kit) {
  const { W, D, item: it } = k;
  const h = num(it.h, 16) * 0.0254;
  const style = str(it.color, 'concrete');
  const m = style.startsWith('furn:') ? style : style === 'wood' ? k.woodH('teak') : POT_MAT[style] ?? 'furn:concrete';
  const t = 0.03;
  if (it.variant === 'bed') {
    // ground bed with a low stone kerb + pebble mulch (indoor court / stairwell garden)
    const kh = num(it.kerb, 4) * 0.0254;
    k.box('furn:kerb', 0, -D / 2 + 0.03, 0, W, 0.06, kh); k.box('furn:kerb', 0, D / 2 - 0.03, 0, W, 0.06, kh);
    k.box('furn:kerb', -W / 2 + 0.03, 0, 0, 0.06, D - 0.12, kh); k.box('furn:kerb', W / 2 - 0.03, 0, 0, 0.06, D - 0.12, kh);
    k.box(str(it.mulch, 'furn:pebble'), 0, 0, 0, W - 0.12, D - 0.12, kh - 0.02);
    // scattered river stones
    for (let i = 0; i < 26; i++) k.sphere('furn:stone', k.rand(-W / 2 + 0.12, W / 2 - 0.12), k.rand(-D / 2 + 0.12, D / 2 - 0.12), kh - 0.015, k.rand(0.025, 0.055), [1, k.rand(0.7, 1.3), 0.55], 7);
  } else if (it.variant === 'soil') {
    // soil fill only (e.g. between a parapet and the wall)
    k.box('furn:soil', 0, 0, 0, W, D, h);
  } else {
    // box with a visible rim and recessed soil
    k.rbox(m, 0, 0, 0.012, W, D, h - 0.012, 0.008, 1);
    k.box('furn:shadow', 0, 0, 0, W - 0.04, D - 0.04, 0.014);
    k.box('furn:soil', 0, 0, h - 0.004, W - 2 * t, D - 2 * t, 0.006);
  }
  const top = it.variant === 'bed' ? num(it.kerb, 4) * 0.0254 - 0.03 : h - 0.01;
  const list = (it.plants as string[] | undefined) ?? ['bush', 'grass', 'croton'];
  const n = Math.max(1, Math.round(num(it.count, W / Math.max(0.42, D * 1.4))));
  const PH = num(it.plantH, 0) * 0.0254;
  for (let i = 0; i < n; i++) {
    const sp = list[i % list.length];
    const x = -W / 2 + (W * (i + 0.5)) / n + k.rand(-0.03, 0.03);
    const y = k.rand(-0.02, 0.02) * (D > 0.5 ? 6 : 1);
    const R = Math.min(W / n, Math.max(D, 0.3)) * (sp === 'grass' || sp === 'fern' ? 0.75 : 0.62) * k.rand(0.85, 1.1);
    const H = (PH || (DEFAULT_H[sp] ?? 0.6) * (sp === 'areca' || sp === 'bamboo' ? 0.8 : 0.85)) * k.rand(0.85, 1.12);
    grow(k, sp, x, y, top, H, R);
  }
  if (it.variant !== 'bed' && it.variant !== 'soil') k.solid(0, 0, 0, W - 0.03, D - 0.03, h + 0.25);
  else if (it.solid) k.solid(0, 0, 0, W - 0.06, D - 0.06, 0.75); // keep walkers out of a ground bed
}

/** Feature tree planted in the ground / in a bed (legacy `tree` type; also used for the stairwell garden). */
export function treeItem(k: Kit) {
  const it = k.item;
  const R = Math.max(k.W, k.D) / 2;
  const H = it.h ? num(it.h, 100) * 0.0254 : Math.max(1.6, R * 4.5);
  const f = new Foliage(k);
  if (it.variant === 'palm') {
    // areca-type clump: slender ringed green canes, each carrying its own crown of fronds
    const canes = Math.max(1, Math.round(num(it.multi, 3)));
    for (let c = 0; c < canes; c++) {
      const a = (c / canes) * 6.283 + k.rand(-0.4, 0.4), lean = k.rand(0.03, 0.09), hc = H * (c === 0 ? 0.6 : k.rand(0.34, 0.52));
      const bx = Math.cos(a) * 0.07, by = Math.sin(a) * 0.07;
      const at = (t: number): [number, number, number] => [bx + Math.cos(a) * lean * hc * t * t, by + Math.sin(a) * lean * hc * t * t, hc * t];
      stemTube(k, [at(0), at(0.33), at(0.66), at(1)], 0.017, 'furn:cane');
      for (let z = 0.1; z < hc - 0.05; z += k.rand(0.12, 0.18)) { const p = at(z / hc); k.cyl('furn:reed', p[0], p[1], p[2], 0.019, 0.008, 8); }
      const top = at(1);
      const f2 = new Foliage(k);
      palm(f2, (H - hc) * (c === 0 ? 1 : 0.85), R * (c === 0 ? 1.2 : 0.95), { fronds: c === 0 ? 9 : 7, droop: 0.42 });
      f2.flush(top[0], top[1], top[2]);
    }
  }
  else { tree(f, H, R, [0, 0, 0], { multi: num(it.multi, 1), leaf: num(it.leaf, 0.09), clear: num(it.clear, 0.45) }); f.flush(0, 0, 0); }
  k.solid(0, 0, 0, 0.14, 0.14, Math.min(H, 2));
}

export const plantBuilders = { plant, planter, tree: treeItem };
