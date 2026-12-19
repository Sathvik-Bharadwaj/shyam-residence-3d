// Parked vehicles (pure geometry; node-safe): lofted, smooth-shaded shells — hatchback, sedan, SUV, scooter, motorbike and
// the Bengaluru green/yellow auto-rickshaw. Static street dressing; proportions follow the common Indian models.
import { ctx, HOUSE } from './data';
import { GeoWriter, mulberry32, mulRGB, rgb, type RGB, type Rnd } from './writer';

type V3 = [number, number, number];
export interface VehOut { body: GeoWriter; glass: GeoWriter; dark: GeoWriter }

/** kind → collision box size (length, width, height) */
const SIZE: [number, number, number][] = [[3.85, 1.7, 1.5], [4.3, 1.72, 1.48], [4.25, 1.82, 1.7], [1.85, 0.7, 1.15], [2.05, 0.78, 1.1], [2.7, 1.35, 1.72]];

export function vehicleBoxes() {
  return ctx.vehicles.map((v) => ({ x: v[0], y: v[1], ang: (v[2] * Math.PI) / 180, l: SIZE[v[3]][0], w: SIZE[v[3]][1], h: SIZE[v[3]][2] }));
}

/** Writes vehicle-local coordinates (u forward, v left, h up) through yaw/roll/position into a GeoWriter. */
/** set per vehicle by buildVehicles: vehicles the walker cannot get close to use coarser wheels */
let FAR_LOD = false;

