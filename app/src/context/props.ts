// Street furniture of the neighbourhood (pure geometry; node-safe): trees, utility poles + overhead lines, street lights.
import { ctx, HOUSE } from './data';
import { GeoWriter, mixRGB, mulberry32, mulRGB, rgb, type RGB, type Rnd } from './writer';

type V3 = [number, number, number];
const norm = (v: V3): V3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** leaf-atlas tile → [u0, v0, u1, v1] (2 × 2; see textures.ts) */
const LEAF_UV = (t: number): [number, number, number, number] => { const e = 0.004, u = (t % 2) * 0.5, v = Math.floor(t / 2) * 0.5; return [u + e, v + e, u + 0.5 - e, v + 0.5 - e]; };

/** Tapered limb between two points (plan x, y, h) as an n-gon tube with smooth normals. */
function limb(w: GeoWriter, a: V3, b: V3, ra: number, rb: number, seg: number, c: RGB) {
  const d = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
  const ref: V3 = Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
  const s = norm(cross(d, ref)), t = cross(d, s);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const n0: V3 = [s[0] * Math.cos(a0) + t[0] * Math.sin(a0), s[1] * Math.cos(a0) + t[1] * Math.sin(a0), s[2] * Math.cos(a0) + t[2] * Math.sin(a0)];
    const n1: V3 = [s[0] * Math.cos(a1) + t[0] * Math.sin(a1), s[1] * Math.cos(a1) + t[1] * Math.sin(a1), s[2] * Math.cos(a1) + t[2] * Math.sin(a1)];
    const u0 = (i / seg) * 1.5, u1 = ((i + 1) / seg) * 1.5;
    // winding: (a,n0) (b,n0) (b,n1) is CCW seen from outside when n advances counter-clockwise about d… flip handled by order below
    w.triN(a[0] + n0[0] * ra, a[1] + n0[1] * ra, a[2] + n0[2] * ra, n0, a[0] + n1[0] * ra, a[1] + n1[1] * ra, a[2] + n1[2] * ra, n1, b[0] + n1[0] * rb, b[1] + n1[1] * rb, b[2] + n1[2] * rb, n1, c, [u0, 0, u1, 0, u1, len]);
    w.triN(a[0] + n0[0] * ra, a[1] + n0[1] * ra, a[2] + n0[2] * ra, n0, b[0] + n1[0] * rb, b[1] + n1[1] * rb, b[2] + n1[2] * rb, n1, b[0] + n0[0] * rb, b[1] + n0[1] * rb, b[2] + n0[2] * rb, n0, c, [u0, 0, u1, len, u0, len]);
  }
}

/** One foliage card: a quad centred at p, spanned by unit axes e1/e2 (size s), shaded with normal nrm. */
function card(w: GeoWriter, p: V3, e1: V3, e2: V3, s: number, nrm: V3, c: RGB, tile: number) {
  const h = s / 2, uv = LEAF_UV(tile);
  const A: V3 = [p[0] - e1[0] * h - e2[0] * h, p[1] - e1[1] * h - e2[1] * h, p[2] - e1[2] * h - e2[2] * h];
  const B: V3 = [p[0] + e1[0] * h - e2[0] * h, p[1] + e1[1] * h - e2[1] * h, p[2] + e1[2] * h - e2[2] * h];
  const C: V3 = [p[0] + e1[0] * h + e2[0] * h, p[1] + e1[1] * h + e2[1] * h, p[2] + e1[2] * h + e2[2] * h];
  const D: V3 = [p[0] - e1[0] * h + e2[0] * h, p[1] - e1[1] * h + e2[1] * h, p[2] - e1[2] * h + e2[2] * h];
  w.triN(A[0], A[1], A[2], nrm, B[0], B[1], B[2], nrm, C[0], C[1], C[2], nrm, c, [uv[0], uv[1], uv[2], uv[1], uv[2], uv[3]]);
  w.triN(A[0], A[1], A[2], nrm, C[0], C[1], C[2], nrm, D[0], D[1], D[2], nrm, c, [uv[0], uv[1], uv[2], uv[3], uv[0], uv[3]]);
}

const LEAF_TINTS = ['#b8d0a0', '#c4d8a8', '#a8c890', '#d0dca8', '#b0c898', '#c8d4a0', '#9cc088'];