class Local {
  private ca: number; private sa: number; private cr: number; private sr: number;
  constructor(private x: number, private y: number, ang: number, roll = 0) { this.ca = Math.cos(ang); this.sa = Math.sin(ang); this.cr = Math.cos(roll); this.sr = Math.sin(roll); }
  private p(q: V3): V3 { const v = q[1] * this.cr - q[2] * this.sr, h = q[1] * this.sr + q[2] * this.cr; return [this.x + this.ca * q[0] - this.sa * v, this.y + this.sa * q[0] + this.ca * v, h]; }
  private n(q: V3): V3 { const v = q[1] * this.cr - q[2] * this.sr, h = q[1] * this.sr + q[2] * this.cr; return [this.ca * q[0] - this.sa * v, this.sa * q[0] + this.ca * v, h]; }
  /** smooth triangle; winding is fixed up so the face looks along the averaged vertex normal */
  tri(w: GeoWriter, a: V3, na: V3, b: V3, nb: V3, c: V3, nc: V3, col: RGB) {
    const e1: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const gx = e1[1] * e2[2] - e1[2] * e2[1], gy = e1[2] * e2[0] - e1[0] * e2[2], gz = e1[0] * e2[1] - e1[1] * e2[0];
    const flip = gx * (na[0] + nb[0] + nc[0]) + gy * (na[1] + nb[1] + nc[1]) + gz * (na[2] + nb[2] + nc[2]) < 0;
    const A = this.p(a), B = this.p(flip ? c : b), C = this.p(flip ? b : c), NA = this.n(na), NB = this.n(flip ? nc : nb), NC = this.n(flip ? nb : nc);
    // local frame is right-handed (u, v, h) like the plan frame (x, y, h) → same winding rule as GeoWriter.triN
    w.triN(A[0], A[1], A[2], NA, B[0], B[1], B[2], NB, C[0], C[1], C[2], NC, col);
  }
  /** flat quad a→b→c→d with outward normal n */
  quad(w: GeoWriter, a: V3, b: V3, c: V3, d: V3, n: V3, col: RGB) { this.tri(w, a, n, b, n, c, n, col); this.tri(w, a, n, c, n, d, n, col); }
  box(w: GeoWriter, u0: number, u1: number, v0: number, v1: number, h0: number, h1: number, col: RGB) {
    this.quad(w, [u1, v0, h0], [u1, v1, h0], [u1, v1, h1], [u1, v0, h1], [1, 0, 0], col);
    this.quad(w, [u0, v0, h0], [u0, v1, h0], [u0, v1, h1], [u0, v0, h1], [-1, 0, 0], col);
    this.quad(w, [u0, v1, h0], [u1, v1, h0], [u1, v1, h1], [u0, v1, h1], [0, 1, 0], col);
    this.quad(w, [u0, v0, h0], [u1, v0, h0], [u1, v0, h1], [u0, v0, h1], [0, -1, 0], col);
    this.quad(w, [u0, v0, h1], [u1, v0, h1], [u1, v1, h1], [u0, v1, h1], [0, 0, 1], col);
  }
  /** tube between two local points */
  tube(w: GeoWriter, a: V3, b: V3, r: number, seg: number, col: RGB) {
    const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l = Math.hypot(d[0], d[1], d[2]) || 1; d[0] /= l; d[1] /= l; d[2] /= l;
    const ref: V3 = Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
    let s: V3 = [d[1] * ref[2] - d[2] * ref[1], d[2] * ref[0] - d[0] * ref[2], d[0] * ref[1] - d[1] * ref[0]]; const sl = Math.hypot(s[0], s[1], s[2]); s = [s[0] / sl, s[1] / sl, s[2] / sl];
    const t: V3 = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]];
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const n0: V3 = [s[0] * Math.cos(a0) + t[0] * Math.sin(a0), s[1] * Math.cos(a0) + t[1] * Math.sin(a0), s[2] * Math.cos(a0) + t[2] * Math.sin(a0)];
      const n1: V3 = [s[0] * Math.cos(a1) + t[0] * Math.sin(a1), s[1] * Math.cos(a1) + t[1] * Math.sin(a1), s[2] * Math.cos(a1) + t[2] * Math.sin(a1)];
      const A0: V3 = [a[0] + n0[0] * r, a[1] + n0[1] * r, a[2] + n0[2] * r], A1: V3 = [a[0] + n1[0] * r, a[1] + n1[1] * r, a[2] + n1[2] * r];
      const B0: V3 = [b[0] + n0[0] * r, b[1] + n0[1] * r, b[2] + n0[2] * r], B1: V3 = [b[0] + n1[0] * r, b[1] + n1[1] * r, b[2] + n1[2] * r];
      this.tri(w, A0, n0, A1, n1, B1, n1, col); this.tri(w, A0, n0, B1, n1, B0, n0, col);
    }
  }
  /** wheel: axis along v, centre (u, v, r); `out` = +1 / −1 side that shows the hub (0 = both, for two-wheelers); `spokes` > 0 draws an alloy pattern */
  wheel(o: VehOut, u: number, v: number, r: number, width: number, out: number, hub: RGB, seg = 12, spokes = 0) {
    if (FAR_LOD) seg = Math.min(seg, 8);
    const tyre = rgb('#141415'), v0 = v - width / 2, v1 = v + width / 2;
    const rh = r * 0.66, rc = r * 0.2, gap = mulRGB(hub, 0.16);
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const n0: V3 = [c0, 0, s0], n1: V3 = [c1, 0, s1];
      this.tri(o.dark, [u + c0 * r, v0, r + s0 * r], n0, [u + c1 * r, v0, r + s1 * r], n1, [u + c1 * r, v1, r + s1 * r], n1, tyre);
      this.tri(o.dark, [u + c0 * r, v0, r + s0 * r], n0, [u + c1 * r, v1, r + s1 * r], n1, [u + c0 * r, v1, r + s0 * r], n0, tyre);
      for (const sd of out === 0 ? [1, -1] : [out]) {
        // sidewall ring, rim (optionally spoked), hub cap
        const vo = sd > 0 ? v1 : v0, nn: V3 = [0, sd, 0];
        this.quad(o.dark, [u + c0 * rh, vo, r + s0 * rh], [u + c1 * rh, vo, r + s1 * rh], [u + c1 * r, vo, r + s1 * r], [u + c0 * r, vo, r + s0 * r], nn, tyre);
        const open = spokes > 0 && Math.floor((i * spokes * 2) / seg) % 2 === 1;
        const vr = vo - sd * (open ? 0.03 : 0.012);
        this.quad(open ? o.dark : o.body, [u + c0 * rc, vr, r + s0 * rc], [u + c1 * rc, vr, r + s1 * rc], [u + c1 * rh, vr, r + s1 * rh], [u + c0 * rh, vr, r + s0 * rh], nn, open ? gap : hub);
        this.tri(o.body, [u, vo - sd * 0.004, r], nn, [u + c0 * rc, vo - sd * 0.012, r + s0 * rc], nn, [u + c1 * rc, vo - sd * 0.012, r + s1 * rc], nn, mulRGB(hub, 0.8));
      }
    }
  }
  /**
   * Loft a closed shell through cross-sections. `sec[i]` = ring of [v, h] points at station `us[i]`; smooth normals from the
   * grid; `mat(i, j)` picks writer + colour per cell (i = station cell, j = ring cell). Ends are capped with fans.
   */
  loft(us: number[], sec: [number, number][][], mat: (i: number, j: number) => { w: GeoWriter; c: RGB }, capFront: { w: GeoWriter; c: RGB } | null, capRear: { w: GeoWriter; c: RGB } | null) {
    const N = us.length, M = sec[0].length;
    const P = (i: number, j: number): V3 => [us[i], sec[i][((j % M) + M) % M][0], sec[i][((j % M) + M) % M][1]];
    const cen = (i: number): V3 => { let v = 0, h = 0; for (const q of sec[i]) { v += q[0]; h += q[1]; } return [us[i], v / M, h / M]; };
    const nrm: V3[][] = [];
    for (let i = 0; i < N; i++) {
      nrm.push([]); const c = cen(i);
      for (let j = 0; j < M; j++) {
        const a = P(Math.max(0, i - 1), j), b = P(Math.min(N - 1, i + 1), j), l = P(i, j - 1), r = P(i, j + 1);
        const du: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], dv: V3 = [r[0] - l[0], r[1] - l[1], r[2] - l[2]];
        let n: V3 = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
        let len = Math.hypot(n[0], n[1], n[2]);
        const p = P(i, j);
        if (len < 1e-7) { n = [0, p[1] - c[1], p[2] - c[2]]; len = Math.hypot(n[0], n[1], n[2]) || 1; }
        n = [n[0] / len, n[1] / len, n[2] / len];
        if (n[1] * (p[1] - c[1]) + n[2] * (p[2] - c[2]) < 0) n = [-n[0], -n[1], -n[2]];
        nrm[i].push(n);
      }
    }
    for (let i = 0; i + 1 < N; i++) for (let j = 0; j < M; j++) {
      const j2 = (j + 1) % M, m = mat(i, j);
      const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j2), d = P(i, j2);
      this.tri(m.w, a, nrm[i][j], b, nrm[i + 1][j], c, nrm[i + 1][j2], m.c);
      this.tri(m.w, a, nrm[i][j], c, nrm[i + 1][j2], d, nrm[i][j2], m.c);
    }
    const cap = (i: number, dir: number, m: { w: GeoWriter; c: RGB }) => { const c = cen(i), n: V3 = [dir, 0, 0]; for (let j = 0; j < M; j++) this.tri(m.w, c, n, P(i, j), n, P(i, j + 1), n, m.c); };
    if (capRear) cap(0, -1, capRear);
    if (capFront) cap(N - 1, 1, capFront);
  }
}

// ------------------------------------------------------------------ cars
interface CarSpec { st: number[][]; glassSide: number[]; screen: number; rear: number; wheel: number; wb: [number, number]; clear: number; pillar: number[] }
// station rows: [u, zb, zs (shoulder), zt (top), wd (half width), wt (roof half width)], rear → front
const HATCH: CarSpec = {
  st: [[-1.92, 0.34, 0.6, 0.63, 0.66, 0.58], [-1.85, 0.22, 0.9, 0.94, 0.8, 0.7], [-1.7, 0.2, 0.98, 1.3, 0.84, 0.66], [-1.42, 0.2, 0.98, 1.5, 0.85, 0.63],
    [-0.55, 0.2, 0.96, 1.53, 0.85, 0.63], [0.28, 0.2, 0.94, 1.5, 0.85, 0.62], [0.98, 0.2, 0.92, 0.96, 0.85, 0.72], [1.48, 0.2, 0.82, 0.86, 0.83, 0.7], [1.8, 0.22, 0.68, 0.72, 0.76, 0.64], [1.92, 0.34, 0.5, 0.55, 0.62, 0.52]],
  glassSide: [3, 4], screen: 5, rear: 2, wheel: 0.29, wb: [-1.22, 1.24], clear: 0.2, pillar: [-0.55],
};
const SEDAN: CarSpec = {
  st: [[-2.15, 0.34, 0.6, 0.63, 0.66, 0.58], [-2.08, 0.22, 0.9, 0.93, 0.8, 0.72], [-1.5, 0.2, 0.96, 1.0, 0.85, 0.7], [-0.95, 0.2, 0.97, 1.44, 0.86, 0.62],
    [-0.3, 0.2, 0.96, 1.47, 0.86, 0.62], [0.42, 0.2, 0.94, 1.44, 0.86, 0.62], [1.12, 0.2, 0.92, 0.96, 0.86, 0.72], [1.65, 0.2, 0.82, 0.86, 0.84, 0.7], [2.02, 0.22, 0.68, 0.72, 0.77, 0.64], [2.15, 0.34, 0.5, 0.55, 0.63, 0.52]],
  glassSide: [3, 4], screen: 5, rear: 2, wheel: 0.3, wb: [-1.3, 1.32], clear: 0.2, pillar: [-0.3],
};
const SUV: CarSpec = {
  st: [[-2.12, 0.42, 0.72, 0.76, 0.72, 0.64], [-2.06, 0.3, 1.02, 1.08, 0.87, 0.78], [-1.96, 0.27, 1.1, 1.52, 0.9, 0.74], [-1.75, 0.27, 1.1, 1.7, 0.91, 0.72],
    [-0.5, 0.27, 1.08, 1.72, 0.91, 0.72], [0.4, 0.27, 1.06, 1.68, 0.91, 0.71], [1.02, 0.27, 1.05, 1.1, 0.91, 0.8], [1.6, 0.27, 0.98, 1.03, 0.9, 0.78], [2.0, 0.3, 0.86, 0.9, 0.84, 0.72], [2.12, 0.42, 0.62, 0.68, 0.7, 0.6]],
  glassSide: [3, 4], screen: 5, rear: 2, wheel: 0.35, wb: [-1.32, 1.3], clear: 0.27, pillar: [-0.5],
};
const PAINTS = ['#e9e9e6', '#e9e9e6', '#e9e9e6', '#c3c6c9', '#9a9da1', '#5f6368', '#2a2c30', '#7a1f1f', '#1f3557', '#6b5a48', '#a8a39a'];