function broadleaf(trunk: GeoWriter, leaf: GeoWriter, x: number, y: number, h: number, sp: number, r: Rnd, hi: boolean) {
  const big = sp === 1, small = sp === 3;
  const bark = rgb(big ? '#8a8178' : '#7d7468', 0.8 + r() * 0.3);
  const r0 = (big ? 0.3 : small ? 0.07 : 0.14) + h * (big ? 0.014 : 0.008);
  const fork = h * (big ? 0.36 : small ? 0.42 : 0.34) * (0.9 + r() * 0.2);
  const lean: V3 = [(r() - 0.5) * 0.12 * h, (r() - 0.5) * 0.12 * h, fork];
  const top: V3 = [x + lean[0], y + lean[1], fork];
  const seg = hi ? 8 : 5;
  limb(trunk, [x, y, -0.05], [x + lean[0] * 0.5, y + lean[1] * 0.5, fork * 0.5], r0 * 1.15, r0 * 0.9, seg, bark);
  limb(trunk, [x + lean[0] * 0.5, y + lean[1] * 0.5, fork * 0.5], top, r0 * 0.9, r0 * 0.78, seg, bark);
  // crown = a few overlapping lobes; one bough per lobe
  const R = h * (big ? 0.5 : small ? 0.34 : 0.33) * (0.9 + r() * 0.25);
  const crownH = h - fork;
  const lobes = big ? 6 : small ? 3 : 4;
  const tint = rgb(LEAF_TINTS[Math.floor(r() * LEAF_TINTS.length) % LEAF_TINTS.length], (big ? 0.8 : 0.92) + r() * 0.2);
  const flower = small && r() < 0.4 ? rgb(r() < 0.5 ? '#e8d070' : '#e0a0b8') : null;
  const tile = big ? 1 : r() < 0.6 ? 0 : 3;
  const cards = hi ? (big ? 60 : small ? 26 : 44) : big ? 11 : small ? 5 : 8;
  const cs = (hi ? 1 : 1.75) * (big ? 2.6 : small ? 0.95 : 1.7) * (h / (big ? 13 : small ? 4.5 : 8));
  const centres: V3[] = [];
  for (let l = 0; l < lobes; l++) {
    const a = (l / lobes) * Math.PI * 2 + r() * 0.9, off = l === 0 ? 0 : R * (0.45 + r() * 0.2);
    const cz = fork + crownH * (big ? 0.52 + r() * 0.2 : 0.42 + r() * 0.3);
    const cc: V3 = [top[0] + Math.cos(a) * off, top[1] + Math.sin(a) * off, cz];
    centres.push(cc);
    const lr = R * (l === 0 ? 0.7 : 0.55 + r() * 0.15), lz = crownH * (big ? 0.3 : 0.42) * (0.85 + r() * 0.3);
    if (hi || l < 3) limb(trunk, top, [cc[0], cc[1], cc[2] - lz * 0.3], r0 * 0.5, r0 * 0.14, hi ? 5 : 3, bark);
    for (let k = 0; k < cards; k++) {
      // point on/in the lobe ellipsoid, biased to the surface and the upper half
      const th = r() * Math.PI * 2, cz2 = r() * 1.5 - 0.5, sr = Math.sqrt(Math.max(0, 1 - Math.min(1, cz2) ** 2)), rad = 0.62 + 0.38 * Math.sqrt(r());
      const dir: V3 = [Math.cos(th) * sr, Math.sin(th) * sr, Math.min(1, cz2)];
      const p: V3 = [cc[0] + dir[0] * lr * rad, cc[1] + dir[1] * lr * rad, cc[2] + dir[2] * lz * rad];
      // shading normal: from the crown axis outwards and up (soft, blobby lighting)
      const nr = norm([p[0] - top[0], p[1] - top[1], (p[2] - (fork + crownH * 0.35)) * 1.2 + 0.25 * R]);
      // card plane: roughly facing its normal, with a random twist
      const rv: V3 = norm([r() - 0.5, r() - 0.5, r() - 0.5]);
      const f = norm([nr[0] + rv[0] * 0.9, nr[1] + rv[1] * 0.9, nr[2] + rv[2] * 0.9]);
      const e1 = norm(cross(f, Math.abs(f[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])), e2 = cross(f, e1);
      const depth = 0.55 + 0.45 * rad * (0.55 + 0.45 * Math.max(0, dir[2] * 0.5 + 0.5));
      let c = mulRGB(tint, depth * (0.85 + r() * 0.3));
      if (flower && r() < 0.35) c = mixRGB(c, flower, 0.6);
      card(leaf, p, e1, e2, cs * (0.8 + r() * 0.5), nr, c, tile);
    }
  }
}

function palm(trunk: GeoWriter, leaf: GeoWriter, x: number, y: number, h: number, r: Rnd, hi: boolean) {
  const bark = rgb('#8f877a', 0.85 + r() * 0.25);
  const la = r() * Math.PI * 2, lean = h * (0.06 + r() * 0.12);
  const pts: V3[] = [];
  const n = hi ? 5 : 3;
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push([x + Math.cos(la) * lean * t * t, y + Math.sin(la) * lean * t * t, -0.05 + (h - 0.4) * t]); }
  for (let i = 0; i < n; i++) limb(trunk, pts[i], pts[i + 1], 0.17 - 0.05 * (i / n) + (i === 0 ? 0.05 : 0), 0.17 - 0.05 * ((i + 1) / n), hi ? 7 : 4, bark);
  const top = pts[n], fronds = hi ? 15 : 8, seg = hi ? 4 : 2;
  const tint = rgb('#b4c890', 0.85 + r() * 0.25);
  const uv = LEAF_UV(2);
  for (let f = 0; f < fronds; f++) {
    const az = (f / fronds) * Math.PI * 2 + r() * 0.5, el = 0.15 + r() * 0.95, L = (3.2 + r() * 1.1) * (h / 10) ** 0.3, W = 0.62 + r() * 0.15;
    const dx = Math.cos(az), dy = Math.sin(az);
    let px = top[0], py = top[1], pz = top[2] + 0.1, vz = Math.sin(el), vh = Math.cos(el);
    const side: V3 = [-dy, dx, 0];
    let prev: V3 = [px, py, pz];
    for (let s = 0; s < seg; s++) {
      const step = L / seg; vz -= (hi ? 0.34 : 0.62) * (0.8 + 0.5 * (1 - el)); const l = Math.hypot(vh, vz);
      px += (dx * vh * step) / l; py += (dy * vh * step) / l; pz += (vz * step) / l;
      const cur: V3 = [px, py, pz];
      const u0 = uv[0] + ((uv[2] - uv[0]) * s) / seg, u1 = uv[0] + ((uv[2] - uv[0]) * (s + 1)) / seg, vm = (uv[1] + uv[3]) / 2;
      const up: V3 = norm([dx * 0.3, dy * 0.3, 1]);
      const c = mulRGB(tint, 0.7 + 0.3 * (s / seg) + r() * 0.1);
      // two leaflet planes drooping either side of the rachis (shallow inverted V)
      for (const sg of [-1, 1]) {
        const o0: V3 = [prev[0] + side[0] * W * sg, prev[1] + side[1] * W * sg, prev[2] - W * 0.38];
        const o1: V3 = [cur[0] + side[0] * W * sg, cur[1] + side[1] * W * sg, cur[2] - W * 0.38];
        const ve = sg < 0 ? uv[1] : uv[3];
        leaf.triN(prev[0], prev[1], prev[2], up, cur[0], cur[1], cur[2], up, o1[0], o1[1], o1[2], up, c, [u0, vm, u1, vm, u1, ve]);
        leaf.triN(prev[0], prev[1], prev[2], up, o1[0], o1[1], o1[2], up, o0[0], o0[1], o0[2], up, c, [u0, vm, u1, ve, u0, ve]);
      }
      prev = cur;
    }
  }
}