function car(o: VehOut, x: number, y: number, ang: number, spec: CarSpec, r: Rnd) {
  const L = new Local(x, y, ang);
  const paint = rgb(PAINTS[Math.floor(r() * PAINTS.length) % PAINTS.length]);
  const glassC = rgb('#1a2026'), trim = rgb('#18191b');
  const us = spec.st.map((s) => s[0]);
  const half = (s: number[]): [number, number][] => {
    const [, zb, zs, zt, wd, wt] = s, k = Math.max(0, Math.min(1, (zt - zs) / 0.3));
    return [[0, zb], [wd * 0.9, zb], [wd, zb + 0.14], [wd, zs - 0.09], [wd * 0.965, zs], [wt, zt - 0.07 * k - 0.01], [wt * 0.82, zt], [0, zt + 0.025]];
  };
  const sec = spec.st.map((s) => { const h = half(s); const full: [number, number][] = [...h]; for (let j = h.length - 1; j >= 0; j--) full.push([-h[j][0], h[j][1]]); return full; });
  const M = sec[0].length; // 16: right side cells 0..6, top centre 7, left 8..14, bottom 15
  L.loft(us, sec, (i, j) => {
    const jj = j < 8 ? j : 14 - j; // mirror index: cell between half points jj and jj+1
    if (j === 7 || j === M - 1) return { w: j === 7 ? (i === spec.screen || i === spec.rear ? o.glass : o.body) : o.dark, c: j === 7 ? (i === spec.screen || i === spec.rear ? glassC : paint) : trim };
    if (jj === 0) return { w: o.dark, c: trim };
    if (jj === 4 && spec.glassSide.includes(i)) return { w: o.glass, c: glassC };
    if ((jj === 5 || jj === 6) && (i === spec.screen || i === spec.rear)) return { w: o.glass, c: glassC };
    if (jj === 1) return { w: o.body, c: mulRGB(paint, 0.55) }; // sill in shadow
    return { w: o.body, c: paint };
  }, { w: o.body, c: paint }, { w: o.body, c: paint });
  // B-pillar and window surround
  for (const pu of spec.pillar) for (const s of [-1, 1]) {
    const i = spec.st.findIndex((q) => Math.abs(q[0] - pu) < 1e-6), h = half(spec.st[i]);
    L.quad(o.dark, [pu - 0.05, s * (h[4][0] + 0.004), h[4][1]], [pu + 0.05, s * (h[4][0] + 0.004), h[4][1]], [pu + 0.05, s * (h[5][0] + 0.004), h[5][1]], [pu - 0.05, s * (h[5][0] + 0.004), h[5][1]], [0, s, 0.3], trim);
  }
  // door shut-lines and handles
  for (const s of [-1, 1]) {
    const seam = (u: number) => { const i = Math.max(0, spec.st.findIndex((q) => q[0] > u) - 1), h = half(spec.st[i]); L.quad(o.dark, [u - 0.006, s * (h[3][0] + 0.003), h[2][1] + 0.02], [u + 0.006, s * (h[3][0] + 0.003), h[2][1] + 0.02], [u + 0.006, s * (h[3][0] + 0.003), h[3][1] + 0.06], [u - 0.006, s * (h[3][0] + 0.003), h[3][1] + 0.06], [0, s, 0], trim); return h; };
    const pu = spec.pillar[0], uf = spec.st[spec.screen + 1][0] - 0.12, ur = spec.st[spec.rear + 1][0] + 0.32;
    seam(pu); seam(uf); seam(ur);
    for (const hu of [pu - 0.2, uf - (uf - pu) + 0.72]) { const h = half(spec.st[4]); L.quad(o.dark, [hu - 0.07, s * (h[3][0] + 0.004), h[3][1] - 0.06], [hu + 0.07, s * (h[3][0] + 0.004), h[3][1] - 0.06], [hu + 0.07, s * (h[3][0] + 0.004), h[3][1] - 0.025], [hu - 0.07, s * (h[3][0] + 0.004), h[3][1] - 0.025], [0, s, 0], trim); }
  }
  // wheels + dark arches
  const wd = spec.st[4][4];
  for (const wu of spec.wb) for (const s of [-1, 1]) {
    L.wheel(o, wu, s * (wd - 0.085), spec.wheel, 0.2, s, rgb('#b4b7bb'), 20, 5);
    const N = 10, ra = spec.wheel + 0.065, vv = s * (wd + 0.003), n: V3 = [0, s, 0];
    for (let k = 0; k < N; k++) {
      const a0 = (k / N) * Math.PI, a1 = ((k + 1) / N) * Math.PI;
      L.tri(o.dark, [wu, vv, spec.wheel], n, [wu + Math.cos(a0) * ra, vv, spec.wheel + Math.sin(a0) * ra], n, [wu + Math.cos(a1) * ra, vv, spec.wheel + Math.sin(a1) * ra], n, trim);
    }
  }
  // lamps, grille, plates, mirrors
  const f = spec.st[spec.st.length - 1], f2 = spec.st[spec.st.length - 2], rr = spec.st[0], r2 = spec.st[1];
  for (const s of [-1, 1]) {
    L.quad(o.body, [f2[0] + 0.03, s * (f2[4] - 0.3), f2[2] - 0.14], [f2[0] + 0.03, s * (f2[4] - 0.04), f2[2] - 0.12], [f2[0] - 0.02, s * (f2[4] - 0.02), f2[2] - 0.02], [f2[0] + 0.045, s * (f2[4] - 0.3), f2[2] - 0.03], [1, s * 0.3, 0.2], rgb('#e8ecef'));
    L.quad(o.body, [r2[0] - 0.012, s * (r2[4] - 0.26), r2[2] - 0.2], [r2[0] - 0.012, s * (r2[4] - 0.03), r2[2] - 0.2], [r2[0] - 0.006, s * (r2[4] - 0.03), r2[2] - 0.04], [r2[0] - 0.012, s * (r2[4] - 0.26), r2[2] - 0.04], [-1, 0, 0], rgb('#8f1616'));
    const mh = spec.st[5][2] + 0.06, mu = spec.st[5][0] + 0.42;
    L.box(o.body, mu - 0.06, mu + 0.06, s > 0 ? wd - 0.02 : -wd - 0.17, s > 0 ? wd + 0.17 : -wd + 0.02, mh, mh + 0.11, mulRGB(paint, 0.9));
  }
  L.quad(o.dark, [f[0] + 0.006, -f[4] * 0.62, f[1] + 0.02], [f[0] + 0.006, f[4] * 0.62, f[1] + 0.02], [f[0] + 0.006, f[4] * 0.62, f[2] - 0.03], [f[0] + 0.006, -f[4] * 0.62, f[2] - 0.03], [1, 0, 0], trim);
  L.quad(o.body, [f[0] + 0.012, -0.24, f[1] + 0.03], [f[0] + 0.012, 0.24, f[1] + 0.03], [f[0] + 0.012, 0.24, f[1] + 0.14], [f[0] + 0.012, -0.24, f[1] + 0.14], [1, 0, 0], rgb('#e6e2d6'));
  L.quad(o.body, [rr[0] - 0.008, -0.24, rr[1] + 0.04], [rr[0] - 0.008, 0.24, rr[1] + 0.04], [rr[0] - 0.008, 0.24, rr[1] + 0.15], [rr[0] - 0.008, -0.24, rr[1] + 0.15], [-1, 0, 0], rgb('#e6e2d6'));
}

// ------------------------------------------------------------------ two-wheelers
const SCOOTER_PAINTS = ['#e8e8e4', '#2a2c30', '#8a1f24', '#3b5f8a', '#9aa0a6', '#c9a227', '#5a5e63'];

/** rounded-rectangle section (8 points) centred on v = 0 */
const rr = (hw: number, h0: number, h1: number, cr = 0.04): [number, number][] => { const c = Math.min(cr, hw * 0.6, (h1 - h0) * 0.45); return [[hw - c, h0], [hw, h0 + c], [hw, h1 - c], [hw - c, h1], [-hw + c, h1], [-hw, h1 - c], [-hw, h0 + c], [-hw + c, h0]]; };

/** mudguard hugging a wheel: arc of radius R about (uc, hc) from angle a0 to a1 (radians, 0 = forward, π/2 = up) */
function guard(L: Local, w: GeoWriter, uc: number, hc: number, R: number, a0: number, a1: number, hw: number, c: RGB, n = 6) {
  const us: number[] = [], sec: [number, number][][] = [];
  for (let i = 0; i <= n; i++) { const a = a1 + ((a0 - a1) * i) / n; us.push(uc + Math.cos(a) * R); const h = hc + Math.sin(a) * R; sec.push(rr(hw, h - 0.012, h + 0.03, 0.02)); }
  L.loft(us, sec, () => ({ w, c }), { w, c }, { w, c });
}
function mirrors(L: Local, o: VehOut, u: number, h: number, dark: RGB) {
  for (const s of [-1, 1]) {
    L.tube(o.dark, [u, s * 0.2, h], [u - 0.04, s * 0.27, h + 0.13], 0.006, 4, dark);
    L.box(o.dark, u - 0.052, u - 0.036, s * 0.27 - 0.04, s * 0.27 + 0.04, h + 0.11, h + 0.165, dark);
  }
}