/** All trees of the detailed ring. Trees within `rHi` of the house get full-detail crowns (and cast shadows). */
export function buildTrees(baseY: number, rHi = 62) {
  const hiTrunk = new GeoWriter(baseY), hiLeaf = new GeoWriter(baseY), loTrunk = new GeoWriter(baseY), loLeaf = new GeoWriter(baseY);
  ctx.trees.forEach((t, i) => {
    const [x, y, sp, h] = t;
    const r = mulberry32(9001 + i * 7919);
    const hi = Math.hypot(x - HOUSE.cx, y - HOUSE.cy) < rHi;
    if (sp === 2) palm(hi ? hiTrunk : loTrunk, hi ? hiLeaf : loLeaf, x, y, h, r, hi);
    else broadleaf(hi ? hiTrunk : loTrunk, hi ? hiLeaf : loLeaf, x, y, h, sp, r, hi);
  });
  return { hiTrunk, hiLeaf, loTrunk, loLeaf };
}

/** Far-ring tree masses: soft low-poly crowns (no texture) that read as canopy between the roofs. */
export function buildFarTrees(baseY: number): GeoWriter {
  const w = new GeoWriter(baseY);
  const haze = rgb('#aab2b0');
  ctx.farTrees.forEach((t, i) => {
    const [x, y, h] = t; const r = mulberry32(31 + i * 131);
    const R = h * (0.38 + r() * 0.2), cz = h * 0.68, rz = h * 0.3;
    const col = mixRGB(rgb(['#4a6238', '#55703f', '#3f5632', '#5f7a48'][i % 4], 0.85 + r() * 0.3), haze, 0.25);
    const N = 6;
    const ring = (lat: number): V3[] => { const out: V3[] = []; for (let k = 0; k < N; k++) { const a = (k / N) * Math.PI * 2 + lat; out.push([Math.cos(a) * Math.cos(lat), Math.sin(a) * Math.cos(lat), Math.sin(lat)]); } return out; };
    const lats = [-0.5, 0.25, 0.95];
    const rings = lats.map(ring);
    const P = (d: V3): V3 => [x + d[0] * R, y + d[1] * R, cz + d[2] * rz];
    for (let li = 0; li + 1 < rings.length; li++) for (let k = 0; k < N; k++) {
      const a = rings[li][k], b = rings[li][(k + 1) % N], c = rings[li + 1][(k + 1) % N], d = rings[li + 1][k];
      const pa = P(a), pb = P(b), pc = P(c), pd = P(d);
      const sh = (v: V3) => mulRGB(col, 0.62 + 0.38 * Math.max(0, v[2] * 0.6 + 0.4));
      w.triN(pa[0], pa[1], pa[2], a, pb[0], pb[1], pb[2], b, pc[0], pc[1], pc[2], c, sh(a), undefined, sh(b), sh(c));
      w.triN(pa[0], pa[1], pa[2], a, pc[0], pc[1], pc[2], c, pd[0], pd[1], pd[2], d, sh(a), undefined, sh(c), sh(d));
    }
    const topP: V3 = [x, y, cz + rz * 1.08], up: V3 = [0, 0, 1];
    for (let k = 0; k < N; k++) { const a = rings[2][k], b = rings[2][(k + 1) % N], pa = P(a), pb = P(b); w.triN(pa[0], pa[1], pa[2], a, pb[0], pb[1], pb[2], b, topP[0], topP[1], topP[2], up, mulRGB(col, 0.95), undefined, mulRGB(col, 0.95), col); }
  });
  return w;
}