function scooter(o: VehOut, x: number, y: number, ang: number, r: Rnd) {
  const L = new Local(x, y, ang, 0.07);
  const paint = rgb(SCOOTER_PAINTS[Math.floor(r() * SCOOTER_PAINTS.length) % SCOOTER_PAINTS.length]), dark = rgb('#17181a'), seat = rgb('#1f1b19');
  const m = (c: RGB, w: GeoWriter = o.body) => () => ({ w, c });
  L.wheel(o, -0.6, 0, 0.2, 0.1, 0, rgb('#77797d'), 14, 0); L.wheel(o, 0.64, 0, 0.2, 0.09, 0, rgb('#77797d'), 14, 0);
  // rear body shell (rises from the footboard to the tail), seat on top, tail lamp
  L.loft([-0.93, -0.85, -0.56, -0.26, -0.1], [rr(0.06, 0.56, 0.7), rr(0.13, 0.45, 0.75), rr(0.18, 0.36, 0.76, 0.06), rr(0.17, 0.3, 0.745, 0.06), rr(0.15, 0.27, 0.64, 0.05)], m(paint), { w: o.body, c: paint }, { w: o.body, c: rgb('#8f1616') });
  L.loft([-0.82, -0.72, -0.3, -0.13], [rr(0.1, 0.75, 0.79, 0.02), rr(0.15, 0.755, 0.825, 0.03), rr(0.16, 0.745, 0.81, 0.03), rr(0.11, 0.73, 0.775, 0.02)], m(seat, o.dark), { w: o.dark, c: seat }, { w: o.dark, c: seat });
  L.tube(o.dark, [-0.84, -0.15, 0.74], [-0.84, 0.15, 0.74], 0.011, 4, rgb('#9a9da1')); // grab rail
  // footboard
  L.box(o.dark, -0.12, 0.42, -0.17, 0.17, 0.25, 0.3, dark);
  for (const s of [-1, 1]) L.box(o.body, -0.12, 0.44, s > 0 ? 0.17 : -0.2, s > 0 ? 0.2 : -0.17, 0.22, 0.31, paint);
  // leaning front apron (slightly curved shield)
  const vs = [-0.2, -0.09, 0.09, 0.2], du = [-0.035, 0, 0, -0.035];
  for (let i = 0; i < 3; i++) {
    const n0: V3 = [1, (i - 1) * 0.0 + (i === 0 ? -0.5 : i === 2 ? 0.5 : 0), 0.15];
    const b0: V3 = [0.5 + du[i], vs[i], 0.29], b1: V3 = [0.5 + du[i + 1], vs[i + 1], 0.29], t1: V3 = [0.4 + du[i + 1], vs[i + 1] * 0.85, 0.93], t0: V3 = [0.4 + du[i], vs[i] * 0.85, 0.93];
    L.quad(o.body, b0, b1, t1, t0, n0, paint);
    L.quad(o.dark, [b0[0] - 0.05, b0[1], b0[2]], [b1[0] - 0.05, b1[1], b1[2]], [t1[0] - 0.05, t1[1], t1[2]], [t0[0] - 0.05, t0[1], t0[2]], [-1, 0, -0.15], mulRGB(dark, 1.4));
  }
  for (const s of [-1, 1]) L.quad(o.body, [0.465, s * 0.2, 0.29], [0.415, s * 0.2, 0.29], [0.315, s * 0.17, 0.93], [0.365, s * 0.17, 0.93], [0, s, 0], paint);
  guard(L, o.body, 0.64, 0.2, 0.235, 0.45, 2.6, 0.07, paint);
  L.tube(o.dark, [0.62, 0, 0.22], [0.44, 0, 0.92], 0.028, 5, dark);
  // handlebar cowl + headlamp, bars, mirrors
  L.loft([0.3, 0.38, 0.47, 0.53], [rr(0.09, 0.93, 0.99, 0.02), rr(0.15, 0.9, 1.04, 0.04), rr(0.14, 0.9, 1.04, 0.04), rr(0.09, 0.93, 1.01, 0.03)], m(paint), { w: o.body, c: rgb('#e8ecef') }, { w: o.body, c: paint });
  L.tube(o.dark, [0.4, -0.31, 1.0], [0.4, 0.31, 1.0], 0.015, 5, dark);
  mirrors(L, o, 0.4, 1.02, dark);
}

function motorbike(o: VehOut, x: number, y: number, ang: number, r: Rnd) {
  const L = new Local(x, y, ang, 0.11);
  const paint = rgb(['#17181a', '#7a1a1a', '#1d3a66', '#2a2c30', '#b8bcc0', '#3a3d42'][Math.floor(r() * 6) % 6]), dark = rgb('#151617'), chrome = rgb('#5d6064'), eng = rgb('#3a3b3e');
  const m = (c: RGB, w: GeoWriter = o.body) => () => ({ w, c });
  L.wheel(o, -0.62, 0, 0.3, 0.1, 0, rgb('#3a3b3f'), 20, 5); L.wheel(o, 0.66, 0, 0.3, 0.09, 0, rgb('#3a3b3f'), 20, 5);
  // engine, frame, tank, side panels, seat, tail
  L.loft([-0.2, -0.1, 0.16, 0.24], [rr(0.09, 0.3, 0.52), rr(0.13, 0.27, 0.58), rr(0.13, 0.27, 0.6), rr(0.08, 0.34, 0.56)], m(eng, o.dark), { w: o.dark, c: eng }, { w: o.dark, c: eng });
  L.box(o.dark, 0.02, 0.2, -0.085, 0.085, 0.56, 0.7, mulRGB(eng, 1.3));
  L.tube(o.dark, [0.36, 0, 0.84], [0.22, 0, 0.36], 0.022, 5, dark);
  L.loft([-0.03, 0.08, 0.3, 0.44], [rr(0.09, 0.72, 0.8, 0.03), rr(0.14, 0.7, 0.9, 0.06), rr(0.15, 0.72, 0.93, 0.07), rr(0.08, 0.79, 0.9, 0.04)], m(paint), { w: o.body, c: paint }, { w: o.body, c: paint });
  L.loft([-0.44, -0.36, -0.08, -0.02], [rr(0.1, 0.56, 0.72, 0.03), rr(0.13, 0.52, 0.74, 0.04), rr(0.13, 0.5, 0.73, 0.04), rr(0.1, 0.54, 0.7, 0.03)], m(paint), { w: o.body, c: paint }, { w: o.body, c: paint });
  L.loft([-0.74, -0.66, -0.3, -0.02], [rr(0.1, 0.78, 0.83, 0.02), rr(0.125, 0.77, 0.86, 0.03), rr(0.13, 0.74, 0.82, 0.03), rr(0.1, 0.72, 0.79, 0.02)], m(rgb('#1d1a18'), o.dark), { w: o.dark, c: dark }, { w: o.dark, c: dark });
  L.loft([-0.96, -0.86, -0.68], [rr(0.05, 0.74, 0.8, 0.02), rr(0.09, 0.71, 0.8, 0.03), rr(0.11, 0.68, 0.78, 0.03)], m(paint), { w: o.body, c: paint }, { w: o.body, c: rgb('#8f1616') });
  guard(L, o.body, -0.62, 0.3, 0.34, 0.35, 2.05, 0.06, paint);
  guard(L, o.body, 0.66, 0.3, 0.335, 0.7, 2.5, 0.055, paint);
  for (const s of [-1, 1]) {
    L.tube(o.dark, [0.66, s * 0.075, 0.3], [0.44, s * 0.075, 0.98], 0.021, 5, chrome);         // fork
    L.tube(o.dark, [-0.62, s * 0.085, 0.3], [-0.12, s * 0.1, 0.4], 0.02, 4, dark);             // swing arm
    L.tube(o.dark, [-0.58, s * 0.1, 0.34], [-0.46, s * 0.11, 0.72], 0.02, 5, chrome);          // shock
  }
  L.tube(o.dark, [0.1, -0.15, 0.3], [-0.28, -0.165, 0.27], 0.03, 6, chrome);
  L.tube(o.dark, [-0.28, -0.165, 0.27], [-0.86, -0.175, 0.38], 0.04, 7, chrome);                // silencer
  // headlamp nacelle, bars, mirrors
  L.loft([0.42, 0.5, 0.6], [rr(0.07, 0.86, 0.98, 0.03), rr(0.095, 0.83, 1.01, 0.05), rr(0.09, 0.84, 1.0, 0.05)], m(dark, o.dark), { w: o.body, c: rgb('#e8ecef') }, { w: o.dark, c: dark });
  L.tube(o.dark, [0.42, -0.33, 1.04], [0.42, 0.33, 1.04], 0.014, 5, dark);
  mirrors(L, o, 0.42, 1.05, dark);
  L.tube(o.dark, [-0.06, 0.12, 0.3], [-0.14, 0.27, 0.01], 0.012, 4, dark);                      // side stand
}