/** Concrete utility poles with cross-arms, sagging overhead lines between consecutive poles, and street-light arms. */
export function buildPoles(baseY: number): { geo: GeoWriter; lamps: [number, number, number][] } {
  const w = new GeoWriter(baseY);
  const lamps: [number, number, number][] = [];
  const conc = rgb('#9c9a94'), steel = rgb('#6b6e72'), wire = rgb('#141416');
  ctx.poles.forEach((ch, ci) => {
    const r = mulberry32(606 + ci * 17);
    const pts: [number, number][] = [];
    for (let i = 0; i + 1 < ch.length; i += 2) pts.push([ch[i], ch[i + 1]]);
    const H = 8.2;
    pts.forEach((p, i) => {
      const q = pts[Math.min(pts.length - 1, i + 1)], o = pts[Math.max(0, i - 1)];
      const ang = Math.atan2(q[1] - o[1], q[0] - o[0]);
      // tapered square RCC pole (two stacked boxes) with the customary red / yellow base bands
      w.box(p[0], p[1], 0, 0.26, 0.2, 0.9, ang, rgb('#b0392c'), 15);
      w.box(p[0], p[1], 0.9, 0.25, 0.19, 0.45, ang, rgb('#d9b43a'), 15);
      w.box(p[0], p[1], 1.35, 0.24, 0.18, 3.4, ang, conc, 15);
      w.box(p[0], p[1], 4.75, 0.2, 0.15, H - 4.75, ang, conc, 31);
      // cross-arms (perpendicular to the line)
      w.box(p[0], p[1], H - 0.5, 0.08, 1.5, 0.08, ang, steel, 63);
      w.box(p[0], p[1], H - 1.5, 0.08, 1.1, 0.08, ang, steel, 63);
      for (const s of [-0.65, 0, 0.65]) w.box(p[0] - Math.sin(ang) * s, p[1] + Math.cos(ang) * s, H - 0.42, 0.06, 0.06, 0.14, ang, rgb('#d8d4c8'), 31);
      // street light on every other pole: arm reaching over the carriageway
      if (i % 2 === (ci % 2)) {
        const side = roadSide(p, ang);
        const ax = -Math.sin(ang) * side, ay = Math.cos(ang) * side;
        w.box(p[0] + ax * 0.75, p[1] + ay * 0.75, H - 2.35, 0.05, 1.5, 0.05, ang, steel, 63);
        w.box(p[0] + ax * 1.5, p[1] + ay * 1.5, H - 2.42, 0.22, 0.55, 0.1, ang, rgb('#d9dadc'), 63);
        lamps.push([p[0] + ax * 1.5, p[1] + ay * 1.5, H - 2.45]);
      }
      // transformer-ish junction box on some poles
      if (r() < 0.3) w.box(p[0] + Math.cos(ang) * 0.2, p[1] + Math.sin(ang) * 0.2, 2.3, 0.3, 0.4, 0.5, ang, rgb('#7d8388'), 63);
      // lines to the next pole
      if (i + 1 < pts.length) {
        const n = pts[i + 1], span = Math.hypot(n[0] - p[0], n[1] - p[1]);
        if (span < 45) {
          const a2 = Math.atan2(n[1] - p[1], n[0] - p[0]);
          const runs: [number, number, number][] = [[-0.65, H - 0.3, 0.012], [0, H - 0.3, 0.012], [0.65, H - 0.3, 0.012], [-0.45, H - 1.42, 0.012], [0.45, H - 1.42, 0.012], [0.12, 5.6, 0.035]];
          for (const [off, hh, th] of runs) {
            const sag = (hh < 6 ? 0.55 : 0.32) * (span / 28) ** 2 * (0.8 + r() * 0.5), SEG = 6;
            for (let s = 0; s < SEG; s++) {
              const t0 = s / SEG, t1 = (s + 1) / SEG;
              const P0 = [p[0] + (n[0] - p[0]) * t0 - Math.sin(a2) * off, p[1] + (n[1] - p[1]) * t0 + Math.cos(a2) * off, hh - sag * 4 * t0 * (1 - t0)];
              const P1 = [p[0] + (n[0] - p[0]) * t1 - Math.sin(a2) * off, p[1] + (n[1] - p[1]) * t1 + Math.cos(a2) * off, hh - sag * 4 * t1 * (1 - t1)];
              // vertical ribbon (both sides) + horizontal ribbon (top) — reads as a cable from any angle
              w.quad(P0[0], P0[1], P0[2] - th, P1[0], P1[1], P1[2] - th, P1[0], P1[1], P1[2] + th, P0[0], P0[1], P0[2] + th, wire);
              w.quad(P1[0], P1[1], P1[2] - th, P0[0], P0[1], P0[2] - th, P0[0], P0[1], P0[2] + th, P1[0], P1[1], P1[2] + th, wire);
              const sx = -Math.sin(a2) * th, sy = Math.cos(a2) * th;
              w.quad(P0[0] - sx, P0[1] - sy, P0[2], P1[0] - sx, P1[1] - sy, P1[2], P1[0] + sx, P1[1] + sy, P1[2], P0[0] + sx, P0[1] + sy, P0[2], wire);
              w.quad(P1[0] - sx, P1[1] - sy, P1[2], P0[0] - sx, P0[1] - sy, P0[2], P0[0] + sx, P0[1] + sy, P0[2], P1[0] + sx, P1[1] + sy, P1[2], wire);
            }
          }
        }
      }
    });
  });
  return { geo: w, lamps };
}

/** +1 / −1: on which side (left/right of heading `ang`) of the pole the nearest carriageway centreline lies. */
function roadSide(p: [number, number], ang: number): number {
  let best = Infinity, side = 1;
  for (const r of ctx.roads) {
    if (r.c === 4) continue;
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const ax = r.p[i], ay = r.p[i + 1], bx = r.p[i + 2], by = r.p[i + 3];
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy; if (!l2) continue;
      const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / l2));
      const qx = ax + dx * t, qy = ay + dy * t, d = Math.hypot(p[0] - qx, p[1] - qy);
      if (d < best) { best = d; side = (-(Math.sin(ang)) * (qx - p[0]) + Math.cos(ang) * (qy - p[1])) >= 0 ? 1 : -1; }
    }
  }
  return side;
}