function auto(o: VehOut, x: number, y: number, ang: number) {
  const L = new Local(x, y, ang);
  const green = rgb('#2f6b3f'), yellow = rgb('#e0b62a'), dark = rgb('#17181a'), inner = rgb('#2a2622');
  L.wheel(o, 1.02, 0, 0.2, 0.1, 1, rgb('#6c6f73'), 10);
  for (const s of [-1, 1]) L.wheel(o, -0.72, s * 0.56, 0.2, 0.11, s, rgb('#6c6f73'), 10);
  // lower body: rear cabin tub, low door sills, tapering nose
  L.loft([-1.32, -1.25, -0.25, -0.15, 0.55, 0.65, 1.0, 1.3, 1.36],
    [rr(0.58, 0.3, 0.9, 0.08), rr(0.66, 0.24, 0.98, 0.08), rr(0.66, 0.24, 0.98, 0.08), rr(0.66, 0.24, 0.52, 0.08), rr(0.62, 0.24, 0.5, 0.08), rr(0.6, 0.26, 0.92, 0.08), rr(0.4, 0.3, 0.9, 0.06), rr(0.22, 0.36, 0.78, 0.05), rr(0.12, 0.42, 0.7, 0.04)],
    () => ({ w: o.body, c: green }), { w: o.body, c: green }, { w: o.body, c: green });
  // canvas hood
  L.loft([-1.34, -1.26, -0.4, 0.5, 0.84], [rr(0.6, 0.96, 1.5, 0.18), rr(0.67, 0.98, 1.7, 0.24), rr(0.67, 1.38, 1.74, 0.16), rr(0.64, 1.42, 1.72, 0.14), rr(0.56, 1.5, 1.62, 0.05)],
    () => ({ w: o.body, c: yellow }), { w: o.body, c: yellow }, { w: o.body, c: yellow });
  // windscreen + frame, rear posts, seat back, driver seat
  L.quad(o.glass, [0.66, -0.52, 0.93], [0.66, 0.52, 0.93], [0.82, 0.5, 1.5], [0.82, -0.5, 1.5], [1, 0, 0.25], rgb('#1c2228'));
  for (const s of [-1, 1]) {
    L.tube(o.dark, [0.64, s * 0.56, 0.9], [0.82, s * 0.53, 1.52], 0.025, 4, dark);
    L.tube(o.dark, [-0.3, s * 0.63, 0.95], [-0.38, s * 0.63, 1.42], 0.025, 4, dark);
    L.quad(o.body, [1.3, s * 0.1 - 0.05, 0.6], [1.3, s * 0.1 + 0.05, 0.6], [1.3, s * 0.1 + 0.05, 0.7], [1.3, s * 0.1 - 0.05, 0.7], [1, 0, 0], rgb('#e8ecef'));
  }
  L.box(o.dark, -0.62, -0.5, -0.6, 0.6, 0.5, 1.4, inner);
  L.box(o.dark, 0.1, 0.42, -0.3, 0.3, 0.5, 0.74, inner);
  L.box(o.dark, -0.5, -0.12, -0.6, 0.6, 0.5, 0.74, inner);
  L.tube(o.dark, [0.6, -0.25, 1.0], [0.6, 0.25, 1.0], 0.015, 4, dark);
}

export function buildVehicles(baseY: number): VehOut {
  const o: VehOut = { body: new GeoWriter(baseY), glass: new GeoWriter(baseY), dark: new GeoWriter(baseY) };
  for (const v of ctx.vehicles) {
    const [x, y, deg, kind, seed] = v; const ang = (deg * Math.PI) / 180; const r = mulberry32(seed * 977 + 13);
    FAR_LOD = Math.hypot(x - HOUSE.cx, y - HOUSE.cy) > 38;
    if (kind === 0) car(o, x, y, ang, HATCH, r);
    else if (kind === 1) car(o, x, y, ang, SEDAN, r);
    else if (kind === 2) car(o, x, y, ang, SUV, r);
    else if (kind === 3) scooter(o, x, y, ang, r);
    else if (kind === 4) motorbike(o, x, y, ang, r);
    else auto(o, x, y, ang);
  }
  return o;
}
